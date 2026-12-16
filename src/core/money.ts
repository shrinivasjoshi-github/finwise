// Money is always stored as an integer number of minor units (paise, cents).
// Never use floating point for stored amounts.

export type NumberFormat = 'en-IN' | 'en-US' | 'de-DE';

export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'AED', symbol: 'AED ', name: 'UAE Dirham' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
];

export interface FormatOptions {
  currency: string;
  numberFormat: NumberFormat;
  hideDecimals: boolean;
}

export const DEFAULT_FORMAT: FormatOptions = { currency: 'INR', numberFormat: 'en-IN', hideDecimals: true };

export function currencySymbol(code: string): string {
  return CURRENCIES.find((c) => c.code === code)?.symbol ?? code + ' ';
}

/** Group an integer string by the chosen convention. */
function group(intPart: string, fmt: NumberFormat): string {
  const sep = fmt === 'de-DE' ? '.' : ',';
  if (intPart.length <= 3) return intPart;
  if (fmt === 'en-IN') {
    const last3 = intPart.slice(-3);
    let rest = intPart.slice(0, -3);
    const parts: string[] = [];
    while (rest.length > 2) {
      parts.unshift(rest.slice(-2));
      rest = rest.slice(0, -2);
    }
    if (rest) parts.unshift(rest);
    return parts.join(sep) + sep + last3;
  }
  const parts: string[] = [];
  let s = intPart;
  while (s.length > 3) {
    parts.unshift(s.slice(-3));
    s = s.slice(0, -3);
  }
  parts.unshift(s);
  return parts.join(sep);
}

/** Format minor units as text, e.g. 14000050 → "₹1,40,000.50". Deterministic (no Intl), so it is identical on every OS. */
export function formatMoney(
  minor: number,
  opts: Partial<FormatOptions> & { symbol?: boolean; forceDecimals?: boolean; sign?: boolean } = {},
): string {
  const o = { ...DEFAULT_FORMAT, ...opts };
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const showDec = o.forceDecimals || !o.hideDecimals;
  let intPart: string;
  let dec = '';
  if (showDec) {
    intPart = Math.floor(abs / 100).toString();
    dec = (o.numberFormat === 'de-DE' ? ',' : '.') + (abs % 100).toString().padStart(2, '0');
  } else {
    intPart = Math.round(abs / 100).toString();
  }
  const sym = opts.symbol === false ? '' : currencySymbol(o.currency);
  const signStr = neg ? '−' : opts.sign && minor > 0 ? '+' : '';
  return signStr + sym + group(intPart, o.numberFormat) + dec;
}

/** Short form for charts: 1.4L / 45k (INR) or 1.4M / 45k. */
export function formatShort(minor: number, opts: Partial<FormatOptions> = {}): string {
  const o = { ...DEFAULT_FORMAT, ...opts };
  const v = minor / 100;
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (o.numberFormat === 'en-IN') {
    if (a >= 1e7) return sign + (a / 1e7).toFixed(1) + 'Cr';
    if (a >= 1e5) return sign + (a / 1e5).toFixed(1) + 'L';
  } else if (a >= 1e6) return sign + (a / 1e6).toFixed(1) + 'M';
  if (a >= 1e3) return sign + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
  return sign + a.toFixed(0);
}

/**
 * Parse user input into minor units. Accepts "1,40,000", "140000.5", "1.40.000,50" (European),
 * a leading currency symbol, and a leading minus. Returns null if the text is not a number.
 */
export function parseMoney(text: string, numberFormat: NumberFormat = 'en-IN'): number | null {
  let s = text.trim().replace(/[₹$€£\s]|AED|S\$|A\$|C\$/g, '');
  if (!s) return null;
  let neg = false;
  if (/^[-−]/.test(s)) {
    neg = true;
    s = s.slice(1);
  }
  if (numberFormat === 'de-DE') s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  if (!/^\d*(\.\d{0,2})?$/.test(s) || s === '' || s === '.') return null;
  const [i, d = ''] = s.split('.');
  const minor = parseInt(i || '0', 10) * 100 + parseInt((d + '00').slice(0, 2), 10);
  return neg ? -minor : minor;
}
