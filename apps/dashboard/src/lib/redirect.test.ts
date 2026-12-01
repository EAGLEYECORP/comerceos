import { describe, expect, it } from 'vitest';
import { safeNextPath } from './redirect';
import { authErrorMessage, friendlyError } from './errors';

describe('safeNextPath', () => {
  it('keeps same-origin paths', () => {
    expect(safeNextPath('/w/luna/orders?tab=open')).toBe('/w/luna/orders?tab=open');
    expect(safeNextPath('/invite/abc')).toBe('/invite/abc');
  });
  it('rejects absolute, protocol-relative and malformed targets', () => {
    for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', 'w/luna', '/a\r\nLocation: x', '', null, undefined]) {
      expect(safeNextPath(bad as string, '/'), String(bad)).toBe('/');
    }
  });
});

describe('error mapping', () => {
  it('surfaces messages only for user-facing SQLSTATEs', () => {
    expect(friendlyError({ code: '23505', message: 'That workspace URL is already taken' })).toBe('That workspace URL is already taken');
    expect(friendlyError({ code: 'XX000', message: 'internal detail' })).toMatch(/something went wrong/i);
    expect(friendlyError(null)).toMatch(/something went wrong/i);
  });
  it('rewrites Supabase auth errors', () => {
    expect(authErrorMessage('Invalid login credentials')).toBe('Incorrect email or password.');
    expect(authErrorMessage('fetch failed')).toMatch(/can’t reach/i);
  });
});
