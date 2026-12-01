import { describe, expect, it } from 'vitest';
import { currencyDecimals, formatMoney, formatPriceRange, parseMoney, toMajorString } from './money';

describe('parseMoney', () => {
  it.each([
    ['49', 'EUR', 4900], ['49.9', 'EUR', 4990], ['49.90', 'EUR', 4990], ['49,90', 'EUR', 4990],
    ['1,299.00', 'USD', 129900], ['1.299,00', 'EUR', 129900], ['1 299,50', 'EUR', 129950], ['1,299', 'USD', 129900],
    ['€49', 'EUR', 4900], ['$ 12.5', 'USD', 1250], ['0', 'EUR', 0], ['.5', 'EUR', 50],
    ['1500', 'JPY', 1500], ['1,500', 'JPY', 1500], ['19.9999', 'EUR', 2000], ['1.299', 'EUR', 129900], ['0.1', 'EUR', 10],
    ['12.345', 'TND', 12345],
  ])('%s %s → %i', (input, currency, expected) => {
    expect(parseMoney(input, currency)).toBe(expected);
  });

  it.each(['', '  ', 'abc', '-5', '1.2.3,4,5x'])('rejects %j', (input) => {
    expect(parseMoney(input, 'EUR')).toBeNull();
  });

  it('never drifts like floats (0.1 + 0.2)', () => {
    expect(parseMoney('0.29', 'EUR')).toBe(29);
    expect(parseMoney('1.0050', 'EUR')).toBe(101); // half up on the first dropped digit
  });
});

describe('formatting', () => {
  it('knows currency decimals', () => {
    expect(currencyDecimals('EUR')).toBe(2);
    expect(currencyDecimals('JPY')).toBe(0);
    expect(currencyDecimals('TND')).toBe(3);
  });
  it('round-trips through inputs', () => {
    expect(toMajorString(4900, 'EUR')).toBe('49.00');
    expect(toMajorString(5, 'EUR')).toBe('0.05');
    expect(toMajorString(1500, 'JPY')).toBe('1500');
    expect(toMajorString(null, 'EUR')).toBe('');
    expect(parseMoney(toMajorString(129950, 'EUR'), 'EUR')).toBe(129950);
  });
  it('formats ranges', () => {
    expect(formatMoney(4900, 'EUR')).toBe('€49.00');
    expect(formatPriceRange(4900, 5400, 'EUR')).toBe('€49.00 – €54.00');
    expect(formatPriceRange(4900, 4900, 'EUR')).toBe('€49.00');
    expect(formatPriceRange(null, null, 'EUR')).toBe('—');
  });
});
