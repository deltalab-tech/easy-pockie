import { getLanguage, getLocale, localeFor, normalizeLanguage, type Language } from './i18n';

export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
  decimals: number;
  crypto?: boolean;
}

export const FIAT_CURRENCIES: CurrencyInfo[] = [
  { code: 'BRL', symbol: 'R$', name: 'Real brasileiro', decimals: 2 },
  { code: 'USD', symbol: 'US$', name: 'Dólar americano', decimals: 2 },
  { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
  { code: 'GBP', symbol: '£', name: 'Libra esterlina', decimals: 2 },
  { code: 'ARS', symbol: 'AR$', name: 'Peso argentino', decimals: 2 },
  { code: 'CLP', symbol: 'CL$', name: 'Peso chileno', decimals: 0 },
  { code: 'MXN', symbol: 'MX$', name: 'Peso mexicano', decimals: 2 },
  { code: 'UYU', symbol: '$U', name: 'Peso uruguaio', decimals: 2 },
  { code: 'PYG', symbol: '₲', name: 'Guarani paraguaio', decimals: 0 },
  { code: 'BOB', symbol: 'Bs', name: 'Boliviano', decimals: 2 },
  { code: 'PEN', symbol: 'S/', name: 'Sol peruano', decimals: 2 },
  { code: 'COP', symbol: 'CO$', name: 'Peso colombiano', decimals: 2 },
  { code: 'CAD', symbol: 'CA$', name: 'Dólar canadense', decimals: 2 },
  { code: 'AUD', symbol: 'A$', name: 'Dólar australiano', decimals: 2 },
  { code: 'CHF', symbol: 'CHF', name: 'Franco suíço', decimals: 2 },
  { code: 'JPY', symbol: '¥', name: 'Iene japonês', decimals: 0 },
  { code: 'CNY', symbol: 'CN¥', name: 'Yuan chinês', decimals: 2 },
  { code: 'INR', symbol: '₹', name: 'Rupia indiana', decimals: 2 },
  { code: 'NOK', symbol: 'kr', name: 'Coroa norueguesa', decimals: 2 },
  { code: 'SEK', symbol: 'kr', name: 'Coroa sueca', decimals: 2 },
  { code: 'DKK', symbol: 'kr', name: 'Coroa dinamarquesa', decimals: 2 },
  { code: 'PLN', symbol: 'zł', name: 'Zloty polonês', decimals: 2 },
  { code: 'CZK', symbol: 'Kč', name: 'Coroa tcheca', decimals: 2 },
  { code: 'ZAR', symbol: 'R', name: 'Rand sul-africano', decimals: 2 },
  { code: 'NZD', symbol: 'NZ$', name: 'Dólar neozelandês', decimals: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Dólar de Singapura', decimals: 2 },
  { code: 'HKD', symbol: 'HK$', name: 'Dólar de Hong Kong', decimals: 2 },
  { code: 'KRW', symbol: '₩', name: 'Won sul-coreano', decimals: 0 },
  { code: 'ILS', symbol: '₪', name: 'Novo shekel', decimals: 2 },
  { code: 'AED', symbol: 'د.إ', name: 'Dirham dos EAU', decimals: 2 },
  { code: 'TRY', symbol: '₺', name: 'Lira turca', decimals: 2 },
  { code: 'RON', symbol: 'lei', name: 'Leu romeno', decimals: 2 },
  { code: 'HUF', symbol: 'Ft', name: 'Florim húngaro', decimals: 2 },
];

const CRYPTO_NAMES: Record<string, Partial<Record<Language, string>>> = {
  BTC: { pt: 'Bitcoin', en: 'Bitcoin', es: 'Bitcoin' },
  ETH: { pt: 'Ethereum', en: 'Ethereum', es: 'Ethereum' },
  USDT: { pt: 'Tether', en: 'Tether', es: 'Tether' },
  USDC: { pt: 'USD Coin', en: 'USD Coin', es: 'USD Coin' },
  BNB: { pt: 'BNB', en: 'BNB', es: 'BNB' },
  SOL: { pt: 'Solana', en: 'Solana', es: 'Solana' },
  XRP: { pt: 'XRP', en: 'XRP', es: 'XRP' },
  ADA: { pt: 'Cardano', en: 'Cardano', es: 'Cardano' },
  DOGE: { pt: 'Dogecoin', en: 'Dogecoin', es: 'Dogecoin' },
  TRX: { pt: 'TRON', en: 'TRON', es: 'TRON' },
  TON: { pt: 'Toncoin', en: 'Toncoin', es: 'Toncoin' },
  DOT: { pt: 'Polkadot', en: 'Polkadot', es: 'Polkadot' },
  LTC: { pt: 'Litecoin', en: 'Litecoin', es: 'Litecoin' },
  AVAX: { pt: 'Avalanche', en: 'Avalanche', es: 'Avalanche' },
  LINK: { pt: 'Chainlink', en: 'Chainlink', es: 'Chainlink' },
  MATIC: { pt: 'Polygon', en: 'Polygon', es: 'Polygon' },
  SHIB: { pt: 'Shiba Inu', en: 'Shiba Inu', es: 'Shiba Inu' },
  BCH: { pt: 'Bitcoin Cash', en: 'Bitcoin Cash', es: 'Bitcoin Cash' },
  XLM: { pt: 'Stellar', en: 'Stellar', es: 'Stellar' },
  ATOM: { pt: 'Cosmos', en: 'Cosmos', es: 'Cosmos' },
  UNI: { pt: 'Uniswap', en: 'Uniswap', es: 'Uniswap' },
  XMR: { pt: 'Monero', en: 'Monero', es: 'Monero' },
  ETC: { pt: 'Ethereum Classic', en: 'Ethereum Classic', es: 'Ethereum Classic' },
  FIL: { pt: 'Filecoin', en: 'Filecoin', es: 'Filecoin' },
  NEAR: { pt: 'NEAR Protocol', en: 'NEAR Protocol', es: 'NEAR Protocol' },
  APT: { pt: 'Aptos', en: 'Aptos', es: 'Aptos' },
  ARB: { pt: 'Arbitrum', en: 'Arbitrum', es: 'Arbitrum' },
  OP: { pt: 'Optimism', en: 'Optimism', es: 'Optimism' },
  ICP: { pt: 'Internet Computer', en: 'Internet Computer', es: 'Internet Computer' },
  HBAR: { pt: 'Hedera', en: 'Hedera', es: 'Hedera' },
  VET: { pt: 'VeChain', en: 'VeChain', es: 'VeChain' },
  ALGO: { pt: 'Algorand', en: 'Algorand', es: 'Algorand' },
  AAVE: { pt: 'Aave', en: 'Aave', es: 'Aave' },
  MKR: { pt: 'Maker', en: 'Maker', es: 'Maker' },
  SAND: { pt: 'The Sandbox', en: 'The Sandbox', es: 'The Sandbox' },
  MANA: { pt: 'Decentraland', en: 'Decentraland', es: 'Decentraland' },
  PEPE: { pt: 'Pepe', en: 'Pepe', es: 'Pepe' },
  SUI: { pt: 'Sui', en: 'Sui', es: 'Sui' },
  INJ: { pt: 'Injective', en: 'Injective', es: 'Injective' },
  XTZ: { pt: 'Tezos', en: 'Tezos', es: 'Tezos' },
};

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
  const cryptoName = CRYPTO_NAMES[code];
  if (cryptoName) {
    name = cryptoName[normalized] ?? cryptoName.en;
  } else {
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

export function numberSeparators(locale: string = getLocale()): { group: string; decimal: string } {
  try {
    const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
    const group = parts.find((part) => part.type === 'group')?.value ?? ',';
    const decimal = parts.find((part) => part.type === 'decimal')?.value ?? '.';
    return { group, decimal };
  } catch {
    return { group: ',', decimal: '.' };
  }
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
      const formatted = new Intl.NumberFormat(locale, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
        notation,
      }).format(sats);
      return `${formatted} sats`;
    } catch {
      return `${sats} sats`;
    }
  }
  if (info.crypto) {
    try {
      const formatted = new Intl.NumberFormat(locale, {
        minimumFractionDigits: options.compact ? 0 : info.decimals,
        maximumFractionDigits: options.compact ? 2 : info.decimals,
        notation,
      }).format(amount);
      return `${info.symbol} ${formatted}`;
    } catch {
      return `${info.symbol} ${amount.toFixed(info.decimals)}`;
    }
  }
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: info.decimals,
      maximumFractionDigits: info.decimals,
      notation,
    }).format(amount);
  } catch {
    return `${info.symbol} ${amount.toFixed(info.decimals)}`;
  }
}

export function formatNumber(amount: number, decimals = 2): string {
  try {
    return new Intl.NumberFormat(getLocale(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(amount);
  } catch {
    return amount.toFixed(decimals);
  }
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
