import https from 'node:https';
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { randomUUID } from 'node:crypto';
import { isPublicAddress } from './openclaw.mjs';
import { createClientIpResolver } from './client-ip.mjs';

const BODY_LIMIT = 8 * 1024;
const HTML_LIMIT = 1024 * 1024;
const FETCH_TIMEOUT = 10_000;
const RATE_WINDOW = 10 * 60_000;
const RATE_LIMIT = 5;
const MAX_CONCURRENT = 4;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const ERROR_MESSAGES = {
  invalid_request: 'Enter a salon name, city, and optional public business details.',
  invalid_url: 'Use a public HTTPS website URL without credentials or a custom port.',
  address_blocked: 'This website address is not available for public website checks.',
  origin_rejected: 'This request must come from the configured application.',
  invalid_configuration: 'The diagnostics service origin is not configured correctly.',
  invalid_client_ip_header: 'The trusted client address header is invalid.',
  unsupported_media_type: 'Use application/json.',
  invalid_json: 'The request body must be valid JSON.',
  payload_too_large: 'Business details must fit within 8 KB.',
  request_timeout: 'The request body took too long to arrive.',
  rate_limited: 'Too many website checks. Please try again in 10 minutes.',
  busy: 'Website checks are busy. Please try again shortly.',
  method_not_allowed: 'Use POST to run a website check.',
  server_error: 'The website check could not be completed.',
};

class DiagnosticError extends Error {
  constructor(code, statusCode = 400) {
    super(ERROR_MESSAGES[code] || 'The homepage could not be read.');
    this.code = code;
    this.statusCode = statusCode;
  }
}

// No path below this function fetches owner-provided links other than website.
export function publicWebsiteUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new DiagnosticError('invalid_url'); }
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
    /[\u0000-\u0020\u007f\\]/.test(value) || value.length > 2048) throw new DiagnosticError('invalid_url');
  if ((isIP(hostname) && !isPublicAddress(hostname)) ||
    /(?:^|\.)(?:localhost|local|internal|test|invalid|onion)$/.test(hostname) ||
    /(?:^|\.)metadata(?:\.|$)/.test(hostname) || !hostname.includes('.') && !isIP(hostname)) {
    throw new DiagnosticError('address_blocked');
  }
  url.hash = '';
  return url;
}

export function validateDiagnosticsInput(input) {
  const limits = { studioName: 160, city: 160, website: 2048, phone: 80, address: 320, bookingUrl: 2048, googleProfileUrl: 2048, instagramUrl: 2048 };
  if (!input || Array.isArray(input) || typeof input !== 'object' || Object.keys(input).some(key => !Object.hasOwn(limits, key))) throw new DiagnosticError('invalid_request');
  const studio = {};
  for (const [key, value] of Object.entries(input)) {
    if (typeof value !== 'string' || value.length > limits[key] || /[\u0000-\u001f\u007f]/.test(value)) throw new DiagnosticError('invalid_request');
    if (value.trim()) studio[key] = value.trim();
  }
  if (!studio.studioName || !studio.city) throw new DiagnosticError('invalid_request');
  for (const key of ['website', 'bookingUrl', 'googleProfileUrl', 'instagramUrl']) {
    if (studio[key]) studio[key] = publicWebsiteUrl(studio[key]).href;
  }
  if (studio.phone && studio.phone.replace(/\D/g, '').length < 7) throw new DiagnosticError('invalid_request');
  return studio;
}

export async function resolvePublicTarget(url, lookup = dnsLookup, timeoutMs = FETCH_TIMEOUT) {
  const checked = publicWebsiteUrl(url.href || String(url));
  const hostname = checked.hostname.replace(/^\[|\]$/g, '');
  if (isIP(hostname)) return { address: hostname, family: isIP(hostname) };
  let timer;
  try {
    const addresses = await Promise.race([
      lookup(hostname, { all: true, verbatim: true }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new DiagnosticError('website_timeout', 504)), timeoutMs); }),
    ]);
    if (!Array.isArray(addresses) || !addresses.length || addresses.some(item => !isPublicAddress(item.address) || isIP(item.address) !== item.family)) throw new DiagnosticError('address_blocked');
    return addresses[0];
  } finally { clearTimeout(timer); }
}

export async function fetchPublicHomepage(value, { lookup = dnsLookup, request = https.request, timeoutMs = FETCH_TIMEOUT } = {}) {
  const url = publicWebsiteUrl(value);
  const started = Date.now();
  const endpoint = await resolvePublicTarget(url, lookup, timeoutMs);
  const remaining = timeoutMs - (Date.now() - started);
  if (remaining <= 0) throw new DiagnosticError('website_timeout', 504);
  return new Promise((resolve, reject) => {
    let done = false, upstream, response, timer;
    const finish = (error, result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (error) { response?.destroy(); upstream?.destroy(); reject(error); }
      else resolve(result);
    };
    timer = setTimeout(() => finish(new DiagnosticError('website_timeout', 504)), remaining);
    try {
      // Keep the original hostname for Host/SNI/certificate validation. Dial only
      // the vetted address; do not resolve again or use an environment proxy.
      upstream = request(url, {
        method: 'GET', agent: false, rejectUnauthorized: true,
        headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Encoding': 'identity', 'User-Agent': 'BeluAI-SiteCheck/1.0' },
        lookup: (_hostname, options, callback) => options.all ? callback(null, [endpoint]) : callback(null, endpoint.address, endpoint.family),
      }, incoming => {
        response = incoming;
        if (done) { incoming.destroy(); return; }
        if (incoming.statusCode >= 300 && incoming.statusCode < 400) return finish(new DiagnosticError('redirect_not_followed', 502));
        if ([401, 403].includes(incoming.statusCode)) {
          const error = new DiagnosticError('website_access_restricted', 502);
          error.httpStatus = incoming.statusCode;
          return finish(error);
        }
        if (incoming.statusCode < 200 || incoming.statusCode >= 300) return finish(new DiagnosticError('website_http_error', 502));
        if (!/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(incoming.headers['content-type'] || '')) return finish(new DiagnosticError('website_not_html', 502));
        if (incoming.headers['content-encoding'] && incoming.headers['content-encoding'].toLowerCase() !== 'identity') return finish(new DiagnosticError('website_encoding_unsupported', 502));
        if (Number(incoming.headers['content-length']) > HTML_LIMIT) return finish(new DiagnosticError('website_too_large', 502));
        let size = 0;
        const chunks = [];
        incoming.on('data', chunk => {
          if (done) return;
          size += chunk.length;
          if (size > HTML_LIMIT) return finish(new DiagnosticError('website_too_large', 502));
          chunks.push(chunk);
        });
        incoming.on('error', () => finish(new DiagnosticError('website_unavailable', 502)));
        incoming.on('aborted', () => finish(new DiagnosticError('website_unavailable', 502)));
        incoming.on('end', () => {
          if (!size) return finish(new DiagnosticError('website_not_html', 502));
          const html = Buffer.concat(chunks).toString('utf8');
          if (!/<(?:!doctype\s+html|html|head|body|title|meta|div|main|h1|p)(?:\s|>)/i.test(html)) return finish(new DiagnosticError('website_not_html', 502));
          finish(null, { html, url: url.href });
        });
      });
      upstream.on('error', () => finish(new DiagnosticError('website_unavailable', 502)));
      upstream.end();
    } catch { finish(new DiagnosticError('website_unavailable', 502)); }
  });
}

const SPEC = [
  ['seo', 'Search readiness', [
    ['title', 'Page title', 'Write a clear salon page title'],
    ['description', 'Search description', 'Add a useful search description'],
    ['heading', 'Main page heading', 'Add a clear main heading'],
    ['image_alt', 'Image alternative text', 'Describe meaningful images'],
    ['city', 'City mentioned on the page', 'Add your service city to the page'],
  ]],
  ['experience', 'Website experience', [
    ['https', 'Secure website access', 'Make your homepage accessible over HTTPS'],
    ['viewport', 'Mobile layout setting', 'Add a mobile viewport setting'],
    ['booking', 'Booking link', 'Make booking easy to find'],
    ['tap_to_call', 'Tap-to-call link', 'Add a tap-to-call phone link'],
    ['social', 'Social profile link', 'Link to your active social profile'],
  ]],
  ['local', 'Local presence', [
    ['business_name', 'Business name', 'Show your salon name clearly'],
    ['phone', 'Phone number', 'Add a public business phone number'],
    ['address', 'Street address', 'Add your salon street address'],
    ['google_profile', 'Google Business Profile link', 'Add your Google Business Profile link'],
    ['prices', 'Service price information', 'Make starting service prices visible'],
  ]],
];

const EVIDENCE = {
  found: 'Found on the homepage: {value}',
  missing: 'Not found in the downloaded homepage HTML.',
  owner: 'Provided by the owner: {value}',
  unknown: 'This item could not be checked without readable homepage HTML.',
  alt: '{withAlt} of {total} images include an alt attribute.',
  noImages: 'No image elements were found in the downloaded HTML.',
  https: 'HTTPS homepage responded successfully.',
  notProvided: 'Not provided; this item has not been verified.',
  links: 'Detected {count} matching links on the homepage.',
  restricted: 'Automated access was restricted (HTTP {status}); this item remains unverified.',
};

const decode = text => text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity) => {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  if (entity[0] !== '#') return named[entity.toLowerCase()] || match;
  const code = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
  return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
});
const plain = text => decode(text.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const normalized = text => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const excerpt = value => String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 240);
function attributes(source) {
  const result = Object.create(null);
  for (const match of source.matchAll(/([^\s=/'"<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) result[match[1].toLowerCase()] = decode(match[2] ?? match[3] ?? match[4] ?? '');
  return result;
}
function webLink(value, base) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try { const url = new URL(value, base); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null; }
  catch { return null; }
}
const socialHost = host => /(?:^|\.)(?:instagram\.com|facebook\.com|tiktok\.com|pinterest\.com|youtube\.com)$/.test(host);
const googleProfile = url => Boolean(url && (/^(?:g\.page|maps\.app\.goo\.gl)$/.test(url.hostname) || /^(?:(?:www|maps)\.)?google\.(?:com|ca)$/.test(url.hostname) && (/^\/maps(?:\/|$)/.test(url.pathname) || url.hostname.startsWith('maps.') || url.searchParams.has('cid'))));

// A bounded, single-pass HTML inspection. It never executes scripts or renders
// untrusted HTML, and avoids backtracking across repeated unclosed elements.
function inspectHtml(source) {
  const lower = source.toLowerCase(), text = [], titles = [], headings = [], metas = [], images = [], links = [];
  let cursor = 0, tags = 0, inHead = false, title = null, heading = null, link = null, hasScript = false, hasRoot = false;
  const addText = value => {
    if (title) title.push(value);
    if (heading) heading.push(value);
    if (link) link.parts.push(value);
    if (!inHead) text.push(value);
  };
  while (cursor < source.length) {
    const start = source.indexOf('<', cursor);
    if (start < 0) { addText(source.slice(cursor)); break; }
    addText(source.slice(cursor, start));
    if (source.startsWith('<!--', start)) {
      const end = source.indexOf('-->', start + 4);
      cursor = end < 0 ? source.length : end + 3;
      continue;
    }
    let end = start + 1, quote = '';
    for (; end < source.length; end++) {
      const char = source[end];
      if (quote) { if (char === quote) quote = ''; }
      else if (char === '"' || char === "'") quote = char;
      else if (char === '>') break;
      else if (char === '<') break;
    }
    if (end >= source.length) break;
    if (source[end] === '<') { cursor = end; continue; }
    const raw = source.slice(start + 1, end), match = raw.match(/^\s*(\/?)\s*([a-z][\w:-]*)\b/i);
    cursor = end + 1;
    if (!match) continue;
    if (++tags > 20_000) return null;
    const closing = Boolean(match[1]), tag = match[2].toLowerCase();
    const attrs = closing ? {} : attributes(raw.slice(match[0].length));
    if (!closing && ['script', 'style', 'template', 'noscript'].includes(tag)) {
      if (tag === 'script' && attrs.src) hasScript = true;
      const close = lower.indexOf(`</${tag}`, cursor);
      if (close < 0) break;
      const closeEnd = source.indexOf('>', close);
      cursor = closeEnd < 0 ? source.length : closeEnd + 1;
      continue;
    }
    if (tag === 'head') inHead = !closing;
    if (tag === 'title') {
      if (closing) { if (title) titles.push(plain(title.join(' '))); title = null; }
      else title = [];
    }
    if (tag === 'h1') {
      if (closing) { if (heading) headings.push(plain(heading.join(' '))); heading = null; }
      else heading = [];
    }
    if (tag === 'a') {
      if (link) links.push({ ...link.attrs, text: plain(link.parts.join(' ')) });
      link = closing ? null : { attrs, parts: [] };
    }
    if (!closing && tag === 'meta') metas.push(attrs);
    if (!closing && tag === 'img') images.push(attrs);
    if (!closing && /^(?:root|app|__next|__nuxt)$/.test(attrs.id || '')) hasRoot = true;
  }
  if (link) links.push({ ...link.attrs, text: plain(link.parts.join(' ')) });
  return { text: plain(text.join(' ')), title: titles[0] || '', heading: headings[0] || '', metas, images, links, hasScript, hasRoot };
}

export function analyzeDiagnostics(studio, page = null, failureCode = '', { now = new Date(), id = randomUUID() } = {}) {
  const observations = new Map();
  const restrictedStatus = /^website_access_restricted_(401|403)$/.exec(failureCode)?.[1];
  const put = (id, status, source, kind, params = {}) => {
    const evidenceKey = EVIDENCE[kind];
    const evidenceParams = Object.fromEntries(Object.entries(params).map(([key, value]) => [key, typeof value === 'number' ? value : excerpt(value)]));
    observations.set(id, { status, evidenceSource: source, evidenceKey, evidenceParams,
      evidence: evidenceKey.replace(/\{(\w+)\}/g, (_, key) => String(evidenceParams[key] ?? '')) });
  };
  const unknown = id => put(id, 'unknown', 'unavailable', restrictedStatus ? 'restricted' : 'unknown', restrictedStatus ? { status: Number(restrictedStatus) } : {});
  for (const [, , checks] of SPEC) for (const [id] of checks) unknown(id);
  const owner = (id, value) => value && put(id, 'pass', 'owner_input', 'owner', { value });
  const found = (id, value) => put(id, value ? 'pass' : 'attention', 'website', value ? 'found' : 'missing', value ? { value } : {});
  let requiresRendering = false;
  if (page) {
    const inspected = inspectHtml(page.html);
    if (!inspected) return analyzeDiagnostics(studio, null, 'website_too_complex', { now, id });
    const { text, title, heading, metas, images, links, hasScript, hasRoot } = inspected;
    const textNorm = normalized(text);
    const description = metas.find(meta => meta.name?.toLowerCase() === 'description')?.content?.trim() || '';
    const viewport = metas.find(meta => meta.name?.toLowerCase() === 'viewport')?.content || '';
    requiresRendering = text.length < 120 && hasScript && hasRoot;
    found('title', title);
    found('description', description);
    put('https', 'pass', 'website', 'https');
    found('viewport', /(?:^|[,;\s])width\s*=\s*device-width(?:$|[,;\s])/i.test(viewport) ? viewport : '');
    if (!requiresRendering) {
      found('heading', heading);
      if (images.length) {
        const withAlt = images.filter(img => Object.hasOwn(img, 'alt')).length;
        put('image_alt', withAlt === images.length ? 'pass' : 'attention', 'website', 'alt', { withAlt, total: images.length });
      } else put('image_alt', 'unknown', 'website', 'noImages');
      const city = studio.city.split(',')[0].trim();
      found('city', textNorm.includes(normalized(city)) ? city : '');
      found('business_name', textNorm.includes(normalized(studio.studioName)) ? studio.studioName : '');
      const linked = (id, predicate) => {
        const count = links.filter(predicate).length;
        if (count) put(id, 'pass', 'website', 'links', { count }); else found(id, '');
      };
      linked('booking', link => Boolean(webLink(link.href, page.url) && /(?:\b(?:book(?:ing)?|appointments?|schedule|reserv(?:e|ation))\b|预约|預約|예약)/i.test(`${link.text} ${link.href}`)));
      linked('tap_to_call', link => /^tel:\+?[\d().\s-]{7,}/i.test(link.href || ''));
      linked('social', link => { const url = webLink(link.href, page.url); return url && socialHost(url.hostname); });
      linked('google_profile', link => googleProfile(webLink(link.href, page.url)));
      const phone = text.match(/(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/)?.[0] || links.find(link => /^tel:\+?[\d().\s-]{7,}/i.test(link.href || ''))?.href;
      found('phone', phone || '');
      const price = text.match(/(?:\$\s?\d{1,4}(?:[.,]\d{2})?|\b(?:USD|CAD)\s*\d{1,4}(?:[.,]\d{2})?\b)/i)?.[0];
      found('prices', price || '');
      if (studio.address && textNorm.includes(normalized(studio.address))) found('address', studio.address);
    }
  }
  // Self-reported presence is never silently promoted to independently verified.
  for (const [id, value] of [['business_name', studio.studioName], ['phone', studio.phone], ['address', studio.address], ['booking', studio.bookingUrl]]) {
    if (observations.get(id).status !== 'pass') owner(id, value);
  }
  if (studio.instagramUrl && socialHost(new URL(studio.instagramUrl).hostname) && observations.get('social').status !== 'pass') owner('social', studio.instagramUrl);
  if (studio.googleProfileUrl && googleProfile(new URL(studio.googleProfileUrl)) && observations.get('google_profile').status !== 'pass') owner('google_profile', studio.googleProfileUrl);
  if (observations.get('address').status === 'unknown') put('address', 'unknown', 'unavailable', 'notProvided');
  const categories = SPEC.map(([id, nameKey, specs]) => {
    const checks = specs.map(([id, titleKey, actionKey]) => ({ id, titleKey, ...observations.get(id), actionKey, weight: 1 }));
    return { id, nameKey, score: checks.filter(check => check.status === 'pass').length, maxScore: checks.filter(check => check.status !== 'unknown').length, checks };
  });
  const checked = categories.reduce((sum, category) => sum + category.maxScore, 0);
  const passed = categories.reduce((sum, category) => sum + category.score, 0);
  const limitations = ['The preliminary score summarizes observed checks only; it is not a Google ranking, traffic, or revenue estimate.'];
  if (page) limitations.push('Only the downloaded homepage HTML was checked; JavaScript, other pages, and external profiles were not tested.');
  else limitations.push(studio.website ? 'Homepage HTML could not be read; unavailable checks do not reduce the score.' : 'No website was provided; this report only uses owner-provided details.');
  if (failureCode === 'redirect_not_followed') limitations.push('Redirects are not followed. Enter the final HTTPS website address.');
  if (restrictedStatus === '401') limitations.push('The website restricted automated access (HTTP 401); this does not mean the website is offline.');
  if (restrictedStatus === '403') limitations.push('The website restricted automated access (HTTP 403); this does not mean the website is offline.');
  if (requiresRendering) limitations.push('This page appears to require JavaScript; content-dependent checks remain unverified.');
  if ([...observations.values()].some(item => item.evidenceSource === 'owner_input')) limitations.push('Owner-provided details have not been independently verified.');
  if (checked < 8) limitations.push('Fewer than 8 checks were observed, so no overall score is shown.');
  return { id, createdAt: now.toISOString(), studio, coverage: { checked, total: 15 }, score: checked >= 8 ? Math.round(passed / checked * 100) : null, scoreLabel: 'preliminary', categories, limitations };
}

function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) { req.resume(); throw new DiagnosticError('unsupported_media_type', 415); }
  if (Number(req.headers['content-length']) > BODY_LIMIT) { req.resume(); throw new DiagnosticError('payload_too_large', 413); }
  return new Promise((resolve, reject) => {
    let size = 0, done = false;
    const chunks = [];
    const finish = (error, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (error) { chunks.length = 0; req.resume(); reject(error); } else resolve(value);
    };
    const timer = setTimeout(() => finish(new DiagnosticError('request_timeout', 408)), 5000);
    req.on('data', chunk => {
      if (done) return;
      size += chunk.length;
      if (size > BODY_LIMIT) return finish(new DiagnosticError('payload_too_large', 413));
      chunks.push(chunk);
    });
    req.on('error', () => finish(new DiagnosticError('invalid_request')));
    req.on('aborted', () => finish(new DiagnosticError('invalid_request')));
    req.on('end', () => {
      if (done) return;
      try { finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { finish(new DiagnosticError('invalid_json')); }
    });
  });
}

function configuredOrigins(env) {
  const values = env.APP_ORIGIN ? [env.APP_ORIGIN] : ['http://127.0.0.1:5173', 'http://localhost:5173', 'http://127.0.0.1:4173', 'http://localhost:4173'];
  values.push(...(env.APP_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean));
  return new Set(values.map(value => {
    const url = new URL(value);
    if (url.origin !== value || url.username || url.password || !['http:', 'https:'].includes(url.protocol) || url.protocol === 'http:' && !LOOPBACK.has(url.hostname)) throw new DiagnosticError('invalid_configuration', 503);
    return url.origin;
  }));
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}

// Dependency overrides are only for deterministic tests; never set by request data.
export function createDiagnosticsHandler({ env = process.env, fetchWebsite = fetchPublicHomepage, now = () => Date.now() } = {}) {
  let origins, resolveClientIp, configError, active = 0;
  try { origins = configuredOrigins(env); resolveClientIp = createClientIpResolver(env); } catch { configError = true; }
  const rates = new Map();
  return async (req, res) => {
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { return false; }
    if (pathname !== '/api/diagnostics') return false;
    let counted = false;
    try {
      if (configError) throw new DiagnosticError('invalid_configuration', 503);
      const origin = req.headers.origin;
      if (!origins.has(origin)) throw new DiagnosticError('origin_rejected', 403);
      const host = req.headers.host;
      const appHosts = [...origins].map(value => new URL(value).host);
      const localHosts = ['127.0.0.1', 'localhost', '[::1]'].map(value => `${value}:${req.socket.localPort}`);
      if (!appHosts.includes(host) && !localHosts.includes(host)) throw new DiagnosticError('origin_rejected', 403);
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        if (req.headers['access-control-request-method'] !== 'POST' || (req.headers['access-control-request-headers'] || '').split(',').some(value => value.trim() && value.trim().toLowerCase() !== 'content-type')) throw new DiagnosticError('origin_rejected', 403);
        res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600', 'Cache-Control': 'no-store' });
        res.end(); return true;
      }
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST, OPTIONS'); throw new DiagnosticError('method_not_allowed', 405); }
      const timestamp = now();
      for (const [ip, state] of rates) if (timestamp >= state.until) rates.delete(ip);
      const ip = resolveClientIp(req);
      if (ip === null) throw new DiagnosticError('invalid_client_ip_header', 400);
      const rate = rates.get(ip) || { count: 0, until: timestamp + RATE_WINDOW };
      if (rate.count >= RATE_LIMIT || !rates.has(ip) && rates.size >= 10_000) {
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil((rate.until - timestamp) / 1000))));
        throw new DiagnosticError('rate_limited', 429);
      }
      rate.count++; rates.set(ip, rate);
      if (active >= MAX_CONCURRENT) { res.setHeader('Retry-After', '10'); throw new DiagnosticError('busy', 503); }
      active++; counted = true;
      const studio = validateDiagnosticsInput(await readBody(req));
      let page = null, failureCode = '';
      if (studio.website) {
        try { page = await fetchWebsite(studio.website); }
        catch (error) {
          if (error.code === 'address_blocked' || error.code === 'invalid_url') throw error;
          failureCode = error.code === 'website_access_restricted' && [401, 403].includes(error.httpStatus) ? `website_access_restricted_${error.httpStatus}` : error.code || 'website_unavailable';
        }
      }
      sendJson(res, 200, analyzeDiagnostics(studio, page, failureCode, { now: new Date(now()) }));
    } catch (error) {
      req.resume();
      if (!res.headersSent) {
        const code = Object.hasOwn(ERROR_MESSAGES, error.code) ? error.code : 'server_error';
        if ([408, 413].includes(error.statusCode)) res.setHeader('Connection', 'close');
        sendJson(res, ERROR_MESSAGES[error.code] ? error.statusCode || 500 : 500, { error: { code, message: ERROR_MESSAGES[code] } });
      }
    } finally { if (counted) active--; }
    return true;
  };
}
