import type { Account, AppState, Entry } from '../types';
import { addMonthsToKey, daysInMonth, formatDateShort, monthOf, todayISO } from './date';
import { convertCurrency, rateOrOne } from './exchange';
import { roundAmount } from './currencies';
import { translate } from './i18n';
import { isNotDoneEntry, isPendingEntry } from './entryStatus';
import { accountBalance, uid } from './stats';

export function closingDateInMonth(monthKey: string, closingDay: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const maxDay = daysInMonth(year, month - 1);
  const day = Math.max(1, Math.min(Math.floor(closingDay), maxDay));
  return `${monthKey}-${String(day).padStart(2, '0')}`;
}

export function latestClosingDate(closingDay: number, today: string): string {
  const monthKey = monthOf(today);
  const current = closingDateInMonth(monthKey, closingDay);
  if (current <= today) return current;
  return closingDateInMonth(addMonthsToKey(monthKey, -1), closingDay);
}

export function previousClosingDate(closingDay: number, closingDate: string): string {
  return closingDateInMonth(addMonthsToKey(monthOf(closingDate), -1), closingDay);
}

/** First due day after the closing date. Without a due day, payment falls on the closing date. */
export function dueDateForClosing(closingDate: string, dueDay?: number): string {
  if (!dueDay) return closingDate;
  const sameMonth = closingDateInMonth(monthOf(closingDate), dueDay);
  return sameMonth > closingDate ? sameMonth : closingDateInMonth(addMonthsToKey(monthOf(closingDate), 1), dueDay);
}

export function invoiceTotalForClosing(account: Account, entries: Entry[], closingDate: string): number {
  const closingDay = account.statementClosingDay;
  if (!closingDay) return 0;
  const cycleStart = previousClosingDate(closingDay, closingDate);
  let total = 0;
  for (const entry of entries) {
    if (entry.accountId !== account.id || entry.type === 'transfer' || isNotDoneEntry(entry)) continue;
    if (entry.date <= cycleStart || entry.date > closingDate) continue;
    if (entry.type === 'expense') total += entry.amount;
    else if (entry.type === 'income') total -= entry.amount;
  }
  return roundAmount(total, account.currency);
}

/** What is still owed of the bills whose due date has passed; null when nothing is, or when the card has no billing days. */
export function overdueInvoice(account: Account, entries: Entry[], today: string = todayISO()): { amount: number; dueDate: string } | null {
  const { statementClosingDay: closingDay, paymentDueDay: dueDay } = account;
  if (account.type !== 'credit' || !closingDay || !dueDay) return null;
  let closing = latestClosingDate(closingDay, today);
  while (dueDateForClosing(closing, dueDay) >= today) closing = previousClosingDate(closingDay, closing);
  const done = entries.filter((entry) => !isNotDoneEntry(entry));
  const billed = done.filter((entry) => entry.accountId === account.id && entry.type === 'expense' && entry.date <= closing);
  const other = done.filter((entry) => entry.accountId !== account.id || entry.type === 'income' || (entry.type === 'transfer' && entry.date <= closing));
  // An opening balance alone says nothing about when it is due.
  const purchases = billed.reduce((sum, entry) => sum + entry.amount, 0);
  const amount = roundAmount(Math.min(purchases, -accountBalance(account, [...billed, ...other])), account.currency);
  return amount > 0.005 ? { amount, dueDate: dueDateForClosing(closing, dueDay) } : null;
}

export function invoiceKeyFor(accountId: string, closingDate: string): string {
  return `${accountId}:${closingDate}`;
}

export function hasInvoiceTransfer(entries: Entry[], accountId: string, closingDate: string): boolean {
  const key = invoiceKeyFor(accountId, closingDate);
  return entries.some((entry) => entry.invoiceKey === key);
}

function pendingClosingDates(lastScheduled: string | undefined, closingDay: number, latest: string): string[] {
  if (!lastScheduled) return [latest];
  if (lastScheduled >= latest) return [];
  const dates: string[] = [];
  let monthKey = addMonthsToKey(monthOf(lastScheduled), 1);
  const endMonth = monthOf(latest);
  for (let guard = 0; guard < 120 && monthKey <= endMonth; guard++) {
    const closing = closingDateInMonth(monthKey, closingDay);
    if (closing > lastScheduled && closing <= latest) dates.push(closing);
    monthKey = addMonthsToKey(monthKey, 1);
  }
  return dates.length > 0 ? dates : [latest];
}

/** Payments scheduled on the closing date by older versions move to the due date, unless edited or settled. */
function moveUntouchedInvoicesToDueDate(entries: Entry[], cards: Account[]): Entry[] {
  let changed = false;
  const next = entries.map((entry) => {
    if (!entry.invoiceKey || entry.status !== 'pending' || entry.updatedAt !== entry.createdAt) return entry;
    const card = cards.find((account) => account.id === entry.toAccountId);
    if (!card || entry.invoiceKey !== invoiceKeyFor(card.id, entry.date)) return entry;
    const date = dueDateForClosing(entry.date, card.paymentDueDay);
    if (date === entry.date) return entry;
    changed = true;
    return { ...entry, date };
  });
  return changed ? next : entries;
}

export interface InvoiceAdjustment {
  entryId: string;
  account: Account;
  closingDate: string;
  from: number;
  to: number;
  paid: boolean;
}

function invoiceShare(entry: Entry): number {
  if (entry.type === 'transfer' || isNotDoneEntry(entry)) return 0;
  return entry.type === 'expense' ? entry.amount : -entry.amount;
}

/**
 * Closed invoices whose total changes when the entries go from `before` to `after`.
 * Works on the difference, so a payment amount edited by hand is preserved.
 */
export function invoiceAdjustments(accounts: Account[], before: Entry[], after: Entry[]): InvoiceAdjustment[] {
  const cards = new Map(accounts.filter((account) => account.type === 'credit' && account.statementClosingDay).map((account) => [account.id, account]));
  if (cards.size === 0 || before === after) return [];
  const previous = new Map(before.map((entry) => [entry.id, entry]));
  const current = new Map(after.map((entry) => [entry.id, entry]));
  const changes: Array<{ entry: Entry; share: number }> = [];
  for (const entry of before) {
    if (cards.has(entry.accountId) && current.get(entry.id) !== entry) changes.push({ entry, share: -invoiceShare(entry) });
  }
  for (const entry of after) {
    if (cards.has(entry.accountId) && previous.get(entry.id) !== entry) changes.push({ entry, share: invoiceShare(entry) });
  }
  if (changes.length === 0) return [];
  const result: InvoiceAdjustment[] = [];
  for (const invoice of after) {
    if (!invoice.invoiceKey || !previous.has(invoice.id) || isNotDoneEntry(invoice)) continue;
    const split = invoice.invoiceKey.lastIndexOf(':');
    const account = cards.get(invoice.invoiceKey.slice(0, split));
    const closingDate = invoice.invoiceKey.slice(split + 1);
    if (!account) continue;
    const start = previousClosingDate(account.statementClosingDay as number, closingDate);
    let delta = 0;
    for (const { entry, share } of changes) {
      if (entry.accountId === account.id && entry.date > start && entry.date <= closingDate) delta += share;
    }
    if (Math.abs(delta) <= 0.005) continue;
    const from = invoice.toAmount ?? invoice.amount;
    const to = Math.max(0, roundAmount(from + delta, account.currency));
    if (to === from) continue;
    result.push({ entryId: invoice.id, account, closingDate, from, to, paid: !isPendingEntry(invoice) });
  }
  return result;
}

export function adjustClosedInvoices(prev: AppState, next: AppState, now: number = Date.now()): AppState {
  const adjustments = new Map(invoiceAdjustments(next.accounts, prev.entries, next.entries).map((item) => [item.entryId, item]));
  if (adjustments.size === 0) return next;
  return {
    ...next,
    entries: next.entries.map((entry) => {
      const adjustment = adjustments.get(entry.id);
      if (!adjustment) return entry;
      const { from, to, account } = adjustment;
      const amount =
        from > 0
          ? roundAmount((entry.amount * to) / from, entry.currency)
          : convertCurrency(to, account.currency, entry.currency, next.settings.rates);
      const updated: Entry = { ...entry, amount, toAmount: to, toCurrency: account.currency, toOpAmount: to, opCurrency: entry.currency, opAmount: amount, updatedAt: now };
      delete updated.fee;
      delete updated.feeMode;
      return updated;
    }),
  };
}

export function applyDueCardInvoices(
  state: AppState,
  today: string = todayISO(),
  now: number = Date.now(),
): { state: AppState; created: number } {
  const creditAccounts = state.accounts.filter(
    (account) => account.type === 'credit' && account.statementClosingDay && account.linkedAccountId,
  );
  if (creditAccounts.length === 0) return { state, created: 0 };
  const rescheduled = moveUntouchedInvoicesToDueDate(state.entries, creditAccounts);
  if (rescheduled !== state.entries) state = { ...state, entries: rescheduled };
  const entries = [...state.entries];
  const createdEntries: Entry[] = [];
  const updatedAccounts = new Map<string, Account>();
  for (const account of creditAccounts) {
    const closingDay = account.statementClosingDay as number;
    const linked = state.accounts.find((item) => item.id === account.linkedAccountId);
    if (!linked || linked.id === account.id) continue;
    const latest = latestClosingDate(closingDay, today);
    const closings = pendingClosingDates(account.lastScheduledInvoice, closingDay, latest);
    for (const closingDate of closings) {
      const total = invoiceTotalForClosing(account, entries, closingDate);
      if (total <= 0.005) continue;
      updatedAccounts.set(account.id, { ...account, lastScheduledInvoice: closingDate });
      if (hasInvoiceTransfer(entries, account.id, closingDate)) continue;
      const debit = convertCurrency(total, account.currency, linked.currency, state.settings.rates);
      const entry: Entry = {
        id: uid('entry'),
        type: 'transfer',
        amount: debit,
        currency: linked.currency,
        accountId: linked.id,
        toAccountId: account.id,
        toAmount: total,
        toCurrency: account.currency,
        toOpAmount: total,
        opCurrency: linked.currency,
        opAmount: debit,
        date: dueDateForClosing(closingDate, account.paymentDueDay),
        description: translate(state.settings.language, 'credit.invoiceTransferDescription', {
          account: account.name,
          date: formatDateShort(closingDate),
        }),
        tags: [],
        rate: rateOrOne(state.settings.rates, linked.currency),
        status: 'pending',
        invoiceKey: invoiceKeyFor(account.id, closingDate),
        createdAt: now,
        updatedAt: now,
      };
      createdEntries.push(entry);
      entries.push(entry);
    }
  }
  if (updatedAccounts.size === 0) return { state, created: 0 };
  return {
    state: {
      ...state,
      accounts: state.accounts.map((account) => updatedAccounts.get(account.id) ?? account),
      entries: createdEntries.length > 0 ? [...state.entries, ...createdEntries] : state.entries,
    },
    created: createdEntries.length,
  };
}
