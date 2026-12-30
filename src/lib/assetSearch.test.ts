import { describe, expect, it } from 'vitest';
import { fetchCloseOn, fetchLatestQuote, parseSymbolSearch, searchSymbols } from './assetSearch';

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

  it('reads the close of the expiration day, not the current price', async () => {
    const at = (day: string) => Date.parse(`${day}T13:00:00Z`) / 1000;
    const payload = { chart: { result: [{ meta: { currency: 'BRL', regularMarketPrice: 50 }, timestamp: [at('2026-11-18'), at('2026-11-19'), at('2026-11-20'), at('2026-11-23')], indicators: { quote: [{ close: [41, 42, null, 44] }] } }] } };
    let url = '';
    const found = await fetchCloseOn('PETR4.SA', '2026-11-20', { fetcher: async (address) => { url = decodeURIComponent(String(address)); return reply(payload); } });
    expect(found).toEqual({ currency: 'BRL', price: 42, date: '2026-11-19' });
    expect(url).toContain('interval=1d');
  });

  it('returns the currency and latest price, in the main unit', async () => {
    const payload = { chart: { result: [{ meta: { currency: 'GBp', regularMarketPrice: 250 }, timestamp: [], indicators: { quote: [{ close: [] }] } }] } };
    expect(await fetchLatestQuote('VOD.L', { fetcher: async () => reply(payload) })).toEqual({ currency: 'GBP', price: 2.5 });
  });
});
