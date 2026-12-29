import { useMemo, useState } from 'react';
import type { Budget, Recurring } from '../types';
import { useStore } from '../store';
import { budgetStatuses, type BudgetStatus } from '../lib/budgets';
import { formatMoney } from '../lib/currencies';
import { formatDateShort, todayISO } from '../lib/date';
import { recurringFrequencyLabel, upcomingOccurrences } from '../lib/recurring';
import { previewRecurringPause, type PausePreview } from '../lib/entryActions';
import { useT } from '../lib/i18n';
import { PauseRecurringDialog } from '../components/PauseRecurringDialog';
import { MonthNav } from '../components/MonthNav';
import { BudgetSheet } from '../components/BudgetSheet';
import { RecurringSheet } from '../components/RecurringSheet';
import { EntrySheet } from '../components/EntrySheet';
import { Icon } from '../components/Icons';
import { ChoiceDialog } from '../components/Sheet';
import { ValuesVisibilityButton } from '../components/ValuesVisibility';

export function Planning({
  monthKey,
  setMonthKey,
  notify,
}: {
  monthKey: string;
  setMonthKey: (month: string) => void;
  notify: (message: string) => void;
}) {
  const { state, deleteRecurringWithScope, setRecurringActive, runRecurringNow } = useStore();
  const t = useT();
  const { budgets, entries, categories, accounts, settings, recurring } = state;
  const [tab, setTab] = useState<'budgets' | 'recurring'>('budgets');
  const [budgetSheetOpen, setBudgetSheetOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [recurringSheetOpen, setRecurringSheetOpen] = useState(false);
  const [editingRecurring, setEditingRecurring] = useState<Recurring | null>(null);
  const [newRecurringOpen, setNewRecurringOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Recurring | null>(null);

  const statuses = useMemo(() => budgetStatuses(budgets, entries, monthKey), [budgets, entries, monthKey]);
  const categoryMap = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const accountMap = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts]);

  const totals = useMemo(() => {
    const amount = statuses.reduce((sum, item) => sum + item.budget.amount, 0);
    const spent = statuses.reduce((sum, item) => sum + item.spent, 0);
    const overall = statuses.find((item) => item.budget.categoryId === null);
    const overallSpent = overall ? overall.spent : 0;
    return { amount, spent, remaining: amount - spent, overallSpent };
  }, [statuses]);

  const upcoming = useMemo(() => upcomingOccurrences(recurring, todayISO(), 30, 12), [recurring]);
  const [pauseTarget, setPauseTarget] = useState<{ id: string; preview: PausePreview } | null>(null);
  const toggleRecurring = (rec: Recurring) => {
    const preview = rec.active ? previewRecurringPause(state.entries, rec.id, todayISO()) : null;
    if (preview) setPauseTarget({ id: rec.id, preview });
    else setRecurringActive(rec.id, !rec.active);
  };
  const activeRecurring = useMemo(() => [...recurring].sort((a, b) => Number(b.active) - Number(a.active) || a.nextDate.localeCompare(b.nextDate)), [recurring]);
  const deleteFutureEntries = useMemo(() => {
    if (!deleteTarget) return [];
    const today = todayISO();
    return entries.filter((entry) => entry.recurringId === deleteTarget.id && entry.date >= today);
  }, [deleteTarget, entries]);
  const deleteFutureFrom = deleteFutureEntries.length > 0 ? deleteFutureEntries.map((entry) => entry.date).sort()[0] : deleteTarget?.nextDate ?? todayISO();

  const openNewBudget = () => {
    setEditingBudget(null);
    setBudgetSheetOpen(true);
  };
  const openEditBudget = (budget: Budget) => {
    setEditingBudget(budget);
    setBudgetSheetOpen(true);
  };
  const openEditRecurring = (rec: Recurring) => {
    setEditingRecurring(rec);
    setRecurringSheetOpen(true);
  };

  const iconForBudget = (status: BudgetStatus) => {
    if (status.budget.categoryId === null) return { icon: '🎯', color: '#2452B8', name: t('budget.overall'), hint: t('planning.allExpenses') };
    const category = categoryMap.get(status.budget.categoryId);
    return { icon: category?.icon ?? '🏷️', color: category?.color ?? '#64748B', name: category?.name ?? t('planning.categoryFallback'), hint: t('common.category') };
  };

  const iconForRecurring = (rec: Recurring) => {
    if (rec.type === 'transfer') return { icon: '🔁', color: '#2F6FED' };
    const category = rec.categoryId ? categoryMap.get(rec.categoryId) : undefined;
    return { icon: category?.icon ?? (rec.type === 'income' ? '💰' : '🧾'), color: category?.color ?? (rec.type === 'income' ? '#1E9E6A' : '#64748B') };
  };

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <small className="eyebrow">{t('planning.eyebrow')}</small>
          <h1>{tab === 'budgets' ? t('planning.budgets') : t('planning.recurring')}</h1>
        </div>
        <div className="screen-header-actions">
          <ValuesVisibilityButton />
          {tab === 'budgets' ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={openNewBudget}>
              <Icon name="plus" size={18} /> {t('common.newMasc')}
            </button>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewRecurringOpen(true)}>
              <Icon name="plus" size={18} /> {t('common.newFem')}
            </button>
          )}
        </div>
      </header>

      <div className="segmented" role="tablist" aria-label={t('planning.sectionAria')}>
        <button type="button" role="tab" aria-selected={tab === 'budgets'} className={tab === 'budgets' ? 'active' : ''} onClick={() => setTab('budgets')}>
          <Icon name="target" size={18} /> {t('planning.budgets')}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'recurring'} className={tab === 'recurring' ? 'active' : ''} onClick={() => setTab('recurring')}>
          <Icon name="repeat" size={18} /> {t('planning.recurring')} {recurring.length > 0 && <span className="count-badge">{recurring.length}</span>}
        </button>
      </div>

      {tab === 'budgets' ? (
        <>
          <MonthNav monthKey={monthKey} onChange={setMonthKey} />
          {statuses.length === 0 ? (
            <div className="empty-state card">
              <span className="empty-emoji">🎯</span>
              <p>{t('planning.noBudgets')}</p>
              <button type="button" className="btn btn-primary" onClick={openNewBudget}>
                <Icon name="plus" size={18} /> {t('planning.createBudget')}
              </button>
            </div>
          ) : (
            <>
              <section className="card budget-overview">
                <div className="budget-overview-top">
                  <div>
                    <small className="eyebrow">{t('planning.totalBudgeted')}</small>
                    <strong>{formatMoney(totals.amount, settings.mainCurrency)}</strong>
                  </div>
                  <div className="align-right">
                    <small className="eyebrow">{t('planning.remaining')}</small>
                    <strong className={totals.remaining < 0 ? 'expense-text' : 'income-text'}>{formatMoney(totals.remaining, settings.mainCurrency)}</strong>
                  </div>
                </div>
                <div className="progress">
                  <span
                    className={`progress-fill ${totals.remaining < 0 ? 'danger' : totals.amount > 0 && totals.spent / totals.amount >= 0.85 ? 'warning' : 'good'}`}
                    style={{ width: `${Math.min(100, totals.amount > 0 ? Math.max(3, (totals.spent / totals.amount) * 100) : 0)}%` }}
                  />
                </div>
                <small className="lts-meta">
                  {t('planning.spentSummary', { spent: formatMoney(totals.spent, settings.mainCurrency) })}
                </small>
              </section>

              <div className="budget-list">
                {statuses.map((status) => {
                  const info = iconForBudget(status);
                  const tone = status.over ? 'danger' : status.ratio >= 0.85 ? 'warning' : 'good';
                  return (
                    <button type="button" key={status.budget.id} className="card budget-card" onClick={() => openEditBudget(status.budget)}>
                      <span className="avatar" style={{ background: `${info.color}22` }}>
                        {info.icon}
                      </span>
                      <span className="budget-card-main">
                        <span className="budget-card-head">
                          <strong>{info.name}</strong>
                          <span className="budget-values">
                            <strong className={status.over ? 'expense-text' : ''}>{formatMoney(status.spent, settings.mainCurrency)}</strong>
                            <small>{t('planning.ofAmount', { amount: formatMoney(status.budget.amount, settings.mainCurrency) })}</small>
                          </span>
                        </span>
                        <span className="progress">
                          <span className={`progress-fill ${tone}`} style={{ width: `${Math.min(100, Math.max(3, status.ratio * 100))}%` }} />
                        </span>
                        <span className="budget-card-foot">
                          <small>
                            {status.over
                              ? t('planning.overBy', { amount: formatMoney(status.spent - status.budget.amount, settings.mainCurrency) })
                              : t('planning.remainingAmount', { amount: formatMoney(status.remaining, settings.mainCurrency) })}
                            {status.budget.endMonth ? t('planning.untilMonth', { month: status.budget.endMonth }) : ''}
                          </small>
                          <span className="budget-percent">{Math.round(status.ratio * 100)}%</span>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="hint-line">
                <Icon name="info" size={14} /> {t('planning.tapBudgetHint')}
              </p>
            </>
          )}
        </>
      ) : (
        <>
          {recurring.length === 0 ? (
            <div className="empty-state card">
              <span className="empty-emoji">🔁</span>
              <p>{t('planning.noRecurring')}</p>
              <button type="button" className="btn btn-primary" onClick={() => setNewRecurringOpen(true)}>
                <Icon name="plus" size={18} /> {t('planning.createRecurring')}
              </button>
            </div>
          ) : (
            <>
              {upcoming.length > 0 && (
                <section className="card">
                  <div className="card-head">
                    <h2>{t('planning.next30')}</h2>
                    <span className="count-pill">{upcoming.length}</span>
                  </div>
                  <div className="upcoming-list">
                    {upcoming.slice(0, 6).map(({ rec, date }) => {
                      const info = iconForRecurring(rec);
                      const account = accountMap.get(rec.accountId);
                      const isToday = date === todayISO();
                      return (
                        <button type="button" key={`${rec.id}-${date}`} className="upcoming-row" onClick={() => openEditRecurring(rec)}>
                          <span className="upcoming-date">
                            <strong>{date.slice(8, 10)}</strong>
                            <small>{formatDateShort(date).slice(3, 5)}</small>
                          </span>
                          <span className="avatar avatar-sm" style={{ background: `${info.color}22` }}>
                            {info.icon}
                          </span>
                          <span className="option-text">
                            <strong>{rec.description}</strong>
                            <small>
                              {account?.name ?? t('planning.accountFallback')} · {recurringFrequencyLabel(rec)}
                              {isToday ? t('planning.todaySuffix') : ''}
                            </small>
                          </span>
                          <strong className={`amount-${rec.type}`}>
                            {rec.type === 'expense' ? '−' : rec.type === 'income' ? '+' : ''}
                            {formatMoney(rec.amount, account?.currency ?? rec.currency)}
                          </strong>
                        </button>
                      );
                    })}
                  </div>
                  {upcoming.length > 6 && <p className="hint-line">{t('planning.showing6', { count: upcoming.length })}</p>}
                </section>
              )}

              <div className="recurring-list">
                {activeRecurring.map((rec) => {
                  const info = iconForRecurring(rec);
                  const account = accountMap.get(rec.accountId);
                  const toAccount = rec.toAccountId ? accountMap.get(rec.toAccountId) : undefined;
                  return (
                    <article key={rec.id} className={`card recurring-card ${rec.active ? '' : 'paused'}`}>
                      <div className="recurring-head">
                        <span className="avatar" style={{ background: `${info.color}22` }}>
                          {info.icon}
                        </span>
                        <div className="recurring-info">
                          <strong>{rec.description}</strong>
                          <small>
                            {account?.name ?? t('planning.accountFallback')}
                            {toAccount ? ` → ${toAccount.name}` : ''} · {recurringFrequencyLabel(rec)}
                            {rec.occurrenceCount ? ` · ${t('recurring.timesCount', { count: rec.occurrenceCount })}` : ''}
                          </small>
                          <small className="recurring-next">
                            {rec.active ? t('planning.nextDate', { date: formatDateShort(rec.nextDate) }) : t('planning.paused')}
                            {rec.endDate ? t('planning.untilDate', { date: formatDateShort(rec.endDate) }) : ''}
                          </small>
                        </div>
                        <strong className={`amount-${rec.type}`}>
                          {rec.type === 'expense' ? '−' : rec.type === 'income' ? '+' : ''}
                          {formatMoney(rec.amount, account?.currency ?? rec.currency)}
                        </strong>
                      </div>
                      <div className="recurring-actions">
                        <button type="button" className="btn btn-ghost btn-xs" onClick={() => toggleRecurring(rec)}>
                          <Icon name={rec.active ? 'close' : 'check'} size={14} /> {rec.active ? t('planning.pause') : t('planning.resume')}
                        </button>
                        <button type="button" className="btn btn-ghost btn-xs" onClick={() => openEditRecurring(rec)}>
                          <Icon name="edit" size={14} /> {t('common.edit')}
                        </button>
                        {rec.active && (
                          <button type="button" className="btn btn-ghost btn-xs" onClick={async () => { if (await runRecurringNow(rec.id)) notify(t('planning.posted')); }}>
                            <Icon name="check" size={14} /> {t('planning.launchNow')}
                          </button>
                        )}
                        <button type="button" className="btn btn-danger-ghost btn-xs" onClick={() => setDeleteTarget(rec)} aria-label={t('planning.deleteRecurringAria', { name: rec.description })}>
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      <BudgetSheet
        open={budgetSheetOpen}
        onClose={() => setBudgetSheetOpen(false)}
        budget={editingBudget}
        monthKey={monthKey}
        notify={notify}
      />

      <PauseRecurringDialog
        preview={pauseTarget?.preview ?? null}
        onConfirm={() => {
          if (pauseTarget) setRecurringActive(pauseTarget.id, false);
          setPauseTarget(null);
        }}
        onCancel={() => setPauseTarget(null)}
      />
      <RecurringSheet open={recurringSheetOpen} onClose={() => setRecurringSheetOpen(false)} rec={editingRecurring} notify={notify} />

      <EntrySheet open={newRecurringOpen} onClose={() => setNewRecurringOpen(false)} startRecurring notify={notify} />

      <ChoiceDialog
        open={deleteTarget !== null}
        title={t('recurring.scopeTitle')}
        message={t('recurring.scopeMessage')}
        options={[
          {
            value: 'only',
            label: t('recurring.scopeOnlyRule'),
            hint: t('recurring.scopeOnlyRuleHint'),
          },
          {
            value: 'withFuture',
            label: t('recurring.scopeWithFuture'),
            hint: t('recurring.scopeWithFutureHint', { count: deleteFutureEntries.length, date: formatDateShort(deleteFutureFrom) }),
            danger: true,
          },
        ]}
        onSelect={(scope) => {
          if (!deleteTarget) return;
          const includeFuture = scope === 'withFuture';
          deleteRecurringWithScope(deleteTarget.id, includeFuture);
          notify(includeFuture ? t('recurring.deletedWithFuture', { count: deleteFutureEntries.length }) : t('planning.deleted'));
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
