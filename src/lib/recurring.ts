import type { AppState, Entry, Recurring, RepeatFrequency } from '../types';
import { addDays, addMonthsClamped, parseISO } from './date';
import { convertCurrency, feeModeOf, feeOf, hasOperationFields, netOperationAmount, rateOrOne, transferAmounts } from './exchange';
import { tr, type MessageKey } from './i18n';

export const FREQUENCIES: RepeatFrequency[] = ['daily', 'weekly', 'monthly', 'yearly'];

const FREQUENCY_KEYS: Record<RepeatFrequency, MessageKey> = {
  daily: 'freq.daily',
  weekly: 'freq.weekly',
  monthly: 'freq.monthly',
  yearly: 'freq.yearly',
};

const EVERY_KEYS: Record<RepeatFrequency, MessageKey> = {
  daily: 'freq.everyDays',
  weekly: 'freq.everyWeeks',
  monthly: 'freq.everyMonths',
  yearly: 'freq.everyYears',
};

export function frequencyLabel(frequency: RepeatFrequency): string {
  return tr(FREQUENCY_KEYS[frequency]);
}

export function anchorDayOf(dateISO: string): number {
  return parseISO(dateISO).getDate();
}

export function advanceOccurrence(dateISO: string, frequency: RepeatFrequency, interval: number, anchorDay: number): string {
  const step = Math.max(1, Math.floor(interval) || 1);
  switch (frequency) {
    case 'daily':
      return addDays(dateISO, step);
    case 'weekly':
      return addDays(dateISO, 7 * step);
    case 'monthly':
      return addMonthsClamped(dateISO, step, anchorDay);
    case 'yearly':
      return addMonthsClamped(dateISO, 12 * step, anchorDay);
  }
}

export function dueDatesFor(rec: Recurring, todayISO: string): { dates: string[]; nextDate: string; finished: boolean } {
  const dates: string[] = [];
  const anchorDay = anchorDayOf(rec.startDate);
  let cursor = rec.nextDate;
  let guard = 0;
  while (cursor <= todayISO && guard < 2000) {
    if (rec.endDate && cursor > rec.endDate) {
      return { dates, nextDate: cursor, finished: true };
    }
    dates.push(cursor);
    cursor = advanceOccurrence(cursor, rec.frequency, rec.interval, anchorDay);
    guard++;
  }
  const finished = Boolean(rec.endDate && cursor > (rec.endDate as string));
  return { dates, nextDate: cursor, finished };
}

export function recurringFrequencyLabel(rec: Pick<Recurring, 'frequency' | 'interval'>): string {
  const step = Math.max(1, Math.floor(rec.interval) || 1);
  if (step === 1) return frequencyLabel(rec.frequency);
  return tr(EVERY_KEYS[rec.frequency], { n: step });
}

export function createEntryFromRecurring(rec: Recurring, date: string, state: AppState, now: number): Entry {
  const { rates, ratesSource } = state.settings;
  const fromAccount = state.accounts.find((account) => account.id === rec.accountId);
  const toAccount = rec.toAccountId ? state.accounts.find((account) => account.id === rec.toAccountId) : undefined;
  if (!hasOperationFields(rec)) {
    const rate = rates[rec.currency] ?? 1;
    let toAmount: number | undefined;
    let currency = rec.currency;
    const fee = rec.type === 'transfer' ? 0 : feeOf(rec);
    const feeMode = feeModeOf(rec);
    const baseAmount = rec.type === 'transfer' ? rec.amount : netOperationAmount(rec.type, rec.amount, fee, feeMode);
    if (rec.type === 'transfer' && rec.toAccountId) {
      const fromCurrency = fromAccount?.currency ?? rec.currency;
      const toCurrency = toAccount?.currency ?? rec.currency;
      currency = fromCurrency;
      const fromRate = rates[fromCurrency] ?? 1;
      const toRate = rates[toCurrency] ?? 1;
      toAmount = Math.round(((rec.amount * fromRate) / toRate + Number.EPSILON) * 100) / 100;
    }
    const entry: Entry = {
      id: `rec-${rec.id}-${date}-${Math.random().toString(36).slice(2, 7)}`,
      type: rec.type,
      amount: baseAmount,
      currency,
      accountId: rec.accountId,
      date,
      description: rec.description,
      tags: [...rec.tags],
      rate: currency === rec.currency ? rate : rates[currency] ?? 1,
      recurringId: rec.id,
      createdAt: now,
      updatedAt: now,
    };
    if (rec.toAccountId) entry.toAccountId = rec.toAccountId;
    if (toAmount !== undefined) entry.toAmount = toAmount;
    if (fee > 0) entry.fee = fee;
    if (fee > 0 || rec.feeMode) entry.feeMode = feeMode;
    if (rec.categoryId && rec.type !== 'transfer') entry.categoryId = rec.categoryId;
    return entry;
  }
  const opCurrency = rec.opCurrency as string;
  const opAmount = rec.opAmount as number;
  const fromCurrency = fromAccount?.currency ?? rec.currency;
  const fee = feeOf(rec);
  const feeMode = feeModeOf(rec);
  const accountOpAmount = rec.type === 'transfer' ? opAmount : netOperationAmount(rec.type, opAmount, fee, feeMode);
  const entry: Entry = {
    id: `rec-${rec.id}-${date}-${Math.random().toString(36).slice(2, 7)}`,
    type: rec.type,
    amount: convertCurrency(accountOpAmount, opCurrency, fromCurrency, rates),
    currency: fromCurrency,
    accountId: rec.accountId,
    date,
    description: rec.description,
    tags: [...rec.tags],
    rate: rateOrOne(rates, fromCurrency),
    opCurrency,
    opAmount,
    rateDate: date,
    rateSource: ratesSource || 'Saved rates',
    recurringId: rec.id,
    createdAt: now,
    updatedAt: now,
  };
  if (rec.type === 'transfer' && rec.toAccountId) {
    const toAccountCurrency = toAccount?.currency ?? fromCurrency;
    const toCurrency = rec.toCurrency || toAccountCurrency;
    const feeCurrency = feeMode === 'deduct' ? toCurrency : opCurrency;
    const amounts = transferAmounts({ opAmount, opCurrency, fee, feeCurrency, feeMode, fromCurrency, toCurrency, toAccountCurrency, rates });
    entry.amount = amounts.debit;
    entry.toAccountId = rec.toAccountId;
    entry.toAmount = amounts.credit;
    entry.toCurrency = toCurrency;
    entry.toOpAmount = amounts.toOpAmount;
  }
  if (fee > 0) entry.fee = fee;
  if (fee > 0 || rec.feeMode) entry.feeMode = feeMode;
  if (rec.categoryId && rec.type !== 'transfer') entry.categoryId = rec.categoryId;
  return entry;
}

export function applyDueRecurring(state: AppState, todayISO: string, now: number = Date.now()): { state: AppState; created: number } {
  if (state.recurring.length === 0) return { state, created: 0 };
  const newEntries: Entry[] = [];
  let changed = false;
  const recurring: Recurring[] = state.recurring.map((rec) => {
    if (!rec.active) return rec;
    const result = dueDatesFor(rec, todayISO);
    if (result.dates.length === 0 && result.nextDate === rec.nextDate && !result.finished) return rec;
    changed = true;
    for (const date of result.dates) newEntries.push(createEntryFromRecurring(rec, date, state, now));
    return { ...rec, nextDate: result.nextDate, active: result.finished ? false : rec.active };
  });
  if (!changed) return { state, created: 0 };
  return {
    state: { ...state, recurring, entries: [...state.entries, ...newEntries] },
    created: newEntries.length,
  };
}

export function upcomingOccurrences(
  recurring: Recurring[],
  fromISO: string,
  days: number,
  limit = 80,
): Array<{ rec: Recurring; date: string }> {
  const endISO = addDays(fromISO, days);
  const out: Array<{ rec: Recurring; date: string }> = [];
  for (const rec of recurring) {
    if (!rec.active) continue;
    const anchorDay = anchorDayOf(rec.startDate);
    let cursor = rec.nextDate < fromISO ? fromISO : rec.nextDate;
    let guard = 0;
    while (cursor <= endISO && guard < 400 && out.length < limit) {
      if (rec.endDate && cursor > rec.endDate) break;
      out.push({ rec, date: cursor });
      cursor = advanceOccurrence(cursor, rec.frequency, rec.interval, anchorDay);
      guard++;
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.rec.description.localeCompare(b.rec.description) : a.date.localeCompare(b.date))).slice(0, limit);
}
