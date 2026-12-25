import type { Budget, Entry } from '../types';
import { isRealizedEntry } from './entryStatus';

export function entryRate(entry: Entry): number {
  return Number.isFinite(entry.rate) && entry.rate > 0 ? entry.rate : 1;
}

export function entryMainAmount(entry: Entry): number {
  if (entry.type === 'transfer') return 0;
  return entry.amount * entryRate(entry);
}

export function isBudgetActiveInMonth(budget: Budget, monthKey: string): boolean {
  if (budget.startMonth > monthKey) return false;
  if (budget.endMonth && budget.endMonth < monthKey) return false;
  return true;
}

export function budgetSpent(budget: Budget, entries: Entry[], monthKey: string): number {
  let sum = 0;
  for (const entry of entries) {
    if (entry.type !== 'expense' || !isRealizedEntry(entry)) continue;
    if (entry.date.slice(0, 7) !== monthKey) continue;
    if (budget.categoryId !== null && entry.categoryId !== budget.categoryId) continue;
    sum += entryMainAmount(entry);
  }
  return sum;
}

export interface BudgetStatus {
  budget: Budget;
  spent: number;
  remaining: number;
  ratio: number;
  over: boolean;
}

export function budgetStatuses(budgets: Budget[], entries: Entry[], monthKey: string): BudgetStatus[] {
  return budgets
    .filter((budget) => isBudgetActiveInMonth(budget, monthKey))
    .map((budget) => {
      const spent = budgetSpent(budget, entries, monthKey);
      const remaining = budget.amount - spent;
      const ratio = budget.amount > 0 ? spent / budget.amount : spent > 0 ? 99 : 0;
      return { budget, spent, remaining, ratio, over: spent > budget.amount };
    })
    .sort((a, b) => {
      if (a.budget.categoryId === null && b.budget.categoryId !== null) return -1;
      if (a.budget.categoryId !== null && b.budget.categoryId === null) return 1;
      return b.spent - a.spent;
    });
}

export interface LeftToSpend {
  amount: number;
  spent: number;
  remaining: number;
  ratio: number;
  hasOverall: boolean;
}

export function leftToSpend(budgets: Budget[], entries: Entry[], monthKey: string): LeftToSpend | null {
  const statuses = budgetStatuses(budgets, entries, monthKey);
  if (statuses.length === 0) return null;
  const overall = statuses.find((status) => status.budget.categoryId === null);
  if (overall) {
    return {
      amount: overall.budget.amount,
      spent: overall.spent,
      remaining: overall.remaining,
      ratio: overall.ratio,
      hasOverall: true,
    };
  }
  const amount = statuses.reduce((sum, status) => sum + status.budget.amount, 0);
  const spent = statuses.reduce((sum, status) => sum + status.spent, 0);
  const remaining = amount - spent;
  return { amount, spent, remaining, ratio: amount > 0 ? spent / amount : 0, hasOverall: false };
}

export function monthTotals(entries: Entry[], monthKey: string): { income: number; expense: number; net: number } {
  let income = 0;
  let expense = 0;
  for (const entry of entries) {
    if (!isRealizedEntry(entry) || entry.date.slice(0, 7) !== monthKey) continue;
    const value = entryMainAmount(entry);
    if (entry.type === 'income') income += value;
    else if (entry.type === 'expense') expense += value;
  }
  return { income, expense, net: income - expense };
}

export function monthlyTotals(entries: Entry[], months: string[]): Array<{ month: string; income: number; expense: number }> {
  return months.map((month) => {
    const totals = monthTotals(entries, month);
    return { month, income: totals.income, expense: totals.expense };
  });
}

export function categoryBreakdown(entries: Entry[], monthKey: string): Array<{ categoryId: string | null; total: number }> {
  const totals = new Map<string | null, number>();
  for (const entry of entries) {
    if (entry.type !== 'expense' || !isRealizedEntry(entry)) continue;
    if (entry.date.slice(0, 7) !== monthKey) continue;
    const key = entry.categoryId ?? null;
    totals.set(key, (totals.get(key) ?? 0) + entryMainAmount(entry));
  }
  return Array.from(totals.entries())
    .map(([categoryId, total]) => ({ categoryId, total }))
    .sort((a, b) => b.total - a.total);
}
