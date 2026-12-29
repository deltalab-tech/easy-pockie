import type { AppState, Entry, Recurring } from '../types';
import { addDays, addMonthsToKey, daysInMonth, todayISO } from './date';
import { entryMainAmount, entryRate } from './budgets';
import { entryStatus } from './entryStatus';
import { advanceOccurrence, anchorDayOf, isSkippedOccurrence, occurrenceKey } from './recurring';
import { roundAmount } from './currencies';
import { investmentTransfer, ledgerState } from './investments';

export interface CashflowMonth {
  month: string;
  income: number;
  expense: number;
  net: number;
  /** Investment trades: change the balance, but are neither income nor expense. */
  investments: number;
  balance: number;
  projected: boolean;
  current: boolean;
  includesFuture: boolean;
}

export interface CashflowItem {
  key: string;
  date: string;
  type: 'income' | 'expense';
  amount: number;
  description: string;
  origin: 'entry' | 'recurring';
  entryId?: string;
}

export interface CashflowSummary {
  balanceToday: number;
  plannedIncome30: number;
  plannedExpense30: number;
  projectedBalance30: number;
  futureEntries: number;
  upcomingRecurring: number;
}

export interface CashflowResult {
  months: CashflowMonth[];
  summary: CashflowSummary;
  upcoming: CashflowItem[];
}

export interface CashflowFilters {
  /** With an account selected, transfers count as money in or out of it. */
  type?: 'income' | 'expense';
  accountId?: string;
  categoryId?: string;
  tagId?: string;
  fromDate?: string;
  toDate?: string;
}

export interface CashflowOptions {
  today?: string;
  pastMonths?: number;
  futureMonths?: number;
  filters?: CashflowFilters;
  upcomingEnd?: string;
}

interface MonthLedger {
  income: number;
  expense: number;
  investments: number;
  hasFuture: boolean;
}

function ledgerFor(map: Map<string, MonthLedger>, month: string): MonthLedger {
  let ledger = map.get(month);
  if (!ledger) {
    ledger = { income: 0, expense: 0, investments: 0, hasFuture: false };
    map.set(month, ledger);
  }
  return ledger;
}

function activeAccountIds(state: AppState): Set<string> {
  return new Set(state.accounts.filter((account) => !account.archived).map((account) => account.id));
}

/**
 * How a record moves money in the current view. Transfers only count when a single account
 * is selected: across all accounts they just move money around.
 */
function flowType(record: Pick<Entry | Recurring, 'type' | 'accountId' | 'toAccountId'>, accountId?: string): 'income' | 'expense' | null {
  if (record.type !== 'transfer') {
    if (accountId && record.accountId !== accountId) return null;
    return record.type;
  }
  if (!accountId) return null;
  if (record.accountId === accountId) return 'expense';
  if (record.toAccountId === accountId) return 'income';
  return null;
}

function entryItem(entry: Entry, amount: number, type: 'income' | 'expense'): CashflowItem {
  return {
    key: `entry-${entry.id}`,
    date: entry.date,
    type,
    amount,
    description: entry.description,
    origin: 'entry',
    entryId: entry.id,
  };
}

function recurringItems(
  rec: Recurring,
  today: string,
  endISO: string,
  amount: number,
  limit: number,
  type: 'income' | 'expense',
): Array<{ date: string; item: CashflowItem }> {
  if (!rec.active) return [];
  const anchorDay = anchorDayOf(rec.startDate);
  let cursor = rec.nextDate;
  let guard = 0;
  while (cursor <= today && guard < 1000) {
    cursor = advanceOccurrence(cursor, rec.frequency, rec.interval, anchorDay);
    guard++;
  }
  const out: Array<{ date: string; item: CashflowItem }> = [];
  while (cursor <= endISO && guard < 2000 && out.length < limit) {
    if (rec.endDate && cursor > rec.endDate) break;
    if (!isSkippedOccurrence(rec, cursor)) out.push({
      date: cursor,
      item: {
        key: `rec-${rec.id}-${cursor}`,
        date: cursor,
        type,
        amount,
        description: rec.description,
        origin: 'recurring',
      },
    });
    cursor = advanceOccurrence(cursor, rec.frequency, rec.interval, anchorDay);
    guard++;
  }
  return out;
}

export function buildCashflow(source: AppState, options: CashflowOptions = {}): CashflowResult {
  const state = ledgerState(source);
  const today = options.today ?? todayISO();
  const currentMonth = today.slice(0, 7);
  const pastMonths = Math.max(0, Math.floor(options.pastMonths ?? 5));
  const futureMonths = Math.max(0, Math.floor(options.futureMonths ?? 6));
  const filters = options.filters ?? {};
  const fromDate = filters.fromDate ?? '';
  const toDate = filters.toDate ?? '';
  const inDateRange = (date: string) => (!fromDate || date >= fromDate) && (!toDate || date <= toDate);
  const matchesEntryFilters = (entry: Entry) =>
    (!filters.categoryId || entry.categoryId === filters.categoryId) &&
    (!filters.tagId || entry.tags.includes(filters.tagId)) &&
    inDateRange(entry.date);
  const matchesRecurringFilters = (rec: Recurring) =>
    (!filters.categoryId || rec.categoryId === filters.categoryId) &&
    (!filters.tagId || rec.tags.includes(filters.tagId));
  const { rates, mainCurrency } = state.settings;
  const activeIds = activeAccountIds(state);
  const accountCurrency = new Map(state.accounts.map((account) => [account.id, account.currency]));
  const activeAccounts = state.accounts.filter((account) => !account.archived);
  const baselineAccounts = filters.accountId ? activeAccounts.filter((account) => account.id === filters.accountId) : activeAccounts;
  const initialMain = baselineAccounts.reduce((sum, account) => sum + account.initialBalance * (rates[account.currency] ?? 1), 0);
  const firstMonth = fromDate ? fromDate.slice(0, 7) : addMonthsToKey(currentMonth, -pastMonths);
  const candidateLastMonth = toDate ? toDate.slice(0, 7) : addMonthsToKey(currentMonth, futureMonths);
  const lastMonth = candidateLastMonth < firstMonth ? firstMonth : candidateLastMonth;
  const [lastYear, lastMonthNumber] = lastMonth.split('-').map(Number);
  const lastDate = `${lastMonth}-${String(daysInMonth(lastYear, lastMonthNumber - 1)).padStart(2, '0')}`;
  const upcomingEnd = options.upcomingEnd ?? lastDate;
  const cutoff30 = addDays(today, 30);
  const scanEnd = [lastDate, cutoff30, upcomingEnd].reduce((latest, date) => (date > latest ? date : latest));
  const ledgers = new Map<string, MonthLedger>();
  const upcoming: CashflowItem[] = [];
  let opening = initialMain;
  let balanceToday = initialMain;
  let futureEntries = 0;
  let plannedIncome30 = 0;
  let plannedExpense30 = 0;

  for (const entry of state.entries) {
    const transfer = filters.accountId || filters.type ? 0 : investmentTransfer(entry);
    if (transfer !== 0) {
      if (!activeIds.has(entry.accountId || (entry.toAccountId ?? '')) || !matchesEntryFilters(entry)) continue;
      const month = entry.date.slice(0, 7);
      balanceToday += transfer;
      if (month < firstMonth) opening += transfer;
      else if (month <= lastMonth) ledgerFor(ledgers, month).investments += transfer;
      continue;
    }
    const flow = flowType(entry, filters.accountId);
    if (!flow || !activeIds.has(filters.accountId ?? entry.accountId)) continue;
    if (filters.type && flow !== filters.type) continue;
    if (!matchesEntryFilters(entry)) continue;
    const status = entryStatus(entry);
    if (status === 'not_done') continue;
    const month = entry.date.slice(0, 7);
    const value =
      entry.type !== 'transfer'
        ? entryMainAmount(entry)
        : flow === 'expense'
          ? entry.amount * entryRate(entry)
          : (entry.toAmount ?? entry.amount) * (rates[accountCurrency.get(entry.toAccountId ?? '') ?? entry.currency] ?? 1);
    const signed = flow === 'income' ? value : -value;
    const isFuture = entry.date > today;
    if (isFuture) futureEntries++;
    if (status === 'confirmed' && !isFuture) balanceToday += signed;
    if ((isFuture || status === 'pending') && entry.date <= cutoff30) {
      if (flow === 'income') plannedIncome30 += value;
      else plannedExpense30 += value;
    }
    if (month < firstMonth) {
      opening += signed;
    } else if (month <= lastMonth) {
      const ledger = ledgerFor(ledgers, month);
      if (flow === 'income') ledger.income += value;
      else ledger.expense += value;
      if (isFuture || status === 'pending') ledger.hasFuture = true;
    }
    if (isFuture && entry.date <= upcomingEnd) upcoming.push(entryItem(entry, roundAmount(value, mainCurrency), flow));
  }

  const materializedRecurring = new Set(
    state.entries
      .filter((entry) => entry.recurringId)
      .map(occurrenceKey),
  );
  let upcomingRecurring = 0;
  for (const rec of state.recurring) {
    const flow = flowType(rec, filters.accountId);
    if (!rec.active || !flow || !activeIds.has(filters.accountId ?? rec.accountId)) continue;
    if (filters.type && flow !== filters.type) continue;
    if (!matchesRecurringFilters(rec)) continue;
    const value = rec.amount * (rates[rec.currency] ?? 1);
    const occurrences = recurringItems(rec, today, scanEnd, roundAmount(value, mainCurrency), 2000, flow);
    for (const { date, item } of occurrences) {
      if (!inDateRange(date)) continue;
      if (materializedRecurring.has(`${rec.id}|${date}`)) continue;
      const month = date.slice(0, 7);
      if (month >= firstMonth && month <= lastMonth) {
        const ledger = ledgerFor(ledgers, month);
        if (flow === 'income') ledger.income += value;
        else ledger.expense += value;
        ledger.hasFuture = true;
      }
      if (date <= lastDate) {
        upcomingRecurring++;
      }
      if (date <= upcomingEnd) {
        upcoming.push(item);
      }
      if (date <= cutoff30) {
        if (flow === 'income') plannedIncome30 += value;
        else plannedExpense30 += value;
      }
    }
  }

  const months: CashflowMonth[] = [];
  let running = opening;
  let monthCursor = firstMonth;
  let guard = 0;
  while (monthCursor <= lastMonth && guard < 600) {
    const month = monthCursor;
    const ledger = ledgers.get(month) ?? { income: 0, expense: 0, investments: 0, hasFuture: false };
    const income = roundAmount(ledger.income, mainCurrency);
    const expense = roundAmount(ledger.expense, mainCurrency);
    const net = roundAmount(income - expense, mainCurrency);
    const investments = roundAmount(ledger.investments, mainCurrency);
    running += net + investments;
    months.push({
      month,
      income,
      expense,
      net,
      investments,
      balance: roundAmount(running, mainCurrency),
      projected: month > currentMonth,
      current: month === currentMonth,
      includesFuture: month <= currentMonth && ledger.hasFuture,
    });
    monthCursor = addMonthsToKey(monthCursor, 1);
    guard++;
  }

  upcoming.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.origin !== b.origin) return a.origin === 'entry' ? -1 : 1;
    return a.description.localeCompare(b.description);
  });

  const roundedIncome30 = roundAmount(plannedIncome30, mainCurrency);
  const roundedExpense30 = roundAmount(plannedExpense30, mainCurrency);
  const roundedBalanceToday = roundAmount(balanceToday, mainCurrency);

  return {
    months,
    summary: {
      balanceToday: roundedBalanceToday,
      plannedIncome30: roundedIncome30,
      plannedExpense30: roundedExpense30,
      projectedBalance30: roundAmount(roundedBalanceToday + roundedIncome30 - roundedExpense30, mainCurrency),
      futureEntries,
      upcomingRecurring,
    },
    upcoming,
  };
}
