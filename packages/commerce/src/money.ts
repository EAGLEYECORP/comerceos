/**
 * Money is stored as integer minor units (cents) + ISO-4217 code (docs/02-database-schema.md §2.1).
 * These helpers convert between what people type and what we store, per currency.
 */

export function currencyDecimals(currency: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/**
 * Parses user input like "49", "49.9", "1,299.00", "1.299,00", "1 299,50" or "€49" into minor units.
 * Rules: with both "." and "," present, the last one is the decimal separator. With one kind,
 * a single separator followed by exactly 3 digits is a thousands separator ("1,299"), unless the
 * currency itself has 3 decimals (TND "12.345"); repeated separators are thousands. Rounds half up
 * on the first extra digit. Returns null for empty, negative or malformed input. No floating point.
 */
export function parseMoney(input: string, currency: string): number | null {
  const decimals = currencyDecimals(currency);
  const s = input.trim().replace(/[^\d.,\s'-]/g, '').replace(/[\s']/g, '');
  if (!s || s.includes('-') || !/^[\d.,]+$/.test(s)) return null;

  const dots = s.split('.').length - 1;
  const commas = s.split(',').length - 1;
  let decimalSep: '.' | ',' | null = null;
  if (dots && commas) {
    decimalSep = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    if ((decimalSep === '.' ? dots : commas) !== 1) return null;
  } else if (dots + commas === 1) {
    const sep = dots ? '.' : ',';
    const tail = s.length - s.indexOf(sep) - 1;
    decimalSep = tail === 3 && decimals !== 3 ? null : sep;
  }

  let whole = s;
  let frac = '';
  if (decimalSep) {
    const i = s.lastIndexOf(decimalSep);
    whole = s.slice(0, i);
    frac = s.slice(i + 1);
  }
  whole = whole.replace(/[.,]/g, '');
  if (!/^\d*$/.test(whole) || !/^\d*$/.test(frac) || (whole === '' && frac === '')) return null;

  let roundUp = false;
  if (frac.length > decimals) {
    roundUp = Number(frac[decimals]) >= 5;
    frac = frac.slice(0, decimals);
  }
  const units = BigInt(whole || '0') * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, '0') || '0') + (roundUp ? 1n : 0n);
  if (units > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(units);
}

/** Minor units → plain decimal string for inputs ("4900" EUR → "49.00"). */
export function toMajorString(minor: number | null | undefined, currency: string): string {
  if (minor == null) return '';
  const decimals = currencyDecimals(currency);
  if (decimals === 0) return String(minor);
  const neg = minor < 0;
  const abs = Math.abs(minor).toString().padStart(decimals + 1, '0');
  return `${neg ? '-' : ''}${abs.slice(0, -decimals)}.${abs.slice(-decimals)}`;
}

/** Minor units → localised display ("€49.00"). */
export function formatMoney(minor: number, currency: string, locale = 'en'): string {
  const decimals = currencyDecimals(currency);
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(minor / 10 ** decimals);
}

export function formatPriceRange(min: number | null | undefined, max: number | null | undefined, currency: string, locale = 'en'): string {
  if (min == null) return '—';
  if (max == null || max === min) return formatMoney(min, currency, locale);
  return `${formatMoney(min, currency, locale)} – ${formatMoney(max, currency, locale)}`;
}
