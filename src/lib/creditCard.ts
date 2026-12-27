import type { Account, AppState, Entry } from '../types';
import { addMonthsToKey, daysInMonth, monthOf, todayISO } from './date';
import { convertCurrency, rateOrOne } from './exchange';
import { roundAmount } from './currencies';
import { translate } from './i18n';
import { isNotDoneEntry } from './entryStatus';
import { uid } from './stats';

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

export function applyDueCardInvoices(
  state: AppState,
  today: string = todayISO(),
  now: number = Date.now(),
): { state: AppState; created: number } {
  const creditAccounts = state.accounts.filter(
    (account) => account.type === 'credit' && account.statementClosingDay && account.linkedAccountId,
  );
  if (creditAccounts.length === 0) return { state, created: 0 };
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
        date: closingDate,
        description: translate(state.settings.language, 'credit.invoiceTransferDescription', {
          account: account.name,
          date: closingDate,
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
