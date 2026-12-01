import { describe, expect, it } from 'vitest';
import { isValidSlug, slugify } from './slug';

describe('slugify', () => {
  it('normalises names into URL-safe slugs', () => {
    expect(slugify('Luna Skin Co.')).toBe('luna-skin-co');
    expect(slugify('  Café   Crème! ')).toBe('cafe-creme');
    expect(slugify('A'.repeat(60))).toHaveLength(40);
  });
});

describe('isValidSlug', () => {
  it('accepts well-formed slugs', () => {
    expect(isValidSlug('luna-skin')).toBe(true);
    expect(isValidSlug('abc')).toBe(true);
  });
  it('rejects malformed or reserved slugs', () => {
    for (const s of ['ab', '-abc', 'abc-', 'a--b', 'Abc', 'a_b', 'admin', 'x'.repeat(41)]) {
      expect(isValidSlug(s), s).toBe(false);
    }
  });
});
