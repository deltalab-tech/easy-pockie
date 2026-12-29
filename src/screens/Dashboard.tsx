import { useMemo, useState } from 'react';
import type { Entry } from '../types';
import { useStore } from '../store';
import { accountBalances, totalBalanceMain } from '../lib/stats';
import { categoryBreakdown, leftToSpend, monthTotals } from '../lib/budgets';
import { buildCashflow } from '../lib/cashflow';
import { formatMoney } from '../lib/currencies';
import { monthLabel } from '../lib/date';
import { useT } from '../lib/i18n';
import { DonutChart } from '../components/Charts';
import { EntryRow, buildLookup } from '../components/EntryList';
import { Icon } from '../components/Icons';
import { MonthNav } from '../components/MonthNav';
import { OverviewTabs } from '../components/OverviewTabs';
import { ledgerState, portfolioValue } from '../lib/investments';
import { EntrySheet } from '../components/EntrySheet';
import { ConfirmDialog } from '../components/Sheet';
import { BtcDisplayToggle } from '../components/BtcDisplayToggle';
import { ValuesVisibilityButton } from '../components/ValuesVisibility';
import type { TabId } from '../App';

export function Dashboard({
  monthKey,
  setMonthKey,
  onNavigate,
  onEditEntry,
  notify,
}: {
  monthKey: string;
  setMonthKey: (month: string) => void;
  onNavigate: (tab: TabId, options?: { month?: string }) => void;
  onEditEntry: (entry: Entry) => void;
  notify: (message: string) => void;
}) {
  const store = useStore();
  const { state } = store;
  const t = useT();
  const { settings, accounts, categories, tags, budgets } = state;
  const { entries } = ledgerState(state);
  const [quickAdd, setQuickAdd] = useState(false);
  const [confirmClearSample, setConfirmClearSample] = useState(false);
  const activeAccounts = useMemo(() => accounts.filter((account) => !account.archived), [accounts]);
  const lookup = useMemo(() => buildLookup(accounts, categories, tags), [accounts, categories, tags]);

  const totals = useMemo(() => monthTotals(entries, monthKey), [entries, monthKey]);
  const totalBalance = useMemo(() => totalBalanceMain(accounts, entries, settings), [accounts, entries, settings]);
  const invested = useMemo(() => portfolioValue(state), [state]);
  const cashflow = useMemo(() => buildCashflow(state).summary, [state]);
  const balances = useMemo(() => accountBalances(activeAccounts, entries), [activeAccounts, entries]);
  const lts = useMemo(() => leftToSpend(budgets, entries, monthKey), [budgets, entries, monthKey]);
  const breakdown = useMemo(() => categoryBreakdown(entries, monthKey), [entries, monthKey]);
  const monthEntries = useMemo(
    () => entries.filter((entry) => entry.date.slice(0, 7) === monthKey).sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date))),
    [entries, monthKey],
  );

  const hour = new Date().getHours();
  const greeting = hour < 12 ? t('greeting.morning') : hour < 18 ? t('greeting.afternoon') : t('greeting.evening');

  const palette = ['#2452B8', '#2F6FED', '#1E9E6A', '#E07A1F', '#7B4BD6', '#0E9AA7', '#D63384', '#C79A00'];
  const chartData = breakdown.slice(0, 5).map((item, index) => {
    const category = item.categoryId ? lookup.categories.get(item.categoryId) : undefined;
    return {
      key: item.categoryId ?? 'none',
      label: category?.name ?? t('common.uncategorized'),
      value: item.total,
      color: category?.color ?? palette[index % palette.length],
    };
  });
  const rest = breakdown.slice(5).reduce((sum, item) => sum + item.total, 0);
  if (rest > 0) chartData.push({ key: 'rest', label: t('common.others'), value: rest, color: '#94A3B8' });

  const ltsTone = !lts ? '' : lts.remaining < 0 ? 'danger' : lts.ratio >= 0.85 ? 'warning' : 'good';
  const monthName = monthLabel(monthKey);

  return (
    <div className="screen dashboard-screen">
      <header className="screen-header">
        <div>
          <small className="eyebrow">
            {greeting}
            {settings.userName ? `, ${settings.userName}` : ''}
          </small>
          <h1>{t('dashboard.title')}</h1>
        </div>
        <div className="screen-header-actions">
          <ValuesVisibilityButton />
        </div>
      </header>

      <OverviewTabs active="dashboard" onSelect={onNavigate} />

      {settings.sampleDataActive && (
        <section className="sample-banner" role="status" aria-live="polite">
          <span className="sample-banner-icon">
            <Icon name="warning" size={18} />
          </span>
          <div className="sample-banner-body">
            <div>
              <h2>{t('dashboard.sampleTitle')}</h2>
              <p>{t('dashboard.sampleDesc')}</p>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setConfirmClearSample(true)}>
              <Icon name="trash" size={16} /> {t('dashboard.deleteSample')}
            </button>
          </div>
        </section>
      )}

      <MonthNav monthKey={monthKey} onChange={setMonthKey} />

      <section className="hero-card" aria-label={t('dashboard.totalBalanceAria')}>
        <div className="hero-card-head">
          <small>{t('dashboard.totalBalance', { currency: settings.mainCurrency })}</small>
          <BtcDisplayToggle />
        </div>
        <strong className={`hero-balance ${totalBalance < 0 ? 'negative' : ''}`}>{formatMoney(totalBalance, settings.mainCurrency)}</strong>
        {state.assets.length > 0 && (
          <button type="button" className="hero-invested" onClick={() => onNavigate('investments')}>
            <span>
              <small>{t('invest.title')}</small>
              <strong>{formatMoney(invested, settings.mainCurrency)}</strong>
            </span>
            <span>
              <small>{t('invest.netWorth')}</small>
              <strong>{formatMoney(totalBalance + invested, settings.mainCurrency)}</strong>
            </span>
          </button>
        )}
        <div className="hero-accounts">
          {activeAccounts.slice(0, 4).map((account) => (
            <span key={account.id} className="hero-account-pill">
              <span>{account.icon}</span>
              <span className="hero-account-name">{account.name}</span>
              <strong className={balances[account.id] < 0 ? 'negative' : ''}>{formatMoney(balances[account.id] ?? 0, account.currency)}</strong>
            </span>
          ))}
          {activeAccounts.length === 0 && <span className="hero-account-pill">{t('dashboard.noAccounts')}</span>}
        </div>
      </section>

      <section className="summary-grid" aria-label={t('dashboard.summaryAria', { month: monthName })}>
        <div className="summary-card income">
          <span className="summary-icon">
            <Icon name="arrowUp" size={16} />
          </span>
          <small>{t('dashboard.income')}</small>
          <strong>{formatMoney(totals.income, settings.mainCurrency)}</strong>
        </div>
        <div className="summary-card expense">
          <span className="summary-icon">
            <Icon name="arrowDown" size={16} />
          </span>
          <small>{t('dashboard.expenses')}</small>
          <strong>{formatMoney(totals.expense, settings.mainCurrency)}</strong>
        </div>
        <div className={`summary-card net ${totals.net < 0 ? 'negative' : ''}`}>
          <span className="summary-icon">
            <Icon name="swap" size={16} />
          </span>
          <small>{t('dashboard.monthBalance')}</small>
          <strong>{formatMoney(totals.net, settings.mainCurrency)}</strong>
        </div>
      </section>

      <section className={`card cashflow-teaser ${lts ? '' : 'wide'}`}>
        <div className="card-head">
          <div>
            <h2>{t('dashboard.cashflowTitle')}</h2>
            <small className="muted">{t('dashboard.cashflowSubtitle')}</small>
          </div>
          <button type="button" className="link-btn" onClick={() => onNavigate('cashflow')}>
            {t('dashboard.viewCashflow')}
          </button>
        </div>
        <div className="cf-teaser-grid">
          <div>
            <small>{t('cashflow.balanceTodayLabel')}</small>
            <strong>{formatMoney(cashflow.balanceToday, settings.mainCurrency)}</strong>
          </div>
          <div>
            <small>{t('cashflow.projected30')}</small>
            <strong className={cashflow.projectedBalance30 < 0 ? 'negative' : ''}>{formatMoney(cashflow.projectedBalance30, settings.mainCurrency)}</strong>
          </div>
        </div>
      </section>

      {lts && (
        <section className="card lts-card">
          <div className="card-head">
            <div>
              <small className="eyebrow">{t('dashboard.budgetMonth', { month: monthName })}</small>
              <h2>{lts.remaining >= 0 ? t('dashboard.canSpend') : t('dashboard.overBudget')}</h2>
            </div>
            <button type="button" className="link-btn" onClick={() => onNavigate('budgets', { month: monthKey })}>
              {t('dashboard.viewBudgets')}
            </button>
          </div>
          <strong className={`lts-remaining ${ltsTone}`}>{formatMoney(lts.remaining, settings.mainCurrency)}</strong>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(lts.ratio, 1) * 100)}>
            <span className={`progress-fill ${ltsTone}`} style={{ width: `${Math.min(100, Math.max(3, lts.ratio * 100))}%` }} />
          </div>
          <small className="lts-meta">
            {t('dashboard.spentOf', {
              spent: formatMoney(lts.spent, settings.mainCurrency),
              total: formatMoney(lts.amount, settings.mainCurrency),
            })}
          </small>
        </section>
      )}

      <section className="card spend-card">
        <div className="card-head">
          <h2>{t('dashboard.spendByCategory')}</h2>
          <button type="button" className="link-btn" onClick={() => onNavigate('charts', { month: monthKey })}>
            {t('dashboard.viewCharts')}
          </button>
        </div>
        {chartData.length === 0 ? (
          <p className="muted center empty-inline">{t('dashboard.noExpensesMonth', { month: monthName })}</p>
        ) : (
          <div className="donut-section">
            <DonutChart data={chartData} size={168} thickness={24} centerTop={t('dashboard.total')} centerValue={formatMoney(totals.expense, settings.mainCurrency, { compact: true })} />
            <ul className="legend-list">
              {chartData.map((item) => (
                <li key={item.key}>
                  <span className="legend-dot" style={{ background: item.color }} />
                  <span className="legend-label">{item.label}</span>
                  <strong>{Math.round((item.value / Math.max(totals.expense, 0.01)) * 100)}%</strong>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="card entries-card">
        <div className="card-head">
          <h2>{t('dashboard.entriesMonth', { month: monthName })}</h2>
          <button type="button" className="link-btn" onClick={() => onNavigate('entries', { month: monthKey })}>
            {t('dashboard.viewAll')}
          </button>
        </div>
        {monthEntries.length === 0 ? (
          <div className="empty-state">
            <span className="empty-emoji">🧾</span>
            <p>{t('dashboard.noEntriesMonth')}</p>
            <button type="button" className="btn btn-primary" onClick={() => setQuickAdd(true)}>
              <Icon name="plus" size={18} /> {t('dashboard.addEntry')}
            </button>
          </div>
        ) : (
          <div className="entry-list">
            {monthEntries.slice(0, 5).map((entry) => (
              <EntryRow key={entry.id} entry={entry} accounts={lookup.accounts} categories={lookup.categories} tags={lookup.tags} mainCurrency={settings.mainCurrency} onClick={() => onEditEntry(entry)} />
            ))}
          </div>
        )}
      </section>

      <EntrySheet open={quickAdd} onClose={() => setQuickAdd(false)} notify={notify} />
      <ConfirmDialog
        open={confirmClearSample}
        title={t('dashboard.clearSampleTitle')}
        message={t('dashboard.clearSampleMessage')}
        confirmLabel={t('dashboard.clearSampleConfirm')}
        danger
        onConfirm={() => {
          setConfirmClearSample(false);
          store.resetAll(false);
          notify(t('notify.sampleCleared'));
        }}
        onCancel={() => setConfirmClearSample(false)}
      />
    </div>
  );
}
