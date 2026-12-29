import { describe, expect, it } from 'vitest';
import type { Account, AppState, Entry, Settings } from '../types';
import { createInitialState } from '../data/defaults';
import { buildInstallmentEntries, installmentDescription, splitInstallmentAmounts } from './installments';
import { AI_CONSENT_VERSION } from './ai';
import { applyDueCardInvoices, closingDateInMonth, invoiceTotalForClosing, latestClosingDate } from './creditCard';
import { feeModeOf, transferAmounts } from './exchange';
import { createEntryFromRecurring } from './recurring';
import { sanitizeSettings, sanitizeState } from './state';
import { accountBalance } from './stats';

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'e1',
    type: 'expense',
    amount: 100,
    currency: 'BRL',
    accountId: 'card',
    date: '2026-03-10',
    description: 'Purchase',
    tags: [],
    rate: 1,
    status: 'confirmed',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function makeState(overrides: Partial<AppState> = {}): AppState {
  const base = createInitialState('BRL');
  const accounts: Account[] = [
    { id: 'bank', name: 'Bank', type: 'checking', currency: 'BRL', initialBalance: 1000, color: '#000', icon: '🏦' },
    {
      id: 'card',
      name: 'Card',
      type: 'credit',
      currency: 'BRL',
      initialBalance: 0,
      color: '#000',
      icon: '💳',
      statementClosingDay: 10,
      paymentDueDay: 17,
      linkedAccountId: 'bank',
    },
  ];
  return {
    ...base,
    accounts,
    entries: [],
    budgets: [],
    recurring: [],
    receipts: [],
    imports: [], assets: [], operations: [],
    ...overrides,
  };
}

describe('installments', () => {
  it('splits a total into cent-accurate installments', () => {
    expect(splitInstallmentAmounts(100, 3, 'BRL')).toEqual([33.34, 33.33, 33.33]);
    expect(splitInstallmentAmounts(10, 4, 'BRL')).toEqual([2.5, 2.5, 2.5, 2.5]);
    expect(splitInstallmentAmounts(0.000001, 2, 'BTC')).toEqual([0.0000005, 0.0000005]);
    expect(splitInstallmentAmounts(100, 3, 'BRL').reduce((sum, value) => sum + value, 0)).toBeCloseTo(100, 2);
  });

  it('builds monthly entries with installment labels', () => {
    expect(installmentDescription('Notebook', 1, 3)).toBe('Notebook (1/3)');
    expect(installmentDescription('  ', 2, 3)).toBe('(2/3)');
    const entries = buildInstallmentEntries({
      template: makeEntry({ id: 'ignored', opCurrency: 'USD', opAmount: 20, status: 'confirmed' }),
      total: 100,
      opTotal: 20,
      opCurrency: 'USD',
      description: 'Notebook',
      firstDate: '2026-01-31',
      count: 3,
      today: '2026-02-01',
      now: 123,
      groupId: 'grp',
    });
    expect(entries.map((entry) => entry.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(entries.map((entry) => entry.description)).toEqual(['Notebook (1/3)', 'Notebook (2/3)', 'Notebook (3/3)']);
    expect(entries.map((entry) => entry.amount)).toEqual([33.34, 33.33, 33.33]);
    expect(entries.map((entry) => entry.opAmount)).toEqual([6.67, 6.67, 6.66]);
    expect(entries.map((entry) => entry.status)).toEqual(['confirmed', 'pending', 'pending']);
    expect(entries.every((entry) => entry.installmentGroupId === 'grp')).toBe(true);
    expect(entries.map((entry) => entry.installmentNumber)).toEqual([1, 2, 3]);
    expect(entries.every((entry) => entry.installmentCount === 3)).toBe(true);
  });
});

describe('transfer fee mode', () => {
  const rates = { BRL: 1, USD: 5, EUR: 6 };

  it('deducts the fee from the received amount', () => {
    const amounts = transferAmounts({
      opAmount: 100,
      opCurrency: 'USD',
      fee: 2,
      feeMode: 'deduct',
      fromCurrency: 'BRL',
      toCurrency: 'EUR',
      toAccountCurrency: 'EUR',
      rates,
    });
    expect(amounts).toEqual({ debit: 500, credit: 81.67, toOpAmount: 81.67, fee: 2 });
    expect(feeModeOf({ feeMode: 'deduct' })).toBe('deduct');
    expect(feeModeOf({})).toBe('add');
    const base = makeState();
    const generated = createEntryFromRecurring(
      {
        id: 'r-deduct',
        type: 'transfer',
        amount: 100,
        currency: 'BRL',
        opCurrency: 'BRL',
        opAmount: 100,
        fee: 10,
        feeMode: 'deduct',
        toCurrency: 'BRL',
        toAccountId: 'card',
        accountId: 'bank',
        description: 'Transfer',
        tags: [],
        frequency: 'monthly',
        interval: 1,
        startDate: '2026-03-01',
        endDate: null,
        nextDate: '2026-04-01',
        active: true,
        createdAt: 1,
      },
      '2026-03-10',
      base,
      1000,
    );
    expect(generated).toMatchObject({ amount: 100, toAmount: 90, toOpAmount: 90, fee: 10, feeMode: 'deduct' });
  });
});

describe('credit card invoices', () => {
  it('clamps closing dates to the month length', () => {
    expect(closingDateInMonth('2026-02', 31)).toBe('2026-02-28');
    expect(closingDateInMonth('2028-02', 31)).toBe('2028-02-29');
    expect(latestClosingDate(10, '2026-03-15')).toBe('2026-03-10');
    expect(latestClosingDate(20, '2026-03-15')).toBe('2026-02-20');
    expect(latestClosingDate(15, '2026-03-15')).toBe('2026-03-15');
  });

  it('sums only entries from the closing cycle', () => {
    const account = makeState().accounts[1];
    const entries = [
      makeEntry({ id: 'old', date: '2026-02-10', amount: 999 }),
      makeEntry({ id: 'first', date: '2026-02-15', amount: 100 }),
      makeEntry({ id: 'closing', date: '2026-03-10', amount: 50 }),
      makeEntry({ id: 'refund', date: '2026-03-01', type: 'income', amount: 20 }),
      makeEntry({ id: 'not-done', date: '2026-03-05', amount: 30, status: 'not_done' }),
      makeEntry({ id: 'transfer', date: '2026-03-02', type: 'transfer', amount: 500 }),
      makeEntry({ id: 'other', date: '2026-03-02', accountId: 'bank', amount: 70 }),
    ];
    expect(invoiceTotalForClosing(account, entries, '2026-03-10')).toBe(130);
  });

  it('schedules one pending payment transfer on the due date', () => {
    const state = makeState({
      entries: [makeEntry({ id: 'a', date: '2026-02-15', amount: 100 }), makeEntry({ id: 'b', date: '2026-03-05', amount: 50 })],
    });
    const first = applyDueCardInvoices(state, '2026-03-15', 555);
    expect(first.created).toBe(1);
    const transfer = first.state.entries.find((entry) => entry.invoiceKey === 'card:2026-03-10');
    expect(transfer).toMatchObject({
      type: 'transfer',
      status: 'pending',
      accountId: 'bank',
      toAccountId: 'card',
      amount: 150,
      currency: 'BRL',
      toAmount: 150,
      date: '2026-03-17',
      createdAt: 555,
    });
    expect(first.state.accounts.find((account) => account.id === 'card')?.lastScheduledInvoice).toBe('2026-03-10');
    expect(applyDueCardInvoices(first.state, '2026-03-15', 556).created).toBe(0);
    const confirmed = {
      ...first.state,
      entries: first.state.entries.map((entry) => (entry.id === transfer?.id ? { ...entry, status: 'confirmed' as const } : entry)),
    };
    expect(accountBalance(first.state.accounts[1], confirmed.entries)).toBe(0);
    expect(accountBalance(first.state.accounts[0], confirmed.entries)).toBe(850);
  });

  it('catches up invoices closed while the app was not opened', () => {
    const state = makeState({
      entries: [
        makeEntry({ id: 'mar', date: '2026-03-05', amount: 100 }),
        makeEntry({ id: 'apr', date: '2026-04-05', amount: 50 }),
        makeEntry({ id: 'may', date: '2026-05-05', amount: 25 }),
      ],
    });
    const first = applyDueCardInvoices(state, '2026-03-15', 1);
    expect(first.created).toBe(1);
    const later = applyDueCardInvoices(first.state, '2026-05-20', 2);
    expect(later.created).toBe(2);
    const scheduled = later.state.entries.filter((entry) => entry.invoiceKey);
    expect(scheduled.map((entry) => [entry.invoiceKey, entry.amount, entry.date])).toEqual(
      expect.arrayContaining([
        ['card:2026-03-10', 100, '2026-03-17'],
        ['card:2026-04-10', 50, '2026-04-17'],
        ['card:2026-05-10', 25, '2026-05-17'],
      ]),
    );
    expect(later.state.accounts.find((account) => account.id === 'card')?.lastScheduledInvoice).toBe('2026-05-10');
    expect(applyDueCardInvoices(later.state, '2026-05-20', 3).created).toBe(0);
  });

  it('does nothing when there is no bill total or required config', () => {
    const base = makeState({ entries: [makeEntry({ id: 'a', date: '2026-02-15', amount: 100 })] });
    const noLinked = { ...base, accounts: base.accounts.map((account) => (account.id === 'card' ? { ...account, linkedAccountId: undefined } : account)) };
    expect(applyDueCardInvoices(noLinked, '2026-03-15').created).toBe(0);
    const noTotal = { ...base, entries: [makeEntry({ id: 'a', date: '2026-02-01', amount: 100 })] };
    expect(applyDueCardInvoices(noTotal, '2026-03-15').created).toBe(0);
  });

  it('sanitizes card settings, fee mode, installment fields and new settings', () => {
    const state = makeState();
    const raw = {
      ...state,
      settings: { ...state.settings, virtualKeypad: false, aiReceiptConsent: true,
        aiConsentVersion: AI_CONSENT_VERSION, aiConsistencyConsent: true },
      accounts: [
        { ...state.accounts[0], statementClosingDay: 12, linkedAccountId: 'card' },
        { ...state.accounts[1], statementClosingDay: 40, paymentDueDay: 17, linkedAccountId: 'card' },
        { ...state.accounts[1], id: 'card2', linkedAccountId: 'bank', statementClosingDay: 5 },
      ],
      entries: [
        makeEntry({ id: 'inst', feeMode: 'deduct', installmentGroupId: 'g', installmentNumber: 2, installmentCount: 3, invoiceKey: 'card:2026-03-10' }),
        makeEntry({ id: 'bad', installmentGroupId: 'g', installmentNumber: 4, installmentCount: 3 }),
      ],
    };
    const clean = sanitizeState(raw);
    expect(clean?.settings.virtualKeypad).toBe(false);
    expect(clean?.settings.aiReceiptConsent).toBe(true);
    expect(clean?.settings.aiConsistencyConsent).toBe(true);
    expect(clean?.settings.aiEvaluationConsent).toBe(false);
    const cleanSettings = sanitizeSettings({ virtualKeypad: false, aiConsistencyConsent: true, aiConsentVersion: AI_CONSENT_VERSION } as Partial<Settings>);
    expect(cleanSettings.virtualKeypad).toBe(false);
    expect(cleanSettings.aiConsistencyConsent).toBe(true);
    expect(clean?.accounts[0].statementClosingDay).toBeUndefined();
    expect(clean?.accounts[0].linkedAccountId).toBeUndefined();
    expect(clean?.accounts[1].statementClosingDay).toBeUndefined();
    expect(clean?.accounts[1].paymentDueDay).toBe(17);
    expect(clean?.accounts[1].linkedAccountId).toBeUndefined();
    expect(clean?.accounts[2].linkedAccountId).toBe('bank');
    expect(clean?.accounts[2].statementClosingDay).toBe(5);
    expect(clean?.entries[0].feeMode).toBe('deduct');
    expect(clean?.entries[0].installmentNumber).toBe(2);
    expect(clean?.entries[0].invoiceKey).toBe('card:2026-03-10');
    expect(clean?.entries[1].installmentGroupId).toBeUndefined();
    expect(clean?.entries[1].installmentCount).toBeUndefined();
  });
});
