import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApplication, readRuntimeConfig } from './index.mjs';
import { createPlatform } from './platform.mjs';

async function fixture(t, { build = true, env = {} } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'true-elegance-runtime-'));
  const distDir = join(folder, 'dist');
  if (build) {
    mkdirSync(distDir);
    writeFileSync(join(distDir, 'index.html'), '<!doctype html><title>Runtime fixture</title>');
  }
  const server = createApplication({
    env: { NODE_ENV: 'test', APP_ORIGIN: 'http://127.0.0.1:5173', ...env },
    dbPath: join(folder, 'data', 'test.sqlite'), distDir,
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(folder, { recursive: true, force: true });
  });
  return { folder, distDir, base: `http://127.0.0.1:${server.address().port}` };
}

test('runtime binding stays local by default and supports platform port with legacy fallback', () => {
  assert.deepEqual(readRuntimeConfig({}), { host: '127.0.0.1', port: 5174 });
  assert.deepEqual(readRuntimeConfig({ TRUE_ELEGANCE_BRIDGE_PORT: '5188' }), { host: '127.0.0.1', port: 5188 });
  assert.deepEqual(readRuntimeConfig({ HOST: '0.0.0.0', PORT: '8080', TRUE_ELEGANCE_BRIDGE_PORT: '5188' }), { host: '0.0.0.0', port: 8080 });
  assert.deepEqual(readRuntimeConfig({ HOST: '::1', PORT: '65535' }), { host: '::1', port: 65535 });
  for (const PORT of ['', '0', '1023', '65536', '5e3', '5.1', '-5000', ' 5000']) assert.throws(() => readRuntimeConfig({ PORT }), /Invalid application port/);
  for (const HOST of ['', 'https://example.com', 'example.com', '0.0.0.0:8080']) assert.throws(() => readRuntimeConfig({ HOST }), /Invalid application host/);
});

test('anonymous probes expose only status, support HEAD and do not consume account limits', async t => {
  const h = await fixture(t);
  for (const [path, status] of [['/healthz', 'ok'], ['/readyz', 'ready']]) {
    const response = await fetch(h.base + path);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null);
    const head = await fetch(h.base + path, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    const post = await fetch(h.base + path, { method: 'POST', body: 'discard me' });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('allow'), 'GET, HEAD');
  }
  for (let probe = 0; probe < 95; probe++) {
    const response = await fetch(h.base + '/readyz');
    assert.equal(response.status, 200);
    await response.arrayBuffer();
  }
  assert.equal((await fetch(h.base + '/api/auth/me')).status, 401);
});

test('missing or removed frontend build fails readiness while liveness stays available', async t => {
  const h = await fixture(t, { build: false });
  const response = await fetch(h.base + '/readyz');
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: 'not_ready' });
  assert.equal((await fetch(h.base + '/healthz')).status, 200);
  mkdirSync(h.distDir);
  writeFileSync(join(h.distDir, 'index.html'), 'ready');
  assert.equal((await fetch(h.base + '/readyz')).status, 200);
  rmSync(join(h.distDir, 'index.html'));
  assert.equal((await fetch(h.base + '/readyz', { method: 'HEAD' })).status, 503);
});

test('database readiness becomes false when its connection is closed', () => {
  const platform = createPlatform({ env: { NODE_ENV: 'test' }, dbPath: ':memory:' });
  assert.equal(platform.isReady(), true);
  platform.close();
  assert.equal(platform.isReady(), false);
});

test('the production runtime package starts without node_modules and keeps unconfigured signup closed', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'true-elegance-package-'));
  const source = fileURLToPath(new URL('./', import.meta.url));
  mkdirSync(join(folder, 'server'));
  mkdirSync(join(folder, 'dist'));
  writeFileSync(join(folder, 'dist', 'index.html'), '<!doctype html><title>Packaged fixture</title>');
  for (const file of ['index.mjs', 'platform.mjs', 'openclaw.mjs', 'diagnostics.mjs', 'client-ip.mjs']) copyFileSync(join(source, file), join(folder, 'server', file));
  const reservation = http.createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: folder, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      NODE_ENV: 'production', APP_ORIGIN: 'https://app.example.com', HOST: '0.0.0.0', PORT: String(port),
      TRUE_ELEGANCE_BRIDGE_PORT: 'invalid-legacy-value', PLATFORM_DB_PATH: join(folder, 'persist', 'platform.sqlite'),
    },
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await once(child, 'exit');
    }
    rmSync(folder, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Runtime startup timed out')), 10_000);
    let stdout = '';
    child.stdout.on('data', chunk => {
      stdout += chunk.toString();
      if (stdout.includes(`http://0.0.0.0:${port}`)) { clearTimeout(timer); resolve(); }
    });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`Runtime exited before startup: ${code}`)); });
  });
  const base = `http://127.0.0.1:${port}`;
  assert.equal((await fetch(base + '/readyz')).status, 200);
  assert.match(await (await fetch(base + '/')).text(), /Packaged fixture/);
  assert.equal(existsSync(join(folder, 'persist', 'platform.sqlite')), true);
  assert.equal(existsSync(join(folder, 'node_modules')), false);
  const registration = await fetch(base + '/api/auth/register', {
    method: 'POST', headers: { Origin: 'https://app.example.com', 'Content-Type': 'application/json' }, body: '{}',
  });
  assert.equal(registration.status, 503);
  assert.equal((await registration.json()).error.code, 'email_not_configured');
  assert.equal(existsSync(join(folder, 'persist', 'private-outbox')), false);
});
