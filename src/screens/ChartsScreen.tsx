import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { BarsChart, DonutChart, LineChart, type DonutDatum } from '../components/Charts';
import { MonthNav } from '../components/MonthNav';
import { addMonthsToKey, daysInMonth, monthLabel, monthShortLabel, todayISO } from '../lib/date';
import { entryMainAmount, monthlyTotals } from '../lib/budgets';
import { isRealizedEntry } from '../lib/entryStatus';
import { formatMoney, roundAmount } from '../lib/currencies';
import { investmentTransfer, ledgerState } from '../lib/investments';
import { useT } from '../lib/i18n';
import { ValuesVisibilityButton } from '../components/ValuesVisibility';

const EXTRA_COLORS = ['#94A3B8', '#64748B', '#A16207', '#0E9AA7', '#D63384'];

export function ChartsScreen({
  monthKey,
  setMonthKey,
  embedded = false,
}: {
  monthKey: string;
  setMonthKey: (month: string) => void;
  embedded?: boolean;
}) {
  const { state } = useStore();
  const t = useT();
  const { categories, settings, accounts } = state;
  const { entries } = ledgerState(state);
  const [kind, setKind] = useState<'expense' | 'income'>('expense');

  const categoryMap = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);

  const monthEntries = useMemo(
    () => entries.filter((entry) => entry.date.slice(0, 7) === monthKey && isRealizedEntry(entry)),
    [entries, monthKey],
  );

  const donutData = useMemo<DonutDatum[]>(() => {
    const totals = new Map<string, number>();
    for (const entry of monthEntries) {
      if (entry.type !== kind) continue;
      const key = entry.categoryId ?? '__none__';
      totals.set(key, (totals.get(key) ?? 0) + entryMainAmount(entry));
    }
    const sorted = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 6);
    const rest = sorted.slice(6).reduce((sum, [, value]) => sum + value, 0);
    const data: DonutDatum[] = top.map(([key, value], index) => {
      const category = key === '__none__' ? undefined : categoryMap.get(key);
      return {
        key,
        label: category?.name ?? t('common.uncategorized'),
        value,
        color: category?.color ?? EXTRA_COLORS[index % EXTRA_COLORS.length],
      };
    });
    if (rest > 0) data.push({ key: '__rest__', label: t('charts.otherCategories'), value: rest, color: '#94A3B8' });
    return data;
  }, [monthEntries, kind, categoryMap, t]);

  const kindTotal = useMemo(() => donutData.reduce((sum, item) => sum + item.value, 0), [donutData]);

  const lastSixMonths = useMemo(() => {
    const months: string[] = [];
    for (let i = 5; i >= 0; i--) months.push(addMonthsToKey(monthKey, -i));
    return months;
  }, [monthKey]);

  const barsData = useMemo(
    () =>
      monthlyTotals(entries, lastSixMonths).map((item) => ({
        label: monthShortLabel(item.month),
        income: item.income,
        expense: item.expense,
      })),
    [entries, lastSixMonths],
  );

  const balanceData = useMemo(() => {
    const activeIds = new Set(accounts.filter((account) => !account.archived).map((account) => account.id));
    const initial = accounts
      .filter((account) => activeIds.has(account.id))
      .reduce((sum, account) => sum + account.initialBalance * (settings.rates[account.currency] ?? 1), 0);
    const sorted = entries
      .filter((entry) => (entry.type !== 'transfer' || entry.investment) && activeIds.has(entry.accountId || (entry.toAccountId ?? '')) && isRealizedEntry(entry))
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));
    let running = initial;
    let cursor = 0;
    const points: Array<{ label: string; value: number }> = [];
    for (const month of lastSixMonths) {
      const [year, monthNumber] = month.split('-').map(Number);
      const endDate = `${month}-${String(daysInMonth(year, monthNumber - 1)).padStart(2, '0')}`;
      while (cursor < sorted.length && sorted[cursor].date <= endDate) {
        const entry = sorted[cursor];
        const value = entryMainAmount(entry);
        running += entry.type === 'transfer' ? investmentTransfer(entry) : entry.type === 'income' ? value : -value;
        cursor++;
      }
      points.push({ label: monthShortLabel(month), value: roundAmount(running, settings.mainCurrency) });
    }
    return points;
  }, [accounts, entries, settings.rates, settings.mainCurrency, lastSixMonths]);

  const highlights = useMemo(() => {
    const expenses = monthEntries.filter((entry) => entry.type === 'expense');
    const incomes = monthEntries.filter((entry) => entry.type === 'income');
    const totalExpense = expenses.reduce((sum, entry) => sum + entryMainAmount(entry), 0);
    const totalIncome = incomes.reduce((sum, entry) => sum + entryMainAmount(entry), 0);
    const biggest = [...expenses].sort((a, b) => entryMainAmount(b) - entryMainAmount(a))[0];
    const categoryTotals = new Map<string, number>();
    for (const entry of expenses) {
      const key = entry.categoryId ?? '__none__';
      categoryTotals.set(key, (categoryTotals.get(key) ?? 0) + entryMainAmount(entry));
    }
    let topCategory: DonutDatum | null = null;
    for (const [key, value] of categoryTotals) {
      if (topCategory && value <= topCategory.value) continue;
      const category = key === '__none__' ? undefined : categoryMap.get(key);
      topCategory = { key, label: category?.name ?? t('common.uncategorized'), value, color: category?.color ?? '#94A3B8' };
    }
    const [year, monthNumber] = monthKey.split('-').map(Number);
    const daysInSelected = daysInMonth(year, monthNumber - 1);
    const today = todayISO();
    const elapsedDays = monthKey === today.slice(0, 7) ? Number(today.slice(8, 10)) : daysInSelected;
    const savingsRate = totalIncome > 0 ? (totalIncome - totalExpense) / totalIncome : null;
    return {
      dailyAverage: totalExpense / Math.max(1, elapsedDays),
      savingsRate,
      biggest: biggest ? { description: biggest.description, value: entryMainAmount(biggest) } : null,
      topCategory,
    };
  }, [monthEntries, categoryMap, monthKey, t]);

  const monthName = monthLabel(monthKey);

  const content = (
    <>
      <MonthNav monthKey={monthKey} onChange={setMonthKey} />

      <section className="card">
        <div className="card-head">
          <h2>{kind === 'expense' ? t('charts.expensesByCategory') : t('charts.incomeByCategory')}</h2>
          <div className="mini-toggle" role="tablist" aria-label={t('charts.kindAria')}>
            <button type="button" className={kind === 'expense' ? 'active' : ''} onClick={() => setKind('expense')}>
              {t('filter.expenses')}
            </button>
            <button type="button" className={kind === 'income' ? 'active' : ''} onClick={() => setKind('income')}>
              {t('filter.incomes')}
            </button>
          </div>
        </div>
        {donutData.length === 0 ? (
          <p className="muted center empty-inline">
            {kind === 'expense' ? t('charts.noExpenses', { month: monthName }) : t('charts.noIncome', { month: monthName })}
          </p>
        ) : (
          <>
            <div className="donut-centered">
              <DonutChart
                data={donutData}
                size={200}
                thickness={28}
                centerTop={kind === 'expense' ? t('charts.centerExpenses') : t('charts.centerIncome')}
                centerValue={formatMoney(kindTotal, settings.mainCurrency, { compact: true })}
              />
            </div>
            <ul className="breakdown-list">
              {donutData.map((item) => {
                const share = kindTotal > 0 ? item.value / kindTotal : 0;
                return (
                  <li key={item.key}>
                    <span className="legend-dot" style={{ background: item.color }} />
                    <span className="breakdown-label">
                      <strong>{item.label}</strong>
                      <small>{Math.round(share * 100)}%</small>
                    </span>
                    <span className="breakdown-bar">
                      <span style={{ width: `${Math.max(4, share * 100)}%`, background: item.color }} />
                    </span>
                    <strong className="breakdown-value">{formatMoney(item.value, settings.mainCurrency)}</strong>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t('charts.incomeVsExpense')}</h2>
          <span className="muted small">{t('charts.last6')}</span>
        </div>
        <div className="chart-legend">
          <span>
            <i style={{ background: 'var(--income)' }} /> {t('dashboard.income')}
          </span>
          <span>
            <i style={{ background: 'var(--expense)' }} /> {t('dashboard.expenses')}
          </span>
        </div>
        <BarsChart data={barsData} currency={settings.mainCurrency} />
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t('charts.balanceEvolution')}</h2>
          <span className="muted small">{t('charts.balanceSubtitle')}</span>
        </div>
        <LineChart data={balanceData} currency={settings.mainCurrency} />
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t('charts.highlights', { month: monthName })}</h2>
        </div>
        <div className="highlight-grid">
          <div className="highlight-item">
            <small>{t('charts.dailyAvg')}</small>
            <strong>{formatMoney(highlights.dailyAverage, settings.mainCurrency)}</strong>
          </div>
          <div className="highlight-item">
            <small>{t('charts.savingsRate')}</small>
            <strong className={highlights.savingsRate !== null && highlights.savingsRate < 0 ? 'expense-text' : 'income-text'}>
              {highlights.savingsRate === null ? '—' : `${Math.round(highlights.savingsRate * 100)}%`}
            </strong>
          </div>
          <div className="highlight-item">
            <small>{t('charts.topCategory')}</small>
            <strong>{highlights.topCategory ? highlights.topCategory.label : '—'}</strong>
            {highlights.topCategory && <span className="muted small">{formatMoney(highlights.topCategory.value, settings.mainCurrency)}</span>}
          </div>
          <div className="highlight-item">
            <small>{t('charts.biggestExpense')}</small>
            <strong>{highlights.biggest ? formatMoney(highlights.biggest.value, settings.mainCurrency) : '—'}</strong>
            {highlights.biggest && <span className="muted small ellipsis">{highlights.biggest.description}</span>}
          </div>
        </div>
        <p className="hint-line">{t('charts.notes', { currency: settings.mainCurrency })}</p>
      </section>
    </>
  );

  if (embedded) return content;

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <small className="eyebrow">{t('charts.eyebrow')}</small>
          <h1>{t('nav.charts')}</h1>
        </div>
        <ValuesVisibilityButton />
      </header>
      {content}
    </div>
  );
}
