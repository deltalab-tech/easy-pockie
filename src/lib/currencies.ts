import { getLanguage, getLocale, localeFor, normalizeLanguage, type Language } from './i18n';
import type { DecimalSeparator } from '../types';

export interface CurrencyInfo {
  code: string;
  symbol: string;
  /** In English; `currencyName` gives it in the user's language. */
  name: string;
  decimals: number;
  crypto?: boolean;
}

export const FIAT_CURRENCIES: CurrencyInfo[] = [
  { code: 'BRL', symbol: 'R$', name: 'Brazilian real', decimals: 2 },
  { code: 'USD', symbol: 'US$', name: 'US dollar', decimals: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
  { code: 'GBP', symbol: '£', name: 'British pound', decimals: 2 },
  { code: 'ARS', symbol: 'AR$', name: 'Argentine peso', decimals: 2 },
  { code: 'CLP', symbol: 'CL$', name: 'Chilean peso', decimals: 0 },
  { code: 'MXN', symbol: 'MX$', name: 'Mexican peso', decimals: 2 },
  { code: 'UYU', symbol: '$U', name: 'Uruguayan peso', decimals: 2 },
  { code: 'PYG', symbol: '₲', name: 'Paraguayan guarani', decimals: 0 },
  { code: 'BOB', symbol: 'Bs', name: 'Bolivian boliviano', decimals: 2 },
  { code: 'PEN', symbol: 'S/', name: 'Peruvian sol', decimals: 2 },
  { code: 'COP', symbol: 'CO$', name: 'Colombian peso', decimals: 2 },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian dollar', decimals: 2 },
  { code: 'AUD', symbol: 'A$', name: 'Australian dollar', decimals: 2 },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss franc', decimals: 2 },
  { code: 'JPY', symbol: '¥', name: 'Japanese yen', decimals: 0 },
  { code: 'CNY', symbol: 'CN¥', name: 'Chinese yuan', decimals: 2 },
  { code: 'INR', symbol: '₹', name: 'Indian rupee', decimals: 2 },
  { code: 'NOK', symbol: 'kr', name: 'Norwegian krone', decimals: 2 },
  { code: 'SEK', symbol: 'kr', name: 'Swedish krona', decimals: 2 },
  { code: 'DKK', symbol: 'kr', name: 'Danish krone', decimals: 2 },
  { code: 'PLN', symbol: 'zł', name: 'Polish zloty', decimals: 2 },
  { code: 'CZK', symbol: 'Kč', name: 'Czech koruna', decimals: 2 },
  { code: 'ZAR', symbol: 'R', name: 'South African rand', decimals: 2 },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand dollar', decimals: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore dollar', decimals: 2 },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong dollar', decimals: 2 },
  { code: 'KRW', symbol: '₩', name: 'South Korean won', decimals: 0 },
  { code: 'ILS', symbol: '₪', name: 'Israeli new shekel', decimals: 2 },
  { code: 'AED', symbol: 'د.إ', name: 'UAE dirham', decimals: 2 },
  { code: 'TRY', symbol: '₺', name: 'Turkish lira', decimals: 2 },
  { code: 'RON', symbol: 'lei', name: 'Romanian leu', decimals: 2 },
  { code: 'HUF', symbol: 'Ft', name: 'Hungarian forint', decimals: 2 },
];

export const CRYPTO_CURRENCIES: CurrencyInfo[] = [
  { code: 'BTC', symbol: '₿', name: 'Bitcoin', decimals: 8, crypto: true },
  { code: 'ETH', symbol: 'Ξ', name: 'Ethereum', decimals: 6, crypto: true },
  { code: 'USDT', symbol: '₮', name: 'Tether', decimals: 2, crypto: true },
  { code: 'USDC', symbol: 'USDC', name: 'USD Coin', decimals: 2, crypto: true },
  { code: 'BNB', symbol: 'BNB', name: 'BNB', decimals: 4, crypto: true },
  { code: 'SOL', symbol: 'SOL', name: 'Solana', decimals: 4, crypto: true },
  { code: 'XRP', symbol: 'XRP', name: 'XRP', decimals: 4, crypto: true },
  { code: 'ADA', symbol: 'ADA', name: 'Cardano', decimals: 2, crypto: true },
  { code: 'DOGE', symbol: 'Ð', name: 'Dogecoin', decimals: 4, crypto: true },
  { code: 'TRX', symbol: 'TRX', name: 'TRON', decimals: 2, crypto: true },
  { code: 'TON', symbol: 'TON', name: 'Toncoin', decimals: 4, crypto: true },
  { code: 'DOT', symbol: 'DOT', name: 'Polkadot', decimals: 4, crypto: true },
  { code: 'LTC', symbol: 'Ł', name: 'Litecoin', decimals: 8, crypto: true },
  { code: 'AVAX', symbol: 'AVAX', name: 'Avalanche', decimals: 4, crypto: true },
  { code: 'LINK', symbol: 'LINK', name: 'Chainlink', decimals: 4, crypto: true },
  { code: 'MATIC', symbol: 'MATIC', name: 'Polygon', decimals: 4, crypto: true },
  { code: 'SHIB', symbol: 'SHIB', name: 'Shiba Inu', decimals: 0, crypto: true },
  { code: 'BCH', symbol: 'BCH', name: 'Bitcoin Cash', decimals: 6, crypto: true },
  { code: 'XLM', symbol: 'XLM', name: 'Stellar', decimals: 4, crypto: true },
  { code: 'ATOM', symbol: 'ATOM', name: 'Cosmos', decimals: 4, crypto: true },
  { code: 'UNI', symbol: 'UNI', name: 'Uniswap', decimals: 4, crypto: true },
  { code: 'XMR', symbol: 'XMR', name: 'Monero', decimals: 6, crypto: true },
  { code: 'ETC', symbol: 'ETC', name: 'Ethereum Classic', decimals: 4, crypto: true },
  { code: 'FIL', symbol: 'FIL', name: 'Filecoin', decimals: 4, crypto: true },
  { code: 'NEAR', symbol: 'NEAR', name: 'NEAR Protocol', decimals: 4, crypto: true },
  { code: 'APT', symbol: 'APT', name: 'Aptos', decimals: 4, crypto: true },
  { code: 'ARB', symbol: 'ARB', name: 'Arbitrum', decimals: 4, crypto: true },
  { code: 'OP', symbol: 'OP', name: 'Optimism', decimals: 4, crypto: true },
  { code: 'ICP', symbol: 'ICP', name: 'Internet Computer', decimals: 4, crypto: true },
  { code: 'HBAR', symbol: 'HBAR', name: 'Hedera', decimals: 2, crypto: true },
  { code: 'VET', symbol: 'VET', name: 'VeChain', decimals: 2, crypto: true },
  { code: 'ALGO', symbol: 'ALGO', name: 'Algorand', decimals: 4, crypto: true },
  { code: 'AAVE', symbol: 'AAVE', name: 'Aave', decimals: 4, crypto: true },
  { code: 'MKR', symbol: 'MKR', name: 'Maker', decimals: 6, crypto: true },
  { code: 'SAND', symbol: 'SAND', name: 'The Sandbox', decimals: 4, crypto: true },
  { code: 'MANA', symbol: 'MANA', name: 'Decentraland', decimals: 4, crypto: true },
  { code: 'PEPE', symbol: 'PEPE', name: 'Pepe', decimals: 0, crypto: true },
  { code: 'SUI', symbol: 'SUI', name: 'Sui', decimals: 4, crypto: true },
  { code: 'INJ', symbol: 'INJ', name: 'Injective', decimals: 4, crypto: true },
  { code: 'XTZ', symbol: 'XTZ', name: 'Tezos', decimals: 4, crypto: true },
];

FIAT_CURRENCIES.sort((a, b) => a.code.localeCompare(b.code));
CRYPTO_CURRENCIES.sort((a, b) => a.code.localeCompare(b.code));

export const CURRENCIES: CurrencyInfo[] = [...FIAT_CURRENCIES, ...CRYPTO_CURRENCIES];

const BY_CODE = new Map(CURRENCIES.map((currency) => [currency.code, currency]));
const NAME_CACHE = new Map<string, string>();

export function currencyInfo(code: string): CurrencyInfo {
  return BY_CODE.get(code) ?? { code, symbol: code, name: code, decimals: 2 };
}

export function isCrypto(code: string): boolean {
  return Boolean(BY_CODE.get(code)?.crypto);
}

export function currencyName(code: string, lang: Language = getLanguage()): string {
  const normalized = normalizeLanguage(lang);
  const key = `${normalized}:${code}`;
  const cached = NAME_CACHE.get(key);
  if (cached) return cached;
  const info = currencyInfo(code);
  let name: string | undefined;
  if (!info.crypto) {
    try {
      name = new Intl.DisplayNames([localeFor(normalized)], { type: 'currency' }).of(code);
    } catch {
      name = undefined;
    }
  }
  const resolved = name || info.name || code;
  NAME_CACHE.set(key, resolved);
  return resolved;
}

export function roundAmount(value: number, code?: string): number {
  if (!Number.isFinite(value)) return value;
  const decimals = code ? Math.min(8, Math.max(2, currencyInfo(code).decimals)) : 8;
  const factor = 10 ** decimals;
  return Math.round((value + (value >= 0 ? Number.EPSILON : -Number.EPSILON)) * factor) / factor;
}

export const SATS_PER_BTC = 100_000_000;

let btcInSats = false;

export function setBitcoinInSats(enabled: boolean): void {
  btcInSats = enabled === true;
}

export function getBitcoinInSats(): boolean {
  return btcInSats;
}

let moneyValuesHidden = false;
export const HIDDEN_MONEY_VALUE = '••••••';

export function setMoneyValuesHidden(hidden: boolean): void {
  moneyValuesHidden = hidden === true;
}

export function areMoneyValuesHidden(): boolean {
  return moneyValuesHidden;
}

let decimalSeparator: DecimalSeparator = 'auto';

export function setDecimalSeparator(value: DecimalSeparator | undefined): void {
  decimalSeparator = value ?? 'auto';
}

/** Separators in use: the ones of the language, or swapped around when the user chose the other decimal separator. */
export function numberSeparators(locale: string = getLocale(), chosen: DecimalSeparator = decimalSeparator): { group: string; decimal: string } {
  let group = ',';
  let decimal = '.';
  try {
    const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
    group = parts.find((part) => part.type === 'group')?.value ?? ',';
    decimal = parts.find((part) => part.type === 'decimal')?.value ?? '.';
  } catch {
    // Keeps the English separators.
  }
  if (chosen === 'auto') return { group, decimal };
  const wanted = chosen === 'point' ? '.' : ',';
  return { group: group === wanted ? decimal : group, decimal: wanted };
}

function formatWithSeparators(formatter: Intl.NumberFormat, value: number): string {
  if (decimalSeparator === 'auto') return formatter.format(value);
  const separators = numberSeparators();
  return formatter
    .formatToParts(value)
    .map((part) => (part.type === 'group' || part.type === 'decimal' ? separators[part.type] : part.value))
    .join('');
}

export function formatMoney(amount: number, code: string, options: { compact?: boolean; raw?: boolean } = {}): string {
  if (moneyValuesHidden && options.raw !== true) return HIDDEN_MONEY_VALUE;
  return formatMoneyValue(amount, code, options);
}

export function formatMoneyValue(amount: number, code: string, options: { compact?: boolean } = {}): string {
  const info = currencyInfo(code);
  const locale = getLocale();
  const notation = options.compact ? 'compact' : 'standard';
  if (code === 'BTC' && btcInSats) {
    const sats = Math.round(amount * SATS_PER_BTC);
    try {
      const formatted = formatWithSeparators(new Intl.NumberFormat(locale, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
        notation,
      }), sats);
      return `${formatted} sats`;
    } catch {
      return `${sats} sats`;
    }
  }
  if (info.crypto) {
    try {
      const formatted = formatWithSeparators(new Intl.NumberFormat(locale, {
        minimumFractionDigits: options.compact ? 0 : info.decimals,
        maximumFractionDigits: options.compact ? 2 : info.decimals,
        notation,
      }), amount);
      return `${info.symbol} ${formatted}`;
    } catch {
      return `${info.symbol} ${amount.toFixed(info.decimals)}`;
    }
  }
  try {
    return formatWithSeparators(new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: info.decimals,
      maximumFractionDigits: info.decimals,
      notation,
    }), amount);
  } catch {
    return `${info.symbol} ${amount.toFixed(info.decimals)}`;
  }
}

export function formatNumber(amount: number, decimals = 2, minDecimals = decimals): string {
  try {
    return formatWithSeparators(new Intl.NumberFormat(getLocale(), { minimumFractionDigits: minDecimals, maximumFractionDigits: decimals }), amount);
  } catch {
    return amount.toFixed(decimals);
  }
}

/** `value` is a fraction: 0.1 becomes "+10.0%". */
export function formatPercent(value: number, options: { signed?: boolean; decimals?: number } = {}): string {
  const decimals = options.decimals ?? 1;
  const rounded = Number(value.toFixed(decimals + 2)) || 0;
  return formatWithSeparators(new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    signDisplay: options.signed ? 'exceptZero' : 'auto',
  }), rounded);
}

export const DEFAULT_RATES_TO_BRL: Record<string, number> = {
  BRL: 1,
  USD: 5.2,
  EUR: 5.65,
  GBP: 6.6,
  ARS: 0.0045,
  CLP: 0.0055,
  MXN: 0.28,
  UYU: 0.13,
  PYG: 0.0007,
  BOB: 0.75,
  PEN: 1.4,
  COP: 0.0013,
  CAD: 3.8,
  AUD: 3.4,
  CHF: 6.0,
  JPY: 0.034,
  CNY: 0.72,
  INR: 0.06,
  NOK: 0.48,
  SEK: 0.5,
  DKK: 0.76,
  PLN: 1.3,
  CZK: 0.23,
  ZAR: 0.28,
  NZD: 3.1,
  SGD: 3.9,
  HKD: 0.67,
  KRW: 0.0038,
  ILS: 1.4,
  AED: 1.42,
  TRY: 0.15,
  RON: 1.14,
  HUF: 0.014,
  BTC: 550000,
  ETH: 18000,
  USDT: 5.2,
  USDC: 5.2,
  BNB: 3300,
  SOL: 900,
  XRP: 11,
  ADA: 3.0,
  DOGE: 0.9,
  TRX: 1.5,
  TON: 18,
  DOT: 22,
  LTC: 550,
  AVAX: 120,
  LINK: 75,
  MATIC: 2.2,
  SHIB: 0.00007,
  BCH: 2300,
  XLM: 1.6,
  ATOM: 30,
  UNI: 45,
  XMR: 1100,
  ETC: 90,
  FIL: 15,
  NEAR: 15,
  APT: 45,
  ARB: 2.5,
  OP: 8,
  ICP: 45,
  HBAR: 0.9,
  VET: 0.2,
  ALGO: 0.9,
  AAVE: 1300,
  MKR: 8000,
  SAND: 1.5,
  MANA: 1.5,
  PEPE: 0.00005,
  SUI: 15,
  INJ: 80,
  XTZ: 4.5,
};

export function defaultRatesFor(mainCurrency: string): Record<string, number> {
  const mainInBrl = DEFAULT_RATES_TO_BRL[mainCurrency] ?? 1;
  const rates: Record<string, number> = {};
  for (const currency of CURRENCIES) {
    const inBrl = DEFAULT_RATES_TO_BRL[currency.code] ?? 1;
    rates[currency.code] = inBrl / mainInBrl;
  }
  rates[mainCurrency] = 1;
  return rates;
}
