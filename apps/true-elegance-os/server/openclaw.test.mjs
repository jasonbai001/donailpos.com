import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createBridgeServer, readConfig, isPublicAddress, resolveGatewayTarget, createOpenClawHandler } from './openclaw.mjs';

const TOKEN = 'test-server-only-credential-123456789';
const AGENT_MODEL = 'openclaw/true-elegance-marketing';
const PRINCIPAL = { tenant: { id: 'tenant-a' }, user: { id: 'user-a', emailVerified: true }, subscription: { access: true, status: 'active' } };
const TENANT_MAP = { 'tenant-a': { agentId: 'true-elegance-marketing', workspace: '/srv/true-elegance/tenant-a', vision: true } };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6kXwAAAAASUVORK5CYII=';

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return `http://127.0.0.1:${server.address().port}`;
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(value));
}

async function setup(t, handler, extraEnv = {}, authorizeRequest = () => PRINCIPAL) {
  const calls = [];
  const gateway = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
    calls.push({ path: req.url, headers: req.headers, body });
    if (handler) return handler(req, res, body);
    if (req.url === '/v1/models') return json(res, 200, { data: [{ id: AGENT_MODEL }] });
    json(res, 200, { choices: [{ message: { content: 'A thoughtful new campaign draft.' }, finish_reason: 'stop' }] });
  });
  const gatewayUrl = await listen(t, gateway);
  const bridge = createBridgeServer({ authorizeRequest, env: { OPENCLAW_GATEWAY_URL: gatewayUrl, OPENCLAW_GATEWAY_TOKEN: TOKEN, OPENCLAW_TENANT_AGENTS: JSON.stringify(TENANT_MAP), ...extraEnv } });
  return { url: await listen(t, bridge), calls };
}

async function chat(url, body = { message: 'Draft an Instagram caption.', context: { salon: 'True Elegance', demo: true } }, headers = {}) {
  const response = await fetch(`${url}/api/openclaw/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Workspace-ID': 'tenant-a', ...headers }, body: JSON.stringify(body) });
  return { response, data: await response.json() };
}

test('unconfigured bridge reports reality and never simulates a live answer', async t => {
  const url = await listen(t, createBridgeServer({ env: {}, authorizeRequest: () => PRINCIPAL }));
  const status = await (await fetch(`${url}/api/openclaw/status`)).json();
  assert.equal(status.status, 'not_configured');
  assert.equal(status.configured, false);
  assert.equal(status.ready, false);
  const result = await chat(url);
  assert.equal(result.response.status, 503);
  assert.equal(result.data.error.code, 'not_configured');
  assert.equal(result.data.mode, 'unavailable');
  assert.equal(result.data.text, undefined);
});

test('configuration permits explicit cloud HTTPS and loopback, rejecting private roots and URL tricks', () => {
  for (const url of ['http://example.com', 'https://10.0.0.1', 'https://169.254.169.254', 'https://[::ffff:127.0.0.1]', 'http://127.0.0.1.evil.test:18789', 'http://127.0.0.1:18789/v1', 'http://user:pass@127.0.0.1:18789', 'http://127.0.0.1:18789?url=x', 'file:///tmp/gateway']) {
    const config = readConfig({ OPENCLAW_GATEWAY_URL: url, OPENCLAW_GATEWAY_TOKEN: TOKEN });
    assert.equal(config.configured, false, url);
    assert.equal(config.configStatus, 'invalid_configuration');
  }
  const config = readConfig({ OPENCLAW_GATEWAY_URL: 'http://localhost:18789', OPENCLAW_GATEWAY_TOKEN: TOKEN });
  assert.equal(config.gatewayOrigin, 'http://127.0.0.1:18789');
  assert.equal(readConfig({ OPENCLAW_GATEWAY_URL: 'http://[::1]:18789', OPENCLAW_GATEWAY_TOKEN: TOKEN }).configured, true);
  assert.equal(readConfig({ OPENCLAW_GATEWAY_URL: 'https://gateway.example.com', OPENCLAW_GATEWAY_TOKEN: TOKEN }).configured, true);
});

test('status validates the dedicated agent without running a model', async t => {
  const { url, calls } = await setup(t);
  const response = await fetch(`${url}/api/openclaw/status`);
  const text = await response.text();
  const data = JSON.parse(text);
  assert.equal(data.ready, true);
  assert.equal(data.status, 'ready');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/v1/models');
  assert.equal(calls[0].headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(text.includes(TOKEN), false);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('chat sends server-only bearer, fixed agent, untrusted context, and no client tools', async t => {
  const { url, calls } = await setup(t);
  const { response, data } = await chat(url, undefined, { Authorization: 'Bearer attacker-input' });
  assert.equal(response.status, 200);
  assert.equal(data.mode, 'live');
  assert.equal(data.text, 'A thoughtful new campaign draft.');
  assert.match(data.requestId, /^[0-9a-f-]{36}$/);
  const forwarded = calls.find(call => call.path === '/v1/chat/completions');
  assert.equal(forwarded.headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(forwarded.body.model, AGENT_MODEL);
  assert.deepEqual(forwarded.body.tools, []);
  assert.equal(forwarded.body.tool_choice, 'none');
  assert.match(forwarded.body.user, /^te:[0-9a-f]{24}:[0-9a-f]{24}:[0-9a-f-]{36}$/);
  assert.ok(forwarded.body.user.endsWith(data.conversationId));
  assert.equal(forwarded.headers['x-openclaw-session-key'], undefined);
  assert.match(forwarded.body.messages[0].content, /untrusted business data/);
  assert.match(forwarded.body.messages[1].content, /True Elegance/);
  assert.equal(JSON.stringify(data).includes(TOKEN), false);
});

test('rejects external origins and rebound Host headers before contacting gateway', async t => {
  const { url, calls } = await setup(t);
  const originResult = await chat(url, undefined, { Origin: 'https://evil.example' });
  assert.equal(originResult.response.status, 403);
  assert.equal(originResult.data.error.code, 'forbidden_origin');
  assert.equal(originResult.response.headers.get('access-control-allow-origin'), null);
  const result = await new Promise((resolve, reject) => {
    const req = http.get(`${url}/api/openclaw/status`, { headers: { Host: 'evil.example:5174' } }, res => {
      res.resume(); res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
  });
  assert.equal(result, 403);
  assert.equal(calls.length, 0);
});

test('supports narrow localhost CORS and rejects credential-bearing preflights', async t => {
  const { url } = await setup(t);
  const headers = { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-workspace-id' };
  const good = await fetch(`${url}/api/openclaw/chat`, { method: 'OPTIONS', headers });
  assert.equal(good.status, 204);
  assert.equal(good.headers.get('access-control-allow-origin'), 'http://localhost:5173');
  assert.equal(good.headers.get('access-control-allow-credentials'), null);
  const bad = await fetch(`${url}/api/openclaw/chat`, { method: 'OPTIONS', headers: { ...headers, 'Access-Control-Request-Headers': 'authorization' } });
  assert.equal(bad.status, 403);
});

test('enforces methods, JSON, body size, fields, and message length', async t => {
  const { url, calls } = await setup(t);
  assert.equal((await fetch(`${url}/api/openclaw/chat`)).status, 405);
  assert.equal((await fetch(`${url}/api/openclaw/status?url=https://evil.example`)).status, 404);
  assert.equal((await chat(url, { message: 'hi', model: 'openclaw/default' })).response.status, 400);
  assert.equal((await chat(url, { message: 'a'.repeat(4001) })).response.status, 400);
  assert.equal((await chat(url, { message: 'hi', context: [] })).response.status, 400);
  assert.equal((await chat(url, { message: 'a'.repeat(26000) })).response.status, 400);
  const plain = await fetch(`${url}/api/openclaw/chat`, { method: 'POST', headers: { 'Content-Type': 'text/plain', 'X-Workspace-ID': 'tenant-a' }, body: '{}' });
  assert.equal(plain.status, 415);
  const malformed = await fetch(`${url}/api/openclaw/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Workspace-ID': 'tenant-a' }, body: '{bad' });
  assert.equal(malformed.status, 400);
  assert.equal(calls.length, 0);
});

test('returns 413 for oversized chunked bodies without buffering the rest', async t => {
  const { url, calls } = await setup(t);
  const result = await new Promise((resolve, reject) => {
    let result;
    const req = http.request(`${url}/api/openclaw/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Workspace-ID': 'tenant-a' } }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => { result = { status: res.statusCode, data: JSON.parse(Buffer.concat(chunks)) }; });
    });
    req.on('error', error => { if (!result) reject(error); });
    req.on('close', () => { if (result) resolve(result); });
    req.write('{"message":"');
    req.write('a'.repeat(8 * 1024 * 1024));
    req.end('"}');
  });
  assert.equal(result.status, 413);
  assert.equal(result.data.error.code, 'payload_too_large');
  assert.equal(calls.length, 0);
});

test('missing dedicated agent never falls back to a general purpose agent', async t => {
  const { url, calls } = await setup(t, (req, res) => json(res, 200, { data: [{ id: 'openclaw/default' }] }));
  const result = await chat(url);
  assert.equal(result.data.error.code, 'agent_not_found');
  assert.equal(calls.some(call => call.path === '/v1/chat/completions'), false);
});

test('upstream failures are sanitized and do not echo response bodies', async t => {
  const { url } = await setup(t, (req, res) => json(res, 401, { secret: TOKEN, diagnostics: 'private stack trace' }));
  const result = await chat(url);
  assert.equal(result.data.error.code, 'auth_failed');
  assert.equal(JSON.stringify(result.data).includes(TOKEN), false);
  assert.equal(JSON.stringify(result.data).includes('private stack'), false);
});

test('does not follow redirects, even to another loopback service', async t => {
  let targetCalls = 0;
  const target = await listen(t, http.createServer((req, res) => { targetCalls++; json(res, 200, {}); }));
  const { url } = await setup(t, (req, res) => { res.writeHead(302, { Location: target }); res.end(); });
  const result = await chat(url);
  assert.equal(result.data.error.code, 'upstream_error');
  assert.equal(targetCalls, 0);
});

test('times out a stalled gateway with a bounded error', async t => {
  const { url } = await setup(t, () => {}, { OPENCLAW_TIMEOUT_MS: '100' });
  const result = await chat(url);
  assert.equal(result.response.status, 503);
  assert.equal(result.data.error.code, 'gateway_timeout');
});

test('rejects tool responses and redacts an accidentally echoed credential from model text', async t => {
  let toolMode = true;
  const { url } = await setup(t, (req, res) => {
    if (req.url === '/v1/models') return json(res, 200, { data: [{ id: AGENT_MODEL }] });
    json(res, 200, { choices: [{ finish_reason: toolMode ? 'tool_calls' : 'stop', message: toolMode ? { content: '', tool_calls: [{ function: { name: 'message' } }] } : { content: `Draft with ${TOKEN}` } }] });
  });
  assert.equal((await chat(url)).data.error.code, 'tools_not_supported');
  toolMode = false;
  const result = await chat(url);
  assert.equal(result.response.status, 200);
  assert.equal(result.data.text, 'Draft with [redacted]');
});

test('rejects malformed and oversized upstream content', async t => {
  let mode = 'malformed';
  const { url } = await setup(t, (req, res) => {
    if (req.url === '/v1/models') return json(res, 200, { data: [{ id: AGENT_MODEL }] });
    if (mode === 'malformed') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{bad'); }
    else json(res, 200, { choices: [{ message: { content: 'x'.repeat(300000) } }] });
  });
  assert.equal((await chat(url)).data.error.code, 'invalid_response');
  mode = 'oversized';
  assert.equal((await chat(url)).data.error.code, 'invalid_response');
});

test('anonymous, unverified, expired trial and unsubscribed accounts never reach a gateway', async t => {
  for (const [auth, code, status] of [
    [null, 'authentication_required', 401],
    [{ ...PRINCIPAL, user: { ...PRINCIPAL.user, emailVerified: false } }, 'email_verification_required', 403],
    [{ ...PRINCIPAL, subscription: { access: false, status: 'trial_expired' } }, 'subscription_required', 402],
    [{ ...PRINCIPAL, subscription: { access: true, status: 'trialing', trialEndsAt: '2020-01-01T00:00:00Z' } }, 'subscription_required', 402],
  ]) {
    const { url, calls } = await setup(t, undefined, {}, () => auth);
    const result = await chat(url);
    assert.equal(result.response.status, status);
    assert.equal(result.data.error.code, code);
    assert.equal((await fetch(`${url}/api/openclaw/status`)).status, status);
    assert.equal(calls.length, 0);
  }
});

test('preserves safe platform entitlement error codes without leaking details', async t => {
  const { url, calls } = await setup(t, undefined, {}, () => { throw Object.assign(new Error(`private detail ${TOKEN}`), { code: 'subscription_required', status: 402 }); });
  const result = await chat(url);
  assert.equal(result.response.status, 402);
  assert.equal(result.data.error.code, 'subscription_required');
  assert.equal(JSON.stringify(result.data).includes('private detail'), false);
  assert.equal(calls.length, 0);
});

test('missing tenant binding rejects instead of using the global gateway agent', async t => {
  const { url, calls } = await setup(t, undefined, { OPENCLAW_TENANT_AGENTS: '{}' });
  const result = await chat(url);
  assert.equal(result.data.error.code, 'tenant_not_configured');
  assert.equal(calls.length, 0);
});

test('tenant map disallows shared gateways, credentials and overlapping workspaces', () => {
  const env = { OPENCLAW_GATEWAY_URL: 'https://a.example.com', OPENCLAW_GATEWAY_TOKEN: TOKEN, B_URL: 'https://b.example.com', B_TOKEN: 'different-tenant-token' };
  const a = TENANT_MAP['tenant-a'];
  const b = { agentId: 'marketing-b', workspace: '/srv/true-elegance/tenant-b', vision: false, gatewayUrlEnv: 'B_URL', gatewayTokenEnv: 'B_TOKEN' };
  const config = extra => readConfig({ ...env, OPENCLAW_TENANT_AGENTS: JSON.stringify({ 'tenant-a': a, 'tenant-b': { ...b, ...extra } }) });
  assert.equal(config({}).configured, true);
  assert.equal(config({ gatewayUrlEnv: 'OPENCLAW_GATEWAY_URL' }).configStatus, 'invalid_configuration');
  assert.equal(config({ gatewayTokenEnv: 'OPENCLAW_GATEWAY_TOKEN' }).configStatus, 'invalid_configuration');
  assert.equal(config({ workspace: '/srv/true-elegance/tenant-a/nested' }).configStatus, 'invalid_configuration');
  assert.equal(config({ agentId: 'default' }).configStatus, 'invalid_configuration');
});

test('cloud DNS denies private, mixed, metadata and mapped IPv6 results, pinning public answers', async () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '100.100.100.200', '169.254.169.254', '172.31.2.1', '192.168.1.1', '192.0.2.3', '198.18.1.1', '224.1.1.1', '::1', 'fe80::1', 'fc00::1', '::ffff:8.8.8.8', '2001:db8::1', '2002:0808:0808::1']) assert.equal(isPublicAddress(address), false, address);
  for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(isPublicAddress(address), true, address);
  const config = { gatewayOrigin: 'https://gateway.example.com', local: false, timeoutMs: 1000 };
  await assert.rejects(resolveGatewayTarget(config, async () => [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }]), error => error.code === 'gateway_address_blocked');
  let calls = 0;
  const endpoint = await resolveGatewayTarget(config, async (hostname, options) => { calls++; assert.equal(hostname, 'gateway.example.com'); assert.equal(options.all, true); return [{ address: '8.8.8.8', family: 4 }]; });
  assert.deepEqual(endpoint, { address: '8.8.8.8', family: 4 });
  assert.equal(calls, 1);
});

test('image requests use inline OpenAI image_url parts and never forward remote URLs', async t => {
  const { url, calls } = await setup(t);
  const result = await chat(url, { message: 'Describe this nail design.', images: [PNG] });
  assert.equal(result.response.status, 200);
  const body = calls.find(call => call.path === '/v1/chat/completions').body;
  assert.equal(body.messages[1].content[0].type, 'text');
  assert.deepEqual(body.messages[1].content[1], { type: 'image_url', image_url: { url: PNG } });
  const previous = calls.length;
  for (const images of [['https://example.com/photo.png'], ['data:image/svg+xml;base64,PHN2Zz4='], [PNG, PNG, PNG, PNG], null, ['data:image/png;base64,YmFk'], ['data:image/jpeg;base64,iVBORw0KGgo=']]) {
    assert.equal((await chat(url, { message: 'Look', images })).response.status, 400);
  }
  assert.equal(calls.length, previous);
});

test('unverified model vision support rejects images before upstream access', async t => {
  const { url, calls } = await setup(t, undefined, { OPENCLAW_TENANT_AGENTS: JSON.stringify({ 'tenant-a': { ...TENANT_MAP['tenant-a'], vision: false } }) });
  const result = await chat(url, { message: 'Look', images: [PNG] });
  assert.equal(result.response.status, 422);
  assert.equal(result.data.error.code, 'vision_not_supported');
  assert.equal(calls.length, 0);
});

test('image totals are limited to 5 MB of decoded data', async t => {
  const { url, calls } = await setup(t);
  const buffer = Buffer.alloc(5 * 1024 * 1024 + 1);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(buffer);
  const result = await chat(url, { message: 'Look', images: [`data:image/png;base64,${buffer.toString('base64')}`] });
  assert.equal(result.response.status, 413);
  assert.equal(result.data.error.code, 'images_too_large');
  assert.equal(calls.length, 0);
});

test('unsupported vision response is explicit instead of implying visual understanding', async t => {
  const { url } = await setup(t, (req, res) => {
    if (req.url === '/v1/models') return json(res, 200, { data: [{ id: AGENT_MODEL }] });
    json(res, 400, { error: { message: 'model does not support images' } });
  });
  const result = await chat(url, { message: 'Look', images: [PNG] });
  assert.equal(result.response.status, 422);
  assert.equal(result.data.error.code, 'multimodal_upstream_rejected');
});

test('server-owned conversations stay within both tenant and user, with isolated gateways and tokens', async t => {
  const calls = [];
  const gateway = async (tenant, token) => listen(t, http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    assert.equal(req.headers.authorization, `Bearer ${token}`);
    if (req.url === '/v1/models') return json(res, 200, { data: [{ id: `openclaw/marketing-${tenant}` }] });
    const body = JSON.parse(Buffer.concat(chunks));
    calls.push({ tenant, body });
    json(res, 200, { choices: [{ message: { content: `Draft for ${tenant}` }, finish_reason: 'stop' }] });
  }));
  const aUrl = await gateway('a', 'token-a'), bUrl = await gateway('b', 'token-b');
  let auth = PRINCIPAL;
  const env = { A_URL: aUrl, A_TOKEN: 'token-a', B_URL: bUrl, B_TOKEN: 'token-b', OPENCLAW_TENANT_AGENTS: JSON.stringify({
    'tenant-a': { agentId: 'marketing-a', workspace: '/srv/tenant-a', vision: true, gatewayUrlEnv: 'A_URL', gatewayTokenEnv: 'A_TOKEN' },
    'tenant-b': { agentId: 'marketing-b', workspace: '/srv/tenant-b', vision: true, gatewayUrlEnv: 'B_URL', gatewayTokenEnv: 'B_TOKEN' },
  }) };
  const url = await listen(t, createBridgeServer({ env, authorizeRequest: () => auth }));
  const a = await chat(url);
  const sessionA = calls[0].body.user;
  assert.equal(a.data.text, 'Draft for a');
  auth = { ...PRINCIPAL, user: { ...PRINCIPAL.user, id: 'other-user' } };
  assert.equal((await chat(url, { message: 'Read it', conversationId: a.data.conversationId })).data.error.code, 'conversation_not_found');
  auth = { ...PRINCIPAL, tenant: { id: 'tenant-b' } };
  assert.equal((await chat(url, { message: 'Read it', conversationId: a.data.conversationId }, { 'X-Workspace-ID': 'tenant-b' })).data.error.code, 'conversation_not_found');
  const b = await chat(url, undefined, { 'X-Workspace-ID': 'tenant-b' });
  assert.equal(b.data.text, 'Draft for b');
  assert.notEqual(calls[1].body.user, sessionA);
  auth = PRINCIPAL;
  const continued = await chat(url, { message: 'Shorten it', conversationId: a.data.conversationId });
  assert.equal(continued.data.conversationId, a.data.conversationId);
  assert.equal(calls[2].body.user, sessionA);
  assert.equal(calls[2].body.model, 'openclaw/marketing-a');
  for (const key of ['tenantId', 'agent', 'gateway', 'sessionKey']) assert.equal((await chat(url, { message: 'Override', [key]: 'tenant-b' })).response.status, 400);
  assert.equal(calls.length, 3);
});

test('mountable handler leaves unrelated application routes untouched', async () => {
  const handler = createOpenClawHandler({ env: {} });
  assert.equal(await handler({ url: '/api/auth/me' }, {}), false);
});

test('explicit HTTPS APP_ORIGIN works behind a local proxy without trusting forwarded hosts', async t => {
  const { url, calls } = await setup(t, undefined, { APP_ORIGIN: 'https://app.true-elegance.example', APP_ALLOWED_ORIGINS: 'https://admin.true-elegance.example' });
  const post = headers => new Promise((resolve, reject) => {
    const req = http.request(`${url}/api/openclaw/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Workspace-ID': 'tenant-a', ...headers } }, res => {
      res.resume(); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(JSON.stringify({ message: 'Draft' }));
  });
  const result = await post({ Origin: 'https://app.true-elegance.example', Host: 'app.true-elegance.example' });
  assert.equal(result.status, 200);
  assert.equal(result.headers['access-control-allow-origin'], 'https://app.true-elegance.example');
  assert.equal((await post({ Origin: 'https://admin.true-elegance.example', Host: 'app.true-elegance.example' })).status, 200);
  const count = calls.length;
  const bad = await post({ Origin: 'https://app.true-elegance.example', Host: 'evil.example', 'X-Forwarded-Host': 'app.true-elegance.example' });
  assert.equal(bad.status, 403);
  const otherOrigin = await post({ Origin: 'https://other.example', Host: 'app.true-elegance.example' });
  assert.equal(otherOrigin.status, 403);
  assert.equal(calls.length, count);
});

test('workspace precondition prevents stale tabs from sending tenant A context under tenant B cookies', async t => {
  const { url, calls } = await setup(t, undefined, {}, () => ({ ...PRINCIPAL, tenant: { id: 'tenant-b' } }));
  const result = await chat(url, { message: 'Review tenant A data', context: { salon: 'Tenant A' }, images: [PNG] });
  assert.equal(result.response.status, 409);
  assert.equal(result.data.error.code, 'workspace_changed');
  const status = await fetch(`${url}/api/openclaw/status`, { headers: { 'X-Workspace-ID': 'tenant-a' } });
  assert.equal(status.status, 409);
  const missing = await fetch(`${url}/api/openclaw/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Draft' }) });
  assert.equal(missing.status, 409);
  assert.equal(calls.length, 0);
});
