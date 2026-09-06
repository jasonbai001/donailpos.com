import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createDiagnosticsHandler, publicWebsiteUrl, validateDiagnosticsInput, resolvePublicTarget, fetchPublicHomepage, analyzeDiagnostics } from './diagnostics.mjs';

const input = { studioName: 'Sunday Nail Studio', city: 'White Plains, NY' };
const publicDNS = async () => [{ address: '93.184.216.34', family: 4 }];
const fixture = `<!doctype html><html><head><title>Sunday Nail Studio in White Plains</title>
<meta name="description" content="Manicures and thoughtful nail care in White Plains.">
<meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
<h1>Sunday Nail Studio</h1><p>Visit us in White Plains, NY at 12 Main Street. Call (914) 555-0123. Gel manicure from $55.</p>
<a href="https://booking.example.com/sunday">Book an appointment</a><a href="tel:+19145550123">Call</a>
<a href="https://instagram.com/sunday">Instagram</a><a href="https://www.google.com/maps/place/sunday">Find us</a>
<img src="photo.jpg" alt="Cherry manicure"><img src="decoration.png" alt=""></body></html>`;
const check = (report, id) => report.categories.flatMap(category => category.checks).find(item => item.id === id);

async function serve(t, options = {}) {
  const handler = createDiagnosticsHandler({ env: {}, ...options });
  const server = http.createServer(async (req, res) => {
    if (!await handler(req, res)) { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  const url = `http://127.0.0.1:${server.address().port}/api/diagnostics`;
  return {
    url,
    send: (body = input, init = {}) => fetch(url, { method: 'POST', body: JSON.stringify(body), ...init, headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:5173', ...init.headers } }),
  };
}

function transport({ html = fixture, status = 200, headers = {}, chunks, stall = false } = {}) {
  const state = { calls: 0, destroyed: false };
  state.request = (url, options, callback) => {
    state.calls++; state.url = url; state.options = options;
    const req = new EventEmitter();
    req.destroy = () => { state.destroyed = true; };
    req.end = () => {
      options.lookup(url.hostname, { all: true }, (error, addresses) => {
        state.addresses = addresses;
        if (error) return req.emit('error', error);
        if (stall) return;
        setImmediate(() => {
          const incoming = new PassThrough();
          incoming.statusCode = status;
          incoming.headers = { 'content-type': 'text/html; charset=utf-8', ...headers };
          callback(incoming);
          for (const chunk of chunks || [html]) incoming.write(chunk);
          incoming.end();
        });
      });
    };
    return req;
  };
  return state;
}

test('Render diagnostic quotas separate client addresses and never use XFF as identity', async t => {
  const h = await serve(t, { env: { TRUSTED_PROXY_MODE: 'render' } });
  const attempt = headers => h.send(input, { headers });
  for (let index = 0; index < 5; index++) assert.equal((await attempt({ 'CF-Connecting-IP': '192.0.2.10' })).status, 200);
  assert.equal((await attempt({ 'CF-Connecting-IP': '192.0.2.10', 'X-Forwarded-For': '198.51.100.5' })).status, 429);
  assert.equal((await attempt({ 'CF-Connecting-IP': '192.0.2.11' })).status, 200);
  for (let index = 0; index < 5; index++) assert.equal((await attempt({ 'X-Forwarded-For': `192.0.2.${index}` })).status, 200);
  assert.equal((await attempt({ 'X-Forwarded-For': '192.0.2.30' })).status, 429);
});

test('diagnostics reject duplicate and malformed Render headers before evaluating a shop', async t => {
  const h = await serve(t, { env: { TRUSTED_PROXY_MODE: 'render' } });
  for (const value of ['192.0.2.10, 192.0.2.11', 'invalid', '2001:db8::1%eth0']) {
    const response = await h.send(input, { headers: { 'CF-Connecting-IP': value } });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'invalid_client_ip_header');
  }
  const duplicate = await new Promise((resolve, reject) => {
    const req = http.request(h.url, {
      method: 'POST', headers: {
        Origin: 'http://127.0.0.1:5173', 'Content-Type': 'application/json',
        'CF-Connecting-IP': ['192.0.2.10', '192.0.2.10'],
      },
    }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body) }));
    });
    req.on('error', reject);
    req.end(JSON.stringify(input));
  });
  assert.equal(duplicate.status, 400);
  assert.equal(duplicate.body.error.code, 'invalid_client_ip_header');
});

test('default diagnostics ignore caller-controlled CF and XFF headers', async t => {
  const h = await serve(t);
  for (let index = 0; index < 5; index++) {
    assert.equal((await h.send(input, { headers: { 'CF-Connecting-IP': `192.0.2.${index}`, 'X-Forwarded-For': `198.51.100.${index}` } })).status, 200);
  }
  assert.equal((await h.send(input, { headers: { 'CF-Connecting-IP': '192.0.2.30' } })).status, 429);
});

test('input allows only the bounded business schema and public HTTPS URLs', () => {
  assert.deepEqual(validateDiagnosticsInput({ ...input, studioName: ' Sunday Nail Studio ', website: 'https://example.com/#intro' }), { ...input, website: 'https://example.com/' });
  for (const website of ['http://example.com', 'https://user:password@example.com', 'https://example.com:8443', 'https://localhost', 'https://127.0.0.1', 'https://2130706433', 'https://0x7f000001', 'https://[::1]', 'https://[::ffff:127.0.0.1]', 'https://169.254.169.254/latest/meta-data', 'https://metadata.google.internal', 'https://192.168.1.2', 'file:///etc/passwd', 'https://example.com\\@127.0.0.1']) {
    assert.throws(() => publicWebsiteUrl(website), /public|HTTPS|address/, website);
  }
  for (const bad of [null, [], { city: 'NYC' }, { ...input, token: 'never accepted' }, { ...input, studioName: 'x'.repeat(161) }, { ...input, address: 42 }, { ...input, phone: 'hello' }]) assert.throws(() => validateDiagnosticsInput(bad));
});

test('DNS rejects any private, reserved, mapped, or inconsistent answer', async () => {
  for (const answer of [
    [{ address: '10.0.0.1', family: 4 }],
    [{ address: '93.184.216.34', family: 4 }, { address: '169.254.169.254', family: 4 }],
    [{ address: '::ffff:192.168.1.1', family: 6 }],
    [{ address: '93.184.216.34', family: 6 }],
    [{ address: '2001:db8::1', family: 6 }], [],
  ]) await assert.rejects(resolvePublicTarget(new URL('https://example.com'), async () => answer), error => error.code === 'address_blocked');
  assert.deepEqual(await resolvePublicTarget(new URL('https://example.com'), publicDNS), { address: '93.184.216.34', family: 4 });
});

test('HTTPS request pins the vetted address and retains TLS host verification without client credentials', async () => {
  const fake = transport();
  let lookups = 0;
  const page = await fetchPublicHomepage('https://example.com/', { request: fake.request, lookup: async () => { lookups++; return publicDNS(); } });
  assert.equal(page.html, fixture);
  assert.equal(lookups, 1);
  assert.equal(fake.url.hostname, 'example.com');
  assert.deepEqual(fake.addresses, [{ address: '93.184.216.34', family: 4 }]);
  assert.equal(fake.options.rejectUnauthorized, true);
  assert.equal(fake.options.agent, false);
  assert.equal(fake.options.headers.Authorization, undefined);
  assert.equal(fake.options.headers.Cookie, undefined);
  assert.equal(fake.options.headers['Accept-Encoding'], 'identity');
});

test('blocked DNS never opens a socket', async () => {
  let calls = 0;
  await assert.rejects(fetchPublicHomepage('https://example.com', { lookup: async () => [{ address: '127.0.0.1', family: 4 }], request: () => { calls++; } }), error => error.code === 'address_blocked');
  assert.equal(calls, 0);
});

test('redirects are never followed, including redirects to metadata', async () => {
  const fake = transport({ status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } });
  await assert.rejects(fetchPublicHomepage('https://example.com', { lookup: publicDNS, request: fake.request }), error => error.code === 'redirect_not_followed');
  assert.equal(fake.calls, 1);
  assert.equal(fake.destroyed, true);
});

test('fetch rejects HTTP errors, non-HTML, compressed bodies, and oversized streams', async () => {
  for (const [options, code] of [
    [{ status: 401 }, 'website_access_restricted'],
    [{ status: 403 }, 'website_access_restricted'],
    [{ status: 500 }, 'website_http_error'],
    [{ headers: { 'content-type': 'application/json' } }, 'website_not_html'],
    [{ headers: { 'content-encoding': 'gzip' } }, 'website_encoding_unsupported'],
    [{ headers: { 'content-length': '1048577' } }, 'website_too_large'],
    [{ chunks: ['<html>', 'a'.repeat(1024 * 1024), '</html>'] }, 'website_too_large'],
    [{ html: 'not html' }, 'website_not_html'],
  ]) {
    const fake = transport(options);
    await assert.rejects(fetchPublicHomepage('https://example.com', { lookup: publicDNS, request: fake.request }), error => error.code === code);
  }
});

test('DNS and socket work have bounded timeouts', async () => {
  await assert.rejects(resolvePublicTarget(new URL('https://example.com'), () => new Promise(() => {}), 10), error => error.code === 'website_timeout');
  const fake = transport({ stall: true });
  await assert.rejects(fetchPublicHomepage('https://example.com', { lookup: publicDNS, request: fake.request, timeoutMs: 10 }), error => error.code === 'website_timeout');
  assert.equal(fake.destroyed, true);
});

test('complete static fixture yields observed evidence, all 15 checks, and explicit preliminary score', () => {
  const report = analyzeDiagnostics({ ...input, address: '12 Main Street' }, { html: fixture, url: 'https://example.com/' });
  assert.deepEqual(report.coverage, { checked: 15, total: 15 });
  assert.equal(report.score, 100);
  assert.equal(report.scoreLabel, 'preliminary');
  assert.equal(check(report, 'title').evidenceSource, 'website');
  assert.equal(check(report, 'address').evidenceSource, 'website');
  assert.equal(check(report, 'image_alt').status, 'pass'); // Empty alt is valid for decorative images.
  assert.equal(check(report, 'image_alt').evidenceParams.withAlt, 2);
  assert.ok(report.limitations.some(value => value.includes('not a Google ranking')));
});

test('owner-only report makes no network claim or overall score and identifies its provenance', () => {
  const report = analyzeDiagnostics({ ...input, phone: '9145550123', address: '12 Main Street', bookingUrl: 'https://booking.example.com/', instagramUrl: 'https://instagram.com/sunday', googleProfileUrl: 'https://www.google.com/maps/place/sunday' });
  assert.deepEqual(report.coverage, { checked: 6, total: 15 });
  assert.equal(report.score, null);
  assert.equal(check(report, 'https').status, 'unknown');
  assert.equal(check(report, 'business_name').evidenceSource, 'owner_input');
  assert.equal(check(report, 'booking').evidenceSource, 'owner_input');
  assert.equal(check(report, 'tap_to_call').status, 'unknown');
  assert.ok(report.categories.every(category => category.maxScore === category.score));
});

test('unknown checks do not reduce scores; missing static checks are observations, not ranking claims', () => {
  const report = analyzeDiagnostics(input, { html: fixture.replace(/<meta name="description"[^>]+>/, '').replace(/<img[^>]+>/g, ''), url: 'https://example.com/' });
  assert.equal(check(report, 'image_alt').status, 'unknown');
  assert.equal(check(report, 'address').status, 'unknown');
  assert.equal(check(report, 'description').status, 'attention');
  assert.deepEqual(report.coverage, { checked: 13, total: 15 });
  assert.equal(report.score, Math.round(12 / 13 * 100));
  assert.equal(report.categories[0].maxScore, 4);
});

test('failed fetches and JavaScript shells leave unobserved content unknown', () => {
  const failed = analyzeDiagnostics({ ...input, website: 'https://example.com/' }, null, 'website_http_error');
  assert.equal(failed.score, null);
  assert.equal(check(failed, 'https').status, 'unknown');
  assert.equal(check(failed, 'booking').status, 'unknown');
  const shell = analyzeDiagnostics(input, { html: '<html><head><title>Sunday</title><meta name="viewport" content="width=device-width"></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>', url: 'https://example.com/' });
  assert.equal(check(shell, 'title').status, 'pass');
  assert.equal(check(shell, 'heading').status, 'unknown');
  assert.equal(check(shell, 'phone').status, 'unknown');
  assert.equal(check(shell, 'booking').status, 'unknown');
  assert.equal(shell.score, null);
  assert.ok(shell.limitations.some(value => value.includes('require JavaScript')));
});

test('restricted automated access is explicit without suggesting that the website is offline', () => {
  for (const status of [401, 403]) {
    const report = analyzeDiagnostics({ ...input, website: 'https://example.com/' }, null, `website_access_restricted_${status}`);
    assert.equal(check(report, 'https').status, 'unknown');
    assert.equal(check(report, 'https').evidenceParams.status, status);
    assert.equal(check(report, 'https').evidenceSource, 'unavailable');
    assert.ok(report.limitations.some(value => value.includes(`HTTP ${status}`) && value.includes('does not mean the website is offline')));
    assert.equal(report.score, null);
  }
});

test('scripts, comments, lookalike social hosts, and nonlinks cannot satisfy checks', () => {
  const html = '<html><body><h1>Sunday Nail Studio</h1><p>Welcome to our independent studio.</p><!-- <a href="https://google.com/maps">Map</a> --><script>const x="White Plains $55";</script><a>Book now</a><a href="javascript:alert(1)">Book now</a><a href="https://instagram.com.evil.example">Instagram</a></body></html>';
  const report = analyzeDiagnostics(input, { html, url: 'https://example.com/' });
  for (const id of ['booking', 'social', 'google_profile', 'prices', 'city']) assert.equal(check(report, id).status, 'attention', id);
});

test('highly repetitive malformed HTML is bounded and not partially scored', () => {
  const report = analyzeDiagnostics({ ...input, website: 'https://example.com/' }, { html: '<html><body>' + '<a>'.repeat(21_000), url: 'https://example.com/' });
  assert.equal(report.score, null);
  assert.equal(check(report, 'https').status, 'unknown');
  assert.equal(check(report, 'booking').status, 'unknown');
});

test('anonymous POST returns a report without invoking a gateway or fetching when no website is provided', async t => {
  let calls = 0;
  const api = await serve(t, { fetchWebsite: async () => { calls++; throw new Error('unexpected'); } });
  const response = await api.send();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('access-control-allow-credentials'), null);
  const report = await response.json();
  assert.equal(report.studio.studioName, input.studioName);
  assert.equal(report.score, null);
  assert.equal(calls, 0);
});

test('API keeps fetch failures unknown and rejects DNS safety violations', async t => {
  const api = await serve(t, { fetchWebsite: async url => {
    const error = new Error('upstream secret should never appear');
    error.code = url.includes('blocked') ? 'address_blocked' : url.includes('restricted') ? 'website_access_restricted' : 'website_http_error';
    error.httpStatus = 401;
    error.statusCode = 400;
    throw error;
  } });
  const failed = await api.send({ ...input, website: 'https://example.com/' });
  assert.equal(failed.status, 200);
  const report = await failed.json();
  assert.equal(report.score, null);
  assert.equal(check(report, 'https').status, 'unknown');
  const blocked = await api.send({ ...input, website: 'https://blocked.example.com/' });
  assert.equal(blocked.status, 400);
  assert.equal((await blocked.json()).error.code, 'address_blocked');
  const restricted = await api.send({ ...input, website: 'https://restricted.example.com/' });
  assert.equal(restricted.status, 200);
  assert.equal(check(await restricted.json(), 'https').evidenceParams.status, 401);
});

test('production origin, Host and preflight use exact configured allowlists', async t => {
  const api = await serve(t, { env: { APP_ORIGIN: 'https://app.example.com', APP_ALLOWED_ORIGINS: 'https://preview.example.com' } });
  for (const origin of ['https://app.example.com.evil.test', 'http://127.0.0.1:5173', 'null', '']) {
    const response = await api.send(input, { headers: { origin } });
    assert.equal(response.status, 403);
  }
  assert.equal((await api.send(input, { headers: { origin: 'https://app.example.com' } })).status, 200);
  assert.equal((await api.send(input, { headers: { origin: 'https://preview.example.com' } })).status, 200);
  const options = await fetch(api.url, { method: 'OPTIONS', headers: { origin: 'https://app.example.com', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-headers'), 'Content-Type');
  const badOptions = await fetch(api.url, { method: 'OPTIONS', headers: { origin: 'https://app.example.com', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization' } });
  assert.equal(badOptions.status, 403);
  const badHostStatus = await new Promise((resolve, reject) => {
    const req = http.request(api.url, { method: 'POST', headers: { origin: 'https://app.example.com', host: 'untrusted.example', 'content-type': 'application/json' } }, res => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject); req.end(JSON.stringify(input));
  });
  assert.equal(badHostStatus, 403);
});

test('missing Origin and invalid origin configuration are rejected', async t => {
  const api = await serve(t);
  const missing = await fetch(api.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
  assert.equal(missing.status, 403);
  const broken = await serve(t, { env: { APP_ORIGIN: 'http://public.example.com' } });
  assert.equal((await broken.send()).status, 503);
});

test('IP rate limit cannot be bypassed by spoofing forwarding headers and expires', async t => {
  let timestamp = 100_000;
  const api = await serve(t, { now: () => timestamp });
  for (let i = 0; i < 5; i++) assert.equal((await api.send(input, { headers: { 'x-forwarded-for': `1.2.3.${i}` } })).status, 200);
  const limited = await api.send(input, { headers: { 'x-forwarded-for': '8.8.8.8' } });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '600');
  timestamp += 600_001;
  assert.equal((await api.send()).status, 200);
});

test('global concurrency cap rejects excess work and releases slots after completion', async t => {
  const releases = [];
  let timestamp = 100_000;
  const api = await serve(t, { now: () => timestamp, fetchWebsite: () => new Promise(resolve => releases.push(() => resolve({ html: fixture, url: 'https://example.com/' }))) });
  const pending = Array.from({ length: 4 }, () => api.send({ ...input, website: 'https://example.com/' }));
  for (let i = 0; i < 50 && releases.length < 4; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(releases.length, 4);
  assert.equal((await api.send({ ...input, website: 'https://example.com/' })).status, 503);
  releases.forEach(release => release());
  assert.ok((await Promise.all(pending)).every(response => response.status === 200));
  timestamp += 600_001;
  assert.equal((await api.send()).status, 200);
});

test('API rejects bad media, JSON, oversized bodies, extra fields and wrong methods', async t => {
  const api = await serve(t);
  assert.equal((await api.send(input, { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await api.send(input, { body: '{' })).status, 400);
  assert.equal((await api.send(input, { body: 'x'.repeat(8193) })).status, 413);
  assert.equal((await api.send({ ...input, tenantId: 'do-not-accept' })).status, 400);
  const get = await fetch(api.url, { headers: { origin: 'http://127.0.0.1:5173' } });
  assert.equal(get.status, 405);
  assert.equal((await fetch(api.url.replace('/api/diagnostics', '/api/other'))).status, 404);
});
