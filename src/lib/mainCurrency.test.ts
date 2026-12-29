import { describe, expect, it } from 'vitest';
import type { Entry, InvestmentAsset, InvestmentOperation } from '../types';
import { createInitialState, defaultAccounts } from '../data/defaults';
import { monthTotals } from './budgets';
import { portfolioValue } from './investments';
import { withMainCurrency } from './mainCurrency';
import { totalBalanceMain } from './stats';

describe('changing the main currency', () => {
  const state = createInitialState('BRL', 'en');
  state.settings.rates = { ...state.settings.rates, BRL: 1, USD: 5, EUR: 6 };
  state.accounts = [...defaultAccounts('BRL', 'en'), { id: 'usd', name: 'USD', type: 'checking', currency: 'USD', initialBalance: 10, color: '', icon: '' }];
  const base = { type: 'expense', tags: [], description: '', date: '2026-05-10', createdAt: 1, updatedAt: 1 } as const;
  state.entries = [
    { ...base, tags: [], id: '1', accountId: 'acc-bank', amount: 30, currency: 'BRL', rate: 1 },
    { ...base, tags: [], id: '2', accountId: 'usd', amount: 7.33, currency: 'USD', rate: 4.8, opCurrency: 'EUR', opAmount: 6.1, fee: 1 },
  ] as Entry[];
  state.budgets = [{ id: 'b', categoryId: null, amount: 100, startMonth: '2026-01', createdAt: 1 }];
  state.assets = [{ id: 'a', kind: 'stock', name: 'A', currency: 'USD', accountId: 'usd', autoPrice: false, prices: [{ date: '2026-05-01', price: 12, rate: 5, manual: true }], createdAt: 1, updatedAt: 1 }] as InvestmentAsset[];
  state.operations = [{ id: 'o', assetId: 'a', kind: 'buy', accountId: 'usd', date: '2026-05-01', quantity: 2, unitPrice: 10, total: 20, fees: 1, rate: 5, cashAmount: -21, cashCurrency: 'USD', cashRate: 5, createdAt: 1, updatedAt: 1 }] as InvestmentOperation[];
  const changed = withMainCurrency(state, 'EUR');

  it('never touches the currency or the amounts of entries and operations', () => {
    const withoutRate = ({ rate: _rate, ...entry }: Entry) => entry;
    expect(changed.entries.map(withoutRate)).toEqual(state.entries.map(withoutRate));
    const [operation] = changed.operations;
    expect({ ...operation, rate: 5, cashRate: 5 }).toEqual(state.operations[0]);
    expect(changed.assets[0].prices[0].price).toBe(12);
    expect(changed.accounts).toEqual(state.accounts);
  });

  it('shows the same totals in the new currency', () => {
    expect(totalBalanceMain(changed.accounts, changed.entries, changed.settings)).toBeCloseTo(totalBalanceMain(state.accounts, state.entries, state.settings) / 6);
    expect(monthTotals(changed.entries, '2026-05').expense).toBeCloseTo(monthTotals(state.entries, '2026-05').expense / 6);
    expect(portfolioValue(changed, '2026-06-01', '2026-06-01')).toBeCloseTo(portfolioValue(state, '2026-06-01', '2026-06-01') / 6);
    expect(changed.budgets[0].amount).toBeCloseTo(100 / 6, 2);
  });

  it('comes back to the original rates', () => {
    const back = withMainCurrency(changed, 'BRL');
    expect(back.entries[1].rate).toBeCloseTo(4.8);
    expect(back.entries[1].amount).toBe(7.33);
  });
});
