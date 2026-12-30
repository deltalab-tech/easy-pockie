import { describe, expect, it, vi } from 'vitest';
import { evaluateExpression, formatExpressionNumber, normalizeExpressionInput, parseAmountInput, pressKey, pressKeyAt } from './math';
import { addDays, addMonthsClamped, addMonthsToKey, monthOf, todayISO, toISO } from './date';
import { budgetSpent, budgetStatuses, categoryBreakdown, entryMainAmount, isBudgetActiveInMonth, leftToSpend, monthTotals } from './budgets';
import { advanceOccurrence, anchorDayOf, applyDueRecurring, createEntryFromRecurring, dueDatesFor, frequencyLabel, upcomingOccurrences } from './recurring';
import { convertCurrency, feeOf, opAmountOf, opCurrencyOf, transferAmounts } from './exchange';
import { sanitizeState } from './state';
import { buildCashflow } from './cashflow';
import { accountBalance, entriesToCsv, totalBalanceMain, transferConversion } from './stats';
import { CURRENCIES, CRYPTO_CURRENCIES, FIAT_CURRENCIES, currencyName, defaultRatesFor, formatMoney, isCrypto, roundAmount, setBitcoinInSats } from './currencies';
import { detectBrowserLanguage, normalizeLanguage, setLanguage, translate, type Language } from './i18n';
import { DEFAULT_SETTINGS, createInitialState, localizeState, sampleState } from '../data/defaults';
import type { Account, AppState, Budget, Entry, Recurring, Settings } from '../types';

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
  return {
    ...base,
    accounts: [
      { id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 500, color: '#000', icon: '💵' },
      { id: 'acc2', name: 'Dollar', type: 'checking', currency: 'USD', initialBalance: 100, color: '#000', icon: '🏦' },
    ],
    ...overrides,
  };
}

describe('math keypad', () => {
  it('builds numbers and respects leading zero', () => {
    let expr = '';
    for (const key of ['0', '5', '2', '.', '2', '5']) expr = pressKey(expr, key);
    expect(expr).toBe('52.25');
    expect(evaluateExpression(expr)).toBe(52.25);
  });

  it('evaluates with operator precedence', () => {
    expect(evaluateExpression('2+3×4')).toBe(14);
    expect(evaluateExpression('10−2−3')).toBe(5);
    expect(evaluateExpression('10÷4')).toBe(2.5);
    expect(evaluateExpression('5÷0')).toBeNull();
  });

  it('replaces consecutive operators and handles equals', () => {
    expect(pressKey('10+', '-')).toBe('10−');
    expect(pressKey('10+', '×')).toBe('10×');
    expect(pressKey('2+3×4', '=')).toBe('14');
    expect(pressKey('', '+')).toBe('');
    expect(pressKey('10', 'C')).toBe('');
    expect(pressKey('10', '⌫')).toBe('1');
  });

  it('limits one decimal separator per number', () => {
    expect(pressKey('1.2', '.')).toBe('1.2');
    expect(pressKey('1+', '.')).toBe('1+0.');
    expect(pressKey('', '.')).toBe('0.');
  });

  it('formats expression results with up to eight decimals', () => {
    expect(formatExpressionNumber(10 / 3)).toBe('3.33333333');
    expect(formatExpressionNumber(4.999)).toBe('4.999');
    expect(formatExpressionNumber(0.000000001)).toBe('0');
  });

  it('parses localized amount input', () => {
    expect(parseAmountInput('1.234,56')).toBe(1234.56);
    expect(parseAmountInput('1234,56')).toBe(1234.56);
    expect(parseAmountInput('1234.56')).toBe(1234.56);
    expect(parseAmountInput('1.234.567')).toBe(1234567);
    expect(parseAmountInput('abc')).toBeNaN();
    expect(parseAmountInput('')).toBeNaN();
    expect(parseAmountInput('-10')).toBeNaN();
  });

  it('edits expressions at the caret instead of always appending', () => {
    expect(normalizeExpressionInput('1,5*2')).toBe('1.5×2');
    expect(normalizeExpressionInput('R$ 12-3')).toBe('12−3');
    expect(pressKeyAt('1234', '5', { start: 1, end: 1 })).toEqual({ value: '15234', caret: 2 });
    expect(pressKeyAt('1234', '⌫', { start: 1, end: 1 })).toEqual({ value: '234', caret: 0 });
    expect(pressKeyAt('1234', '⌫', { start: 1, end: 3 })).toEqual({ value: '14', caret: 1 });
    expect(pressKeyAt('1234', '⌫', { start: 0, end: 0 })).toEqual({ value: '1234', caret: 0 });
    expect(pressKeyAt('1+2', '3', { start: 2, end: 2 })).toEqual({ value: '1+32', caret: 3 });
    expect(pressKeyAt('12', '+', { start: 0, end: 0 })).toEqual({ value: '12', caret: 0 });
    expect(pressKeyAt('12', '+', { start: 2, end: 2 })).toEqual({ value: '12+', caret: 3 });
    expect(pressKeyAt('12+', '-', { start: 3, end: 3 })).toEqual({ value: '12−', caret: 3 });
    expect(pressKeyAt('12.34', '.', { start: 2, end: 2 })).toEqual({ value: '12.34', caret: 2 });
    expect(pressKeyAt('12', '.', { start: 1, end: 1 })).toEqual({ value: '1.2', caret: 2 });
    expect(pressKeyAt('1+', '.', { start: 2, end: 2 })).toEqual({ value: '1+0.', caret: 4 });
    expect(pressKeyAt('5+0', '7', { start: 3, end: 3 })).toEqual({ value: '5+7', caret: 3 });
    expect(pressKeyAt('2+3×4', '=', { start: 2, end: 2 })).toEqual({ value: '14', caret: 2 });
    expect(pressKeyAt('1234', '9', { start: 1, end: 3 })).toEqual({ value: '194', caret: 2 });
  });
});

describe('date helpers', () => {
  it('adds months across year boundaries', () => {
    expect(addMonthsToKey('2026-12', 1)).toBe('2027-01');
    expect(addMonthsToKey('2026-01', -1)).toBe('2025-12');
  });

  it('clamps month-end recurrence to shorter months', () => {
    expect(addMonthsClamped('2026-01-31', 1, 31)).toBe('2026-02-28');
    expect(addMonthsClamped('2026-01-31', 2, 31)).toBe('2026-03-31');
    expect(addMonthsClamped('2028-01-31', 1, 31)).toBe('2028-02-29');
    expect(addMonthsClamped('2026-01-15', 12, 15)).toBe('2027-01-15');
  });

  it('handles day arithmetic and month extraction', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(monthOf('2026-03-10')).toBe('2026-03');
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(toISO(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('budgets', () => {
  const budgetOverall: Budget = { id: 'b0', categoryId: null, amount: 1000, startMonth: '2026-01', endMonth: null, createdAt: 1 };
  const budgetFood: Budget = { id: 'b1', categoryId: 'c-food', amount: 300, startMonth: '2026-01', endMonth: '2026-06', createdAt: 2 };
  const entries: Entry[] = [
    makeEntry({ id: 'e1', amount: 120, categoryId: 'c-food', date: '2026-03-05' }),
    makeEntry({ id: 'e2', amount: 250, categoryId: 'c-food', date: '2026-03-20' }),
    makeEntry({ id: 'e3', amount: 80, categoryId: 'c-transport', date: '2026-03-08' }),
    makeEntry({ id: 'e4', type: 'income', amount: 2000, categoryId: 'i-salary', date: '2026-03-01' }),
    makeEntry({ id: 'e5', type: 'transfer', amount: 500, date: '2026-03-02' }),
    makeEntry({ id: 'e6', amount: 10, currency: 'USD', rate: 5, categoryId: 'c-food', date: '2026-04-02' }),
    makeEntry({ id: 'e7', amount: 50, categoryId: 'c-food', date: '2026-02-10' }),
  ];

  it('computes spent per category and overall with currency conversion', () => {
    expect(budgetSpent(budgetFood, entries, '2026-03')).toBe(370);
    expect(budgetSpent(budgetOverall, entries, '2026-03')).toBe(450);
    expect(budgetSpent(budgetFood, entries, '2026-04')).toBe(50);
    expect(budgetSpent(budgetOverall, entries, '2026-04')).toBe(50);
  });

  it('checks active period', () => {
    expect(isBudgetActiveInMonth(budgetFood, '2025-12')).toBe(false);
    expect(isBudgetActiveInMonth(budgetFood, '2026-03')).toBe(true);
    expect(isBudgetActiveInMonth(budgetFood, '2026-07')).toBe(false);
    expect(isBudgetActiveInMonth(budgetOverall, '2030-01')).toBe(true);
  });

  it('sorts overall budget first and flags over-budget', () => {
    const statuses = budgetStatuses([budgetFood, budgetOverall], entries, '2026-04');
    expect(statuses[0].budget.id).toBe('b0');
    expect(statuses.find((s) => s.budget.id === 'b1')?.over).toBe(false);
    const overStatus = budgetStatuses([{ ...budgetFood, amount: 30 }], entries, '2026-04')[0];
    expect(overStatus.over).toBe(true);
    expect(overStatus.remaining).toBe(-20);
  });

  it('derives left to spend from overall budget when present', () => {
    const lts = leftToSpend([budgetFood, budgetOverall], entries, '2026-03');
    expect(lts?.hasOverall).toBe(true);
    expect(lts?.amount).toBe(1000);
    expect(lts?.spent).toBe(450);
    expect(lts?.remaining).toBe(550);
  });

  it('sums category budgets when there is no overall budget', () => {
    const lts = leftToSpend([budgetFood], entries, '2026-03');
    expect(lts?.hasOverall).toBe(false);
    expect(lts?.amount).toBe(300);
    expect(lts?.spent).toBe(370);
    expect(lts?.remaining).toBe(-70);
    expect(leftToSpend([], entries, '2026-03')).toBeNull();
  });

  it('totals month income, expense and net excluding transfers', () => {
    expect(monthTotals(entries, '2026-03')).toEqual({ income: 2000, expense: 450, net: 1550 });
    expect(entryMainAmount(entries[5])).toBe(50);
  });

  it('breaks down expenses by category desc', () => {
    const breakdown = categoryBreakdown(entries, '2026-03');
    expect(breakdown[0]).toEqual({ categoryId: 'c-food', total: 370 });
    expect(breakdown[1]).toEqual({ categoryId: 'c-transport', total: 80 });
  });
});

describe('recurring', () => {
  const baseRec: Recurring = {
    id: 'r1',
    type: 'expense',
    amount: 1500,
    currency: 'BRL',
    accountId: 'acc1',
    categoryId: 'c-housing',
    description: 'Rent',
    tags: [],
    frequency: 'monthly',
    interval: 1,
    startDate: '2026-01-31',
    endDate: null,
    nextDate: '2026-01-31',
    active: true,
    createdAt: 1,
  };

  it('advances occurrences with anchored day', () => {
    const anchor = anchorDayOf('2026-01-31');
    expect(advanceOccurrence('2026-01-31', 'monthly', 1, anchor)).toBe('2026-02-28');
    expect(advanceOccurrence('2026-02-28', 'monthly', 1, anchor)).toBe('2026-03-31');
    expect(advanceOccurrence('2026-01-31', 'weekly', 2, anchor)).toBe('2026-02-14');
    expect(advanceOccurrence('2026-01-31', 'daily', 3, anchor)).toBe('2026-02-03');
    expect(advanceOccurrence('2028-02-29', 'yearly', 1, 29)).toBe('2029-02-28');
  });

  it('lists due dates up to today and computes next', () => {
    const result = dueDatesFor(baseRec, '2026-03-31');
    expect(result.dates).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(result.nextDate).toBe('2026-04-30');
    expect(result.finished).toBe(false);
  });

  it('stops at end date and reports finished', () => {
    const rec = { ...baseRec, endDate: '2026-02-28' };
    const result = dueDatesFor(rec, '2026-12-31');
    expect(result.dates).toEqual(['2026-01-31', '2026-02-28']);
    expect(result.finished).toBe(true);
  });

  it('applies due recurrences once and does not duplicate', () => {
    const state = makeState({ recurring: [baseRec] });
    const first = applyDueRecurring(state, '2026-02-28', 1000);
    expect(first.created).toBe(2);
    expect(first.state.entries).toHaveLength(2);
    expect(first.state.entries.map((e) => e.date)).toEqual(['2026-01-31', '2026-02-28']);
    expect(first.state.recurring[0].nextDate).toBe('2026-03-31');
    const second = applyDueRecurring(first.state, '2026-02-28', 2000);
    expect(second.created).toBe(0);
    expect(second.state).toBe(first.state);
  });

  it('deactivates recurrence after final occurrence', () => {
    const rec = { ...baseRec, endDate: '2026-02-28' };
    const result = applyDueRecurring(makeState({ recurring: [rec] }), '2026-06-01', 1000);
    expect(result.created).toBe(2);
    expect(result.state.recurring[0].active).toBe(false);
  });

  it('ignores paused recurrences', () => {
    const result = applyDueRecurring(makeState({ recurring: [{ ...baseRec, active: false }] }), '2026-06-01', 1000);
    expect(result.created).toBe(0);
  });

  it('creates transfer entries with converted target amount', () => {
    const rec: Recurring = {
      ...baseRec,
      id: 'r2',
      type: 'transfer',
      amount: 100,
      accountId: 'acc1',
      toAccountId: 'acc2',
      categoryId: undefined,
      startDate: '2026-03-01',
      nextDate: '2026-03-01',
    };
    const result = applyDueRecurring(makeState({ recurring: [rec], settings: makeSettings() }), '2026-03-01', 1000);
    const entry = result.state.entries[0];
    expect(entry.type).toBe('transfer');
    expect(entry.amount).toBe(100);
    expect(entry.toAmount).toBe(20);
    expect(entry.toAccountId).toBe('acc2');
  });

  it('lists upcoming occurrences in range', () => {
    const upcoming = upcomingOccurrences([{ ...baseRec, nextDate: '2026-03-31' }], '2026-03-01', 60);
    expect(upcoming.map((item) => item.date)).toEqual(['2026-03-31', '2026-04-30']);
  });
});

describe('cash flow projection', () => {
  const today = '2026-03-15';
  const state = makeState({
    accounts: [
      { id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 1000, color: '#000', icon: '💵' },
      { id: 'acc-old', name: 'Old', type: 'checking', currency: 'BRL', initialBalance: 500, color: '#000', icon: '🏦', archived: true },
    ],
    settings: makeSettings({ mainCurrency: 'BRL', rates: { BRL: 1, USD: 5 } }),
    entries: [
      makeEntry({ id: 'past', type: 'income', amount: 500, accountId: 'acc1', date: '2026-02-20' }),
      makeEntry({ id: 'now', type: 'expense', amount: 100, accountId: 'acc1', date: '2026-03-05' }),
      makeEntry({ id: 'future-in', type: 'income', amount: 1000, accountId: 'acc1', date: '2026-03-20' }),
      makeEntry({ id: 'future-out', type: 'expense', amount: 200, accountId: 'acc1', date: '2026-04-10' }),
      makeEntry({ id: 'future-transfer', type: 'transfer', amount: 300, accountId: 'acc1', toAccountId: 'acc1', date: '2026-03-21' }),
      makeEntry({ id: 'archived', type: 'expense', amount: 999, accountId: 'acc-old', date: '2026-03-22' }),
    ],
    recurring: [
      {
        id: 'rent',
        type: 'expense',
        amount: 50,
        currency: 'BRL',
        accountId: 'acc1',
        description: 'Subscription',
        tags: [],
        frequency: 'monthly',
        interval: 1,
        startDate: '2026-01-25',
        endDate: null,
        nextDate: '2026-03-25',
        active: true,
        createdAt: 1,
      },
      {
        id: 'paused',
        type: 'expense',
        amount: 70,
        currency: 'BRL',
        accountId: 'acc1',
        description: 'Paused',
        tags: [],
        frequency: 'monthly',
        interval: 1,
        startDate: '2026-01-01',
        endDate: null,
        nextDate: '2026-03-16',
        active: false,
        createdAt: 1,
      },
    ],
  });

  it('combines realized entries, future entries and active recurring occurrences into monthly rows', () => {
    const result = buildCashflow(state, { today, pastMonths: 1, futureMonths: 2 });
    expect(result.months.map((row) => row.month)).toEqual(['2026-02', '2026-03', '2026-04', '2026-05']);
    expect(result.months[0]).toMatchObject({ month: '2026-02', income: 500, expense: 0, net: 500, balance: 1500, projected: false, current: false, includesFuture: false });
    expect(result.months[1]).toMatchObject({ month: '2026-03', income: 1000, expense: 150, net: 850, balance: 2350, projected: false, current: true, includesFuture: true });
    expect(result.months[2]).toMatchObject({ month: '2026-04', income: 0, expense: 250, net: -250, balance: 2100, projected: true });
    expect(result.months[3]).toMatchObject({ month: '2026-05', income: 0, expense: 50, net: -50, balance: 2050, projected: true });
    expect(result.months[2].includesFuture).toBe(false);
  });

  it('summarizes today balance, 30-day plans and upcoming items without duplicates', () => {
    const result = buildCashflow(state, { today, pastMonths: 1, futureMonths: 2 });
    expect(result.summary).toEqual({
      balanceToday: 1400,
      plannedIncome30: 1000,
      plannedExpense30: 250,
      projectedBalance30: 2150,
      futureEntries: 2,
      upcomingRecurring: 3,
    });
    expect(result.upcoming.map((item) => [item.date, item.origin, item.type, item.amount])).toEqual([
      ['2026-03-20', 'entry', 'income', 1000],
      ['2026-03-25', 'recurring', 'expense', 50],
      ['2026-04-10', 'entry', 'expense', 200],
      ['2026-04-25', 'recurring', 'expense', 50],
      ['2026-05-25', 'recurring', 'expense', 50],
    ]);
    expect(result.upcoming[0].entryId).toBe('future-in');
  });

  it('keeps the 30-day projection accurate even with a single-month horizon', () => {
    const result = buildCashflow(state, { today, pastMonths: 0, futureMonths: 0 });
    expect(result.months).toHaveLength(1);
    expect(result.months[0]).toMatchObject({ month: '2026-03', balance: 2350 });
    expect(result.summary).toMatchObject({ projectedBalance30: 2150, plannedIncome30: 1000, plannedExpense30: 250, futureEntries: 2, upcomingRecurring: 1 });
    expect(result.upcoming.map((item) => item.date)).toEqual(['2026-03-20', '2026-03-25']);
  });
});

describe('stats and account balances', () => {
  const accounts: Account[] = [
    { id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 500, color: '#000', icon: '💵' },
    { id: 'acc2', name: 'Dollar', type: 'checking', currency: 'USD', initialBalance: 100, color: '#000', icon: '🏦' },
  ];
  const entries: Entry[] = [
    makeEntry({ id: 'i1', type: 'income', amount: 1000, accountId: 'acc1', date: '2026-03-01' }),
    makeEntry({ id: 'x1', type: 'expense', amount: 200, accountId: 'acc1', date: '2026-03-02' }),
    makeEntry({ id: 't1', type: 'transfer', amount: 300, accountId: 'acc1', toAccountId: 'acc2', toAmount: 60, date: '2026-03-03' }),
    makeEntry({ id: 'u1', type: 'expense', amount: 10, currency: 'USD', rate: 5, accountId: 'acc2', date: '2026-03-04' }),
  ];

  it('computes balances including transfers in both currencies', () => {
    expect(accountBalance(accounts[0], entries)).toBe(1000);
    expect(accountBalance(accounts[1], entries)).toBe(150);
  });

  it('converts total balance to main currency', () => {
    expect(totalBalanceMain(accounts, entries, makeSettings())).toBe(1000 + 150 * 5);
  });

  it('converts currency amounts for transfers', () => {
    expect(transferConversion(100, 'BRL', 'USD', { BRL: 1, USD: 5 })).toBe(20);
    expect(transferConversion(20, 'USD', 'BRL', { BRL: 1, USD: 5 })).toBe(100);
  });

  it('exports entries as localized CSV', () => {
    const state = makeState({ accounts, entries, settings: makeSettings(), tags: [{ id: 't1', name: 'Family', color: '#000' }] });
    state.entries[0].tags = ['t1'];
    state.entries[0].description = 'Salary "extra"; bonus';
    const csv = entriesToCsv(state, 'pt');
    expect(csv.startsWith('\uFEFFData;Tipo;')).toBe(true);
    expect(csv).toContain('2026-03-01;Receita;;"Salary ""extra""; bonus";Wallet;;1000,00;BRL;1000,00;Family;');
    expect(csv).toContain('2026-03-03;Transferencia;;Test;Wallet;Dollar;300,00;BRL;300,00;;');
    expect(csv).toContain('Family');
    expect(csv).toContain('Transferencia');
  });
});

describe('sample data', () => {
  it('creates a coherent sample state with budgets and recurring rules', () => {
    const sample = sampleState('BRL');
    expect(sample.settings.onboarded).toBe(true);
    expect(sample.settings.sampleDataActive).toBe(true);
    expect(createInitialState('BRL').settings.sampleDataActive).toBe(false);
    expect(sample.accounts.length).toBeGreaterThanOrEqual(3);
    expect(sample.entries.length).toBeGreaterThan(20);
    expect(sample.budgets.length).toBeGreaterThanOrEqual(3);
    expect(sample.assets.filter((asset) => asset.closing)).toHaveLength(1);
    expect(sample.operations.every((operation) => operation.date <= todayISO() && sample.assets.some((asset) => asset.id === operation.assetId))).toBe(true);
    expect(new Set(sample.operations.map((operation) => operation.kind))).toEqual(new Set(['buy', 'proceeds', 'redeem']));
    expect(sample.recurring.every((rec) => rec.nextDate >= `${todayISO().slice(0, 7)}-01`)).toBe(true);
    const budgets = budgetStatuses(sample.budgets, sample.entries, todayISO().slice(0, 7));
    expect(budgets.length).toBeGreaterThan(0);
  });
});

describe('i18n and localized helpers', () => {
  it('translates keys across languages and interpolates variables', () => {
    expect(translate('pt', 'nav.dashboard')).toBe('Resumo');
    expect(translate('en', 'nav.dashboard')).toBe('Overview');
    expect(translate('es', 'nav.dashboard')).toBe('Resumen');
    expect(translate('de', 'nav.dashboard')).toBe('Übersicht');
    expect(translate('fr', 'nav.dashboard')).toBe('Aperçu');
    expect(translate('it', 'nav.dashboard')).toBe('Panoramica');
    expect(translate('en', 'dashboard.spentOf', { spent: 'R$ 10', total: 'R$ 20' })).toBe('R$ 10 spent of R$ 20');
    expect(translate('es', 'dashboard.spentOf', { spent: 'R$ 10', total: 'R$ 20' })).toBe('R$ 10 gastados de R$ 20');
    expect(translate('xx' as Language, 'nav.dashboard')).toBe('Overview');
    expect(normalizeLanguage('fr')).toBe('fr');
    expect(normalizeLanguage('xx')).toBe('en');
    expect(normalizeLanguage(undefined)).toBe('en');
  });

  it('detects German, English, Spanish, French, Italian and Portuguese browsers and falls back to English', () => {
    try {
      vi.stubGlobal('navigator', { language: 'pt-BR' });
      expect(detectBrowserLanguage()).toBe('pt');
      vi.stubGlobal('navigator', { language: 'es-MX' });
      expect(detectBrowserLanguage()).toBe('es');
      vi.stubGlobal('navigator', { language: 'en-GB' });
      expect(detectBrowserLanguage()).toBe('en');
      vi.stubGlobal('navigator', { language: 'fr-FR' });
      expect(detectBrowserLanguage()).toBe('fr');
      vi.stubGlobal('navigator', { language: 'de-DE' });
      expect(detectBrowserLanguage()).toBe('de');
      vi.stubGlobal('navigator', { language: 'it-IT' });
      expect(detectBrowserLanguage()).toBe('it');
      vi.stubGlobal('navigator', { language: 'ja-JP' });
      expect(detectBrowserLanguage()).toBe('en');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('localizes default names and sample descriptions while keeping custom names', () => {
    const sample = sampleState('BRL', 'pt');
    const customAccounts = sample.accounts.map((account, index) => (index === 0 ? { ...account, name: 'My account' } : account));
    const state = { ...sample, accounts: customAccounts };
    const en = localizeState(state, 'en');
    expect(en.accounts[0].name).toBe('My account');
    expect(en.accounts.find((account) => account.id === 'acc-bank')?.name).toBe('Checking account');
    expect(en.categories.find((category) => category.id === 'c-food')?.name).toBe('Food');
    expect(en.tags.find((tag) => tag.id === 't-family')?.name).toBe('Family');
    expect(en.entries.find((entry) => entry.id === 'sample-1')?.description).toBe('Salary');
    const back = localizeState(en, 'pt');
    expect(back.categories.find((category) => category.id === 'c-food')?.name).toBe('Alimentação');
    expect(back.entries.find((entry) => entry.id === 'sample-1')?.description).toBe('Salário');
    const de = localizeState(en, 'de');
    expect(de.categories.find((category) => category.id === 'c-food')?.name).toBe('Essen');
    expect(de.accounts.find((account) => account.id === 'acc-card')?.name).toBe('Kreditkarte');
    expect(de.entries.find((entry) => entry.id === 'sample-1')?.description).toBe('Gehalt');
    const fr = localizeState(en, 'fr');
    expect(fr.categories.find((category) => category.id === 'c-food')?.name).toBe('Alimentation');
    const itState = localizeState(en, 'it');
    expect(itState.categories.find((category) => category.id === 'c-food')?.name).toBe('Cibo');
  });

  it('formats frequencies per language', () => {
    setLanguage('pt');
    expect(frequencyLabel('monthly')).toBe('mensal');
    setLanguage('en');
    expect(frequencyLabel('monthly')).toBe('monthly');
    setLanguage('es');
    expect(frequencyLabel('weekly')).toBe('semanal');
    setLanguage('pt');
  });

  it('exports CSV with localized headers, dates and decimals', () => {
    const state = makeState({ entries: [makeEntry({ id: 'x1', amount: 0.5, date: '2026-03-04' })], settings: makeSettings() });
    const en = entriesToCsv(state, 'en');
    expect(en.startsWith('\uFEFFDate;Type;')).toBe(true);
    expect(en).toContain('2026-03-04;Expense;;Test;Wallet;;0.50;BRL;0.50;;');
    const es = entriesToCsv(state, 'es');
    expect(es.startsWith('\uFEFFFecha;Tipo;')).toBe(true);
    expect(es).toContain('2026-03-04;Gasto;;Test;Wallet;;0,50;BRL;0,50;;');
    expect(entriesToCsv(state, 'de').startsWith('\uFEFFDatum;Typ;')).toBe(true);
    expect(entriesToCsv(state, 'fr').startsWith('\uFEFFDate;Type;')).toBe(true);
    expect(entriesToCsv(state, 'it').startsWith('\uFEFFData;Tipo;')).toBe(true);
  });
});

describe('cryptocurrencies', () => {
  it('sorts currencies alphabetically and defaults to USD', () => {
    const codes = (items: typeof CURRENCIES) => items.map((item) => item.code);
    const sorted = (items: typeof CURRENCIES) => [...codes(items)].sort((a, b) => a.localeCompare(b));
    expect(codes(FIAT_CURRENCIES)).toEqual(sorted(FIAT_CURRENCIES));
    expect(codes(CRYPTO_CURRENCIES)).toEqual(sorted(CRYPTO_CURRENCIES));
    expect(DEFAULT_SETTINGS().mainCurrency).toBe('USD');
    expect(createInitialState().settings.mainCurrency).toBe('USD');
    setLanguage('fr');
    expect(currencyName('BTC')).toBe('Bitcoin');
    expect(currencyName('USD').length).toBeGreaterThan(0);
    setLanguage('en');
  });

  it('exposes crypto metadata and default rates', () => {
    const btc = CURRENCIES.find((currency) => currency.code === 'BTC');
    expect(btc?.crypto).toBe(true);
    expect(btc?.decimals).toBe(8);
    expect(isCrypto('BTC')).toBe(true);
    expect(isCrypto('USD')).toBe(false);
    expect(CURRENCIES.filter((currency) => currency.crypto).length).toBeGreaterThanOrEqual(20);
    const rates = defaultRatesFor('BRL');
    expect(rates.BRL).toBe(1);
    expect(rates.BTC).toBeGreaterThan(0);
    expect(rates.USDT).toBeGreaterThan(1);
    expect(defaultRatesFor('USD').USD).toBe(1);
  });

  it('rounds and formats crypto amounts with currency decimals', () => {
    expect(roundAmount(0.123456789, 'BTC')).toBe(0.12345679);
    expect(roundAmount(10.006, 'BRL')).toBe(10.01);
    expect(roundAmount(10.004, 'BRL')).toBe(10);
    setLanguage('pt');
    expect(formatMoney(0.001, 'BTC')).toContain('₿');
    expect(formatMoney(0.001, 'BTC')).toContain('0,00100000');
    setLanguage('en');
    expect(formatMoney(0.5, 'BTC')).toBe('₿ 0.50000000');
    expect(currencyName('BTC')).toBe('Bitcoin');
    setLanguage('pt');
    expect(currencyName('BTC')).toBe('Bitcoin');
  });

  it('shows Bitcoin values in sats only while the display option is on', () => {
    try {
      setLanguage('en');
      setBitcoinInSats(true);
      expect(formatMoney(0.5, 'BTC')).toBe('50,000,000 sats');
      expect(formatMoney(0.00000001, 'BTC')).toBe('1 sats');
      expect(formatMoney(0, 'BTC')).toBe('0 sats');
      expect(formatMoney(0.5, 'USD')).toBe('$0.50');
      setLanguage('pt');
      expect(formatMoney(1, 'BTC')).toContain('100.000.000');
      expect(formatMoney(1, 'BTC')).toContain('sats');
    } finally {
      setBitcoinInSats(false);
      setLanguage('pt');
    }
    setLanguage('en');
    expect(formatMoney(0.5, 'BTC')).toBe('₿ 0.50000000');
    setLanguage('pt');
  });
});

describe('operation currency and dated conversion', () => {
  const rates = { BRL: 1, USD: 5, EUR: 6 };

  it('converts amounts between currencies using saved rates', () => {
    expect(convertCurrency(100, 'USD', 'BRL', rates)).toBe(500);
    expect(convertCurrency(500, 'BRL', 'USD', rates)).toBe(100);
    expect(convertCurrency(10, 'EUR', 'BRL', rates)).toBe(60);
    expect(convertCurrency(12, 'BRL', 'BRL', rates)).toBe(12);
  });

  it('computes transfer debit with fee on top and destination credit', () => {
    const amounts = transferAmounts({
      opAmount: 100,
      opCurrency: 'USD',
      fee: 2,
      fromCurrency: 'BRL',
      toCurrency: 'EUR',
      toAccountCurrency: 'EUR',
      rates,
    });
    expect(amounts).toEqual({ debit: 510, credit: 83.33, toOpAmount: 83.33, fee: 2 });
    const sameCurrency = transferAmounts({
      opAmount: 100,
      opCurrency: 'BRL',
      fee: 0,
      fromCurrency: 'BRL',
      toCurrency: 'USD',
      toAccountCurrency: 'USD',
      rates,
    });
    expect(sameCurrency).toEqual({ debit: 100, credit: 20, toOpAmount: 20, fee: 0 });
    const toDifferentAccount = transferAmounts({
      opAmount: 100,
      opCurrency: 'USD',
      fee: 0,
      fromCurrency: 'BRL',
      toCurrency: 'EUR',
      toAccountCurrency: 'USD',
      rates,
    });
    expect(toDifferentAccount.toOpAmount).toBe(83.33);
    expect(toDifferentAccount.credit).toBe(100);
  });

  it('falls back to legacy entry fields when operation fields are absent', () => {
    expect(opCurrencyOf({ currency: 'BRL' })).toBe('BRL');
    expect(opCurrencyOf({ currency: 'BRL', opCurrency: 'USD' })).toBe('USD');
    expect(opAmountOf({ amount: 50 })).toBe(50);
    expect(opAmountOf({ amount: 500, opAmount: 100 })).toBe(100);
    expect(feeOf({})).toBe(0);
    expect(feeOf({ fee: 3 })).toBe(3);
  });

  it('sanitizes operation fields when importing backups', () => {
    const currency = 'BRL';
    const base = makeState({ settings: makeSettings({ mainCurrency: currency, rates: { BRL: 1, USD: 5 } }) });
    const entry = makeEntry({ id: 'e1', opCurrency: 'USD', opAmount: 100, fee: -3, toCurrency: 'EUR', toOpAmount: 90, rateDate: '2026-03-10', rateSource: 'Yahoo Finance' });
    const rec: Recurring = {
      id: 'r1',
      type: 'expense',
      amount: 50,
      currency: 'BRL',
      opCurrency: 'USD',
      opAmount: 10,
      fee: 1,
      toCurrency: 'EUR',
      toOpAmount: 9,
      accountId: 'acc1',
      description: 'Subscription',
      tags: [],
      frequency: 'monthly',
      interval: 1,
      startDate: '2026-03-01',
      endDate: null,
      nextDate: '2026-04-01',
      active: true,
      createdAt: 1,
    };
    const payload = JSON.parse(JSON.stringify({ ...base, entries: [entry], recurring: [rec] }));
    const clean = sanitizeState(payload);
    expect(clean).not.toBeNull();
    expect(clean?.entries[0]).toMatchObject({
      opCurrency: 'USD',
      opAmount: 100,
      toCurrency: 'EUR',
      toOpAmount: 90,
      rateDate: '2026-03-10',
      rateSource: 'Yahoo Finance',
    });
    expect(clean?.entries[0].fee).toBeUndefined();
    expect(clean?.recurring[0]).toMatchObject({
      opCurrency: 'USD',
      opAmount: 10,
      fee: 1,
      toCurrency: 'EUR',
      toOpAmount: 9,
    });
    const invalidPayload = JSON.parse(
      JSON.stringify({
        ...base,
        entries: [{ ...makeEntry({ id: 'e2' }), opCurrency: 'usd', opAmount: 0, fee: 'x', rateDate: 'bad', rateSource: '' }],
        recurring: [],
      }),
    );
    const invalid = sanitizeState(invalidPayload);
    expect(invalid?.entries[0].opCurrency).toBeUndefined();
    expect(invalid?.entries[0].opAmount).toBeUndefined();
    expect(invalid?.entries[0].fee).toBeUndefined();
    expect(invalid?.entries[0].rateDate).toBeUndefined();
    expect(invalid?.entries[0].rateSource).toBeUndefined();

    const withReceipt = sanitizeState(
      JSON.parse(
        JSON.stringify({
          ...base,
          entries: [],
          recurring: [],
          receipts: [
            { id: 'rc1', createdAt: 1, updatedAt: 1, merchant: 'Store', date: '2026-03-10', total: 10, currency: 'BRL', items: [], image: 'data:image/jpeg;base64,abc', source: 'ai' },
          ],
        }),
      ),
    );
    expect(withReceipt?.receipts[0]).toMatchObject({ id: 'rc1', merchant: 'Store', source: 'ai' });
    expect((withReceipt?.receipts[0] as unknown as Record<string, unknown>).image).toBeUndefined();
  });

  it('creates recurring entries with operation currency, fee and destination credit', () => {
    const state = makeState({
      settings: makeSettings({ mainCurrency: 'BRL', rates: { BRL: 1, USD: 5, EUR: 6 }, ratesSource: 'Yahoo Finance' }),
      accounts: [
        { id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 500, color: '#000', icon: 'x' },
        { id: 'acc2', name: 'Dollar', type: 'checking', currency: 'USD', initialBalance: 100, color: '#000', icon: 'x' },
      ],
    });
    const base: Recurring = {
      id: 'r1',
      type: 'expense',
      amount: 50,
      currency: 'BRL',
      opCurrency: 'USD',
      opAmount: 10,
      accountId: 'acc1',
      description: 'Subscription',
      tags: [],
      frequency: 'monthly',
      interval: 1,
      startDate: '2026-03-01',
      endDate: null,
      nextDate: '2026-04-01',
      active: true,
      createdAt: 1,
    };
    const expense = createEntryFromRecurring(base, '2026-03-10', state, 1000);
    expect(expense).toMatchObject({
      type: 'expense',
      amount: 50,
      currency: 'BRL',
      rate: 1,
      opCurrency: 'USD',
      opAmount: 10,
      rateDate: '2026-03-10',
      rateSource: 'Yahoo Finance',
      recurringId: 'r1',
    });
    expect(expense.fee).toBeUndefined();
    const transfer = createEntryFromRecurring(
      { ...base, id: 'r2', type: 'transfer', opAmount: 100, fee: 2, toCurrency: 'EUR', toAccountId: 'acc2' },
      '2026-03-10',
      state,
      1000,
    );
    expect(transfer).toMatchObject({
      type: 'transfer',
      amount: 510,
      currency: 'BRL',
      toAccountId: 'acc2',
      toAmount: 100,
      toCurrency: 'EUR',
      toOpAmount: 83.33,
      fee: 2,
      opCurrency: 'USD',
      opAmount: 100,
    });
  });

  it('updates account balances for transfers with fees and destination credit', () => {
    const state = makeState({
      accounts: [
        { id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 500, color: '#000', icon: 'x' },
        { id: 'acc2', name: 'Dollar', type: 'checking', currency: 'USD', initialBalance: 100, color: '#000', icon: 'x' },
      ],
      settings: makeSettings({ rates: { BRL: 1, USD: 5 } }),
      entries: [
        makeEntry({
          id: 't1',
          type: 'transfer',
          amount: 510,
          currency: 'BRL',
          accountId: 'acc1',
          toAccountId: 'acc2',
          toAmount: 100,
          opCurrency: 'USD',
          opAmount: 98,
          fee: 2,
          toCurrency: 'USD',
          toOpAmount: 100,
        }),
      ],
    });
    expect(accountBalance(state.accounts[0], state.entries)).toBe(-10);
    expect(accountBalance(state.accounts[1], state.entries)).toBe(200);
  });
});
