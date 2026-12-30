import { describe, expect, it } from 'vitest';
import { createInitialState } from '../data/defaults';
import type { Account, AppState, Budget, Entry, Settings } from '../types';
import {
  entryStatus,
  isDuePendingEntry,
  isFuturePendingEntry,
  isNotDoneEntry,
  isPendingEntry,
  isRealizedEntry,
  normalizeEntryStatus,
} from './entryStatus';
import { accountBalance, totalBalanceMain } from './stats';
import { budgetSpent, categoryBreakdown, monthTotals } from './budgets';
import { buildCashflow } from './cashflow';
import { LANGUAGE_OPTIONS, LANGUAGES, translate } from './i18n';
import { detectLocalIssues } from './analysis';

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    onboarded: true,
    userName: '',
    mainCurrency: 'BRL',
    enabledCurrencies: ['BRL', 'USD'],
    btcInSats: false,
    decimalSeparator: 'auto',
    dateFormat: 'auto',
    rates: { BRL: 1, USD: 5 },
    ratesUpdatedAt: null,
    ratesSource: '',
    theme: 'system',
    language: 'pt',
    driveClientId: '',
    driveAutoSync: true,
    driveLastSyncedAt: null,
    aiProvider: 'free',
    aiReceiptConsent: false,
    aiConsistencyConsent: false,
    aiEvaluationConsent: false,
    virtualKeypad: true,
    aiOwnBaseUrl: '',
    aiOwnApiKey: '',
    aiOwnModel: '',
    backupIncludeAiKeys: false,
    sampleDataActive: false,
    appLockEnabled: false,
    appLockPinHash: '',
    appLockPinSalt: '',
    appLockPasskey: false,
    appLockAutoLockMs: 60000,
    hideValuesByDefault: true,
    driveReconnectNoticeDismissed: false,
    driveSyncPaused: false,
    dataUpdatedAt: null,
    ...overrides,
  };
}

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'e1',
    type: 'expense',
    amount: 100,
    currency: 'BRL',
    accountId: 'acc1',
    date: '2026-03-10',
    description: 'Test',
    tags: [],
    rate: 1,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function makeState(overrides: Partial<AppState> = {}): AppState {
  const base = createInitialState('BRL');
  const accounts: Account[] = [
    { id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 500, color: '#000', icon: '💵' },
    { id: 'acc2', name: 'Dollar', type: 'checking', currency: 'USD', initialBalance: 100, color: '#000', icon: '🏦' },
  ];
  return {
    ...base,
    settings: makeSettings(),
    accounts,
    categories: [
      { id: 'cat-food', name: 'Food', type: 'expense', color: '#000', icon: '🍽️' },
      { id: 'cat-salary', name: 'Salary', type: 'income', color: '#000', icon: '💰' },
    ],
    tags: [],
    entries: [],
    budgets: [],
    recurring: [],
    ...overrides,
  };
}

describe('entry status', () => {
  it('treats missing status as confirmed and migrates future legacy entries to pending', () => {
    const legacyPast = makeEntry({ date: '2026-03-10' });
    const legacyFuture = makeEntry({ id: 'f1', date: '2026-03-20' });
    expect(entryStatus(legacyPast)).toBe('confirmed');
    expect(isRealizedEntry(legacyPast)).toBe(true);
    expect(isPendingEntry(legacyPast)).toBe(false);
    expect(normalizeEntryStatus(legacyFuture, '2026-03-15').status).toBe('pending');
    expect(normalizeEntryStatus(legacyPast, '2026-03-15').status).toBeUndefined();
    expect(normalizeEntryStatus({ ...legacyFuture, status: 'confirmed' }, '2026-03-15').status).toBe('confirmed');
    expect(normalizeEntryStatus({ ...legacyFuture, status: 'not_done' }, '2026-03-15').status).toBe('not_done');
  });

  it('distinguishes due pending, future pending and not done entries', () => {
    const today = '2026-03-15';
    const due = makeEntry({ id: 'due', date: '2026-03-15', status: 'pending' });
    const overdue = makeEntry({ id: 'overdue', date: '2026-03-10', status: 'pending' });
    const future = makeEntry({ id: 'future', date: '2026-03-20', status: 'pending' });
    const done = makeEntry({ id: 'done', date: '2026-03-10', status: 'confirmed' });
    const skipped = makeEntry({ id: 'skipped', date: '2026-03-10', status: 'not_done' });
    expect(isDuePendingEntry(due, today)).toBe(true);
    expect(isDuePendingEntry(overdue, today)).toBe(true);
    expect(isDuePendingEntry(future, today)).toBe(false);
    expect(isFuturePendingEntry(future, today)).toBe(true);
    expect(isFuturePendingEntry(due, today)).toBe(false);
    expect(isRealizedEntry(done)).toBe(true);
    expect(isNotDoneEntry(skipped)).toBe(true);
    expect(isRealizedEntry(skipped)).toBe(false);
    expect(isPendingEntry(skipped)).toBe(false);
  });
});

describe('status effects on balances, budgets and analysis', () => {
  const accounts: Account[] = [
    { id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 500, color: '#000', icon: '💵' },
  ];
  const entries: Entry[] = [
    makeEntry({ id: 'income', type: 'income', amount: 1000, categoryId: 'cat-salary', date: '2026-03-01', status: 'confirmed' }),
    makeEntry({ id: 'expense', type: 'expense', amount: 200, categoryId: 'cat-food', date: '2026-03-02', status: 'confirmed' }),
    makeEntry({ id: 'pending', type: 'expense', amount: 300, categoryId: 'cat-food', date: '2026-03-03', status: 'pending' }),
    makeEntry({ id: 'not-done', type: 'income', amount: 400, categoryId: 'cat-salary', date: '2026-03-04', status: 'not_done' }),
  ];
  const budget: Budget = {
    id: 'b1',
    categoryId: null,
    amount: 1000,
    startMonth: '2026-01',
    endMonth: null,
    createdAt: 1,
  };

  it('excludes pending and not done entries from account balances', () => {
    expect(accountBalance(accounts[0], entries)).toBe(1300);
    const settings = makeSettings();
    expect(totalBalanceMain(accounts, entries, settings)).toBe(1300);
  });

  it('excludes pending and not done entries from budgets, monthly totals and category breakdown', () => {
    expect(budgetSpent(budget, entries, '2026-03')).toBe(200);
    expect(monthTotals(entries, '2026-03')).toEqual({ income: 1000, expense: 200, net: 800 });
    expect(categoryBreakdown(entries, '2026-03')).toEqual([{ categoryId: 'cat-food', total: 200 }]);
  });

  it('ignores not done entries in local inconsistency checks', () => {
    const state = makeState({
      entries: [
        makeEntry({
          id: 'orphan',
          accountId: 'missing-account',
          categoryId: 'cat-food',
          date: '2026-03-10',
          status: 'not_done',
        }),
      ],
    });
    const ids = detectLocalIssues(state).map((issue) => issue.id);
    expect(ids.some((id) => id.startsWith('local-account'))).toBe(false);
  });
});

describe('status effects on cash flow projection', () => {
  const today = '2026-03-15';
  const state = makeState({
    accounts: [{ id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 1000, color: '#000', icon: '💵' }],
    settings: makeSettings({ mainCurrency: 'BRL', rates: { BRL: 1 } }),
    entries: [
      makeEntry({ id: 'old-pending', type: 'expense', amount: 999, accountId: 'acc1', date: '2026-01-10', status: 'pending' }),
      makeEntry({ id: 'past-confirmed', type: 'income', amount: 100, accountId: 'acc1', date: '2026-02-10', status: 'confirmed' }),
      makeEntry({ id: 'due-pending', type: 'expense', amount: 50, accountId: 'acc1', date: '2026-03-10', status: 'pending' }),
      makeEntry({ id: 'future-pending', type: 'income', amount: 200, accountId: 'acc1', date: '2026-03-20', status: 'pending' }),
      makeEntry({ id: 'future-confirmed', type: 'expense', amount: 30, accountId: 'acc1', date: '2026-04-05', status: 'confirmed' }),
      makeEntry({ id: 'not-done', type: 'expense', amount: 77, accountId: 'acc1', date: '2026-03-12', status: 'not_done' }),
      makeEntry({ id: 'future-not-done', type: 'income', amount: 500, accountId: 'acc1', date: '2026-03-25', status: 'not_done' }),
    ],
    recurring: [],
  });

  it('keeps pending out of today balance but includes it in the projection, and skips not done entries', () => {
    const result = buildCashflow(state, { today, pastMonths: 2, futureMonths: 1 });
    expect(result.summary).toEqual({
      balanceToday: 1100,
      plannedIncome30: 200,
      plannedExpense30: 1079,
      projectedBalance30: 221,
      futureEntries: 2,
      upcomingRecurring: 0,
    });
    expect(result.upcoming.map((item) => [item.date, item.entryId, item.type, item.amount])).toEqual([
      ['2026-03-20', 'future-pending', 'income', 200],
      ['2026-04-05', 'future-confirmed', 'expense', 30],
    ]);
    expect(result.months.map((row) => row.month)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']);
    expect(result.months[0]).toMatchObject({ month: '2026-01', income: 0, expense: 999, net: -999, balance: 1, includesFuture: true });
    expect(result.months[1]).toMatchObject({ month: '2026-02', income: 100, expense: 0, net: 100, balance: 101, includesFuture: false });
    expect(result.months[2]).toMatchObject({ month: '2026-03', income: 200, expense: 50, net: 150, balance: 251, current: true, includesFuture: true });
    expect(result.months[3]).toMatchObject({ month: '2026-04', income: 0, expense: 30, net: -30, balance: 221, projected: true });
  });

  it('keeps projected balance stable when due pending entries are confirmed', () => {
    const confirmed = makeState({
      ...state,
      entries: state.entries.map((entry) =>
        entry.id === 'old-pending' || entry.id === 'due-pending' ? { ...entry, status: 'confirmed' } : entry,
      ),
    });
    const result = buildCashflow(confirmed, { today, pastMonths: 2, futureMonths: 1 });
    expect(result.summary.balanceToday).toBe(51);
    expect(result.summary.projectedBalance30).toBe(221);
    expect(result.summary.futureEntries).toBe(2);
  });
});

describe('language options and about text', () => {
  it('lists all language labels in alphabetical order with English as default', () => {
    expect(LANGUAGE_OPTIONS.map((option) => option.value)).toEqual(['de', 'en', 'es', 'fr', 'it', 'pt']);
    expect(LANGUAGE_OPTIONS.map((option) => option.label)).toEqual(['Deutsch', 'English', 'Español', 'Français', 'Italiano', 'Português']);
    expect(translate('en', 'nav.dashboard')).toBe('Overview');
  });

  it('describes Easy Pockie as a free personal finance app', () => {
    for (const lang of LANGUAGES) {
      const about = translate(lang, 'more.aboutText', { brand: 'Easy Pockie' });
      const free = translate(lang, 'more.aboutFree');
      expect(about).toContain('Easy Pockie');
      expect(free.length).toBeGreaterThan(0);
      expect(translate(lang, 'more.exportJson').length).toBeGreaterThan(0);
      expect(translate(lang, 'more.dataHint').length).toBeGreaterThan(0);
      expect(translate(lang, 'onboarding.chooseStart').length).toBeGreaterThan(0);
      expect(translate(lang, 'more.aboutRepo').length).toBeGreaterThan(0);
      expect(translate(lang, 'dashboard.sampleTitle').length).toBeGreaterThan(0);
      expect(translate(lang, 'dashboard.sampleDesc').length).toBeGreaterThan(0);
      expect(translate(lang, 'dashboard.deleteSample').length).toBeGreaterThan(0);
      expect(translate(lang, 'drive.accessBlockedHint').length).toBeGreaterThan(0);
      expect(translate(lang, 'pending.title').length).toBeGreaterThan(0);
    }
  });
});
