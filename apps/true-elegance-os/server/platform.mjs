import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createClientIpResolver } from './client-ip.mjs';

const deriveKey = promisify(scrypt);
const DAY = 86_400_000;
const SESSION_DURATION = 30 * DAY;
const VERIFY_DURATION = 3_600_000;
const PUBLIC_TOUCH_DURATION = DAY;
const BODY_LIMIT = 1_048_576;
const COOKIE = 'te_session';
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const opaque = () => randomBytes(32).toString('base64url');
const iso = (value) => value == null ? null : new Date(value).toISOString();

export class PlatformError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.statusCode = status; this.code = code; }
}

function fail(status, code, message) { throw new PlatformError(status, code, message); }
function json(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  });
  res.end(JSON.stringify(payload));
}

async function rawBody(req, limit = BODY_LIMIT) {
  if (Number(req.headers['content-length']) > limit) { req.resume(); fail(413, 'payload_too_large', 'Request body is too large.'); }
  const parts = [];
  let length = 0;
  for await (const part of req) {
    length += part.length;
    if (length > limit) { req.resume(); fail(413, 'payload_too_large', 'Request body is too large.'); }
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}

async function body(req, limit = BODY_LIMIT) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'unsupported_media_type', 'Use application/json.');
  const raw = await rawBody(req, limit);
  let value;
  try { value = JSON.parse(raw); } catch { fail(400, 'invalid_json', 'Request body must be valid JSON.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'invalid_request', 'Request body must be a JSON object.');
  return value;
}

function textField(value, label, maximum = 100) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maximum || /[\u0000-\u001f]/u.test(value)) {
    fail(400, 'invalid_input', `Enter a valid ${label}, using ${maximum} characters or fewer.`);
  }
  return value.trim();
}

function emailField(value) {
  const email = textField(value, 'email address', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) fail(400, 'invalid_email', 'Enter a valid email address.');
  return email;
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt, 64, SCRYPT);
  return `scrypt$${salt}$${key.toString('hex')}`;
}

async function checkPassword(password, stored) {
  const [, salt, expected] = (stored || `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`).split('$');
  const key = await deriveKey(password, salt, 64, SCRYPT);
  const target = Buffer.from(expected, 'hex');
  return key.length === target.length && timingSafeEqual(key, target) && Boolean(stored);
}

function sessionToken(req) {
  const value = (req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`));
  const token = value?.slice(COOKIE.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

/** Verify against the untouched UTF-8 payload. Multiple v1 values support secret rotation. */
export function verifyStripeSignature(raw, signature, secret, now = Date.now()) {
  if (!secret || typeof signature !== 'string') return false;
  const parts = signature.split(',').map((part) => part.trim().split('='));
  const timestamp = parts.find(([key]) => key === 't')?.[1];
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest();
  return parts.some(([key, value]) => key === 'v1' && /^[a-f\d]{64}$/i.test(value || '') && timingSafeEqual(Buffer.from(value, 'hex'), expected));
}

/**
 * Node 24 platform module. Owns persistence and auth; mounts into an existing HTTP server.
 * No listener, outbound email, Stripe customer, or payment is created at module startup.
 */
export function createPlatform(options = {}) {
  const env = options.env || process.env;
  const resolveClientIp = createClientIpResolver(env);
  const now = options.now || Date.now;
  const fetcher = options.fetch || globalThis.fetch;
  const production = env.NODE_ENV === 'production';
  const appUrl = new URL(options.appOrigin || env.APP_ORIGIN || 'http://127.0.0.1:5173');
  if (!['http:', 'https:'].includes(appUrl.protocol) || appUrl.username || appUrl.password || appUrl.pathname !== '/' || appUrl.search || appUrl.hash ||
      (production && appUrl.protocol !== 'https:')) throw new Error('APP_ORIGIN must be an origin; production requires HTTPS.');
  const appOrigin = appUrl.origin;
  const origins = new Set([appOrigin, ...(options.allowedOrigins || (env.APP_ALLOWED_ORIGINS || '').split(',').map((item) => item.trim()).filter(Boolean))]);
  const secureCookie = appUrl.protocol === 'https:';
  const dbPath = options.dbPath || env.PLATFORM_DB_PATH || resolve('server/data/platform.sqlite');
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') chmodSync(dbPath, 0o600);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL,
      trial_started_at INTEGER, trial_ends_at INTEGER, max_locations INTEGER NOT NULL DEFAULT 3,
      location_count INTEGER NOT NULL DEFAULT 1 CHECK(location_count BETWEEN 1 AND 3),
      stripe_customer_id TEXT UNIQUE, stripe_subscription_id TEXT, stripe_status TEXT,
      stripe_period_end INTEGER, stripe_event_created INTEGER NOT NULL DEFAULT -1,
      stripe_subscription_created INTEGER NOT NULL DEFAULT -1,
      checkout_url TEXT, checkout_expires_at INTEGER, checkout_key TEXT
    );
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL UNIQUE REFERENCES tenants(id),
      name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL, email_verified_at INTEGER, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS email_verifications (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS workspaces (
      tenant_id TEXT PRIMARY KEY REFERENCES tenants(id), state_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS stripe_events (
      id TEXT PRIMARY KEY, event_created INTEGER NOT NULL, type TEXT NOT NULL, processed_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS public_touches (
      token_hash TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id),
      campaign_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
      request_id TEXT, request_fingerprint TEXT,
      viewed INTEGER NOT NULL DEFAULT 0, tried_on INTEGER NOT NULL DEFAULT 0, clicked INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, hits INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS verification_user ON email_verifications(user_id);
    CREATE INDEX IF NOT EXISTS public_touch_expiry ON public_touches(expires_at);
  `);
  if (!db.prepare('PRAGMA table_info(tenants)').all().some((column) => column.name === 'checkout_key')) db.exec('ALTER TABLE tenants ADD COLUMN checkout_key TEXT');
  if (!db.prepare('PRAGMA table_info(tenants)').all().some((column) => column.name === 'location_count')) db.exec('ALTER TABLE tenants ADD COLUMN location_count INTEGER NOT NULL DEFAULT 1 CHECK(location_count BETWEEN 1 AND 3)');
  const outboxDir = options.outboxDir || env.EMAIL_OUTBOX_DIR || resolve(dbPath === ':memory:' ? 'server/data' : dirname(dbPath), 'private-outbox');
  const resendKey = env.RESEND_API_KEY || '';
  const emailFrom = env.EMAIL_FROM || '';
  const stripeKey = env.STRIPE_SECRET_KEY || '';
  const stripeSecret = env.STRIPE_WEBHOOK_SECRET || '';
  const billingConfigured = /^(sk|rk)_(test|live)_/.test(stripeKey) && stripeSecret.startsWith('whsec_');
  const locks = new Map();
  let closed = false;

  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }

  function rateLimit(key, maximum, windowMs = 15 * 60_000) {
    const time = now();
    const hashed = sha256(key);
    const item = db.prepare('SELECT * FROM rate_limits WHERE key = ?').get(hashed);
    if (!item || time - item.window_start >= windowMs) {
      db.prepare('INSERT INTO rate_limits(key,window_start,hits) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET window_start=excluded.window_start,hits=1').run(hashed, time);
      db.prepare('DELETE FROM rate_limits WHERE window_start < ?').run(time - DAY);
    } else {
      if (item.hits >= maximum) fail(429, 'rate_limited', 'Too many attempts. Please wait and try again.');
      db.prepare('UPDATE rate_limits SET hits=hits+1 WHERE key=?').run(hashed);
    }
  }

  function clientIp(req) {
    const ip = resolveClientIp(req);
    if (ip === null) {
      req.resume();
      fail(400, 'invalid_client_ip_header', 'The trusted client address header is invalid.');
    }
    return ip;
  }

  function assertSameOrigin(req) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
    if (!origins.has(req.headers.origin) || req.headers['sec-fetch-site'] === 'cross-site') {
      fail(403, 'origin_rejected', 'This request must come from the application.');
    }
  }

  function authFromUser(user) {
    if (!user) return null;
    const tenant = db.prepare('SELECT * FROM tenants WHERE id = ?').get(user.tenant_id);
    if (!tenant) return null;
    let status = 'pending_verify';
    let access = false;
    if (user.email_verified_at != null) {
      if (tenant.stripe_status === 'active' && tenant.stripe_period_end > now()) { status = 'active'; access = true; }
      else if (tenant.trial_ends_at != null && tenant.trial_ends_at > now() && !tenant.stripe_subscription_id) { status = 'trialing'; access = true; }
      else status = tenant.stripe_status === 'active' ? 'past_due' : (tenant.stripe_status || 'trial_expired');
    }
    return {
      user: { id: user.id, name: user.name, email: user.email, emailVerified: user.email_verified_at != null },
      tenant: { id: tenant.id, name: tenant.name, role: 'owner', maxLocations: tenant.max_locations, locationCount: tenant.location_count },
      subscription: {
        status, trialEndsAt: iso(tenant.trial_ends_at), access, price: 99, unitAmount: 99,
        quantity: tenant.location_count, monthlyTotal: 99 * tenant.location_count,
        currency: 'USD', interval: 'month', currentPeriodEndsAt: iso(tenant.stripe_period_end),
        canChangeLocations: user.email_verified_at != null && (!tenant.stripe_subscription_id || ['canceled', 'incomplete_expired'].includes(tenant.stripe_status)) && !(tenant.checkout_key && tenant.checkout_expires_at > now()),
      },
      billingConfigured,
    };
  }

  function getAuth(req) {
    const token = sessionToken(req);
    if (!token) return null;
    const user = db.prepare('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>?').get(sha256(token), now());
    return authFromUser(user);
  }

  function requireAuth(req) {
    const auth = getAuth(req);
    if (!auth) fail(401, 'authentication_required', 'Sign in to continue.');
    const expected = req.headers['x-workspace-id'];
    if (expected !== undefined && expected !== auth.tenant.id) fail(403, 'workspace_changed', 'The signed-in account changed in another window. Reload this workspace before continuing.');
    return auth;
  }

  function requireEntitlement(req) {
    assertSameOrigin(req);
    const auth = requireAuth(req);
    if (!auth.user.emailVerified) fail(403, 'email_verification_required', 'Verify your email to start your 7-day free trial.');
    if (!auth.subscription.access) fail(402, 'subscription_required', 'Your trial or paid access has ended. Subscribe for $99 USD per location per month to continue editing and using AI.');
    return auth;
  }

  function setSession(req, res, userId) {
    const old = sessionToken(req);
    if (old) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha256(old));
    db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now());
    const token = opaque();
    db.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)').run(sha256(token), userId, now(), now() + SESSION_DURATION);
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DURATION / 1000}${secureCookie ? '; Secure' : ''}`);
  }

  function emailConfigured() { return Boolean(options.emailSender || (resendKey && emailFrom)); }

  async function sendVerification(user) {
    if (production && !emailConfigured()) fail(503, 'email_not_configured', 'Email delivery is not configured. Registration is unavailable.');
    const token = opaque();
    const time = now();
    transaction(() => {
      db.prepare('DELETE FROM email_verifications WHERE user_id=?').run(user.id);
      db.prepare('INSERT INTO email_verifications(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)').run(sha256(token), user.id, time, time + VERIFY_DURATION);
    });
    const link = `${appOrigin}/#verify-email?token=${encodeURIComponent(token)}`;
    const message = {
      to: user.email,
      subject: 'Verify your email — True Elegance OS',
      text: `Verify your email to start your 7-day free trial of True Elegance OS.\n\n${link}\n\nThis single-use link expires in one hour. Your trial needs no card. After the trial, continuing requires a $99 USD per-location monthly subscription.\n\nIf you did not create this account, ignore this email.`,
    };
    try {
      if (options.emailSender) await options.emailSender(message);
      else if (resendKey && emailFrom) {
        const response = await fetcher('https://api.resend.com/emails', {
          method: 'POST', headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: emailFrom, to: [message.to], subject: message.subject, text: message.text }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) throw new Error('Email delivery rejected');
      } else {
        mkdirSync(outboxDir, { recursive: true, mode: 0o700 });
        chmodSync(outboxDir, 0o700);
        writeFileSync(resolve(outboxDir, `${time}-${randomUUID()}.json`), JSON.stringify({ ...message, createdAt: iso(time) }, null, 2), { mode: 0o600, flag: 'wx' });
        return { delivery: 'local_outbox', message: 'Development mode: the verification email was saved in the server’s private local outbox. No email was sent.' };
      }
      return { delivery: 'email', message: 'A verification email was submitted for delivery. The link expires in one hour.' };
    } catch {
      db.prepare('DELETE FROM email_verifications WHERE token_hash=?').run(sha256(token));
      fail(502, 'email_delivery_failed', 'Your account exists, but the verification email could not be sent. Sign in and request another verification email.');
    }
  }

  async function stripeRequest(path, fields, idempotencyKey) {
    if (!billingConfigured) fail(503, 'billing_not_configured', 'Billing is not connected. The server needs Stripe credentials and a verified webhook configuration.');
    const headers = { Authorization: `Bearer ${stripeKey}` };
    if (fields) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    if (env.STRIPE_API_VERSION) headers['Stripe-Version'] = env.STRIPE_API_VERSION;
    try {
      const response = await fetcher(`https://api.stripe.com/v1${path}`, {
        method: fields ? 'POST' : 'GET', headers, body: fields ? new URLSearchParams(fields).toString() : undefined,
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) fail(502, 'billing_unavailable', 'Stripe could not complete this request. Please try again later.');
      return await response.json();
    } catch (error) {
      if (error instanceof PlatformError) throw error;
      fail(502, 'billing_unavailable', 'Stripe could not be reached. Please try again later.');
    }
  }

  async function locked(key, fn) {
    const previous = locks.get(key) || Promise.resolve();
    let release;
    const current = new Promise((resolveLock) => { release = resolveLock; });
    locks.set(key, current);
    await previous;
    try { return await fn(); }
    finally { release(); if (locks.get(key) === current) locks.delete(key); }
  }

  function validateStripeUrl(value, host) {
    try { const url = new URL(value); if (url.protocol === 'https:' && url.hostname === host && !url.username && !url.password) return url.href; } catch { /* Reject unexpected upstream URLs. */ }
    fail(502, 'billing_unavailable', 'Stripe returned an invalid checkout address.');
  }

  function markEvent(event) {
    db.prepare('INSERT OR IGNORE INTO stripe_events(id,event_created,type,processed_at) VALUES(?,?,?,?)').run(event.id, event.created, event.type, now());
  }

  async function stripeWebhook(req, res) {
    if (!billingConfigured) fail(503, 'billing_not_configured', 'Stripe webhooks are not configured.');
    const raw = await rawBody(req);
    if (!verifyStripeSignature(raw, req.headers['stripe-signature'], stripeSecret, now())) fail(400, 'invalid_signature', 'Invalid Stripe webhook signature.');
    let event;
    try { event = JSON.parse(raw); } catch { fail(400, 'invalid_json', 'Invalid webhook body.'); }
    if (!event || typeof event.id !== 'string' || event.id.length > 255 || typeof event.type !== 'string' || !Number.isSafeInteger(event.created) || !event.data?.object) fail(400, 'invalid_event', 'Invalid Stripe event.');
    const live = stripeKey.includes('_live_');
    if (event.livemode !== live) fail(400, 'mode_mismatch', 'Stripe event mode does not match this environment.');
    if (db.prepare('SELECT id FROM stripe_events WHERE id=?').get(event.id)) return json(res, 200, { received: true, duplicate: true });
    if (!['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'].includes(event.type)) {
      markEvent(event); return json(res, 200, { received: true, ignored: true });
    }
    const supplied = event.data.object;
    const customer = typeof supplied.customer === 'string' ? supplied.customer : supplied.customer?.id;
    const tenant = typeof customer === 'string' ? db.prepare('SELECT * FROM tenants WHERE stripe_customer_id=?').get(customer) : null;
    // Metadata/client_reference_id never grants a relationship to a tenant.
    if (!tenant) { markEvent(event); return json(res, 200, { received: true, ignored: true }); }
    return locked(`billing:${tenant.id}`, async () => {
      if (db.prepare('SELECT id FROM stripe_events WHERE id=?').get(event.id)) return json(res, 200, { received: true, duplicate: true });
      const current = db.prepare('SELECT * FROM tenants WHERE id=?').get(tenant.id);
      if (event.created < current.stripe_event_created) { markEvent(event); return json(res, 200, { received: true, stale: true }); }
      if (!/^sub_[A-Za-z0-9]+$/.test(supplied.id || '')) fail(400, 'invalid_event', 'Invalid subscription identifier.');
      // Fetch current Stripe state for equal-second/out-of-order deliveries. Deleted events are terminal snapshots.
      const subscription = event.type === 'customer.subscription.deleted' ? { ...supplied, status: 'canceled' } : await stripeRequest(`/subscriptions/${encodeURIComponent(supplied.id)}`);
      const actualCustomer = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer?.id;
      if (actualCustomer !== customer || subscription.id !== supplied.id || subscription.livemode !== live) fail(400, 'invalid_event', 'Subscription does not match its mapped customer.');
      const created = subscription.created || 0;
      if (current.stripe_subscription_id && current.stripe_subscription_id !== subscription.id && created <= current.stripe_subscription_created) {
        markEvent(event); return json(res, 200, { received: true, stale: true });
      }
      const items = subscription.items?.data || [];
      const item = items[0];
      const price = item?.price;
      const validPlan = items.length === 1 && Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 3 && item.quantity === current.location_count && price?.unit_amount === 9900 && price.currency === 'usd' && price.recurring?.interval === 'month' && (price.recurring.interval_count || 1) === 1;
      const periods = items.map((entry) => entry.current_period_end).filter(Number.isFinite);
      const periodEnd = Number.isFinite(subscription.current_period_end) ? subscription.current_period_end : (periods.length ? Math.min(...periods) : 0);
      const status = validPlan && subscription.collection_method === 'charge_automatically' && !subscription.pause_collection ? subscription.status : 'unpaid';
      const allowedStatuses = new Set(['active', 'past_due', 'unpaid', 'canceled', 'incomplete', 'incomplete_expired', 'paused', 'trialing']);
      if (!allowedStatuses.has(status)) fail(400, 'invalid_event', 'Unknown Stripe subscription status.');
      transaction(() => {
        db.prepare(`UPDATE tenants SET stripe_subscription_id=?,stripe_subscription_created=?,stripe_status=?,stripe_period_end=?,stripe_event_created=?,checkout_url=NULL,checkout_expires_at=NULL,checkout_key=NULL WHERE id=?`)
          .run(subscription.id, created, status, periodEnd * 1000, event.created, tenant.id);
        markEvent(event);
      });
      json(res, 200, { received: true });
    });
  }

  function publicCampaign(tenantId, campaignId, requireAccess = false) {
    const workspace = db.prepare('SELECT * FROM workspaces WHERE tenant_id=?').get(tenantId);
    const owner = db.prepare('SELECT * FROM users WHERE tenant_id=?').get(tenantId);
    if (!workspace || !owner) fail(404, 'campaign_not_found', 'This campaign is unavailable.');
    const state = JSON.parse(workspace.state_json);
    const campaign = Array.isArray(state.campaigns) ? state.campaigns.find((item) => item?.id === campaignId && item.status === 'live') : null;
    if (!campaign || !Array.isArray(campaign.designIds) || !Array.isArray(state.designs) || !Array.isArray(state.bookings)) fail(404, 'campaign_not_found', 'This campaign is unavailable.');
    const designs = state.designs.filter((design) => design && design.approved === true && typeof design.id === 'string' && campaign.designIds.includes(design.id) && Number.isFinite(design.price) && design.price >= 0 && Number.isFinite(design.duration) && design.duration > 0);
    if (!designs.length) fail(404, 'campaign_not_found', 'This campaign is unavailable.');
    const auth = authFromUser(owner);
    const acceptingRequests = Boolean(auth?.user.emailVerified && auth.subscription.access);
    if (requireAccess && !acceptingRequests) fail(403, 'campaign_not_accepting_requests', 'This studio is not accepting online requests right now. Please contact the studio directly.');
    return { workspace, state, campaign, designs, acceptingRequests };
  }

  function sanitizedPublicState(current) {
    const { state, campaign, designs } = current;
    const safeText = (value, limit = 2000) => typeof value === 'string' ? value.slice(0, limit) : '';
    let bookingUrl = '';
    try {
      const url = new URL(state.studio?.bookingUrl);
      if (url.protocol === 'https:' && !url.username && !url.password) bookingUrl = url.href;
    } catch { /* A missing or unsafe booking link is not published. */ }
    // Construct every object explicitly: arbitrary owner-only properties must never cross this boundary.
    return {
      version: 1,
      studio: {
        name: safeText(state.studio?.name, 120), city: safeText(state.studio?.city, 160),
        address: safeText(state.studio?.address, 300), phone: safeText(state.studio?.phone, 40), bookingUrl,
      },
      theme: ['studio', 'rose', 'sage'].includes(state.theme) ? state.theme : 'studio',
      designs: designs.map((design) => ({
        id: design.id, name: safeText(design.name, 120), description: safeText(design.description),
        price: design.price, duration: design.duration, category: safeText(design.category, 120),
        palette: Array.isArray(design.palette) ? design.palette.filter((color) => typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color)).slice(0, 12) : [],
        image: Number.isInteger(design.image) && design.image >= 0 && design.image <= 3 ? design.image : 0,
        approved: true,
      })),
      campaigns: [{
        id: campaign.id, name: safeText(campaign.name, 160), goal: '',
        designIds: designs.map((design) => design.id),
        channel: ['Instagram', 'Facebook', 'Google Business'].includes(campaign.channel) ? campaign.channel : 'Instagram',
        caption: safeText(campaign.caption, 4000), status: 'live', createdAt: safeText(campaign.createdAt, 40),
        views: 0, tryOns: 0, bookingClicks: 0,
      }],
      bookings: [],
    };
  }

  function findPublicTouch(token, tenantId, campaignId) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail(400, 'invalid_touch', 'Reopen this campaign before submitting your request.');
    const touch = db.prepare('SELECT * FROM public_touches WHERE token_hash=? AND tenant_id=? AND campaign_id=? AND expires_at>?').get(sha256(token), tenantId, campaignId, now());
    if (!touch || touch.created_at > now()) fail(400, 'invalid_touch', 'This campaign visit is invalid or expired. Reopen the campaign and try again.');
    return touch;
  }

  function savePublicState(tenantId, state, revision) {
    const serialized = JSON.stringify(state);
    if (Buffer.byteLength(serialized) > BODY_LIMIT) fail(507, 'workspace_full', 'This studio cannot accept more online requests right now. Please contact the studio directly.');
    db.prepare('UPDATE workspaces SET state_json=?,updated_at=?,revision=? WHERE tenant_id=?').run(serialized, now(), revision + 1, tenantId);
  }

  async function handlePublic(req, res, url) {
    const match = /^\/api\/public\/([^/]+)\/campaigns\/([^/]+)(?:\/(events|requests))?$/.exec(url.pathname);
    if (!match || url.search) fail(404, 'campaign_not_found', 'This campaign is unavailable.');
    let tenantId; let campaignId;
    try { tenantId = decodeURIComponent(match[1]); campaignId = decodeURIComponent(match[2]); }
    catch { fail(400, 'invalid_request', 'Invalid campaign link.'); }
    if (!/^[a-f0-9-]{36}$/i.test(tenantId) || campaignId.length > 160 || /[\/\u0000-\u001f]/u.test(campaignId)) fail(404, 'campaign_not_found', 'This campaign is unavailable.');
    const action = match[3];
    const ip = clientIp(req);
    rateLimit(`public-ip:${ip}`, 300);
    if (!action && req.method === 'GET') {
      const current = publicCampaign(tenantId, campaignId);
      const token = opaque(); const time = now();
      db.prepare('DELETE FROM public_touches WHERE expires_at<=?').run(time);
      db.prepare('INSERT INTO public_touches(token_hash,tenant_id,campaign_id,created_at,expires_at) VALUES(?,?,?,?,?)').run(sha256(token), tenantId, campaignId, time, time + PUBLIC_TOUCH_DURATION);
      json(res, 200, { state: sanitizedPublicState(current), acceptingRequests: current.acceptingRequests, touchToken: token, touchExpiresAt: iso(time + PUBLIC_TOUCH_DURATION) }); return;
    }
    if (action === 'events' && req.method === 'POST') {
      rateLimit(`public-events:${ip}:${tenantId}`, 90, 60_000);
      const data = await body(req, 4096);
      if (Object.keys(data).some((key) => !['event', 'touchToken'].includes(key))) fail(400, 'invalid_public_request', 'Send only the campaign event and optional visit token.');
      const fields = { view: ['views', 'viewed'], try_on: ['tryOns', 'tried_on'], booking_click: ['bookingClicks', 'clicked'] };
      if (typeof data.event !== 'string' || !Object.hasOwn(fields, data.event)) fail(400, 'invalid_event', 'Choose a supported campaign event.');
      const [counter, flag] = fields[data.event];
      const result = transaction(() => {
        const current = publicCampaign(tenantId, campaignId, true);
        const touch = data.touchToken === undefined ? null : findPublicTouch(data.touchToken, tenantId, campaignId);
        if (touch?.[flag]) return { ok: true, duplicate: true };
        const value = Number.isSafeInteger(current.campaign[counter]) && current.campaign[counter] >= 0 ? current.campaign[counter] : 0;
        const updated = { ...current.state, campaigns: current.state.campaigns.map((campaign) => campaign.id === campaignId ? { ...campaign, [counter]: value + 1 } : campaign) };
        savePublicState(tenantId, updated, current.workspace.revision);
        if (touch) db.prepare(`UPDATE public_touches SET ${flag}=1 WHERE token_hash=?`).run(touch.token_hash);
        return { ok: true };
      });
      json(res, 200, result); return;
    }
    if (action === 'requests' && req.method === 'POST') {
      rateLimit(`public-requests:${ip}:${tenantId}`, 20, 60 * 60_000);
      const data = await body(req, 16_384);
      const allowed = new Set(['designId', 'name', 'email', 'newClient', 'appointmentAt', 'consent', 'touchToken']);
      if (Object.keys(data).some((key) => !allowed.has(key))) fail(400, 'invalid_public_request', 'Send only the requested look, contact details, time, preferences, and visit token.');
      const designId = textField(data.designId, 'look', 160);
      const name = textField(data.name, 'name');
      const email = emailField(data.email);
      if (data.newClient !== null && typeof data.newClient !== 'boolean') fail(400, 'invalid_input', 'Choose your client history or leave it unknown.');
      if (typeof data.consent !== 'boolean') fail(400, 'invalid_input', 'Choose your marketing email preference.');
      const appointment = typeof data.appointmentAt === 'string' ? Date.parse(data.appointmentAt) : NaN;
      if (!Number.isFinite(appointment)) fail(400, 'invalid_appointment', 'Choose a valid preferred appointment time.');
      const normalized = { designId, name, email, newClient: data.newClient, appointmentAt: iso(appointment), consent: data.consent };
      const fingerprint = sha256(JSON.stringify(normalized));
      const result = transaction(() => {
        const touch = findPublicTouch(data.touchToken, tenantId, campaignId);
        if (touch.request_id) {
          if (touch.request_fingerprint !== fingerprint) fail(409, 'request_already_submitted', 'This visit already has an appointment request. Reopen the campaign to submit a different request.');
          return { id: touch.request_id, status: 'requested', duplicate: true };
        }
        const current = publicCampaign(tenantId, campaignId, true);
        if (!current.designs.some((design) => design.id === designId)) fail(400, 'invalid_design', 'Choose an approved look from this campaign.');
        if (appointment <= now()) fail(400, 'invalid_appointment', 'Choose a future preferred appointment time.');
        const id = `public-${randomUUID()}`;
        const booking = {
          id, campaignId, ...normalized,
          status: 'requested', amount: 0, createdAt: iso(now()), touchAt: iso(touch.created_at),
          source: ['Instagram', 'Facebook', 'Google Business'].includes(current.campaign.channel) ? current.campaign.channel : 'Instagram',
          verification: 'customer',
        };
        savePublicState(tenantId, { ...current.state, bookings: [booking, ...current.state.bookings] }, current.workspace.revision);
        db.prepare('UPDATE public_touches SET request_id=?,request_fingerprint=? WHERE token_hash=?').run(id, fingerprint, touch.token_hash);
        return { id, status: 'requested', duplicate: false };
      });
      json(res, result.duplicate ? 200 : 201, { id: result.id, status: result.status }); return;
    }
    fail(404, 'campaign_not_found', 'This campaign is unavailable.');
  }

  async function handle(req, res) {
    const url = new URL(req.url || '/', appOrigin);
    const path = url.pathname;
    if (!path.startsWith('/api/auth/') && !path.startsWith('/api/billing/') && !path.startsWith('/api/public/') && path !== '/api/workspace') return false;
    try {
      if (closed) fail(503, 'unavailable', 'The account service is shutting down.');
      if (path === '/api/billing/webhook' && req.method === 'POST') { await stripeWebhook(req, res); return true; }
      assertSameOrigin(req);
      if (path.startsWith('/api/public/')) { await handlePublic(req, res, url); return true; }
      const ip = clientIp(req);
      if (path.startsWith('/api/auth/')) rateLimit(`auth-ip:${ip}`, 90);
      if (path === '/api/auth/me' && req.method === 'GET') { json(res, 200, requireAuth(req)); return true; }
      if (path === '/api/auth/register' && req.method === 'POST') {
        rateLimit(`register:${ip}`, 10);
        if (production && !emailConfigured()) fail(503, 'email_not_configured', 'Registration is unavailable until email delivery is configured.');
        const data = await body(req, 16_384);
        const name = textField(data.name, 'name');
        const studioName = textField(data.studioName, 'studio name');
        const email = emailField(data.email);
        const locationCount = data.locationCount ?? 1;
        if (!Number.isInteger(locationCount) || locationCount < 1 || locationCount > 3) fail(400, 'invalid_location_count', 'Choose between 1 and 3 locations.');
        if (typeof data.password !== 'string' || data.password.length < 10 || data.password.length > 256) fail(400, 'invalid_password', 'Use a password between 10 and 256 characters.');
        if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) fail(409, 'email_registered', 'This email already has an account. Sign in instead.');
        const passwordHash = await hashPassword(data.password);
        const userId = randomUUID(); const tenantId = randomUUID();
        try {
          transaction(() => {
            db.prepare('INSERT INTO tenants(id,name,created_at,location_count) VALUES(?,?,?,?)').run(tenantId, studioName, now(), locationCount);
            db.prepare('INSERT INTO users(id,tenant_id,name,email,password_hash,created_at) VALUES(?,?,?,?,?,?)').run(userId, tenantId, name, email, passwordHash, now());
          });
        } catch (error) {
          if (String(error.message).includes('UNIQUE constraint')) fail(409, 'email_registered', 'This email already has an account. Sign in instead.');
          throw error;
        }
        setSession(req, res, userId);
        const user = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
        const verification = await sendVerification(user);
        json(res, 201, { ...authFromUser(user), verification }); return true;
      }
      if (path === '/api/auth/login' && req.method === 'POST') {
        const data = await body(req, 16_384);
        const email = emailField(data.email);
        rateLimit(`login-email:${email}`, 12);
        if (typeof data.password !== 'string' || data.password.length > 256) fail(401, 'invalid_credentials', 'Email or password is incorrect.');
        const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
        if (!await checkPassword(data.password, user?.password_hash)) fail(401, 'invalid_credentials', 'Email or password is incorrect.');
        setSession(req, res, user.id); json(res, 200, authFromUser(user)); return true;
      }
      if (path === '/api/auth/logout' && req.method === 'POST') {
        const token = sessionToken(req);
        if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha256(token));
        res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureCookie ? '; Secure' : ''}`);
        json(res, 200, { ok: true }); return true;
      }
      if (path === '/api/auth/verify-email' && req.method === 'POST') {
        rateLimit(`verify:${ip}`, 30);
        const data = await body(req, 4096);
        if (typeof data.token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.token)) fail(400, 'invalid_verification', 'This verification link is invalid or expired. Request another email.');
        const time = now();
        const verifiedUser = transaction(() => {
          const record = db.prepare('SELECT * FROM email_verifications WHERE token_hash=? AND used_at IS NULL AND expires_at>?').get(sha256(data.token), time);
          if (!record) fail(400, 'invalid_verification', 'This verification link is invalid or expired. Request another email.');
          const user = db.prepare('SELECT * FROM users WHERE id=?').get(record.user_id);
          db.prepare('UPDATE email_verifications SET used_at=? WHERE token_hash=?').run(time, sha256(data.token));
          db.prepare('UPDATE users SET email_verified_at=COALESCE(email_verified_at,?) WHERE id=?').run(time, user.id);
          db.prepare('UPDATE tenants SET trial_started_at=COALESCE(trial_started_at,?),trial_ends_at=COALESCE(trial_ends_at,?) WHERE id=?').run(time, time + 7 * DAY, user.tenant_id);
          return db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
        });
        setSession(req, res, verifiedUser.id); json(res, 200, authFromUser(verifiedUser)); return true;
      }
      if (path === '/api/auth/resend-verification' && req.method === 'POST') {
        const auth = requireAuth(req);
        rateLimit(`resend:${auth.user.id}`, 3, 60 * 60_000);
        if (auth.user.emailVerified) { json(res, 200, { verification: { delivery: 'already_verified', message: 'Your email is already verified.' } }); return true; }
        const user = db.prepare('SELECT * FROM users WHERE id=?').get(auth.user.id);
        const verification = await sendVerification(user);
        json(res, 200, { verification }); return true;
      }
      if (path === '/api/workspace' && req.method === 'GET') {
        const auth = requireAuth(req);
        if (url.search) fail(400, 'tenant_scope_forbidden', 'Workspace scope comes from your session, not request parameters.');
        const workspace = db.prepare('SELECT * FROM workspaces WHERE tenant_id=?').get(auth.tenant.id);
        json(res, 200, { tenantId: auth.tenant.id, state: workspace ? JSON.parse(workspace.state_json) : null, updatedAt: iso(workspace?.updated_at), revision: workspace?.revision || 0 }); return true;
      }
      if (path === '/api/workspace' && req.method === 'PUT') {
        const auth = requireEntitlement(req);
        if (!req.headers['x-workspace-id']) fail(403, 'workspace_required', 'Send the current workspace identifier before saving.');
        rateLimit(`workspace:${auth.tenant.id}`, 120, 60_000);
        const data = await body(req);
        if (url.search || Object.keys(data).some((key) => !['state', 'revision'].includes(key))) fail(400, 'tenant_scope_forbidden', 'Workspace scope comes from your session. Send only state and an optional revision.');
        if (!data.state || typeof data.state !== 'object' || Array.isArray(data.state) || data.state.version !== 1) fail(400, 'invalid_workspace', 'Workspace state must be a version 1 object.');
        if ('tenantId' in data.state || 'userId' in data.state || 'subscription' in data.state) fail(400, 'tenant_scope_forbidden', 'Account and subscription fields cannot be stored as workspace authority.');
        const serialized = JSON.stringify(data.state);
        const updated = transaction(() => {
          // Re-read within the write transaction; another request may have changed the billed quantity while this body streamed.
          const tenant = db.prepare('SELECT location_count FROM tenants WHERE id=?').get(auth.tenant.id);
          if (data.state.locations && (!Array.isArray(data.state.locations) || data.state.locations.length > tenant.location_count)) fail(400, 'location_limit', `Your account covers ${tenant.location_count} location(s). Update your location count before adding more.`);
          const current = db.prepare('SELECT revision FROM workspaces WHERE tenant_id=?').get(auth.tenant.id);
          if (data.revision !== undefined && data.revision !== (current?.revision || 0)) fail(409, 'workspace_conflict', 'This workspace changed in another window. Reload before saving.');
          const revision = (current?.revision || 0) + 1;
          db.prepare('INSERT INTO workspaces(tenant_id,state_json,updated_at,revision) VALUES(?,?,?,?) ON CONFLICT(tenant_id) DO UPDATE SET state_json=excluded.state_json,updated_at=excluded.updated_at,revision=excluded.revision').run(auth.tenant.id, serialized, now(), revision);
          return { ok: true, updatedAt: iso(now()), revision };
        });
        json(res, 200, updated); return true;
      }
      if (path === '/api/billing/locations' && req.method === 'POST') {
        const auth = requireAuth(req);
        if (!auth.user.emailVerified) fail(403, 'email_verification_required', 'Verify your email first.');
        rateLimit(`locations:${auth.tenant.id}`, 10, 60_000);
        const data = await body(req, 4096);
        if (Object.keys(data).some((key) => key !== 'locationCount')) fail(400, 'invalid_input', 'Send only the location count.');
        if (!Number.isInteger(data.locationCount) || data.locationCount < 1 || data.locationCount > 3) fail(400, 'invalid_location_count', 'Choose between 1 and 3 locations.');
        await locked(`billing:${auth.tenant.id}`, async () => {
          const user = db.prepare('SELECT * FROM users WHERE id=?').get(auth.user.id);
          const current = authFromUser(user);
          if (data.locationCount !== current.tenant.locationCount) {
            if (!current.subscription.canChangeLocations) fail(409, 'location_change_requires_billing', 'An active subscription or open checkout fixes your location count. Manage billing or finish the current checkout first.');
            const workspace = db.prepare('SELECT state_json FROM workspaces WHERE tenant_id=?').get(auth.tenant.id);
            if (workspace && (JSON.parse(workspace.state_json).locations?.length || 0) > data.locationCount) fail(409, 'locations_in_use', 'Remove unused workspace locations before reducing your billed location count.');
            db.prepare('UPDATE tenants SET location_count=? WHERE id=?').run(data.locationCount, auth.tenant.id);
          }
          json(res, 200, authFromUser(user));
        }); return true;
      }
      if (path === '/api/billing/checkout' && req.method === 'POST') {
        const auth = requireAuth(req);
        if (!auth.user.emailVerified) fail(403, 'email_verification_required', 'Verify your email first.');
        if (!billingConfigured) fail(503, 'billing_not_configured', 'Billing is not connected. No payment has been started.');
        if (auth.subscription.status === 'trialing') fail(409, 'trial_still_active', 'Your free trial is still active. Subscribe after it ends; no payment is collected during the trial.');
        if (auth.subscription.status === 'active') fail(409, 'already_subscribed', 'Your subscription is already active. Use the billing portal to manage it.');
        rateLimit(`checkout:${auth.tenant.id}`, 6, 60_000);
        await body(req, 4096); // Client amounts, price IDs, and tenant IDs are never used.
        await locked(`billing:${auth.tenant.id}`, async () => {
          let tenant = db.prepare('SELECT * FROM tenants WHERE id=?').get(auth.tenant.id);
          if (tenant.stripe_subscription_id && !['canceled', 'incomplete_expired'].includes(tenant.stripe_status)) fail(409, 'manage_existing_subscription', 'An existing subscription needs attention. Open the billing portal to avoid creating a second subscription.');
          if (tenant.checkout_url && tenant.checkout_expires_at > now()) { json(res, 200, { url: tenant.checkout_url }); return; }
          if (!tenant.stripe_customer_id) {
            const customer = await stripeRequest('/customers', { name: auth.user.name, email: auth.user.email, 'metadata[application]': 'true-elegance-os' }, `te-customer-${tenant.id}`);
            if (!/^cus_[A-Za-z0-9]+$/.test(customer.id || '')) fail(502, 'billing_unavailable', 'Stripe did not return a customer.');
            db.prepare('UPDATE tenants SET stripe_customer_id=? WHERE id=?').run(customer.id, tenant.id);
            tenant = db.prepare('SELECT * FROM tenants WHERE id=?').get(tenant.id);
          }
          if (!tenant.checkout_key || !(tenant.checkout_expires_at > now())) {
            const expiresAt = (Math.floor(now() / 1000) + 23 * 3600) * 1000;
            db.prepare('UPDATE tenants SET checkout_key=?,checkout_expires_at=? WHERE id=?').run(randomUUID(), expiresAt, tenant.id);
            tenant = db.prepare('SELECT * FROM tenants WHERE id=?').get(tenant.id);
          }
          const expires = Math.floor(tenant.checkout_expires_at / 1000);
          const checkout = await stripeRequest('/checkout/sessions', {
            customer: tenant.stripe_customer_id, mode: 'subscription',
            'line_items[0][price_data][currency]': 'usd', 'line_items[0][price_data][unit_amount]': '9900',
            'line_items[0][price_data][recurring][interval]': 'month',
            'line_items[0][price_data][product_data][name]': 'True Elegance OS — per location',
            'line_items[0][quantity]': String(tenant.location_count),
            success_url: `${appOrigin}/#billing?checkout=complete`, cancel_url: `${appOrigin}/#billing?checkout=canceled`,
            expires_at: String(expires),
          }, `te-checkout-${tenant.id}-${tenant.checkout_key}`);
          const checkoutUrl = validateStripeUrl(checkout.url, 'checkout.stripe.com');
          db.prepare('UPDATE tenants SET checkout_url=?,checkout_expires_at=? WHERE id=?').run(checkoutUrl, (checkout.expires_at || expires) * 1000, tenant.id);
          json(res, 200, { url: checkoutUrl });
        }); return true;
      }
      if (path === '/api/billing/portal' && req.method === 'POST') {
        const auth = requireAuth(req);
        if (!auth.user.emailVerified) fail(403, 'email_verification_required', 'Verify your email first.');
        if (!billingConfigured) fail(503, 'billing_not_configured', 'Billing is not connected.');
        rateLimit(`portal:${auth.tenant.id}`, 10, 60_000);
        await body(req, 4096);
        const tenant = db.prepare('SELECT * FROM tenants WHERE id=?').get(auth.tenant.id);
        if (!tenant.stripe_customer_id) fail(409, 'no_billing_account', 'No Stripe billing account exists yet.');
        const portal = await stripeRequest('/billing_portal/sessions', { customer: tenant.stripe_customer_id, return_url: `${appOrigin}/#billing` });
        json(res, 200, { url: validateStripeUrl(portal.url, 'billing.stripe.com') }); return true;
      }
      fail(404, 'not_found', 'Account endpoint not found.');
    } catch (error) {
      if (!res.headersSent) {
        const known = error instanceof PlatformError;
        if (known && error.status === 429) res.setHeader('Retry-After', '60');
        json(res, known ? error.status : 500, { error: { code: known ? error.code : 'internal_error', message: known ? error.message : 'The account service could not complete this request.' } });
      } else if (!res.writableEnded) res.end();
    }
    return true;
  }

  return {
    handle, getAuth, requireEntitlement, assertSameOrigin,
    isReady() {
      if (closed) return false;
      try { return db.prepare('SELECT 1 AS ready FROM sqlite_schema LIMIT 1').get()?.ready === 1; }
      catch { return false; }
    },
    close() { closed = true; db.close(); },
  };
}
