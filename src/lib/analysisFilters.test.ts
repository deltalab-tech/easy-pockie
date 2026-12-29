import { describe, expect, it } from 'vitest';
import type { AppState, Entry } from '../types';
import { createInitialState, defaultAccounts } from '../data/defaults';
import { accountBalanceHistory, buildAccountAnalysis } from './accountAnalysis';
import { buildBackupSnapshot, restoreBackupSecrets } from './backup';
import { buildCashflow } from './cashflow';
import { EMPTY_FILTERS, activeFilterCount, addSearchTerms, matchesFilters, matchesSearch, splitSearchInput, type RecordFilters } from './filters';
import { sanitizeState } from './state';
import { totalBalanceMain } from './stats';

const [first, second] = defaultAccounts('BRL', 'pt');
const a = { ...first, id: 'a', currency: 'BRL', initialBalance: 100, archived: false };
const b = { ...second, id: 'b', currency: 'USD', initialBalance: -10, archived: false };

let counter = 0;
function entry(patch: Partial<Entry>): Entry {
  return {
    id: `f${++counter}`, type: 'expense', amount: 10, currency: 'BRL', accountId: 'a', date: '2026-03-05', description: 'x',
    tags: [], rate: 1, status: 'confirmed', createdAt: 1, updatedAt: 1, ...patch,
  };
}

function makeState(entries: Entry[]): AppState {
  const state = createInitialState('BRL', 'pt');
  state.settings.rates = { BRL: 1, USD: 5 };
  return { ...state, accounts: [a, b, { ...a, id: 'old', archived: true, initialBalance: 999 }], entries };
}

describe('search terms', () => {
  it('turns each comma into a finished term and keeps the rest being typed', () => {
    expect(splitSearchInput('food')).toEqual({ finished: [], rest: 'food' });
    expect(splitSearchInput('food, wal')).toEqual({ finished: ['food'], rest: 'wal' });
    expect(splitSearchInput('a,b,')).toEqual({ finished: ['a', 'b'], rest: '' });
  });

  it('strips quotes, blanks and repeated terms', () => {
    expect(addSearchTerms(['Food'], ['"food"', ' ', '“wallet”', 'Café', 'cafe'])).toEqual(['Food', 'wallet', 'Café']);
  });

  it('requires every term, each in any field, ignoring case and accents', () => {
    const fields = ['Crème brûlée', 'Food', 'Wallet'];
    expect(matchesSearch(fields, [])).toBe(true);
    expect(matchesSearch(fields, ['food', 'WALLET', 'creme brulee'])).toBe(true);
    expect(matchesSearch(fields, ['food', 'bank'])).toBe(false);
    expect(matchesSearch(fields, ['food wallet'])).toBe(false);
  });
});

describe('entry filters', () => {
  const filters = (patch: Partial<RecordFilters>): RecordFilters => ({ ...EMPTY_FILTERS, ...patch });

  it('counts and applies each filter, including both ends of a transfer', () => {
    const transfer = entry({ type: 'transfer', toAccountId: 'b', toAmount: 2, tags: ['t'] });
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(activeFilterCount(filters({ type: 'income', tagId: 't', toDate: '2026-01-01' }))).toBe(3);
    expect(matchesFilters(transfer, filters({ accountId: 'b', type: 'transfer', tagId: 't' }))).toBe(true);
    expect(matchesFilters(transfer, filters({ type: 'expense' }))).toBe(false);
    expect(matchesFilters(transfer, filters({ fromDate: '2026-03-05', toDate: '2026-03-05' }))).toBe(true);
    expect(matchesFilters(transfer, filters({ fromDate: '2026-03-06' }))).toBe(false);
  });

  it('separates expenses and income in the cash flow', () => {
    const state = makeState([
      entry({ type: 'income', amount: 50 }),
      entry({ amount: 20 }),
      entry({ type: 'income', amount: 7, date: '2026-03-20', status: 'pending' }),
      entry({ amount: 3, date: '2026-03-20', status: 'pending' }),
      entry({ type: 'transfer', amount: 5, toAccountId: 'b', toAmount: 1 }),
    ]);
    const run = (type?: 'income' | 'expense', accountId?: string) =>
      buildCashflow(state, { today: '2026-03-10', pastMonths: 0, futureMonths: 0, filters: { type, accountId } });
    expect(run('income').months[0]).toMatchObject({ income: 57, expense: 0 });
    expect(run('expense').months[0]).toMatchObject({ income: 0, expense: 23 });
    expect(run('expense').upcoming.map((item) => item.type)).toEqual(['expense']);
    expect(run('expense', 'a').months[0].expense).toBe(28);
    expect(run().months[0]).toMatchObject({ income: 57, expense: 23 });
  });
});

describe('accounts analysis', () => {
  const state = makeState([
    entry({ type: 'income', amount: 40, date: '2026-02-10' }),
    entry({ amount: 30, categoryId: 'food' }),
    entry({ amount: 5, categoryId: 'fun' }),
    entry({ type: 'transfer', amount: 50, toAccountId: 'b', toAmount: 10 }),
    entry({ amount: 1000, status: 'pending' }),
    entry({ amount: 1000, status: 'not_done' }),
    entry({ type: 'income', amount: 8, date: '2026-04-01' }),
  ]);

  it('adds up each account in its own currency and the totals in the main one', () => {
    const result = buildAccountAnalysis(state, '2026-03');
    const [rowA, rowB] = result.accounts;
    expect(result.accounts).toHaveLength(2);
    expect(rowA).toMatchObject({ opening: 140, income: 0, expense: 35, transfersIn: 0, transfersOut: 50, net: -85, closing: 55, share: 1, count: 3 });
    expect(rowA.topCategory).toEqual({ categoryId: 'food', amount: 30 });
    expect(rowB).toMatchObject({ opening: -10, transfersIn: 10, closing: 0, share: null });
    expect(result).toMatchObject({ assets: 55, debts: 0, netWorth: 55, change: -35 });
  });

  it('matches the balance shown in the rest of the app and reports debts', () => {
    expect(buildAccountAnalysis(state, '2026-04').netWorth).toBe(totalBalanceMain(state.accounts, state.entries, state.settings));
    expect(buildAccountAnalysis(state, '2026-02')).toMatchObject({ assets: 140, debts: 50, netWorth: 90, change: 40 });
  });

  it('tracks the balance at the end of each month', () => {
    expect(accountBalanceHistory(a, state.entries, '2026-04', 4).map((item) => item.balance)).toEqual([100, 140, 55, 63]);
    expect(accountBalanceHistory(a, state.entries, '2026-03', 1)).toEqual([{ month: '2026-03', balance: 55 }]);
  });
});

it('keeps the paused sync on the device, out of backups', () => {
  const state = makeState([]);
  state.settings.driveSyncPaused = true;
  const snapshot = buildBackupSnapshot(state);
  expect(snapshot.settings.driveSyncPaused).toBe(false);
  expect(restoreBackupSecrets(snapshot, state).settings.driveSyncPaused).toBe(true);
  expect(sanitizeState(JSON.parse(JSON.stringify(state)))!.settings.driveSyncPaused).toBe(true);
});
