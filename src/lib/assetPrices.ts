import type { AssetPrice, InvestmentAsset } from '../types';
import { isCrypto } from './currencies';
import { todayISO } from './date';
import { monthEnd } from './investments';
import { yahooSymbolFor, type ChartPayload, type RatesFetcher } from './rates';

/** Exchanges that quote in a hundredth of the currency. */
const MINOR_UNITS: Record<string, string> = { GBp: 'GBP', GBX: 'GBP', ZAc: 'ZAR', ILA: 'ILS' };

export interface MonthlyQuotes {
  currency: string;
  /** Month key to closing price; the current month holds the latest price. */
  closes: Map<string, number>;
}

export type PriceFailure = 'unavailable' | 'currency';

export function parseMonthlyQuotes(payload: ChartPayload, today = todayISO()): MonthlyQuotes | null {
  const result = payload.chart?.result?.[0];
  if (!result) return null;
  const quoted = result.meta?.currency ?? '';
  const divisor = MINOR_UNITS[quoted] ? 100 : 1;
  const offset = result.meta?.gmtoffset ?? 0;
  const closes = new Map<string, number>();
  const bars = result.indicators?.quote?.[0]?.close ?? [];
  const month = today.slice(0, 7);
  (result.timestamp ?? []).forEach((timestamp, index) => {
    const close = bars[index];
    if (typeof timestamp !== 'number' || typeof close !== 'number' || !Number.isFinite(close) || close <= 0) return;
    const key = new Date((timestamp + offset) * 1000).toISOString().slice(0, 7);
    if (key <= month) closes.set(key, close / divisor);
  });
  const latest = result.meta?.regularMarketPrice;
  if (typeof latest === 'number' && Number.isFinite(latest) && latest > 0) closes.set(month, latest / divisor);
  return closes.size > 0 ? { currency: MINOR_UNITS[quoted] ?? quoted, closes } : null;
}

export interface DailyClose {
  currency: string;
  price: number;
  date: string;
}

/** Last daily close up to `date`. */
export function parseDailyClose(payload: ChartPayload, date: string): DailyClose | null {
  const result = payload.chart?.result?.[0];
  if (!result) return null;
  const quoted = result.meta?.currency ?? '';
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  let last: DailyClose | null = null;
  (result.timestamp ?? []).forEach((timestamp, index) => {
    const close = closes[index];
    if (typeof timestamp !== 'number' || typeof close !== 'number' || !(close > 0)) return;
    const day = new Date((timestamp + (result.meta?.gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10);
    if (day <= date && (!last || day >= last.date)) last = { currency: MINOR_UNITS[quoted] ?? quoted, price: close / (MINOR_UNITS[quoted] ? 100 : 1), date: day };
  });
  return last;
}

/** Browsers cannot read Yahoo directly in most cases, so relay services are tried first. */
export function yahooUrls(path: string): string[] {
  return ['query1', 'query2'].flatMap((host) => {
    const target = `https://${host}.finance.yahoo.com${path}`;
    return [`https://proxy.cors.dev/?url=${encodeURIComponent(target)}`, `https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`, target];
  });
}

function monthlyUrls(symbol: string, from: string): string[] {
  const start = Math.floor(Date.parse(`${from.slice(0, 7)}-01T00:00:00Z`) / 1000) - 5 * 86400;
  return yahooUrls(`/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${start}&period2=${Math.floor(Date.now() / 1000)}&interval=1mo`);
}

/** Only the symbol and the period are sent, never quantities or amounts. */
export async function fetchMonthlyQuotes(symbol: string, from: string, options: { fetcher?: RatesFetcher; timeoutMs?: number; today?: string } = {}): Promise<MonthlyQuotes | null> {
  const fetcher = options.fetcher ?? fetch;
  for (const url of monthlyUrls(symbol, from)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
    try {
      const response = await fetcher(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!response.ok) continue;
      const quotes = parseMonthlyQuotes((await response.json()) as ChartPayload, options.today);
      if (quotes) return quotes;
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export type CurrencyQuotes = (code: string) => Promise<Map<string, number> | 'usd' | null>;

/** Monthly USD value of each currency, fetched once per code. */
export function currencyQuotes(from: string, options: { fetcher?: RatesFetcher; today?: string } = {}): CurrencyQuotes {
  const cache = new Map<string, ReturnType<CurrencyQuotes>>();
  return (code) => {
    let pending = cache.get(code);
    if (!pending) {
      const symbol = yahooSymbolFor(code);
      pending = symbol
        ? fetchMonthlyQuotes(symbol, from, options).then((quotes) =>
            quotes ? new Map([...quotes.closes].map(([month, close]) => [month, isCrypto(code) ? close : 1 / close])) : null,
          )
        : Promise.resolve('usd' as const);
      cache.set(code, pending);
    }
    return pending;
  };
}

/** Monthly prices of one asset, with the exchange rate of each month when its currency is not the main one. */
export async function fetchAssetPrices(
  asset: Pick<InvestmentAsset, 'symbol' | 'currency'>,
  mainCurrency: string,
  from: string,
  currencies: CurrencyQuotes,
  options: { fetcher?: RatesFetcher; today?: string } = {},
): Promise<{ prices: AssetPrice[] } | { failure: PriceFailure }> {
  const today = options.today ?? todayISO();
  const quotes = asset.symbol ? await fetchMonthlyQuotes(asset.symbol, from, { ...options, today }) : null;
  if (!quotes) return { failure: 'unavailable' };
  if (quotes.currency && quotes.currency !== asset.currency) return { failure: 'currency' };
  const foreign = asset.currency !== mainCurrency;
  const [own, main] = foreign ? await Promise.all([currencies(asset.currency), currencies(mainCurrency)]) : [null, null];
  const usd = (source: typeof own, month: string) => (source === 'usd' ? 1 : source?.get(month));
  const prices = [...quotes.closes].map(([month, price]) => {
    const point: AssetPrice = { date: monthEnd(month, today), price };
    const ownUsd = usd(own, month);
    const mainUsd = usd(main, month);
    if (ownUsd && mainUsd) point.rate = ownUsd / mainUsd;
    return point;
  });
  return { prices: prices.sort((a, b) => a.date.localeCompare(b.date)) };
}

/** Replaces the automatic prices and keeps the ones typed by the user. */
export function mergeAssetPrices(current: AssetPrice[], fetched: AssetPrice[]): AssetPrice[] {
  const manual = current.filter((point) => point.manual);
  const manualDates = new Set(manual.map((point) => point.date));
  return [...manual, ...fetched.filter((point) => !manualDates.has(point.date))].sort((a, b) => a.date.localeCompare(b.date));
}
