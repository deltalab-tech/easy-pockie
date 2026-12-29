import { describe, expect, it, vi } from 'vitest';
import type { Account, AppState, Entry, Recurring } from '../types';
import { createInitialState } from '../data/defaults';
import {
  displayCaretForRaw,
  formatAmountExpression,
  normalizeAmountExpression,
  normalizeAmountNumberInput,
  pressKeyAt,
  rawCaretForDisplayCaret,
  rawCaretFromDisplay,
} from './math';
import { areMoneyValuesHidden, formatMoney, formatMoneyValue, setMoneyValuesHidden } from './currencies';
import { normalizeCardAccountsForBackup, buildBackupSnapshot, restoreBackupSecrets } from './backup';
import { normalizeAutoLockDelay, lockSettingsOf, LOCK_SETTINGS_RESET } from './appLock';
import { feeCurrencyOf, netOperationAmount, transferAmounts } from './exchange';
import {
  applyDueRecurring,
  createEntryFromRecurring,
  occurrenceEndFromCount,
  recurringOccurrenceDates,
} from './recurring';
import { buildReceiptMessages, parseReceiptDraft } from './receipt';
import { buildCashflow } from './cashflow';
import { detectSupportedBrowserLanguage, setLanguage } from './i18n';
import { sanitizeState, stateLastModifiedAt } from './state';

function makeState(overrides: Partial<AppState> = {}): AppState {
  const base = createInitialState('BRL', 'en');
  return {
    ...base,
    accounts: [
      { id: 'bank', name: 'Bank', type: 'checking', currency: 'BRL', initialBalance: 1000, color: '#000', icon: '🏦' },
      { id: 'card', name: 'Card', type: 'credit', currency: 'BRL', initialBalance: 0, color: '#000', icon: '💳' },
    ],
    entries: [],
    budgets: [],
    recurring: [],
    receipts: [],
    imports: [], assets: [], operations: [],
    ...overrides,
  };
}

const makeEntry = (overrides: Partial<Entry> = {}): Entry => ({
  id: 'e1',
  type: 'expense',
  amount: 100,
  currency: 'BRL',
  accountId: 'bank',
  date: '2026-03-10',
  description: 'Test',
  tags: [],
  rate: 1,
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

describe('localized amount typing', () => {
  it('normalizes grouped input using locale separators and caps decimal places', () => {
    expect(normalizeAmountExpression('1.234,56', { maxDecimals: 2, group: '.', decimal: ',' })).toBe('1234.56');
    expect(normalizeAmountExpression('12,345.6', { maxDecimals: 2, group: ',', decimal: '.' })).toBe('12345.6');
    expect(normalizeAmountExpression('12.345', { maxDecimals: 2, group: ',', decimal: '.' })).toBe('12.34');
    expect(normalizeAmountExpression('12.34', { maxDecimals: 0, group: ',', decimal: '.' })).toBe('12');
    expect(normalizeAmountNumberInput('1.234,5', { maxDecimals: 2, group: '.', decimal: ',' })).toBe('1234.5');
    const en = { maxDecimals: 2, group: ',', decimal: '.' };
    expect(normalizeAmountNumberInput('1,2345', en, '1,234')).toBe('12345');
    expect(normalizeAmountNumberInput('1,23', en, '1,234')).toBe('123');
    expect(normalizeAmountNumberInput('15,234', en, '1,234')).toBe('15234');
    expect(normalizeAmountNumberInput('1,5', en, '1')).toBe('1.5');
    expect(rawCaretForDisplayCaret('1,2345', 6, en, '1,234')).toBe(5);
  });

  it('formats thousands inside the input and keeps the decimal position', () => {
    expect(formatAmountExpression('1234.5', { group: ',', decimal: '.' })).toBe('1,234.5');
    expect(formatAmountExpression('1234.5', { group: '.', decimal: ',' })).toBe('1.234,5');
    expect(formatAmountExpression('1234+5000', { group: ',', decimal: '.' })).toBe('1,234+5,000');
    expect(formatAmountExpression('12.', { group: ',', decimal: '.' })).toBe('12.');
  });

  it('formats decimal places when a decimal separator is used', () => {
    const brl = { maxDecimals: 2, group: ',', decimal: '.' };
    expect(formatAmountExpression('1234', brl)).toBe('1,234');
    expect(formatAmountExpression('1234.5', brl)).toBe('1,234.5');
    expect(formatAmountExpression('1234.50', brl)).toBe('1,234.50');
    expect(formatAmountExpression('12.', brl)).toBe('12.');
    expect(displayCaretForRaw('1234', 4, brl)).toBe(5);
    expect(rawCaretFromDisplay('1234', 5, brl)).toBe(4);
    expect(normalizeAmountNumberInput('1,2345.5', brl, '1,234')).toBe('12345.5');
  });

  it('maps carets between raw and formatted values', () => {
    expect(displayCaretForRaw('1234', 4, { group: ',', decimal: '.' })).toBe(5);
    expect(displayCaretForRaw('1234', 1, { group: ',', decimal: '.' })).toBe(1);
    expect(rawCaretForDisplayCaret('1,234', 5, { group: ',', decimal: '.' })).toBe(4);
    expect(rawCaretForDisplayCaret('1,234', 1, { group: ',', decimal: '.' })).toBe(1);
  });

  it('blocks extra decimal digits and decimals for zero-decimal currencies', () => {
    expect(pressKeyAt('12.34', '5', null, 2).value).toBe('12.34');
    expect(pressKeyAt('12', '.', null, 0).value).toBe('12');
    expect(pressKeyAt('1.2', '3', { start: 3, end: 3 }, 2).value).toBe('1.23');
    expect(pressKeyAt('1.23', '4', { start: 4, end: 4 }, 2).value).toBe('1.23');
  });
});

describe('hidden values', () => {
  it('masks displayed money while keeping raw formatting available', () => {
    try {
      setLanguage('en');
      setMoneyValuesHidden(true);
      expect(areMoneyValuesHidden()).toBe(true);
      expect(formatMoney(12.5, 'USD')).toBe('••••••');
      expect(formatMoneyValue(12.5, 'USD')).toBe('$12.50');
      expect(formatMoney(12.5, 'USD', { raw: true })).toBe('$12.50');
    } finally {
      setMoneyValuesHidden(false);
    }
    expect(formatMoney(12.5, 'USD')).toBe('$12.50');
  });
});

describe('app lock inactivity delay', () => {
  it('accepts only the offered delays and keeps it local', () => {
    expect(normalizeAutoLockDelay(0)).toBe(0);
    expect(normalizeAutoLockDelay(60_000)).toBe(60_000);
    expect(normalizeAutoLockDelay(300_000)).toBe(300_000);
    expect(normalizeAutoLockDelay(600_000)).toBe(600_000);
    expect(normalizeAutoLockDelay(12345)).toBe(60_000);
    const state = makeState({
      settings: { ...makeState().settings, appLockAutoLockMs: 0, driveReconnectNoticeDismissed: true },
    });
    const snapshot = buildBackupSnapshot(state);
    expect(snapshot.settings.appLockAutoLockMs).toBe(60_000);
    expect(snapshot.settings.driveReconnectNoticeDismissed).toBe(false);
    expect(LOCK_SETTINGS_RESET.appLockAutoLockMs).toBe(60_000);
    const restored = restoreBackupSecrets(snapshot, state);
    expect(restored.settings.appLockAutoLockMs).toBe(0);
    expect(restored.settings.driveReconnectNoticeDismissed).toBe(true);
    expect(lockSettingsOf(state.settings).appLockAutoLockMs).toBe(0);
  });

  it('keeps hide values by default as a local-only setting', () => {
    const state = makeState({
      settings: { ...makeState().settings, hideValuesByDefault: false },
    });
    const snapshot = buildBackupSnapshot(state);
    expect(snapshot.settings.hideValuesByDefault).toBe(true);
    const restored = restoreBackupSecrets(snapshot, state);
    expect(restored.settings.hideValuesByDefault).toBe(false);
  });
});

describe('credit card balances in backups', () => {
  it('keeps positive card balances locally but not in backups', () => {
    const accounts: Account[] = [
      { id: 'card', name: 'Card', type: 'credit', currency: 'BRL', initialBalance: 150, color: '#000', icon: '💳' },
    ];
    const state = makeState({ accounts });
    const clean = sanitizeState(JSON.parse(JSON.stringify(state)));
    expect(clean?.accounts[0].initialBalance).toBe(150);
    expect(normalizeCardAccountsForBackup(state).accounts[0].initialBalance).toBe(-150);
    const snapshot = buildBackupSnapshot(state);
    expect(snapshot.accounts[0].initialBalance).toBe(-150);
    expect(state.accounts[0].initialBalance).toBe(150);
  });
});

describe('fees on expenses and incomes', () => {
  it('applies fee mode to expense and income amounts', () => {
    expect(netOperationAmount('expense', 100, 5, 'add')).toBe(105);
    expect(netOperationAmount('expense', 100, 5, 'deduct')).toBe(100);
    expect(netOperationAmount('income', 100, 5, 'add')).toBe(100);
    expect(netOperationAmount('income', 100, 5, 'deduct')).toBe(95);
  });

  it('uses the destination currency for fees deducted from the received transfer amount', () => {
    const rates = { BRL: 1, USD: 5, EUR: 6 };
    const amounts = transferAmounts({
      opAmount: 100,
      opCurrency: 'USD',
      fee: 2,
      feeCurrency: 'EUR',
      feeMode: 'deduct',
      fromCurrency: 'BRL',
      toCurrency: 'EUR',
      toAccountCurrency: 'EUR',
      rates,
    });
    expect(amounts).toEqual({ debit: 500, credit: 81.33, toOpAmount: 81.33, fee: 2 });
    expect(
      feeCurrencyOf({ type: 'transfer', feeMode: 'deduct', opCurrency: 'USD', toCurrency: 'EUR', currency: 'BRL' }),
    ).toBe('EUR');
    expect(
      feeCurrencyOf({ type: 'transfer', feeMode: 'add', opCurrency: 'USD', toCurrency: 'EUR', currency: 'BRL' }),
    ).toBe('USD');
    expect(feeCurrencyOf({ type: 'expense', feeMode: 'deduct', opCurrency: 'USD', currency: 'BRL' })).toBe('USD');
  });

  it('creates recurring expense and income entries with fees', () => {
    const state = makeState({
      settings: { ...makeState().settings, mainCurrency: 'BRL', rates: { BRL: 1, USD: 5 } },
      accounts: [
        { id: 'bank', name: 'Bank', type: 'checking', currency: 'BRL', initialBalance: 0, color: '#000', icon: 'x' },
        { id: 'usd', name: 'USD', type: 'checking', currency: 'USD', initialBalance: 0, color: '#000', icon: 'x' },
      ],
    });
    const base: Recurring = {
      id: 'r1',
      type: 'expense',
      amount: 50,
      currency: 'BRL',
      opCurrency: 'USD',
      opAmount: 10,
      accountId: 'bank',
      description: 'Expense',
      tags: [],
      frequency: 'monthly',
      interval: 1,
      startDate: '2026-03-01',
      endDate: null,
      nextDate: '2026-04-01',
      active: true,
      createdAt: 1,
    };
    const expense = createEntryFromRecurring({ ...base, fee: 2, feeMode: 'add' }, '2026-03-10', state, 1000);
    expect(expense).toMatchObject({ amount: 60, fee: 2, feeMode: 'add', opAmount: 10, opCurrency: 'USD' });
    const income = createEntryFromRecurring({ ...base, id: 'r2', type: 'income', fee: 2, feeMode: 'deduct' }, '2026-03-10', state, 1000);
    expect(income).toMatchObject({ amount: 40, fee: 2, feeMode: 'deduct', opAmount: 10, opCurrency: 'USD' });
  });
});

describe('recurrence expansion', () => {
  const baseRec: Recurring = {
    id: 'r1',
    type: 'expense',
    amount: 50,
    currency: 'BRL',
    accountId: 'bank',
    description: 'Rent',
    tags: [],
    frequency: 'monthly',
    interval: 1,
    startDate: '2026-01-15',
    endDate: '2026-06-15',
    nextDate: '2026-02-15',
    active: true,
    createdAt: 1,
  };

  it('computes the end date from the number of occurrences and lists schedule dates', () => {
    expect(
      occurrenceEndFromCount({ startDate: '2026-01-15', frequency: 'monthly', interval: 1 }, 6),
    ).toBe('2026-06-15');
    expect(recurringOccurrenceDates(baseRec, '2026-01-15', '2027-01-15')).toEqual([
      '2026-02-15',
      '2026-03-15',
      '2026-04-15',
      '2026-05-15',
      '2026-06-15',
    ]);
  });

  it('skips already materialized occurrences while advancing the recurring next date', () => {
    const state = makeState({
      recurring: [baseRec],
      entries: [
        makeEntry({ id: 'mat-feb', date: '2026-02-15', recurringId: 'r1', status: 'pending' }),
        makeEntry({ id: 'mat-mar', date: '2026-03-15', recurringId: 'r1', status: 'pending' }),
      ],
    });
    const result = applyDueRecurring(state, '2026-03-20', 1000);
    expect(result.created).toBe(0);
    expect(result.state.entries).toHaveLength(2);
    expect(result.state.recurring[0].nextDate).toBe('2026-04-15');
  });

  it('does not double count projected recurring entries in cash flow', () => {
    const state = makeState({
      settings: { ...makeState().settings, mainCurrency: 'BRL', rates: { BRL: 1 } },
      recurring: [{ ...baseRec, endDate: null, nextDate: '2026-03-15' }],
      entries: [
        makeEntry({ id: 'mar', amount: 50, date: '2026-03-15', recurringId: 'r1', status: 'pending' }),
        makeEntry({ id: 'apr', amount: 50, date: '2026-04-15', recurringId: 'r1', status: 'pending' }),
      ],
    });
    const result = buildCashflow(state, { today: '2026-03-10', pastMonths: 0, futureMonths: 2 });
    expect(result.months.find((row) => row.month === '2026-03')?.expense).toBe(50);
    expect(result.months.find((row) => row.month === '2026-04')?.expense).toBe(50);
    expect(result.months.find((row) => row.month === '2026-05')?.expense).toBe(50);
    expect(result.upcoming.map((item) => item.date)).toEqual(['2026-03-15', '2026-04-15', '2026-05-15']);
    expect(result.upcoming[0].origin).toBe('entry');
    expect(result.upcoming[1].origin).toBe('entry');
    expect(result.upcoming[2].origin).toBe('recurring');
  });
});

describe('receipt AI draft fields', () => {
  it('parses location and installments without account or category', () => {
    const draft = parseReceiptDraft(
      JSON.stringify({
        merchant: 'Store',
        total: 90,
        location: '10 Main Street',
        installments: '3',
        items: [{ description: 'Item', total: 30 }],
      }),
      'BRL',
    );
    expect(draft).toMatchObject({ merchant: 'Store', total: 90, location: '10 Main Street', installments: 3 });
    expect(draft && 'account' in draft).toBe(false);
    expect(draft && 'category' in draft).toBe(false);
    setLanguage('en');
    const messages = buildReceiptMessages('data:image/png;base64,AAAA', 'BRL');
    expect(messages[0].text).toContain('"location"');
    expect(messages[0].text).toContain('"installments"');
    expect(messages[0].text).toContain('Do not include account or category');
  });
});

describe('cash flow filters', () => {
  const today = '2026-03-15';
  const state = makeState({
    accounts: [
      { id: 'bank', name: 'Bank', type: 'checking', currency: 'BRL', initialBalance: 1000, color: '#000', icon: 'x' },
      { id: 'cash', name: 'Cash', type: 'cash', currency: 'BRL', initialBalance: 200, color: '#000', icon: 'x' },
    ],
    tags: [
      { id: 't1', name: 'Trip', color: '#000' },
      { id: 't2', name: 'Work', color: '#000' },
    ],
    settings: { ...makeState().settings, mainCurrency: 'BRL', rates: { BRL: 1 } },
    categories: [
      { id: 'c-food', name: 'Food', type: 'expense', icon: 'x', color: '#000' },
      { id: 'c-other', name: 'Other', type: 'expense', icon: 'x', color: '#000' },
    ],
    entries: [
      makeEntry({ id: 'e1', amount: 100, accountId: 'bank', categoryId: 'c-food', tags: ['t1'], date: '2026-03-05' }),
      makeEntry({ id: 'e2', amount: 50, accountId: 'bank', categoryId: 'c-other', tags: ['t2'], date: '2026-03-06' }),
      makeEntry({ id: 'e3', amount: 30, accountId: 'cash', categoryId: 'c-food', tags: ['t1'], date: '2026-03-07' }),
      makeEntry({ id: 'e4', amount: 40, accountId: 'bank', categoryId: 'c-food', tags: ['t1'], date: '2026-04-05' }),
    ],
  });

  it('filters by account, category, tag and period', () => {
    const byAccount = buildCashflow(state, { today, pastMonths: 1, futureMonths: 1, filters: { accountId: 'bank' } });
    expect(byAccount.months.find((row) => row.month === '2026-03')?.expense).toBe(150);
    expect(byAccount.summary.balanceToday).toBe(850);
    const byCategory = buildCashflow(state, { today, pastMonths: 1, futureMonths: 1, filters: { categoryId: 'c-food' } });
    expect(byCategory.months.find((row) => row.month === '2026-03')?.expense).toBe(130);
    const byTag = buildCashflow(state, { today, pastMonths: 1, futureMonths: 1, filters: { tagId: 't1' } });
    expect(byTag.months.find((row) => row.month === '2026-03')?.expense).toBe(130);
    const byPeriod = buildCashflow(state, {
      today,
      filters: { fromDate: '2026-03-06', toDate: '2026-04-30' },
    });
    expect(byPeriod.months.map((row) => row.month)).toEqual(['2026-03', '2026-04']);
    expect(byPeriod.months.find((row) => row.month === '2026-03')?.expense).toBe(80);
    expect(byPeriod.months.find((row) => row.month === '2026-04')?.expense).toBe(40);
  });

  it('limits upcoming items by upcomingEnd independently from the month horizon', () => {
    const extended = makeState({
      ...state,
      entries: [
        ...state.entries,
        makeEntry({ id: 'far', amount: 70, accountId: 'bank', categoryId: 'c-food', tags: ['t1'], date: '2026-07-20' }),
      ],
    });
    const short = buildCashflow(extended, {
      today,
      pastMonths: 0,
      futureMonths: 0,
      upcomingEnd: '2026-06-13',
    });
    expect(short.upcoming.some((item) => item.entryId === 'far')).toBe(false);
    expect(short.upcoming.some((item) => item.entryId === 'e4')).toBe(true);
    const expanded = buildCashflow(extended, {
      today,
      pastMonths: 0,
      futureMonths: 0,
      upcomingEnd: '9999-12-31',
    });
    expect(expanded.upcoming.some((item) => item.entryId === 'far')).toBe(true);
    expect(expanded.months.map((row) => row.month)).toEqual(['2026-03']);
  });
});

describe('browser language detection', () => {
  it('uses the browser language when it is supported', () => {
    try {
      vi.stubGlobal('navigator', { language: 'pt-BR', languages: ['pt-BR', 'en-US'] });
      expect(detectSupportedBrowserLanguage()).toBe('pt');
      vi.stubGlobal('navigator', { language: 'ja-JP', languages: ['ja-JP'] });
      expect(detectSupportedBrowserLanguage()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('last modified timestamp', () => {
  it('uses the stored timestamp or falls back to record timestamps', () => {
    const base = makeState();
    expect(stateLastModifiedAt(base)).toBe(0);
    const withEntry = makeState({ entries: [makeEntry({ createdAt: 100, updatedAt: 500 })] });
    expect(stateLastModifiedAt(withEntry)).toBe(500);
    const withStamp = makeState({
      settings: { ...base.settings, dataUpdatedAt: 2000 },
      entries: [makeEntry({ updatedAt: 500 })],
    });
    expect(stateLastModifiedAt(withStamp)).toBe(2000);
  });
});
