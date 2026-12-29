import { CURRENCIES, isCrypto } from './currencies';

export interface SparkPayload {
  spark?: {
    result?: Array<{
      symbol?: string;
      response?: Array<{ meta?: { regularMarketPrice?: number } }>;
    }>;
  };
}

export const YAHOO_CRYPTO_ALIASES: Record<string, string> = {
  MATIC: 'WMATIC-USD',
  UNI: 'UNI7083-USD',
  APT: 'APT21794-USD',
  PEPE: 'PEPE24478-USD',
  SUI: 'SUI20947-USD',
};

export const YAHOO_CODES = CURRENCIES.map((currency) => currency.code).filter((code) => code !== 'USD');

export function yahooSymbolFor(code: string): string | null {
  if (code === 'USD') return null;
  if (isCrypto(code)) return YAHOO_CRYPTO_ALIASES[code] ?? `${code}-USD`;
  return `USD${code}=X`;
}

export function yahooSymbolMap(codes: string[] = YAHOO_CODES): Record<string, string> {
  const map: Record<string, string> = {};
  for (const code of codes) {
    const symbol = yahooSymbolFor(code);
    if (symbol) map[code] = symbol;
  }
  return map;
}

export function parseSparkQuotes(payload: SparkPayload, symbolMap: Record<string, string>): Record<string, number> {
  const prices = new Map<string, number>();
  for (const item of payload.spark?.result ?? []) {
    const price = item.response?.[0]?.meta?.regularMarketPrice;
    if (item.symbol && typeof price === 'number' && Number.isFinite(price) && price > 0) {
      prices.set(item.symbol, price);
    }
  }
  const quotes: Record<string, number> = {};
  for (const [code, symbol] of Object.entries(symbolMap)) {
    const price = prices.get(symbol);
    if (price === undefined) continue;
    const usdValue = isCrypto(code) ? price : 1 / price;
    if (Number.isFinite(usdValue) && usdValue > 0) quotes[code] = usdValue;
  }
  return quotes;
}

export function buildRatesFromUsdQuotes(quotes: Record<string, number>, mainCurrency: string): Record<string, number> | null {
  const mainUsd = mainCurrency === 'USD' ? 1 : quotes[mainCurrency];
  if (!mainUsd || !Number.isFinite(mainUsd) || mainUsd <= 0) return null;
  const rates: Record<string, number> = {};
  for (const currency of CURRENCIES) {
    const code = currency.code;
    if (code === mainCurrency) {
      rates[code] = 1;
      continue;
    }
    const usd = code === 'USD' ? 1 : quotes[code];
    if (typeof usd === 'number' && Number.isFinite(usd) && usd > 0) {
      rates[code] = usd / mainUsd;
    }
  }
  return rates;
}

export function mergeRates(current: Record<string, number>, updates: Record<string, number>, mainCurrency: string): Record<string, number> {
  const merged = { ...current };
  for (const [code, rate] of Object.entries(updates)) {
    if (Number.isFinite(rate) && rate > 0) merged[code] = rate;
  }
  merged[mainCurrency] = 1;
  return merged;
}

export type RatesFetcher = (input: string, init?: RequestInit) => Promise<Response>;

function sparkUrls(symbols: string[]): string[] {
  const query = `symbols=${encodeURIComponent(symbols.join(','))}&range=1d&interval=1d`;
  const targets = [
    `https://query2.finance.yahoo.com/v7/finance/spark?${query}`,
    `https://query1.finance.yahoo.com/v7/finance/spark?${query}`,
  ];
  const urls: string[] = [];
  for (const target of targets) {
    urls.push(`https://proxy.cors.dev/?url=${encodeURIComponent(target)}`);
    urls.push(`https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`);
    urls.push(target);
  }
  return urls;
}

export async function fetchYahooQuotes(
  codes: string[] = YAHOO_CODES,
  options: { fetcher?: RatesFetcher; signal?: AbortSignal; timeoutMs?: number; chunkSize?: number } = {},
): Promise<Record<string, number>> {
  const fetcher = options.fetcher ?? fetch;
  const chunkSize = options.chunkSize ?? 12;
  const timeoutMs = options.timeoutMs ?? 15000;
  const symbolMap = yahooSymbolMap(codes);
  const entries = Object.entries(symbolMap);
  const quotes: Record<string, number> = {};
  let succeeded = 0;

  for (let index = 0; index < entries.length; index += chunkSize) {
    const chunk = entries.slice(index, index + chunkSize);
    const chunkMap = Object.fromEntries(chunk);
    const symbols = chunk.map(([, symbol]) => symbol);
    let payload: SparkPayload | null = null;
    for (const url of sparkUrls(symbols)) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const onAbort = () => controller.abort();
        options.signal?.addEventListener('abort', onAbort);
        try {
          const response = await fetcher(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
          if (!response.ok) continue;
          const data = (await response.json()) as SparkPayload;
          if (data?.spark?.result?.length) {
            payload = data;
            break;
          }
        } finally {
          clearTimeout(timer);
          options.signal?.removeEventListener('abort', onAbort);
        }
      } catch {
        continue;
      }
    }
    if (!payload) continue;
    succeeded++;
    Object.assign(quotes, parseSparkQuotes(payload, chunkMap));
  }

  if (succeeded === 0) throw new Error('Yahoo Finance unavailable');
  return quotes;
}

export interface ChartPayload {
  chart?: {
    result?: Array<{
      meta?: { symbol?: string; currency?: string; gmtoffset?: number; regularMarketPrice?: number };
      timestamp?: number[];
      indicators?: { quote?: Array<{ close?: Array<number | null> }> };
    }>;
    error?: { code?: string; description?: string } | null;
  };
}

export interface HistoricalQuote {
  close: number;
  date: string;
}

export interface DatedRatesResult {
  rates: Record<string, number>;
  requestedDate: string;
  quoteDate: string;
  stale: boolean;
}

export interface DatedRatesOptions {
  fetcher?: RatesFetcher;
  signal?: AbortSignal;
  timeoutMs?: number;
  today?: string;
}

const historicalCache = new Map<string, HistoricalQuote>();

export function clearHistoricalRatesCache(): void {
  historicalCache.clear();
}

function localDateISO(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function epochSeconds(date: string, offsetDays: number): number {
  const [year, month, day] = date.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day + offsetDays) / 1000);
}

export function parseChartBar(payload: ChartPayload, requestedDate: string): HistoricalQuote | null {
  const result = payload.chart?.result?.[0];
  const timestamps = result?.timestamp;
  const closes = result?.indicators?.quote?.[0]?.close;
  if (!Array.isArray(timestamps) || !Array.isArray(closes)) return null;
  let best: HistoricalQuote | null = null;
  for (let index = 0; index < timestamps.length; index++) {
    const timestamp = timestamps[index];
    const close = closes[index];
    if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) continue;
    if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) continue;
    const barDate = new Date(timestamp * 1000).toISOString().slice(0, 10);
    if (barDate > requestedDate) continue;
    if (!best || barDate >= best.date) best = { close, date: barDate };
  }
  return best;
}

function chartUrls(symbol: string, date: string): string[] {
  const query = `period1=${epochSeconds(date, -10)}&period2=${epochSeconds(date, 1)}&interval=1d`;
  const encoded = encodeURIComponent(symbol);
  const targets = [
    `https://query1.finance.yahoo.com/v8/finance/chart/${encoded}?${query}`,
    `https://query2.finance.yahoo.com/v8/finance/chart/${encoded}?${query}`,
  ];
  const urls: string[] = [];
  for (const target of targets) {
    urls.push(`https://proxy.cors.dev/?url=${encodeURIComponent(target)}`);
    urls.push(`https://api.allorigins.win/raw?url=${encodeURIComponent(target)}`);
    urls.push(target);
  }
  return urls;
}

export async function fetchHistoricalQuote(
  code: string,
  date: string,
  options: { fetcher?: RatesFetcher; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<HistoricalQuote | null> {
  if (code === 'USD') return { close: 1, date };
  const symbol = yahooSymbolFor(code);
  if (!symbol) return null;
  const key = `${symbol}|${date}`;
  const cached = historicalCache.get(key);
  if (cached) return cached;
  const fetcher = options.fetcher ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15000;
  for (const url of chartUrls(symbol, date)) {
    if (options.signal?.aborted) return null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const onAbort = () => controller.abort();
      options.signal?.addEventListener('abort', onAbort);
      try {
        const response = await fetcher(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
        if (!response.ok) continue;
        const payload = (await response.json()) as ChartPayload;
        const bar = parseChartBar(payload, date);
        if (bar) {
          historicalCache.set(key, bar);
          return bar;
        }
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', onAbort);
      }
    } catch {
      continue;
    }
  }
  return null;
}

export async function resolveDatedRates(
  requestedDate: string,
  mainCurrency: string,
  currentRates: Record<string, number>,
  codes: string[],
  options: DatedRatesOptions = {},
): Promise<DatedRatesResult> {
  const today = options.today ?? localDateISO(new Date());
  const base = { ...currentRates, [mainCurrency]: 1 };
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate);
  if (!validDate || requestedDate >= today) {
    return { rates: base, requestedDate, quoteDate: today, stale: false };
  }
  const known = new Set(CURRENCIES.map((currency) => currency.code));
  const needed = Array.from(new Set([mainCurrency, ...codes])).filter((code) => known.has(code));
  const quotes: Record<string, number> = { USD: 1 };
  const fetched = await Promise.all(
    needed
      .filter((code) => code !== 'USD')
      .map(async (code) => ({ code, bar: await fetchHistoricalQuote(code, requestedDate, options) })),
  );
  const quoteDates: string[] = [];
  let missing = 0;
  for (const { code, bar } of fetched) {
    if (!bar) {
      missing++;
      continue;
    }
    const usdValue = isCrypto(code) ? bar.close : 1 / bar.close;
    if (Number.isFinite(usdValue) && usdValue > 0) {
      quotes[code] = usdValue;
      quoteDates.push(bar.date);
    } else {
      missing++;
    }
  }
  const dated = buildRatesFromUsdQuotes(quotes, mainCurrency);
  if (!dated) {
    return { rates: base, requestedDate, quoteDate: requestedDate, stale: true };
  }
  const rates = mergeRates(base, dated, mainCurrency);
  quoteDates.sort();
  const quoteDate = quoteDates.length > 0 ? quoteDates[quoteDates.length - 1] : requestedDate;
  return { rates, requestedDate, quoteDate, stale: missing > 0 };
}
