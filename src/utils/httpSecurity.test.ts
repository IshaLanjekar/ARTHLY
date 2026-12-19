import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getSecurityHeaders,
  isOriginAllowed,
  parseAllowedOrigins,
  resolveApiUrl,
  resolveSafeInternalPath,
} from './httpSecurity.ts';

test('parses strict CORS allowlist and rejects wildcard or malformed origins', () => {
  const allowed = parseAllowedOrigins(
    'https://arthly.vercel.app/, http://localhost:5173, *, javascript:alert(1), not-a-url, https://evil.com/path',
  );
  assert.deepEqual(allowed, ['https://arthly.vercel.app', 'http://localhost:5173']);
  assert.equal(isOriginAllowed('https://arthly.vercel.app', allowed), true);
  assert.equal(isOriginAllowed('https://evil.com', allowed), false);
  assert.equal(isOriginAllowed(undefined, allowed), false);
  assert.equal(isOriginAllowed('https://arthly.vercel.app', []), false);
});

test('produces safe HTTP security headers without breaking iframe previews', () => {
  const devHeaders = getSecurityHeaders(false);
  assert.equal(devHeaders['X-Content-Type-Options'], 'nosniff');
  assert.equal(devHeaders['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.equal(devHeaders['X-Frame-Options'], undefined);
  assert.equal(devHeaders['Strict-Transport-Security'], undefined);

  const prodHeaders = getSecurityHeaders(true);
  assert.ok(prodHeaders['Strict-Transport-Security']?.includes('max-age=31536000'));
});

test('validates safe internal post-login redirect paths', () => {
  assert.equal(resolveSafeInternalPath('/history'), '/history');
  assert.equal(resolveSafeInternalPath('/settings?tab=security'), '/settings?tab=security');
  assert.equal(resolveSafeInternalPath('//evil.com'), '/');
  assert.equal(resolveSafeInternalPath('https://evil.com'), '/');
  assert.equal(resolveSafeInternalPath('/\\evil.com'), '/');
  assert.equal(resolveSafeInternalPath('/ok\r\nLocation: https://evil.com'), '/');
  assert.equal(resolveSafeInternalPath(undefined), '/');
});

test('resolves optional cross-origin API base URL safely', () => {
  assert.equal(resolveApiUrl('/api/exports/csv', undefined), '/api/exports/csv');
  assert.equal(
    resolveApiUrl('/api/exports/csv', 'https://arthly-api.onrender.com/'),
    'https://arthly-api.onrender.com/api/exports/csv',
  );
  assert.equal(
    resolveApiUrl('/api/exports/csv', 'javascript:alert(1)'),
    '/api/exports/csv',
  );
  assert.equal(
    resolveApiUrl('https://other.example/foo', 'https://arthly-api.onrender.com'),
    'https://other.example/foo',
  );
});
