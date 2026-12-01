import { describe, expect, it } from 'vitest';
import { hashInput, stableStringify } from './hash';
import { sanitizeDescription } from '@commerceos/commerce';

describe('sanitizeDescription', () => {
  it('keeps structure, strips scripts, links, styles and attributes', () => {
    const out = sanitizeDescription('<h1>T</h1><p style="x" onclick="y">Hi <b>there</b> <a href="javascript:1">x</a></p><img src=x onerror=alert(1)><script>bad()</script><ul><li>a</li></ul>');
    expect(out).toBe('<h3>T</h3><p>Hi <strong>there</strong> x</p><ul><li>a</li></ul>');
  });
});

describe('hashing', () => {
  it('is key-order independent and ignores undefined', () => {
    expect(stableStringify({ b: 1, a: [2, { d: 3, c: undefined }] })).toBe('{"a":[2,{"d":3}],"b":1}');
    expect(hashInput('t', 'v', { a: 1, b: 2 }, {})).toBe(hashInput('t', 'v', { b: 2, a: 1 }, {}));
    expect(hashInput('t', 'v1', { a: 1 }, {})).not.toBe(hashInput('t', 'v2', { a: 1 }, {}));
  });
});
