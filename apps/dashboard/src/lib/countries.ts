/** ISO 3166-1 alpha-2 codes for zone and tax pickers. */
export const COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CV CY CZ ' +
  'DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FO FR GA GB GD GE GF GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IN IQ IS IT ' +
  'JM JO JP KE KG KH KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MM MN MO MQ MR MT MU MV MW MX MY MZ NA NC NE NG ' +
  'NI NL NO NP NZ OM PA PE PF PG PH PK PL PR PT PY QA RE RO RS RW SA SB SC SE SG SI SK SL SM SN SO SR ST SV SZ TD TG TH TJ TL TM TN TO TR ' +
  'TT TW TZ UA UG US UY UZ VC VE VG VI VN VU WS XK YT ZA ZM ZW'
).split(' ');

export const EU_COUNTRIES = 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' ');

export function countryName(code: string, locale = 'en') {
  try { return new Intl.DisplayNames([locale, 'en'], { type: 'region' }).of(code) ?? code; } catch { return code; }
}

/** Standard VAT rates (basis points) offered as one-click suggestions. */
export const VAT_SUGGESTIONS: Record<string, { name: string; rate_bps: number }> = {
  FR: { name: 'TVA 20%', rate_bps: 2000 }, DE: { name: 'MwSt 19%', rate_bps: 1900 }, ES: { name: 'IVA 21%', rate_bps: 2100 },
  IT: { name: 'IVA 22%', rate_bps: 2200 }, BE: { name: 'TVA 21%', rate_bps: 2100 }, NL: { name: 'BTW 21%', rate_bps: 2100 },
  PT: { name: 'IVA 23%', rate_bps: 2300 }, IE: { name: 'VAT 23%', rate_bps: 2300 }, AT: { name: 'USt 20%', rate_bps: 2000 },
  GB: { name: 'VAT 20%', rate_bps: 2000 }, CH: { name: 'MWST 8.1%', rate_bps: 810 }, LU: { name: 'TVA 17%', rate_bps: 1700 },
  MA: { name: 'TVA 20%', rate_bps: 2000 }, TN: { name: 'TVA 19%', rate_bps: 1900 }, CA: { name: 'GST 5%', rate_bps: 500 },
  AU: { name: 'GST 10%', rate_bps: 1000 }, NZ: { name: 'GST 15%', rate_bps: 1500 },
};
