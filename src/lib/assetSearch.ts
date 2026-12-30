import { parseDailyClose, parseMonthlyQuotes, yahooUrls, type DailyClose } from './assetPrices';
import type { ChartPayload, RatesFetcher } from './rates';

export interface SymbolMatch {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
}

interface SearchPayload {
  quotes?: Array<{ symbol?: unknown; shortname?: unknown; longname?: unknown; exchDisp?: unknown; exchange?: unknown; typeDisp?: unknown; quoteType?: unknown }>;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** Null when the answer is not a search result, such as a proxy error page. */
export function parseSymbolSearch(payload: SearchPayload): SymbolMatch[] | null {
  if (!Array.isArray(payload?.quotes)) return null;
  return payload.quotes.flatMap((quote) => {
    const symbol = text(quote.symbol);
    if (!symbol) return [];
    return [{ symbol, name: text(quote.longname) || text(quote.shortname) || symbol, exchange: text(quote.exchDisp) || text(quote.exchange), type: text(quote.typeDisp) || text(quote.quoteType) }];
  });
}

interface RequestOptions {
  fetcher?: RatesFetcher;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** First useful answer among the relay services and Yahoo itself; null when none of them works. */
async function firstAnswer<P, T>(path: string, parse: (payload: P) => T | null, options: RequestOptions): Promise<T | null> {
  const fetcher = options.fetcher ?? fetch;
  for (const url of yahooUrls(path)) {
    if (options.signal?.aborted) return null;
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, options.timeoutMs ?? 8000);
    options.signal?.addEventListener('abort', abort);
    try {
      const response = await fetcher(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      const result = response.ok ? parse((await response.json()) as P) : null;
      if (result) return result;
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
    }
  }
  return null;
}

/** Only the typed text is sent. */
export function searchSymbols(query: string, options: RequestOptions = {}): Promise<SymbolMatch[] | null> {
  return firstAnswer(`/v1/finance/search?q=${encodeURIComponent(query.trim())}&quotesCount=8&newsCount=0&listsCount=0`, parseSymbolSearch, options);
}

/** Currency and latest price of a symbol, for the user to confirm it is the right one. */
export async function fetchLatestQuote(symbol: string, options: RequestOptions = {}): Promise<{ currency: string; price: number } | null> {
  const quotes = await firstAnswer(`/v8/finance/chart/${encodeURIComponent(symbol)}?range=1mo&interval=1mo`, (payload: ChartPayload) => parseMonthlyQuotes(payload), options);
  const price = quotes && [...quotes.closes].sort(([a], [b]) => b.localeCompare(a))[0]?.[1];
  return quotes && price ? { currency: quotes.currency, price } : null;
}

/** Close of a symbol on a day, or on the last trading day of the week before it. */
export function fetchCloseOn(symbol: string, date: string, options: RequestOptions = {}): Promise<DailyClose | null> {
  const end = Date.parse(`${date}T00:00:00Z`) / 1000 + 86400;
  return firstAnswer(`/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${end - 7 * 86400}&period2=${end}&interval=1d`, (payload: ChartPayload) => parseDailyClose(payload, date), options);
}
