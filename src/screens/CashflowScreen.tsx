import { useMemo, useState } from 'react';
import type { Entry } from '../types';
import { useStore } from '../store';
import { buildCashflow } from '../lib/cashflow';
import { addDays, formatDateShort, monthShortLabel, todayISO } from '../lib/date';
import { formatMoney } from '../lib/currencies';
import { useT } from '../lib/i18n';
import { LineChart } from '../components/Charts';
import { EntrySheet } from '../components/EntrySheet';
import { Icon } from '../components/Icons';

export function CashflowScreen({
  onEditEntry,
  notify,
  embedded = false,
}: {
  onEditEntry: (entry: Entry) => void;
  notify: (message: string) => void;
  embedded?: boolean;
}) {
  const { state } = useStore();
  const t = useT();
  const { settings, accounts, categories, tags } = state;
  const [addOpen, setAddOpen] = useState(false);
  const [upcomingExpanded, setUpcomingExpanded] = useState(false);
  const [filterAccountId, setFilterAccountId] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [filterTagId, setFilterTagId] = useState('');
  const [filterFrom, setFilterFrom] = useState('');
  const [filterTo, setFilterTo] = useState('');

  const filters = useMemo(
    () => ({
      accountId: filterAccountId || undefined,
      categoryId: filterCategoryId || undefined,
      tagId: filterTagId || undefined,
      fromDate: filterFrom || undefined,
      toDate: filterTo || undefined,
    }),
    [filterAccountId, filterCategoryId, filterTagId, filterFrom, filterTo],
  );
  const hasFilters = Boolean(filterAccountId || filterCategoryId || filterTagId || filterFrom || filterTo);
  const hasDateFilter = Boolean(filterFrom || filterTo);
  const clearFilters = () => {
    setFilterAccountId('');
    setFilterCategoryId('');
    setFilterTagId('');
    setFilterFrom('');
    setFilterTo('');
  };

  const projection = useMemo(
    () => buildCashflow(state, { pastMonths: 0, futureMonths: 6, filters }),
    [state, filters],
  );
  const monthly = useMemo(
    () => buildCashflow(state, { pastMonths: 0, futureMonths: 3, filters }),
    [state, filters],
  );
  const upcomingEnd = hasDateFilter || upcomingExpanded ? '9999-12-31' : addDays(todayISO(), 90);
  const upcomingResult = useMemo(
    () => buildCashflow(state, { pastMonths: 0, futureMonths: 0, filters, upcomingEnd }),
    [state, filters, upcomingEnd],
  );
  const { summary } = projection;
  const projectionMonths = projection.months;
  const monthlyMonths = monthly.months;
  const upcoming = upcomingResult.upcoming;
  const chartData = useMemo(
    () => projectionMonths.map((row) => ({ label: monthShortLabel(row.month), value: row.balance })),
    [projectionMonths],
  );

  const content = (
    <>
      <section className="card cashflow-filters">
        <div className="card-head">
          <h2>{t('cashflow.filtersTitle')}</h2>
          {hasFilters && (
            <button type="button" className="link-btn" onClick={clearFilters}>
              {t('cashflow.clearFilters')}
            </button>
          )}
        </div>
        <div className="form-row">
          <label className="labeled-input">
            <span>{t('cashflow.filterAccount')}</span>
            <select className="text-input" value={filterAccountId} onChange={(event) => setFilterAccountId(event.target.value)}>
              <option value="">{t('cashflow.filterAll')}</option>
              {accounts
                .filter((account) => !account.archived)
                .map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="labeled-input">
            <span>{t('cashflow.filterCategory')}</span>
            <select className="text-input" value={filterCategoryId} onChange={(event) => setFilterCategoryId(event.target.value)}>
              <option value="">{t('cashflow.filterAll')}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.icon} {category.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="form-row">
          <label className="labeled-input">
            <span>{t('cashflow.filterTag')}</span>
            <select className="text-input" value={filterTagId} onChange={(event) => setFilterTagId(event.target.value)}>
              <option value="">{t('cashflow.filterAll')}</option>
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
            </select>
          </label>
          <span />
        </div>
        <div className="form-row">
          <label className="labeled-input">
            <span>{t('cashflow.filterFrom')}</span>
            <input type="date" className="text-input" value={filterFrom} onChange={(event) => setFilterFrom(event.target.value)} />
          </label>
          <label className="labeled-input">
            <span>{t('cashflow.filterTo')}</span>
            <input type="date" className="text-input" value={filterTo} onChange={(event) => setFilterTo(event.target.value)} />
          </label>
        </div>
      </section>

      <section className="card cashflow-hero">
        <small className="eyebrow">{t('cashflow.projected30')}</small>
        <strong className={`cf-projected ${summary.projectedBalance30 < 0 ? 'negative' : ''}`}>{formatMoney(summary.projectedBalance30, settings.mainCurrency)}</strong>
        <small className="cf-today">{t('cashflow.balanceToday', { amount: formatMoney(summary.balanceToday, settings.mainCurrency) })}</small>
        <div className="cf-split">
          <div className="cf-split-item income">
            <span className="summary-icon">
              <Icon name="arrowUp" size={16} />
            </span>
            <small>{t('cashflow.plannedIncome')}</small>
            <strong className="income-text">+{formatMoney(summary.plannedIncome30, settings.mainCurrency)}</strong>
          </div>
          <div className="cf-split-item expense">
            <span className="summary-icon">
              <Icon name="arrowDown" size={16} />
            </span>
            <small>{t('cashflow.plannedExpense')}</small>
            <strong className="expense-text">−{formatMoney(summary.plannedExpense30, settings.mainCurrency)}</strong>
          </div>
        </div>
        <p className="hint-line">{t('cashflow.summaryHint', { entries: summary.futureEntries, recurring: summary.upcomingRecurring })}</p>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>{t('cashflow.projectionTitle')}</h2>
            <small className="muted">{t('cashflow.projectionSubtitle')}</small>
          </div>
        </div>
        <LineChart data={chartData} currency={settings.mainCurrency} />
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t('cashflow.monthlyTitle')}</h2>
          <span className="muted small">{settings.mainCurrency}</span>
        </div>
        <div className="cf-month-list">
          {monthlyMonths.map((row) => (
            <div key={row.month} className={`cf-month-row ${row.projected ? 'projected' : ''} ${row.current ? 'current' : ''}`}>
              <div className="cf-month-head">
                <strong>{monthShortLabel(row.month)}</strong>
                <span className="cf-badges">
                  {row.includesFuture && <span className="cf-badge future">{t('cashflow.includesFuture')}</span>}
                  <span className={`cf-badge ${row.projected ? 'projected' : row.current ? 'current' : 'realized'}`}>
                    {row.projected ? t('cashflow.projected') : row.current ? t('cashflow.current') : t('cashflow.realized')}
                  </span>
                </span>
              </div>
              <div className="cf-month-grid">
                <span>
                  <small>{t('cashflow.income')}</small>
                  <strong className="income-text">+{formatMoney(row.income, settings.mainCurrency)}</strong>
                </span>
                <span>
                  <small>{t('cashflow.expense')}</small>
                  <strong className="expense-text">−{formatMoney(row.expense, settings.mainCurrency)}</strong>
                </span>
                <span>
                  <small>{t('cashflow.balance')}</small>
                  <strong className={row.balance < 0 ? 'negative' : ''}>{formatMoney(row.balance, settings.mainCurrency)}</strong>
                </span>
              </div>
            </div>
          ))}
        </div>
        <p className="hint-line">{t('cashflow.notes')}</p>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t('cashflow.upcomingTitle')}</h2>
          <button type="button" className="link-btn" onClick={() => setAddOpen(true)}>
            <Icon name="plus" size={14} /> {t('cashflow.addFuture')}
          </button>
        </div>
        {upcoming.length === 0 ? (
          <p className="muted center empty-inline">{t('cashflow.upcomingEmpty')}</p>
        ) : (
          <div className="cf-upcoming-list">
            {upcoming.map((item) => {
              const body = (
                <>
                  <span className={`cf-upcoming-icon ${item.type}`}>
                    <Icon name={item.origin === 'recurring' ? 'repeat' : item.type === 'income' ? 'arrowUp' : 'arrowDown'} size={16} />
                  </span>
                  <span className="cf-upcoming-main">
                    <strong>{item.description || (item.type === 'income' ? t('type.income') : t('type.expense'))}</strong>
                    <small>
                      {formatDateShort(item.date)} · {item.origin === 'recurring' ? t('cashflow.upcomingRecurring') : t('cashflow.upcomingEntry')}
                    </small>
                  </span>
                  <strong className={`cf-upcoming-amount ${item.type === 'income' ? 'income-text' : 'expense-text'}`}>
                    {item.type === 'income' ? '+' : '−'}
                    {formatMoney(item.amount, settings.mainCurrency)}
                  </strong>
                </>
              );
              if (item.origin === 'entry' && item.entryId) {
                return (
                  <button
                    key={item.key}
                    type="button"
                    className="cf-upcoming-row"
                    onClick={() => {
                      const entry = state.entries.find((candidate) => candidate.id === item.entryId);
                      if (entry) onEditEntry(entry);
                    }}
                  >
                    {body}
                  </button>
                );
              }
              return (
                <div key={item.key} className="cf-upcoming-row">
                  {body}
                </div>
              );
            })}
          </div>
        )}
        {!hasDateFilter && (
          <button type="button" className="link-btn cashflow-expand" onClick={() => setUpcomingExpanded((value) => !value)}>
            <Icon name={upcomingExpanded ? 'down' : 'right'} size={14} />{' '}
            {upcomingExpanded ? t('cashflow.collapseFuture') : t('cashflow.expandFuture')}
          </button>
        )}
      </section>

      <EntrySheet open={addOpen} onClose={() => setAddOpen(false)} initialDate={addDays(todayISO(), 1)} notify={notify} />
    </>
  );

  if (embedded) return content;

  return <div className="screen">{content}</div>;
}
