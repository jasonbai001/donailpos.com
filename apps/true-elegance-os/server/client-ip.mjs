import { isIP } from 'node:net';

function normalizedIp(value) {
  if (typeof value !== 'string' || value.length > 45 || value.includes('%')) return null;
  const ip = value.trim();
  const family = isIP(ip);
  if (family === 4) return ip;
  if (family !== 6) return null;
  const canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(canonical);
  if (!mapped) return canonical;
  const high = parseInt(mapped[1], 16), low = parseInt(mapped[2], 16);
  return `${high >>> 8}.${high & 255}.${low >>> 8}.${low & 255}`;
}

// Enable only for Render public ingress, where its Cloudflare edge overwrites
// CF-Connecting-IP. This does not verify proxy provenance on arbitrary hosts.
// X-Forwarded-For is never used, including when the trusted header is absent.
export function createClientIpResolver(env = {}) {
  const mode = env.TRUSTED_PROXY_MODE ?? 'none';
  if (!['none', 'render'].includes(mode)) throw new Error('Invalid TRUSTED_PROXY_MODE. Use none or render.');
  return req => {
    const fallback = `socket:${normalizedIp(req.socket?.remoteAddress) || 'unknown'}`;
    if (mode === 'none') return fallback;
    let copies = 0;
    for (let index = 0; index < (req.rawHeaders?.length || 0); index += 2) {
      if (String(req.rawHeaders[index]).toLowerCase() === 'cf-connecting-ip') copies++;
    }
    const value = req.headers?.['cf-connecting-ip'];
    if (copies > 1 || Array.isArray(value)) return null;
    if (value === undefined) return copies === 0 ? fallback : null;
    const ip = normalizedIp(value);
    return ip ? `render:${ip}` : null;
  };
}
