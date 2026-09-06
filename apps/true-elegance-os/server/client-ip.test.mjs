import test from 'node:test';
import assert from 'node:assert/strict';
import { createClientIpResolver } from './client-ip.mjs';

const request = (headers = {}, rawHeaders = [], remoteAddress = '127.0.0.1') => ({ headers, rawHeaders, socket: { remoteAddress } });

test('default mode ignores all forwarding headers and retains the socket bucket', () => {
  const resolveIp = createClientIpResolver();
  for (const value of ['192.0.2.10', 'garbage', '192.0.2.10, 192.0.2.11', ['192.0.2.10', '192.0.2.11']]) {
    assert.equal(resolveIp(request({ 'cf-connecting-ip': value, 'x-forwarded-for': '198.51.100.2' })), 'socket:127.0.0.1');
  }
  assert.throws(() => createClientIpResolver({ TRUSTED_PROXY_MODE: 'anything' }), /Invalid TRUSTED_PROXY_MODE/);
});

test('explicit Render mode accepts one address and canonicalizes equivalent IP spellings', () => {
  const resolveIp = createClientIpResolver({ TRUSTED_PROXY_MODE: 'render' });
  assert.equal(resolveIp(request({ 'cf-connecting-ip': '192.0.2.10' })), 'render:192.0.2.10');
  assert.equal(resolveIp(request({ 'cf-connecting-ip': '2001:0DB8:0:0:0:0:0:1' })), 'render:2001:db8::1');
  assert.equal(resolveIp(request({ 'cf-connecting-ip': '2001:db8::1' })), 'render:2001:db8::1');
  assert.equal(resolveIp(request({ 'cf-connecting-ip': '::ffff:192.0.2.10' })), 'render:192.0.2.10');
  assert.equal(resolveIp(request({ 'cf-connecting-ip': '::FFFF:C000:020A' })), 'render:192.0.2.10');
});

test('Render mode rejects duplicate, chained and malformed address headers', () => {
  const resolveIp = createClientIpResolver({ TRUSTED_PROXY_MODE: 'render' });
  for (const value of ['', 'not-an-ip', '192.0.2.10:443', '[2001:db8::1]', 'fe80::1%eth0', '192.0.2.10, 192.0.2.11', '192.0.2.010', ['192.0.2.10'], 123]) {
    assert.equal(resolveIp(request({ 'cf-connecting-ip': value })), null);
  }
  assert.equal(resolveIp(request({ 'cf-connecting-ip': '192.0.2.10' }, ['CF-Connecting-IP', '192.0.2.10', 'cf-connecting-ip', '192.0.2.10'])), null);
});

test('missing trusted header falls back to a conservative socket bucket without consulting XFF', () => {
  const resolveIp = createClientIpResolver({ TRUSTED_PROXY_MODE: 'render' });
  assert.equal(resolveIp(request({ 'x-forwarded-for': '192.0.2.10' })), 'socket:127.0.0.1');
  assert.equal(resolveIp(request({ 'x-forwarded-for': '192.0.2.11' })), 'socket:127.0.0.1');
  assert.equal(resolveIp(request({}, [], '::ffff:127.0.0.1')), 'socket:127.0.0.1');
  assert.equal(resolveIp({ headers: {} }), 'socket:unknown');
});
