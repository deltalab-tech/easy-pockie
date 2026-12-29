import { describe, expect, it } from 'vitest';
import type { InvestmentAsset, InvestmentOperation } from '../types';
import { createInitialState } from '../data/defaults';
import { LANGUAGES, loadLanguage } from './i18n';
import { withClosings } from './investments';
import { investmentsToCsv } from './investmentsCsv';

const state = createInitialState('BRL', 'en');
state.settings.rates = { ...state.settings.rates, BRL: 1, USD: 5 };
state.accounts = [{ id: 'usd', name: 'Broker', type: 'investment', currency: 'USD', initialBalance: 0, color: '', icon: '' }];
const stamp = { createdAt: 1, updatedAt: 1 };
const asset = (id: string, extra: Partial<InvestmentAsset>): InvestmentAsset => ({ id, kind: 'stock', name: id, currency: 'USD', accountId: 'usd', autoPrice: false, prices: [], ...stamp, ...extra });
const operation = (id: string, assetId: string, kind: InvestmentOperation['kind'], quantity: number, total: number, fees: number, cashAmount: number, extra: Partial<InvestmentOperation> = {}): InvestmentOperation => ({
  id, assetId, kind, accountId: 'usd', date: `2026-0${id}-01`, quantity, unitPrice: quantity ? total / quantity : 0, total, fees, rate: 5, cashAmount, cashCurrency: 'USD', cashRate: 5, ...stamp, ...extra,
});
state.operations = [
  operation('1', 'Held', 'buy', 0.5, 50, 1, -51, { notes: 'first; buy' }),
  operation('2', 'Held', 'proceeds', 0, 4, 0, 4, { proceedsKind: 'dividend' }),
  operation('1', 'Sold', 'buy', 10, 100, 0, -100),
  operation('3', 'Sold', 'redeem', 10, 120, 5, 115),
];
state.assets = withClosings([
  asset('Sold', {}),
  asset('Held', { symbol: 'HLD', exchange: 'NYSE', prices: [{ date: '2026-03-01', price: 120, manual: true }] }),
], state.operations);

describe('investments CSV', () => {
  it('lists operations and the result of each asset', async () => {
    await loadLanguage('en');
    const lines = investmentsToCsv(state, 'en', '2026-04-01').split('\r\n');
    expect(lines).toHaveLength(7);
    expect(lines[0].startsWith('\uFEFFDate;Operation;Asset;Type;')).toBe(true);
    expect(lines[1]).toBe('2026-01-01;Contribution / purchase;Held;Stocks;HLD;NYSE;;;Broker;0.5;100;50.00;1.00;USD;250.00;-51.00;USD;;;;;;"first; buy"');
    expect(lines[2]).toContain('2026-02-01;Dividend / distribution;Held;');
    expect(lines[3]).toBe('2026-04-01;Current value;Held;Stocks;HLD;NYSE;;;Broker;0.5;120;60.00;;USD;300.00;;;14.00;28.00;13.00;25.49;;');
    expect(lines[6]).toBe('2026-03-01;Closing result;Sold;Stocks;;;;;Broker;;;;;USD;;;;20.00;20.00;15.00;15.00;;');
  });

  it('follows the language and keeps every row aligned', async () => {
    for (const lang of LANGUAGES) {
      await loadLanguage(lang);
      const lines = investmentsToCsv(state, lang, '2026-04-01').replace('"first; buy"', 'note').split('\r\n');
      expect(new Set(lines.map((line) => line.split(';').length))).toEqual(new Set([23]));
      expect(lines.join()).not.toContain('invest.');
    }
    expect(investmentsToCsv(state, 'pt', '2026-04-01')).toContain(';0,5;100;50,00;');
  });
});
