import { describe, expect, it } from 'vitest';
import { fetchLatestQuote, parseSymbolSearch, searchSymbols } from './assetSearch';

const reply = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;

describe('symbol search', () => {
  it('reads the results and ignores incomplete ones', () => {
    expect(parseSymbolSearch({ quotes: [{ symbol: 'PETR4.SA', shortname: 'PETROBRAS PN', longname: 'Petrobras', exchDisp: 'São Paulo', typeDisp: 'Equity' }, { shortname: 'No symbol' }, { symbol: 'X' }] })).toEqual([
      { symbol: 'PETR4.SA', name: 'Petrobras', exchange: 'São Paulo', type: 'Equity' },
      { symbol: 'X', name: 'X', exchange: '', type: '' },
    ]);
    expect(parseSymbolSearch({})).toBeNull();
  });

  it('tries the next address when one fails, and tells failure from no results', async () => {
    const urls: string[] = [];
    const found = await searchSymbols(' s&p 500 ', {
      fetcher: async (url) => {
        urls.push(String(url));
        return urls.length === 1 ? reply({}, false) : reply({ quotes: [] });
      },
    });
    expect(found).toEqual([]);
    expect(urls).toHaveLength(2);
    expect(decodeURIComponent(urls[0])).toContain('q=s%26p%20500&');
    expect(await searchSymbols('x', { fetcher: async () => { throw new Error('offline'); } })).toBeNull();
  });

  it('returns the currency and latest price, in the main unit', async () => {
    const payload = { chart: { result: [{ meta: { currency: 'GBp', regularMarketPrice: 250 }, timestamp: [], indicators: { quote: [{ close: [] }] } }] } };
    expect(await fetchLatestQuote('VOD.L', { fetcher: async () => reply(payload) })).toEqual({ currency: 'GBP', price: 2.5 });
  });
});
