import assert from 'node:assert/strict';

export function localApiOrigin(url) {
  const target = new URL(url);
  assert.ok(['http:', 'https:'].includes(target.protocol)
    && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
    && !target.username && !target.password && target.pathname === '/' && !target.search && !target.hash,
    'HISTAE_REAL_API_URL must be a loopback HTTP(S) origin.');
  return target.origin;
}
