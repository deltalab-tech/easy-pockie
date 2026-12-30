import type { AppState, Entry } from '../types';
import { accountBalances, totalBalanceMain } from './stats';
import { overdueInvoice } from './creditCard';
import { ledgerState } from './investments';
import { budgetStatuses, entryMainAmount } from './budgets';
import { addMonthsToKey, currentMonthKey, formatDateShort, todayISO } from './date';
import { formatMoney, formatMoneyValue } from './currencies';
import { translate, type Language } from './i18n';
import { normalizeText } from './parse';
import { parseJsonFromText, type AiMessage } from './ai';
import { isNotDoneEntry, isRealizedEntry } from './entryStatus';

export type IssueSeverity = 'info' | 'warning' | 'error';

export interface Issue {
  id: string;
  severity: IssueSeverity;
  title: string;
  detail: string;
  suggestion?: string;
  entryId?: string;
  source: 'local' | 'ai';
}

export interface AccountMetric {
  id: string;
  name: string;
  type: string;
  currency: string;
  balance: number;
  balanceMain: number;
  entryCount: number;
}

export interface EvaluationMetrics {
  totalBalanceMain: number;
  accounts: AccountMetric[];
  monthly: Array<{ month: string; income: number; expense: number }>;
  savingsRate: number | null;
  topCategories: Array<{ name: string; amount: number }>;
  budgetCount: number;
  budgetOverCount: number;
}

export interface AccountEvaluation {
  summary: string;
  score: number | null;
  strengths: string[];
  risks: string[];
  recommendations: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string') return value.trim();
  }
  return '';
}

function strList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0)
    .slice(0, 12);
}

function entryTypeLabel(entry: Entry, lang: Language): string {
  if (entry.type === 'transfer') return translate(lang, 'type.transfer');
  if (entry.type === 'income') return translate(lang, 'type.income');
  return translate(lang, 'type.expense');
}

export function detectLocalIssues(state: AppState, options: { raw?: boolean } = {}): Issue[] {
  const money = options.raw ? formatMoneyValue : formatMoney;
  const lang = state.settings.language;
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(lang, key, vars);
  const issues: Issue[] = [];
  const accounts = new Map(state.accounts.map((account) => [account.id, account]));
  const categories = new Map(state.categories.map((category) => [category.id, category]));
  const receipts = new Map(state.receipts.map((receipt) => [receipt.id, receipt]));

  const duplicateGroups = new Map<string, Entry[]>();
  for (const entry of state.entries) {
    if (entry.type === 'transfer' || isNotDoneEntry(entry)) continue;
    const key = `${entry.type}|${entry.date}|${entry.accountId}|${entry.amount.toFixed(2)}|${normalizeText(entry.description)}`;
    const group = duplicateGroups.get(key);
    if (group) group.push(entry);
    else duplicateGroups.set(key, [entry]);
  }
  let duplicateCount = 0;
  for (const group of duplicateGroups.values()) {
    if (group.length < 2 || duplicateCount >= 15) continue;
    duplicateCount++;
    const entry = group[0];
    const suggestion = t('issues.duplicateSuggestion');
    issues.push({
      id: `local-dup-${entry.id}`,
      severity: 'warning',
      title: t('issues.duplicateTitle'),
      detail: t('issues.duplicateDetail', {
        description: entry.description || t('common.uncategorized'),
        amount: money(entry.amount, entry.currency),
        date: formatDateShort(entry.date),
      }),
      suggestion,
      entryId: group[1].id,
      source: 'local',
    });
  }

  let missingAccountCount = 0;
  let invalidRateCount = 0;
  const uncategorized: Entry[] = [];
  let receiptMismatchCount = 0;
  const missingAccountSuggestion = t('issues.missingAccountSuggestion');
  const invalidRateSuggestion = t('issues.invalidRateSuggestion');
  const receiptMismatchSuggestion = t('issues.receiptMismatchSuggestion');

  for (const entry of state.entries) {
    if (isNotDoneEntry(entry)) continue;
    const hasAccount = accounts.has(entry.accountId);
    const hasDestination = entry.type !== 'transfer' || (entry.toAccountId !== undefined && accounts.has(entry.toAccountId));
    if ((!hasAccount || !hasDestination) && missingAccountCount < 10) {
      missingAccountCount++;
      issues.push({
        id: `local-account-${entry.id}`,
        severity: 'error',
        title: t('issues.missingAccountTitle'),
        detail: t('issues.missingAccountDetail', { description: entry.description, date: formatDateShort(entry.date) }),
        suggestion: missingAccountSuggestion,
        entryId: entry.id,
        source: 'local',
      });
    }
    if ((!Number.isFinite(entry.rate) || entry.rate <= 0) && invalidRateCount < 10) {
      invalidRateCount++;
      issues.push({
        id: `local-rate-${entry.id}`,
        severity: 'error',
        title: t('issues.invalidRateTitle'),
        detail: t('issues.invalidRateDetail', { description: entry.description, date: formatDateShort(entry.date) }),
        suggestion: invalidRateSuggestion,
        entryId: entry.id,
        source: 'local',
      });
    }
    if (entry.type !== 'transfer' && (!entry.categoryId || !categories.has(entry.categoryId))) {
      uncategorized.push(entry);
    }
    if (entry.receiptId) {
      const receipt = receipts.get(entry.receiptId);
      if (!receipt) {
        if (receiptMismatchCount < 10) {
          receiptMismatchCount++;
          issues.push({
            id: `local-receipt-${entry.id}`,
            severity: 'warning',
            title: t('issues.missingReceiptTitle'),
            detail: t('issues.missingReceiptDetail', { description: entry.description, date: formatDateShort(entry.date) }),
            entryId: entry.id,
            source: 'local',
          });
        }
      } else if (receipt.total !== null && Math.abs(receipt.total - entry.amount) > 0.01 && receiptMismatchCount < 10) {
        receiptMismatchCount++;
        issues.push({
          id: `local-receipt-total-${entry.id}`,
          severity: 'warning',
          title: t('issues.receiptMismatchTitle'),
          detail: t('issues.receiptMismatchDetail', {
            description: entry.description || receipt.merchant,
            receiptTotal: money(receipt.total, receipt.currency),
            entryTotal: money(entry.amount, entry.currency),
          }),
          suggestion: receiptMismatchSuggestion,
          entryId: entry.id,
          source: 'local',
        });
      }
    }
  }
  if (uncategorized.length > 0) {
    const examples = uncategorized
      .slice(0, 3)
      .map((entry) => entry.description || entry.date)
      .join(', ');
    issues.push({
      id: 'local-uncategorized',
      severity: 'info',
      title: t('issues.uncategorizedTitle', { count: uncategorized.length }),
      detail: t('issues.uncategorizedDetail', { count: uncategorized.length, examples }),
      suggestion: t('issues.uncategorizedSuggestion'),
      source: 'local',
    });
  }
  const ledger = ledgerState(state).entries;
  const balances = accountBalances(state.accounts, ledger);
  for (const account of state.accounts) {
    if (account.archived) continue;
    const balance = balances[account.id] ?? 0;
    // A card below zero is just a bill not paid yet; only an overdue one is a problem.
    const overdue = overdueInvoice(account, ledger);
    if (overdue) {
      issues.push({
        id: `local-credit-${account.id}`,
        severity: 'warning',
        title: t('issues.creditOpenTitle'),
        detail: t('issues.creditOpenDetail', { account: account.name, amount: money(overdue.amount, account.currency), date: formatDateShort(overdue.dueDate) }),
        suggestion: t('issues.creditOpenSuggestion'),
        source: 'local',
      });
    } else if (account.type !== 'credit' && balance < -0.005) {
      issues.push({
        id: `local-negative-${account.id}`,
        severity: 'warning',
        title: t('issues.negativeBalanceTitle'),
        detail: t('issues.negativeBalanceDetail', { account: account.name, amount: money(balance, account.currency) }),
        suggestion: t('issues.negativeBalanceSuggestion'),
        source: 'local',
      });
    }
  }

  const statuses = budgetStatuses(state.budgets, state.entries, currentMonthKey());
  for (const status of statuses) {
    if (!status.over) continue;
    const categoryName = status.budget.categoryId === null ? t('budget.overall') : categories.get(status.budget.categoryId)?.name ?? t('common.uncategorized');
    issues.push({
      id: `local-budget-${status.budget.id}`,
      severity: 'warning',
      title: t('issues.budgetOverTitle'),
      detail: t('issues.budgetOverDetail', {
        category: categoryName,
        spent: money(status.spent, state.settings.mainCurrency),
        limit: money(status.budget.amount, state.settings.mainCurrency),
      }),
      suggestion: t('issues.budgetOverSuggestion'),
      source: 'local',
    });
  }

  return issues;
}

export function accountMetrics(source: AppState): EvaluationMetrics {
  const state = ledgerState(source);
  const lang = state.settings.language;
  const balances = accountBalances(state.accounts, state.entries);
  const categories = new Map(state.categories.map((category) => [category.id, category]));
  const current = currentMonthKey();
  const months = [addMonthsToKey(current, -2), addMonthsToKey(current, -1), current];
  const monthly = months.map((month) => {
    let income = 0;
    let expense = 0;
    for (const entry of state.entries) {
      if (!isRealizedEntry(entry) || entry.date.slice(0, 7) !== month) continue;
      if (entry.type === 'income') income += entryMainAmount(entry);
      else if (entry.type === 'expense') expense += entryMainAmount(entry);
    }
    return { month, income, expense };
  });
  const totalIncome = monthly.reduce((sum, item) => sum + item.income, 0);
  const totalExpense = monthly.reduce((sum, item) => sum + item.expense, 0);
  const savingsRate = totalIncome > 0 ? ((totalIncome - totalExpense) / totalIncome) * 100 : null;

  const categoryTotals = new Map<string, number>();
  for (const entry of state.entries) {
    if (entry.type !== 'expense' || !isRealizedEntry(entry)) continue;
    const month = entry.date.slice(0, 7);
    if (!months.includes(month)) continue;
    const key = entry.categoryId ?? '';
    categoryTotals.set(key, (categoryTotals.get(key) ?? 0) + entryMainAmount(entry));
  }
  const topCategories = Array.from(categoryTotals.entries())
    .map(([categoryId, amount]) => ({
      name: categoryId ? categories.get(categoryId)?.name ?? translate(lang, 'common.uncategorized') : translate(lang, 'common.uncategorized'),
      amount,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);

  const countByAccount = new Map<string, number>();
  for (const entry of state.entries) {
    if (!isRealizedEntry(entry)) continue;
    countByAccount.set(entry.accountId, (countByAccount.get(entry.accountId) ?? 0) + 1);
    if (entry.toAccountId) countByAccount.set(entry.toAccountId, (countByAccount.get(entry.toAccountId) ?? 0) + 1);
  }
  const accounts: AccountMetric[] = state.accounts
    .filter((account) => !account.archived)
    .map((account) => {
      const balance = balances[account.id] ?? 0;
      return {
        id: account.id,
        name: account.name,
        type: account.type,
        currency: account.currency,
        balance,
        balanceMain: balance * (state.settings.rates[account.currency] ?? 1),
        entryCount: countByAccount.get(account.id) ?? 0,
      };
    });

  const statuses = budgetStatuses(state.budgets, state.entries, current);
  return {
    totalBalanceMain: totalBalanceMain(state.accounts, state.entries, state.settings),
    accounts,
    monthly,
    savingsRate,
    topCategories,
    budgetCount: statuses.length,
    budgetOverCount: statuses.filter((status) => status.over).length,
  };
}

function outputLanguage(lang: Language): string {
  if (lang === 'en') return 'English';
  if (lang === 'es') return 'Spanish';
  if (lang === 'de') return 'German';
  if (lang === 'fr') return 'French';
  if (lang === 'it') return 'Italian';
  return 'Portuguese';
}

const CARD_RULE = 'Credit cards normally show an amount owed until the bill is paid: never report that as an issue or risk by itself, only bills listed as overdue.';

function summarizeEntries(state: AppState, limit = 120): string {
  const lang = state.settings.language;
  const accounts = new Map(state.accounts.map((account) => [account.id, account.name]));
  const categories = new Map(state.categories.map((category) => [category.id, category.name]));
  const sorted = [...state.entries].filter(isRealizedEntry).sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date))).slice(0, limit);
  return sorted
    .map((entry) => {
      const category = entry.categoryId ? categories.get(entry.categoryId) ?? translate(lang, 'common.uncategorized') : translate(lang, 'common.uncategorized');
      return [
        entry.date,
        entryTypeLabel(entry, lang),
        formatMoneyValue(entry.amount, entry.currency),
        accounts.get(entry.accountId) ?? entry.accountId,
        category,
        entry.description,
      ].join(' | ');
    })
    .join('\n');
}

function accountLines(state: AppState, metrics: EvaluationMetrics): string {
  const lang = state.settings.language;
  return metrics.accounts
    .map((account) => {
      const kind = translate(lang, `accountType.${account.type}` as Parameters<typeof translate>[1]);
      if (account.type === 'credit' && account.balance < 0) {
        return `- ${account.name} (${kind}, ${account.currency}): ${translate(lang, 'ai.cardOwed', { amount: formatMoneyValue(-account.balance, account.currency) })} · ${account.entryCount} ${translate(lang, 'nav.entries')}`;
      }
      return `- ${account.name} (${kind}, ${account.currency}): ${formatMoneyValue(account.balance, account.currency)} ≈ ${formatMoneyValue(account.balanceMain, state.settings.mainCurrency)} · ${account.entryCount} ${translate(lang, 'nav.entries')}`;
    })
    .join('\n');
}

export function buildConsistencyMessages(state: AppState, localIssues: Issue[]): AiMessage[] {
  const lang = state.settings.language;
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(lang, key, vars);
  const metrics = accountMetrics(state);
  const localText =
    localIssues.length > 0
      ? localIssues.map((issue) => `- [${issue.severity}] ${issue.title}: ${issue.detail}`).join('\n')
      : t('issues.noneLocal');
  const monthlyText = metrics.monthly
    .map((item) => `${item.month}: ${formatMoneyValue(item.income, state.settings.mainCurrency)} / ${formatMoneyValue(item.expense, state.settings.mainCurrency)}`)
    .join('; ');
  const user = [
    t('ai.consistencyContext', {
      today: todayISO(),
      currency: state.settings.mainCurrency,
      accounts: state.accounts.length,
      entries: state.entries.length,
    }),
    '',
    `## ${t('more.accounts')}`,
    accountLines(state, metrics),
    '',
    `## ${t('ai.monthlyTotals')} (${t('dashboard.income')} / ${t('dashboard.expenses')})`,
    monthlyText,
    '',
    `## ${t('ai.localFindings')}`,
    localText,
    '',
    `## ${t('nav.entries')} (${t('ai.latestEntries')})`,
    summarizeEntries(state),
    '',
    t('ai.consistencyTask'),
  ].join('\n');
  return [
    {
      role: 'system',
      text: `${t('ai.consistencySystem')}\n${CARD_RULE}\n${t('ai.consistencySchema')}\nWrite all text in ${outputLanguage(lang)}.`,
    },
    { role: 'user', text: user },
  ];
}

export function parseAiIssues(text: string): { summary: string; issues: Issue[] } | null {
  const parsed = parseJsonFromText(text);
  if (!parsed) return null;
  const root = Array.isArray(parsed) ? { issues: parsed } : isRecord(parsed) ? parsed : null;
  if (!root) return null;
  const rawIssues = Array.isArray(root.issues) ? root.issues : [];
  const issues: Issue[] = [];
  for (let index = 0; index < rawIssues.length && issues.length < 20; index++) {
    const item = rawIssues[index];
    if (!isRecord(item)) continue;
    const title = str(item, ['title', 'titulo', 'título']).slice(0, 140);
    const detail = str(item, ['detail', 'details', 'detalhe', 'detalle', 'description']).slice(0, 600);
    if (!title && !detail) continue;
    const suggestion = str(item, ['suggestion', 'sugestao', 'sugestão', 'sugerencia', 'recommendation']).slice(0, 400);
    const rawSeverity = str(item, ['severity', 'nivel', 'nível', 'level']).toLowerCase();
    const severity: IssueSeverity = rawSeverity === 'error' || rawSeverity === 'critical' || rawSeverity === 'high' ? 'error' : rawSeverity === 'info' || rawSeverity === 'low' ? 'info' : 'warning';
    const issue: Issue = {
      id: `ai-issue-${index}`,
      severity,
      title: title || detail.slice(0, 80),
      detail: detail || title,
      source: 'ai',
    };
    if (suggestion) issue.suggestion = suggestion;
    issues.push(issue);
  }
  const summary = str(root, ['summary', 'resumo', 'resumen']).slice(0, 1200);
  if (!summary && issues.length === 0) return null;
  return { summary, issues };
}

export function buildAccountReviewMessages(state: AppState, metrics: EvaluationMetrics): AiMessage[] {
  const lang = state.settings.language;
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(lang, key, vars);
  const monthlyText = metrics.monthly.map((item) => `${item.month}: +${formatMoneyValue(item.income, state.settings.mainCurrency)} / -${formatMoneyValue(item.expense, state.settings.mainCurrency)}`).join('\n');
  const savingsText = metrics.savingsRate === null ? t('ai.notAvailable') : `${metrics.savingsRate.toFixed(1)}%`;
  const categoriesText =
    metrics.topCategories.length > 0
      ? metrics.topCategories.map((item) => `${item.name}: ${formatMoneyValue(item.amount, state.settings.mainCurrency)}`).join('; ')
      : t('ai.notAvailable');
  const user = [
    t('ai.evaluationContext', { today: todayISO(), currency: state.settings.mainCurrency }),
    '',
    `${t('more.totalBalance')}: ${formatMoneyValue(metrics.totalBalanceMain, state.settings.mainCurrency)}`,
    `${t('ai.monthlyTotals')}:\n${monthlyText}`,
    `${t('ai.savingsRate')}: ${savingsText}`,
    `${t('ai.topCategories')}: ${categoriesText}`,
    `${t('ai.budgetsSummary', { total: metrics.budgetCount, over: metrics.budgetOverCount })}`,
    '',
    `## ${t('more.accounts')}`,
    accountLines(state, metrics),
    '',
    t('ai.evaluationTask'),
  ].join('\n');
  return [
    {
      role: 'system',
      text: `${t('ai.evaluationSystem')}\n${CARD_RULE}\n${t('ai.evaluationSchema')}\nWrite all text in ${outputLanguage(lang)}.`,
    },
    { role: 'user', text: user },
  ];
}

export function parseAiEvaluation(text: string): AccountEvaluation | null {
  const parsed = parseJsonFromText(text);
  if (!isRecord(parsed)) return null;
  const summary = str(parsed, ['summary', 'resumo', 'resumen']).slice(0, 1600);
  const rawScore = typeof parsed.score === 'number' ? parsed.score : typeof parsed.score === 'string' ? Number(parsed.score) : NaN;
  const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : null;
  const strengths = strList(parsed.strengths ?? parsed.pontosFortes ?? parsed.fortalezas);
  const risks = strList(parsed.risks ?? parsed.riscos ?? parsed.riesgos ?? parsed.weaknesses);
  const recommendations = strList(parsed.recommendations ?? parsed.recomendacoes ?? parsed.recomendaciones ?? parsed.suggestions);
  if (!summary && score === null && strengths.length === 0 && risks.length === 0 && recommendations.length === 0) return null;
  return { summary, score, strengths, risks, recommendations };
}
