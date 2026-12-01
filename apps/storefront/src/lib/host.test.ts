import { describe, expect, it } from 'vitest';
import { normalizeHost } from './host';

const ROOT = 'commerceos.store';

describe('normalizeHost', () => {
  it('passes through store subdomains and custom domains', () => {
    expect(normalizeHost('alpha.commerceos.store', ROOT)).toBe('alpha.commerceos.store');
    expect(normalizeHost('Shop.Example.com:443', ROOT)).toBe('shop.example.com');
    expect(normalizeHost('example.com.', ROOT)).toBe('example.com');
  });
  it('maps *.localhost to store subdomains in development', () => {
    expect(normalizeHost('alpha.localhost:3001', ROOT)).toBe('alpha.commerceos.store');
    expect(normalizeHost('a.b.localhost', ROOT)).toBeNull();
  });
  it('rejects the bare root domain and junk', () => {
    for (const h of [null, '', 'localhost:3001', 'commerceos.store', 'www.commerceos.store', 'bad host', 'évil.com']) {
      expect(normalizeHost(h, ROOT), String(h)).toBeNull();
    }
  });
});
