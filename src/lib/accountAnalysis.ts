import type { Account, AppState, Entry } from '../types';
import { addMonthsToKey } from './date';
import { isRealizedEntry } from './entryStatus';
import { roundAmount } from './currencies';
import { ledgerState } from './investments';

/** Amounts in the account's own currency, except those named `Main`. */
export interface AccountMonth {
  account: Account;
  opening: number;
  income: number;
  expense: number;
  transfersIn: number;
  transfersOut: number;
  net: number;
  closing: number;
  closingMain: number;
  /** Part of all positive balances, or null when the balance is not positive. */
  share: number | null;
  count: number;
  topCategory: { categoryId: string | null; amount: number } | null;
}

export interface AccountAnalysis {
  accounts: AccountMonth[];
  assets: number;
  debts: number;
  netWorth: number;
  change: number;
}

function movements(entry: Entry, accountId: string): Array<{ kind: 'income' | 'expense' | 'transfersIn' | 'transfersOut'; amount: number }> {
  if (entry.type !== 'transfer') return entry.accountId === accountId ? [{ kind: entry.type, amount: entry.amount }] : [];
  const out: ReturnType<typeof movements> = [];
  if (entry.accountId === accountId) out.push({ kind: 'transfersOut', amount: entry.amount });
  if (entry.toAccountId === accountId) out.push({ kind: 'transfersIn', amount: entry.toAmount ?? entry.amount });
  return out;
}

function analyzeAccount(account: Account, entries: Entry[], monthKey: string): Omit<AccountMonth, 'closingMain' | 'share'> {
  const totals = { income: 0, expense: 0, transfersIn: 0, transfersOut: 0 };
  const categories = new Map<string | null, number>();
  let opening = account.initialBalance;
  let count = 0;
  for (const entry of entries) {
    const month = entry.date.slice(0, 7);
    if (month > monthKey || !isRealizedEntry(entry)) continue;
    const moves = movements(entry, account.id);
    if (moves.length === 0) continue;
    if (month < monthKey) {
      for (const { kind, amount } of moves) opening += kind === 'income' || kind === 'transfersIn' ? amount : -amount;
      continue;
    }
    count++;
    for (const { kind, amount } of moves) totals[kind] += amount;
    if (entry.type === 'expense') {
      const key = entry.categoryId ?? null;
      categories.set(key, (categories.get(key) ?? 0) + entry.amount);
    }
  }
  const round = (value: number) => roundAmount(value, account.currency);
  const top = [...categories].sort((a, b) => b[1] - a[1])[0];
  const net = totals.income + totals.transfersIn - totals.expense - totals.transfersOut;
  return {
    account,
    opening: round(opening),
    income: round(totals.income),
    expense: round(totals.expense),
    transfersIn: round(totals.transfersIn),
    transfersOut: round(totals.transfersOut),
    net: round(net),
    closing: round(opening + net),
    count,
    topCategory: top ? { categoryId: top[0], amount: round(top[1]) } : null,
  };
}

/** Confirmed movements of each active account in the month. Main-currency totals use the current rates. */
export function buildAccountAnalysis(state: AppState, monthKey: string): AccountAnalysis {
  const { rates, mainCurrency } = state.settings;
  const { entries } = ledgerState(state);
  let assets = 0;
  let debts = 0;
  let openingTotal = 0;
  const rows = state.accounts
    .filter((account) => !account.archived)
    .map((account) => {
      const row = analyzeAccount(account, entries, monthKey);
      const rate = rates[account.currency] ?? 1;
      const closingMain = row.closing * rate;
      openingTotal += row.opening * rate;
      if (closingMain > 0) assets += closingMain;
      else debts -= closingMain;
      return { ...row, closingMain };
    });
  const round = (value: number) => roundAmount(value, mainCurrency);
  return {
    accounts: rows
      .map((row) => ({ ...row, closingMain: round(row.closingMain), share: row.closingMain > 0 ? row.closingMain / assets : null }))
      .sort((a, b) => b.closingMain - a.closingMain),
    assets: round(assets),
    debts: round(debts),
    netWorth: round(assets - debts),
    change: round(assets - debts - openingTotal),
  };
}

/** Balance of one account at the end of each month, up to `monthKey`. */
export function accountBalanceHistory(account: Account, entries: Entry[], monthKey: string, months = 6): Array<{ month: string; balance: number }> {
  const keys = Array.from({ length: months }, (_, index) => addMonthsToKey(monthKey, index - months + 1));
  const changes = new Map<string, number>();
  let balance = account.initialBalance;
  for (const entry of entries) {
    if (!isRealizedEntry(entry)) continue;
    const month = entry.date.slice(0, 7);
    for (const { kind, amount } of movements(entry, account.id)) {
      const signed = kind === 'income' || kind === 'transfersIn' ? amount : -amount;
      if (month < keys[0]) balance += signed;
      else changes.set(month, (changes.get(month) ?? 0) + signed);
    }
  }
  return keys.map((month) => {
    balance += changes.get(month) ?? 0;
    return { month, balance: roundAmount(balance, account.currency) };
  });
}
