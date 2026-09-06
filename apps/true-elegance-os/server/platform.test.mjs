import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createHash, createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createPlatform, verifyStripeSignature } from './platform.mjs';
import { initialState } from '../src/model.ts';

const DAY = 86_400_000;
const START = Date.parse('2026-09-05T16:00:00Z');
const ORIGIN = 'http://127.0.0.1:5173';
const SECRET = 'whsec_test_fixture_only';
const hash = (value) => createHash('sha256').update(value).digest('hex');

async function fixture(t, options = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'true-elegance-platform-'));
  const dbPath = join(folder, 'test.sqlite');
  const messages = [];
  const calls = [];
  const subscriptions = new Map();
  let time = START;
  let customerCounter = 0;
  let checkoutFailure = false;
  const fetcher = async (url, request = {}) => {
    const fields = new URLSearchParams(request.body);
    calls.push({ url, request, fields });
    if (url.endsWith('/customers')) return Response.json({ id: `cus_fixture${++customerCounter}` });
    if (url.endsWith('/checkout/sessions')) {
      if (checkoutFailure) { checkoutFailure = false; throw new Error('Simulated ambiguous network failure'); }
      return Response.json({ id: 'cs_test_fixture', url: 'https://checkout.stripe.com/c/pay/cs_test_fixture', expires_at: Number(fields.get('expires_at')) });
    }
    if (url.endsWith('/billing_portal/sessions')) return Response.json({ url: 'https://billing.stripe.com/p/session/test_fixture' });
    const subscription = subscriptions.get(url.split('/').at(-1));
    if (subscription) return Response.json(subscription);
    return Response.json({ error: 'Unexpected stub request' }, { status: 404 });
  };
  const env = { NODE_ENV: 'test', APP_ORIGIN: ORIGIN, ...(options.billing ? { STRIPE_SECRET_KEY: 'sk_test_fixture_only', STRIPE_WEBHOOK_SECRET: SECRET } : {}), ...options.env };
  const platform = createPlatform({
    dbPath, env, now: () => time, fetch: fetcher, outboxDir: join(folder, 'private-outbox'),
    emailSender: Object.hasOwn(options, 'emailSender') ? options.emailSender : async (message) => { messages.push(message); },
  });
  const server = http.createServer(async (req, res) => {
    if (!await platform.handle(req, res)) { res.writeHead(404); res.end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    platform.close(); rmSync(folder, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const cookieTenants = new Map();
  async function request(path, { method = 'GET', data, cookie, headers = {}, raw, workspaceHeader = true } = {}) {
    const response = await fetch(`${base}${path}`, {
      method, headers: { Origin: env.APP_ORIGIN, ...(cookie ? { Cookie: cookie } : {}), ...(workspaceHeader && cookieTenants.has(cookie) ? { 'X-Workspace-ID': cookieTenants.get(cookie) } : {}), ...(data !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: raw === undefined ? (data === undefined ? undefined : JSON.stringify(data)) : raw,
    });
    const json = await response.json();
    const nextCookie = response.headers.get('set-cookie')?.split(';')[0];
    if (nextCookie && json.tenant?.id) cookieTenants.set(nextCookie, json.tenant.id);
    return { status: response.status, json, headers: response.headers, cookie: nextCookie };
  }
  async function register(email = 'owner@example.com', locationCount = 1) {
    return request('/api/auth/register', { method: 'POST', data: { name: 'Test Owner', studioName: 'Test Studio', email, password: 'correct horse battery', locationCount } });
  }
  const tokenFor = (email = 'owner@example.com') => messages.filter((message) => message.to === email).at(-1)?.text.match(/token=([A-Za-z0-9_-]+)/)?.[1];
  async function verified(email = 'owner@example.com', locationCount = 1) {
    const registration = await register(email, locationCount);
    assert.equal(registration.status, 201);
    const result = await request('/api/auth/verify-email', { method: 'POST', data: { token: tokenFor(email) }, cookie: registration.cookie });
    assert.equal(result.status, 200);
    return result;
  }
  const sign = (raw, timestamp = Math.floor(time / 1000)) => `t=${timestamp},v1=${createHmac('sha256', SECRET).update(`${timestamp}.${raw}`).digest('hex')}`;
  async function webhook(event, headers = {}) {
    const raw = JSON.stringify(event);
    return request('/api/billing/webhook', { method: 'POST', raw, headers: { 'Stripe-Signature': sign(raw), ...headers } });
  }
  return { folder, dbPath, platform, request, register, verified, tokenFor, messages, calls, subscriptions, sign, webhook, setTime: (value) => { time = value; }, getTime: () => time, failCheckout: () => { checkoutFailure = true; } };
}

function subscription(customer = 'cus_fixture1', overrides = {}) {
  return {
    id: 'sub_fixture1', customer, livemode: false, created: Math.floor(START / 1000),
    status: 'active', collection_method: 'charge_automatically', pause_collection: null,
    items: { data: [{ quantity: 1, current_period_end: Math.floor((START + 38 * DAY) / 1000), price: { unit_amount: 9900, currency: 'usd', recurring: { interval: 'month', interval_count: 1 } } }] },
    ...overrides,
  };
}

function event(h, id, sub, overrides = {}) {
  return { id, type: 'customer.subscription.updated', created: Math.floor(h.getTime() / 1000), livemode: false, data: { object: sub }, ...overrides };
}

test('register creates a pending tenant, case-insensitive unique email, and hashed opaque session', async (t) => {
  const h = await fixture(t);
  const result = await h.register('  OWNER@EXAMPLE.COM ');
  assert.equal(result.status, 201);
  assert.equal(result.json.user.email, 'owner@example.com');
  assert.equal(result.json.user.emailVerified, false);
  assert.equal(result.json.subscription.status, 'pending_verify');
  assert.equal(result.json.subscription.trialEndsAt, null);
  assert.equal(result.json.subscription.access, false);
  assert.equal(result.json.tenant.maxLocations, 3);
  assert.match(result.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  assert.doesNotMatch(JSON.stringify(result.json), /token|password_hash/);
  const db = new DatabaseSync(h.dbPath, { readOnly: true });
  const saved = db.prepare('SELECT * FROM sessions').get();
  const rawToken = result.cookie.split('=')[1];
  assert.equal(saved.token_hash, hash(rawToken));
  assert.notEqual(saved.token_hash, rawToken);
  assert.equal(db.prepare('SELECT * FROM email_verifications').get().token_hash, hash(h.tokenFor()));
  assert.match(db.prepare('SELECT * FROM users').get().password_hash, /^scrypt\$/);
  db.close();
  const duplicate = await h.register('owner@example.com');
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.json.error.code, 'email_registered');
});

test('Render registration limits separate real clients and reject malformed proxy addresses', async t => {
  const h = await fixture(t, { env: { TRUSTED_PROXY_MODE: 'render' } });
  const attempt = headers => h.request('/api/auth/register', { method: 'POST', data: {}, headers });
  for (let index = 0; index < 10; index++) assert.equal((await attempt({ 'CF-Connecting-IP': '192.0.2.10' })).status, 400);
  assert.equal((await attempt({ 'CF-Connecting-IP': '192.0.2.10', 'X-Forwarded-For': '198.51.100.4' })).status, 429);
  assert.equal((await attempt({ 'CF-Connecting-IP': '192.0.2.11' })).status, 400);
  for (const value of ['invalid', '192.0.2.10, 192.0.2.11', '192.0.2.10:443']) {
    const response = await attempt({ 'CF-Connecting-IP': value });
    assert.equal(response.status, 400);
    assert.equal(response.json.error.code, 'invalid_client_ip_header');
  }
});

test('registration ignores spoofed forwarding headers by default and on Render missing-header fallback', async t => {
  for (const mode of ['none', 'render']) {
    const h = await fixture(t, { env: { TRUSTED_PROXY_MODE: mode } });
    const attempt = index => h.request('/api/auth/register', {
      method: 'POST', data: {}, headers: { 'X-Forwarded-For': `192.0.2.${index}`, ...(mode === 'none' ? { 'CF-Connecting-IP': `192.0.2.${index}` } : {}) },
    });
    for (let index = 1; index <= 10; index++) assert.equal((await attempt(index)).status, 400);
    assert.equal((await attempt(11)).status, 429);
  }
});

test('email verification begins exactly 7 × 24 hours of trial, is single-use, and cannot extend trial', async (t) => {
  const h = await fixture(t);
  const registration = await h.register();
  h.setTime(START + 20 * 60_000);
  const token = h.tokenFor();
  const verified = await h.request('/api/auth/verify-email', { method: 'POST', cookie: registration.cookie, data: { token } });
  assert.equal(verified.status, 200);
  assert.equal(verified.json.subscription.status, 'trialing');
  assert.equal(verified.json.subscription.access, true);
  assert.equal(Date.parse(verified.json.subscription.trialEndsAt), h.getTime() + 7 * DAY);
  assert.notEqual(verified.cookie, registration.cookie);
  const replay = await h.request('/api/auth/verify-email', { method: 'POST', data: { token } });
  assert.equal(replay.status, 400);
  const resend = await h.request('/api/auth/resend-verification', { method: 'POST', cookie: verified.cookie, data: {} });
  assert.equal(resend.json.verification.delivery, 'already_verified');
  assert.equal(h.messages.length, 1);
  assert.equal((await h.request('/api/auth/me', { cookie: registration.cookie })).status, 401);
});

test('expired verification tokens fail and resend invalidates the previous link', async (t) => {
  const h = await fixture(t);
  const registration = await h.register();
  const old = h.tokenFor();
  h.setTime(START + 3_600_000);
  assert.equal((await h.request('/api/auth/verify-email', { method: 'POST', data: { token: old } })).status, 400);
  const resend = await h.request('/api/auth/resend-verification', { method: 'POST', cookie: registration.cookie, data: {} });
  assert.equal(resend.status, 200);
  assert.notEqual(h.tokenFor(), old);
  assert.equal((await h.request('/api/auth/verify-email', { method: 'POST', data: { token: old } })).status, 400);
  assert.equal((await h.request('/api/auth/verify-email', { method: 'POST', data: { token: h.tokenFor() } })).status, 200);
});

test('two verified tenants have isolated workspaces and cannot select a forged tenant', async (t) => {
  const h = await fixture(t);
  const first = await h.verified('first@example.com');
  const second = await h.verified('second@example.com');
  assert.notEqual(first.json.tenant.id, second.json.tenant.id);
  const firstState = { version: 1, studio: { name: 'First tenant' }, bookings: [{ name: 'Private client' }] };
  assert.equal((await h.request('/api/workspace', { method: 'PUT', cookie: first.cookie, data: { state: firstState, revision: 0 } })).status, 200);
  assert.equal((await h.request('/api/workspace', { cookie: second.cookie })).json.state, null);
  const forged = await h.request('/api/workspace', { method: 'PUT', cookie: second.cookie, data: { state: { version: 1 }, tenantId: first.json.tenant.id } });
  assert.equal(forged.status, 400);
  assert.equal((await h.request(`/api/workspace?tenantId=${first.json.tenant.id}`, { cookie: second.cookie })).status, 400);
  assert.equal((await h.request('/api/workspace', { method: 'PUT', cookie: second.cookie, data: { state: { version: 1, tenantId: first.json.tenant.id } } })).status, 400);
  assert.deepEqual((await h.request('/api/workspace', { cookie: first.cookie })).json.state, firstState);
  assert.equal((await h.request('/api/workspace', { method: 'PUT', cookie: first.cookie, data: { state: firstState, revision: 0 } })).status, 409);
  const locations = await h.request('/api/workspace', { method: 'PUT', cookie: first.cookie, data: { state: { version: 1, locations: [{}, {}, {}, {}] } } });
  assert.equal(locations.json.error.code, 'location_limit');
});

test('unverified and expired accounts cannot write or use AI, while expired owners retain read access', async (t) => {
  const h = await fixture(t);
  assert.equal((await h.request('/api/workspace')).status, 401);
  const registration = await h.register();
  const pendingWrite = await h.request('/api/workspace', { method: 'PUT', cookie: registration.cookie, data: { state: { version: 1 } } });
  assert.equal(pendingWrite.status, 403);
  assert.throws(() => h.platform.requireEntitlement({ method: 'POST', headers: { origin: ORIGIN, cookie: registration.cookie } }), { status: 403 });
  const verified = await h.request('/api/auth/verify-email', { method: 'POST', data: { token: h.tokenFor() }, cookie: registration.cookie });
  const state = { version: 1, notes: 'Remain readable after expiry' };
  assert.equal((await h.request('/api/workspace', { method: 'PUT', cookie: verified.cookie, data: { state } })).status, 200);
  h.setTime(START + 7 * DAY);
  assert.equal((await h.request('/api/workspace', { method: 'PUT', cookie: verified.cookie, data: { state } })).status, 402);
  assert.throws(() => h.platform.requireEntitlement({ method: 'POST', headers: { origin: ORIGIN, cookie: verified.cookie } }), { status: 402 });
  assert.deepEqual((await h.request('/api/workspace', { cookie: verified.cookie })).json.state, state);
  assert.equal((await h.request('/api/auth/me', { cookie: verified.cookie })).json.subscription.status, 'trial_expired');
});

test('login checks passwords, rotates sessions, and logout revokes server-side access', async (t) => {
  const h = await fixture(t);
  const owner = await h.verified();
  const failed = await h.request('/api/auth/login', { method: 'POST', data: { email: 'owner@example.com', password: 'wrong password' } });
  assert.equal(failed.status, 401);
  const login = await h.request('/api/auth/login', { method: 'POST', cookie: owner.cookie, data: { email: 'OWNER@example.com', password: 'correct horse battery' } });
  assert.equal(login.status, 200);
  assert.notEqual(login.cookie, owner.cookie);
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).status, 401);
  assert.equal((await h.request('/api/auth/logout', { method: 'POST', cookie: login.cookie, data: {} })).status, 200);
  assert.equal((await h.request('/api/auth/me', { cookie: login.cookie })).status, 401);
});

test('origin, payload, rate, and password checks reject unsafe requests', async (t) => {
  const h = await fixture(t);
  const registration = { name: 'Owner', studioName: 'Studio', email: 'a@example.com', password: 'long enough password' };
  assert.equal((await h.request('/api/auth/register', { method: 'POST', data: registration, headers: { Origin: 'https://untrusted.example' } })).status, 403);
  assert.equal((await h.request('/api/auth/register', { method: 'POST', data: { ...registration, password: 'short' } })).status, 400);
  assert.equal((await h.request('/api/auth/register', { method: 'POST', data: { ...registration, email: 'bad-email' } })).status, 400);
  assert.equal((await h.request('/api/auth/register', { method: 'POST', raw: '{invalid' })).status, 400);
  assert.equal((await h.request('/api/auth/register', { method: 'POST', data: { ...registration, name: 'x'.repeat(20_000) } })).status, 413);
  const owner = await h.verified();
  const tooLarge = await h.request('/api/workspace', { method: 'PUT', cookie: owner.cookie, data: { state: { version: 1, text: 'x'.repeat(1_048_576) } } });
  assert.equal(tooLarge.status, 413);
  let blocked;
  for (let i = 0; i < 13; i += 1) blocked = await h.request('/api/auth/login', { method: 'POST', data: { email: 'missing@example.com', password: 'not correct' } });
  assert.equal(blocked.status, 429);
});

test('local outbox is private and explicit; production refuses missing mail configuration', async (t) => {
  const local = await fixture(t, { emailSender: null });
  const registration = await local.register();
  assert.equal(registration.json.verification.delivery, 'local_outbox');
  const files = readdirSync(join(local.folder, 'private-outbox'));
  assert.equal(files.length, 1);
  const path = join(local.folder, 'private-outbox', files[0]);
  assert.equal(statSync(path).mode & 0o777, 0o600);
  const saved = JSON.parse(readFileSync(path, 'utf8'));
  assert.match(saved.text, /#verify-email\?token=/);
  assert.doesNotMatch(JSON.stringify(registration.json), /token=/);
  const production = await fixture(t, { env: { NODE_ENV: 'production', APP_ORIGIN: 'https://app.example.com' }, emailSender: null });
  assert.equal((await production.register()).status, 503);
  const secure = await fixture(t, { env: { NODE_ENV: 'production', APP_ORIGIN: 'https://app.example.com' } });
  assert.match((await secure.register()).headers.get('set-cookie'), /; Secure/);
});

test('provider email failure is visible and does not claim a sent message or start trial', async (t) => {
  const h = await fixture(t, { emailSender: async () => { throw new Error('Fixture mail failure'); } });
  const registration = await h.register();
  assert.equal(registration.status, 502);
  assert.equal(registration.json.error.code, 'email_delivery_failed');
  const me = await h.request('/api/auth/me', { cookie: registration.cookie });
  assert.equal(me.json.subscription.status, 'pending_verify');
  assert.equal(me.json.subscription.trialEndsAt, null);
});

test('checkout is unavailable without configuration and never charges during the free trial', async (t) => {
  const unavailable = await fixture(t);
  const first = await unavailable.verified();
  const missing = await unavailable.request('/api/billing/checkout', { method: 'POST', cookie: first.cookie, data: {} });
  assert.equal(missing.status, 503);
  assert.equal(missing.json.error.code, 'billing_not_configured');
  const h = await fixture(t, { billing: true });
  const owner = await h.verified();
  const early = await h.request('/api/billing/checkout', { method: 'POST', cookie: owner.cookie, data: {} });
  assert.equal(early.status, 409);
  assert.equal(early.json.error.code, 'trial_still_active');
  assert.equal(h.calls.length, 0);
});

test('checkout fixes $99 monthly server-side, maps the owner customer, and reuses one session', async (t) => {
  const h = await fixture(t, { billing: true });
  const owner = await h.verified();
  h.setTime(START + 7 * DAY);
  const checkout = await h.request('/api/billing/checkout', { method: 'POST', cookie: owner.cookie, data: { amount: 1, tenantId: 'someone-else', customer: 'cus_attacker' } });
  assert.equal(checkout.status, 200);
  assert.match(checkout.json.url, /^https:\/\/checkout.stripe.com\//);
  const request = h.calls.find((call) => call.url.endsWith('/checkout/sessions'));
  assert.equal(request.fields.get('line_items[0][price_data][unit_amount]'), '9900');
  assert.equal(request.fields.get('line_items[0][price_data][currency]'), 'usd');
  assert.equal(request.fields.get('line_items[0][price_data][recurring][interval]'), 'month');
  assert.equal(request.fields.get('customer'), 'cus_fixture1');
  assert.equal(request.fields.get('line_items[0][quantity]'), '1');
  const repeated = await h.request('/api/billing/checkout', { method: 'POST', cookie: owner.cookie, data: {} });
  assert.deepEqual(repeated.json, checkout.json);
  assert.equal(h.calls.filter((call) => call.url.endsWith('/checkout/sessions')).length, 1);
  const portal = await h.request('/api/billing/portal', { method: 'POST', cookie: owner.cookie, data: { customer: 'cus_attacker' } });
  assert.equal(portal.status, 200);
  assert.equal(h.calls.at(-1).fields.get('customer'), 'cus_fixture1');
  assert.equal((await h.request('/api/auth/me?checkout=complete', { cookie: owner.cookie })).json.subscription.access, false);
});

test('ambiguous checkout failure retries with the identical durable idempotency key and parameters', async (t) => {
  const h = await fixture(t, { billing: true });
  const owner = await h.verified();
  h.setTime(START + 7 * DAY);
  h.failCheckout();
  assert.equal((await h.request('/api/billing/checkout', { method: 'POST', cookie: owner.cookie, data: {} })).status, 502);
  h.setTime(h.getTime() + 120_000);
  assert.equal((await h.request('/api/billing/checkout', { method: 'POST', cookie: owner.cookie, data: {} })).status, 200);
  const attempts = h.calls.filter((call) => call.url.endsWith('/checkout/sessions'));
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].request.headers['Idempotency-Key'], attempts[1].request.headers['Idempotency-Key']);
  assert.equal(attempts[0].request.body, attempts[1].request.body);
});

test('webhook signature rejects forged, modified, stale, and wrong-mode requests', async (t) => {
  const h = await fixture(t, { billing: true });
  const sub = subscription();
  const payload = event(h, 'evt_bad', sub);
  const raw = JSON.stringify(payload);
  assert.equal(verifyStripeSignature(raw, h.sign(raw), SECRET, h.getTime()), true);
  assert.equal(verifyStripeSignature(`${raw} `, h.sign(raw), SECRET, h.getTime()), false);
  assert.equal(verifyStripeSignature(raw, h.sign(raw, Math.floor(h.getTime() / 1000) - 301), SECRET, h.getTime()), false);
  assert.equal((await h.webhook(payload, { 'Stripe-Signature': 't=0,v1=forged' })).status, 400);
  assert.equal((await h.webhook({ ...payload, livemode: true })).status, 400);
});

test('only mapped, signed subscription webhooks grant active access; duplicates and older events are safe', async (t) => {
  const h = await fixture(t, { billing: true });
  const owner = await h.verified();
  const other = await h.verified('other@example.com');
  h.setTime(START + 7 * DAY);
  await h.request('/api/billing/checkout', { method: 'POST', cookie: owner.cookie, data: {} });
  const sub = subscription(); h.subscriptions.set(sub.id, sub);
  const unmapped = await h.webhook(event(h, 'evt_unmapped', { ...sub, customer: 'cus_unknown', metadata: { tenantId: other.json.tenant.id } }));
  assert.equal(unmapped.json.ignored, true);
  const completionOnly = await h.webhook(event(h, 'evt_checkout', { customer: 'cus_fixture1', metadata: { tenantId: other.json.tenant.id } }, { type: 'checkout.session.completed' }));
  assert.equal(completionOnly.json.ignored, true);
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).json.subscription.access, false);
  const activeEvent = event(h, 'evt_active', sub);
  assert.equal((await h.webhook(activeEvent)).status, 200);
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).json.subscription.status, 'active');
  assert.equal((await h.request('/api/auth/me', { cookie: other.cookie })).json.subscription.access, false);
  assert.equal((await h.webhook(activeEvent)).json.duplicate, true);
  const older = event(h, 'evt_older', { ...sub, status: 'canceled' }, { created: activeEvent.created - 1, type: 'customer.subscription.deleted' });
  assert.equal((await h.webhook(older)).json.stale, true);
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).json.subscription.access, true);
  // Even with the same event second, current Stripe state wins over an old active snapshot.
  h.subscriptions.set(sub.id, { ...sub, status: 'past_due' });
  await h.webhook(event(h, 'evt_same_second', sub));
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).json.subscription.status, 'past_due');
  assert.equal((await h.request('/api/workspace', { method: 'PUT', cookie: owner.cookie, data: { state: { version: 1 } } })).status, 402);
});

test('wrong-price and unpaid subscriptions never grant paid access; paid period expiry is enforced locally', async (t) => {
  const h = await fixture(t, { billing: true });
  const owner = await h.verified();
  h.setTime(START + 7 * DAY);
  await h.request('/api/billing/checkout', { method: 'POST', cookie: owner.cookie, data: {} });
  const sub = subscription();
  const wrongPrice = structuredClone(sub); wrongPrice.items.data[0].price.unit_amount = 1;
  h.subscriptions.set(sub.id, wrongPrice);
  await h.webhook(event(h, 'evt_wrong_price', wrongPrice));
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).json.subscription.access, false);
  h.subscriptions.set(sub.id, { ...sub, collection_method: 'send_invoice' });
  await h.webhook(event(h, 'evt_manual_invoice', sub));
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).json.subscription.access, false);
  sub.items.data[0].current_period_end = Math.floor(h.getTime() / 1000) + 3600;
  h.subscriptions.set(sub.id, sub);
  await h.webhook(event(h, 'evt_paid', sub));
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).json.subscription.access, true);
  h.setTime(h.getTime() + 3_600_000);
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).json.subscription.access, false);
});

test('three registered locations cost $297 monthly and forged checkout quantity cannot lower it', async (t) => {
  const h = await fixture(t, { billing: true });
  const owner = await h.verified('three@example.com', 3);
  assert.equal(owner.json.tenant.locationCount, 3);
  assert.equal(owner.json.subscription.unitAmount, 99);
  assert.equal(owner.json.subscription.quantity, 3);
  assert.equal(owner.json.subscription.monthlyTotal, 297);
  h.setTime(START + 7 * DAY);
  const checkout = await h.request('/api/billing/checkout', { method: 'POST', cookie: owner.cookie, data: { quantity: 1, unitAmount: 1, locationCount: 1 } });
  assert.equal(checkout.status, 200);
  const fields = h.calls.find((call) => call.url.endsWith('/checkout/sessions')).fields;
  assert.equal(fields.get('line_items[0][quantity]'), '3');
  assert.equal(fields.get('line_items[0][price_data][unit_amount]'), '9900');
  const wrongQuantity = subscription();
  h.subscriptions.set(wrongQuantity.id, wrongQuantity);
  await h.webhook(event(h, 'evt_wrong_quantity', wrongQuantity));
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).json.subscription.access, false);
  const rightQuantity = structuredClone(wrongQuantity); rightQuantity.items.data[0].quantity = 3;
  h.subscriptions.set(rightQuantity.id, rightQuantity);
  await h.webhook(event(h, 'evt_three_paid', rightQuantity));
  const active = (await h.request('/api/auth/me', { cookie: owner.cookie })).json;
  assert.equal(active.subscription.access, true);
  assert.equal(active.subscription.monthlyTotal, 297);
  assert.equal(active.subscription.canChangeLocations, false);
  assert.equal((await h.request('/api/billing/locations', { method: 'POST', cookie: owner.cookie, data: { locationCount: 1 } })).status, 409);
});

test('verified trial and unsubscribed owners can change 1–3 locations without restarting trial', async (t) => {
  const h = await fixture(t, { billing: true });
  const owner = await h.verified();
  for (const locationCount of [0, 4, 1.5, '2']) {
    assert.equal((await h.request('/api/billing/locations', { method: 'POST', cookie: owner.cookie, data: { locationCount } })).status, 400);
  }
  const changed = await h.request('/api/billing/locations', { method: 'POST', cookie: owner.cookie, data: { locationCount: 2 } });
  assert.equal(changed.status, 200);
  assert.equal(changed.json.subscription.monthlyTotal, 198);
  assert.equal(changed.json.subscription.trialEndsAt, owner.json.subscription.trialEndsAt);
  h.setTime(START + 7 * DAY);
  assert.equal((await h.request('/api/billing/locations', { method: 'POST', cookie: owner.cookie, data: { locationCount: 3 } })).status, 200);
  await h.request('/api/billing/checkout', { method: 'POST', cookie: owner.cookie, data: {} });
  assert.equal((await h.request('/api/auth/me', { cookie: owner.cookie })).json.subscription.canChangeLocations, false);
  assert.equal((await h.request('/api/billing/locations', { method: 'POST', cookie: owner.cookie, data: { locationCount: 1 } })).status, 409);
  assert.equal((await h.register('invalid@example.com', 4)).status, 400);
});

test('a stale browser tab cannot write its workspace or mutate billing under another account cookie', async (t) => {
  const h = await fixture(t, { billing: true });
  const first = await h.verified('first@example.com');
  const second = await h.verified('second@example.com');
  const firstWorkspace = { version: 1, notes: 'Private first account data' };
  const firstHeaders = { 'X-Workspace-ID': first.json.tenant.id };
  const save = await h.request('/api/workspace', { method: 'PUT', cookie: second.cookie, headers: firstHeaders, data: { state: firstWorkspace } });
  assert.equal(save.status, 403);
  assert.equal(save.json.error.code, 'workspace_changed');
  assert.equal((await h.request('/api/workspace', { cookie: second.cookie, headers: firstHeaders })).status, 403);
  assert.equal((await h.request('/api/workspace', { cookie: second.cookie })).json.state, null);
  const missing = await h.request('/api/workspace', { method: 'PUT', cookie: first.cookie, workspaceHeader: false, data: { state: firstWorkspace } });
  assert.equal(missing.status, 403);
  assert.equal(missing.json.error.code, 'workspace_required');
  assert.throws(() => h.platform.requireEntitlement({ method: 'POST', headers: { origin: ORIGIN, cookie: second.cookie, 'x-workspace-id': first.json.tenant.id } }), { status: 403, code: 'workspace_changed' });
  for (const path of ['locations', 'checkout', 'portal']) {
    const response = await h.request(`/api/billing/${path}`, { method: 'POST', cookie: second.cookie, headers: firstHeaders, data: { locationCount: 3 } });
    assert.equal(response.status, 403);
    assert.equal(response.json.error.code, 'workspace_changed');
  }
  assert.equal((await h.request('/api/auth/me', { cookie: second.cookie })).json.tenant.locationCount, 1);
  assert.equal(h.calls.length, 0);
});

async function publishFixture(h, owner, overrides = {}) {
  const state = { ...initialState(), ...overrides };
  const saved = await h.request('/api/workspace', { method: 'PUT', cookie: owner.cookie, data: { state } });
  assert.equal(saved.status, 200);
  const path = `/api/public/${owner.json.tenant.id}/campaigns/autumn-edit`;
  return { state, path, revision: saved.json.revision };
}

function publicRequest(h, touchToken, overrides = {}) {
  return {
    designId: 'cherry', name: '  New Guest  ', email: ' GUEST@EXAMPLE.COM ', newClient: null,
    appointmentAt: new Date(h.getTime() + DAY).toISOString(), consent: false, touchToken,
    ...overrides,
  };
}

test('anonymous campaigns expose only the chosen approved designs and explicitly public fields', async (t) => {
  const h = await fixture(t);
  const first = await h.verified('first@example.com');
  const second = await h.verified('second@example.com');
  const privateState = initialState();
  privateState.studio.ownerEmail = 'private-owner@example.com';
  privateState.studio.apiToken = 'private-studio-secret';
  privateState.designs[0].ownerNote = 'private-design-secret';
  privateState.campaigns[0].ownerNote = 'private-campaign-secret';
  privateState.campaigns[0].designIds.push('chrome');
  privateState.campaigns[1].name = 'Private Draft';
  privateState.bookings[0].email = 'private-customer@example.com';
  const { path } = await publishFixture(h, first, privateState);
  await publishFixture(h, second, { studio: { ...initialState().studio, name: 'Other tenant private workspace' } });
  const response = await h.request(path);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.json.acceptingRequests, true);
  assert.match(response.json.touchToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Date.parse(response.json.touchExpiresAt), START + DAY);
  const state = response.json.state;
  assert.deepEqual(Object.keys(state).sort(), ['bookings', 'campaigns', 'designs', 'studio', 'theme', 'version']);
  assert.deepEqual(state.bookings, []);
  assert.equal(state.campaigns.length, 1);
  assert.equal(state.campaigns[0].id, 'autumn-edit');
  assert.equal(state.campaigns[0].goal, '');
  assert.equal(state.campaigns[0].views, 0);
  assert.equal(state.campaigns[0].tryOns, 0);
  assert.equal(state.campaigns[0].bookingClicks, 0);
  assert.equal(state.designs.length, 3);
  assert.equal(state.designs.every((design) => design.approved && design.id !== 'chrome'), true);
  assert.equal(state.campaigns[0].designIds.includes('chrome'), false);
  assert.doesNotMatch(JSON.stringify(response.json), /private-|Private Draft|Other tenant|password|subscription|customer@example|ownerEmail|apiToken/);
  const db = new DatabaseSync(h.dbPath, { readOnly: true });
  const touch = db.prepare('SELECT * FROM public_touches').get();
  assert.equal(touch.token_hash, hash(response.json.touchToken));
  assert.equal(touch.tenant_id, first.json.tenant.id);
  db.close();
});

test('draft, paused, missing, and entirely unapproved campaigns are unavailable publicly', async (t) => {
  const h = await fixture(t);
  const owner = await h.verified();
  const { state, path } = await publishFixture(h, owner);
  assert.equal((await h.request(path.replace('autumn-edit', 'weekend-glow'))).status, 404);
  assert.equal((await h.request(path.replace('autumn-edit', 'missing'))).status, 404);
  state.campaigns[0].status = 'paused';
  await publishFixture(h, owner, state);
  assert.equal((await h.request(path)).status, 404);
  state.campaigns[0].status = 'live'; state.designs = state.designs.map((design) => ({ ...design, approved: false }));
  await publishFixture(h, owner, state);
  assert.equal((await h.request(path)).status, 404);
});

test('public requests use server touch timing, remain pending, and are atomic/idempotent', async (t) => {
  const h = await fixture(t);
  const owner = await h.verified();
  const { state, path, revision } = await publishFixture(h, owner);
  const landing = await h.request(path);
  h.setTime(START + 1000);
  const data = publicRequest(h, landing.json.touchToken);
  const results = await Promise.all([
    h.request(`${path}/requests`, { method: 'POST', data }),
    h.request(`${path}/requests`, { method: 'POST', data }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 201]);
  assert.equal(results[0].json.id, results[1].json.id);
  assert.deepEqual(Object.keys(results[0].json).sort(), ['id', 'status']);
  assert.equal(results[0].json.status, 'requested');
  const saved = (await h.request('/api/workspace', { cookie: owner.cookie })).json;
  assert.equal(saved.revision, revision + 1);
  assert.equal(saved.state.bookings.length, state.bookings.length + 1);
  const request = saved.state.bookings[0];
  assert.equal(request.id, results[0].json.id);
  assert.equal(request.name, 'New Guest');
  assert.equal(request.email, 'guest@example.com');
  assert.equal(request.newClient, null);
  assert.equal(request.consent, false);
  assert.equal(request.status, 'requested');
  assert.equal(request.amount, 0);
  assert.equal(request.verification, 'customer');
  assert.equal(request.touchAt, new Date(START).toISOString());
  assert.equal(request.createdAt, new Date(START + 1000).toISOString());
  assert.equal(request.source, 'Instagram');
  const conflict = await h.request(`${path}/requests`, { method: 'POST', data: { ...data, designId: 'french' } });
  assert.equal(conflict.status, 409);
  assert.equal((await h.request('/api/workspace', { cookie: owner.cookie })).json.revision, revision + 1);
  assert.equal(h.messages.length, 1); // Only the owner's requested account-verification email.
});

test('public input cannot forge state, use another tenant touch, or book an unapproved look', async (t) => {
  const h = await fixture(t);
  const first = await h.verified('first@example.com');
  const second = await h.verified('second@example.com');
  const a = await publishFixture(h, first); const b = await publishFixture(h, second);
  const landing = await h.request(a.path);
  const data = publicRequest(h, landing.json.touchToken);
  for (const [key, value] of Object.entries({ tenantId: second.json.tenant.id, campaignId: 'everyday-french', status: 'completed', amount: 9999, touchAt: new Date(0).toISOString(), createdAt: new Date(0).toISOString(), verification: 'owner' })) {
    const response = await h.request(`${a.path}/requests`, { method: 'POST', data: { ...data, [key]: value } });
    assert.equal(response.status, 400);
    assert.equal(response.json.error.code, 'invalid_public_request');
  }
  const crossTenant = await h.request(`${b.path}/requests`, { method: 'POST', data });
  assert.equal(crossTenant.status, 400);
  assert.equal(crossTenant.json.error.code, 'invalid_touch');
  assert.equal((await h.request(`${a.path}/requests`, { method: 'POST', data: { ...data, designId: 'chrome' } })).status, 400);
  assert.equal((await h.request(`${a.path}/requests`, { method: 'POST', data: { ...data, email: 'invalid' } })).status, 400);
  assert.equal((await h.request(`${a.path}/requests`, { method: 'POST', data: { ...data, appointmentAt: new Date(START - 1).toISOString() } })).status, 400);
  assert.equal((await h.request(`${a.path}/requests`, { method: 'POST', data, headers: { Origin: 'https://untrusted.example' } })).status, 403);
  assert.equal((await h.request('/api/workspace', { cookie: first.cookie })).json.revision, a.revision);
  assert.equal((await h.request('/api/workspace', { cookie: second.cookie })).json.revision, b.revision);
});

test('public events update only their campaign, deduplicate visit events, and advance workspace revision', async (t) => {
  const h = await fixture(t);
  const owner = await h.verified();
  const { state, path, revision } = await publishFixture(h, owner);
  const landing = await h.request(path);
  const data = { event: 'view', touchToken: landing.json.touchToken };
  assert.equal((await h.request(`${path}/events`, { method: 'POST', data })).status, 200);
  assert.equal((await h.request(`${path}/events`, { method: 'POST', data })).json.duplicate, true);
  assert.equal((await h.request(`${path}/events`, { method: 'POST', data: { ...data, event: 'try_on' } })).status, 200);
  assert.equal((await h.request(`${path}/events`, { method: 'POST', data: { ...data, event: 'booking_click' } })).status, 200);
  const saved = (await h.request('/api/workspace', { cookie: owner.cookie })).json;
  assert.equal(saved.revision, revision + 3);
  assert.equal(saved.state.campaigns[0].views, state.campaigns[0].views + 1);
  assert.equal(saved.state.campaigns[0].tryOns, state.campaigns[0].tryOns + 1);
  assert.equal(saved.state.campaigns[0].bookingClicks, state.campaigns[0].bookingClicks + 1);
  assert.deepEqual(saved.state.campaigns[2], state.campaigns[2]);
  assert.deepEqual(saved.state.bookings, state.bookings);
  const staleOwnerSave = await h.request('/api/workspace', { method: 'PUT', cookie: owner.cookie, data: { state, revision } });
  assert.equal(staleOwnerSave.status, 409);
  const publicAgain = await h.request(path);
  assert.equal(publicAgain.json.state.campaigns[0].views, 0);
});

test('expired trials keep the public page readable but reject events and requests without mutation', async (t) => {
  const h = await fixture(t);
  const owner = await h.verified();
  const { path, state, revision } = await publishFixture(h, owner);
  h.setTime(START + 7 * DAY);
  const landing = await h.request(path);
  assert.equal(landing.status, 200);
  assert.equal(landing.json.acceptingRequests, false);
  const request = await h.request(`${path}/requests`, { method: 'POST', data: publicRequest(h, landing.json.touchToken) });
  assert.equal(request.status, 403);
  assert.equal(request.json.error.code, 'campaign_not_accepting_requests');
  const analytics = await h.request(`${path}/events`, { method: 'POST', data: { event: 'view', touchToken: landing.json.touchToken } });
  assert.equal(analytics.status, 403);
  const saved = (await h.request('/api/workspace', { cookie: owner.cookie })).json;
  assert.equal(saved.revision, revision);
  assert.deepEqual(saved.state, state);
});

test('expired touch tokens cannot attribute requests, and unverified owners cannot accept them', async (t) => {
  const h = await fixture(t);
  const owner = await h.verified();
  const { path } = await publishFixture(h, owner);
  const landing = await h.request(path);
  h.setTime(START + DAY);
  const expired = await h.request(`${path}/requests`, { method: 'POST', data: publicRequest(h, landing.json.touchToken) });
  assert.equal(expired.status, 400);
  assert.equal(expired.json.error.code, 'invalid_touch');
  const pending = await h.register('unverified@example.com');
  const db = new DatabaseSync(h.dbPath);
  db.prepare('INSERT INTO workspaces(tenant_id,state_json,updated_at,revision) VALUES(?,?,?,1)').run(pending.json.tenant.id, JSON.stringify(initialState()), h.getTime());
  db.close();
  const pendingPath = `/api/public/${pending.json.tenant.id}/campaigns/autumn-edit`;
  const page = await h.request(pendingPath);
  assert.equal(page.json.acceptingRequests, false);
  assert.equal((await h.request(`${pendingPath}/requests`, { method: 'POST', data: publicRequest(h, page.json.touchToken) })).status, 403);
});
