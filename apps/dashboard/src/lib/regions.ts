/** Launch markets (docs/06-roadmap.md). Country → default currency. */
export const COUNTRIES: { code: string; name: string; currency: string }[] = [
  { code: 'FR', name: 'France', currency: 'EUR' },
  { code: 'BE', name: 'Belgium', currency: 'EUR' },
  { code: 'DE', name: 'Germany', currency: 'EUR' },
  { code: 'ES', name: 'Spain', currency: 'EUR' },
  { code: 'IT', name: 'Italy', currency: 'EUR' },
  { code: 'NL', name: 'Netherlands', currency: 'EUR' },
  { code: 'PT', name: 'Portugal', currency: 'EUR' },
  { code: 'CH', name: 'Switzerland', currency: 'CHF' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP' },
  { code: 'US', name: 'United States', currency: 'USD' },
  { code: 'CA', name: 'Canada', currency: 'CAD' },
  { code: 'MA', name: 'Morocco', currency: 'MAD' },
  { code: 'DZ', name: 'Algeria', currency: 'DZD' },
  { code: 'TN', name: 'Tunisia', currency: 'TND' },
  { code: 'SN', name: 'Senegal', currency: 'XOF' },
  { code: 'CI', name: 'Côte d’Ivoire', currency: 'XOF' },
  { code: 'AE', name: 'United Arab Emirates', currency: 'AED' },
  { code: 'SA', name: 'Saudi Arabia', currency: 'SAR' },
  { code: 'AU', name: 'Australia', currency: 'AUD' },
];

export const CURRENCIES = [...new Set(COUNTRIES.map((c) => c.currency).concat(['USD', 'EUR']))].sort();
