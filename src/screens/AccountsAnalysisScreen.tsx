import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { LineChart } from '../components/Charts';
import { MonthNav } from '../components/MonthNav';
import { accountBalanceHistory, buildAccountAnalysis } from '../lib/accountAnalysis';
import { formatMoney } from '../lib/currencies';
import { monthLabel, monthShortLabel } from '../lib/date';
import { useT } from '../lib/i18n';

export function AccountsAnalysisScreen({ monthKey, setMonthKey }: { monthKey: string; setMonthKey: (month: string) => void }) {
  const { state } = useStore();
  const t = useT();
  const { categories, entries, settings } = state;
  const [selectedId, setSelectedId] = useState('');

  const analysis = useMemo(() => buildAccountAnalysis(state, monthKey), [state, monthKey]);
  const selected = analysis.accounts.find((row) => row.account.id === selectedId) ?? analysis.accounts[0];
  const history = useMemo(
    () =>
      selected
        ? accountBalanceHistory(selected.account, entries, monthKey).map((item) => ({ label: monthShortLabel(item.month), value: item.balance }))
        : [],
    [selected, entries, monthKey],
  );

  const main = (value: number) => formatMoney(value, settings.mainCurrency);
  const month = monthLabel(monthKey);
  const largest = Math.max(...analysis.accounts.map((row) => Math.abs(row.closingMain)), 0);

  if (!selected) return <p className="card muted center empty-inline">{t('accountAnalysis.empty')}</p>;

  const { account } = selected;
  const own = (value: number) => formatMoney(value, account.currency);
  const topCategory = selected.topCategory
    ? categories.find((category) => category.id === selected.topCategory?.categoryId)?.name ?? t('common.uncategorized')
    : null;

  return (
    <>
      <MonthNav monthKey={monthKey} onChange={setMonthKey} />

      <section className="card">
        <div className="card-head">
          <h2>{t('accountAnalysis.summary', { month })}</h2>
        </div>
        <div className="highlight-grid">
          <div className="highlight-item">
            <small>{t('accountAnalysis.netWorth')}</small>
            <strong className={analysis.netWorth < 0 ? 'expense-text' : ''}>{main(analysis.netWorth)}</strong>
          </div>
          <div className="highlight-item">
            <small>{t('accountAnalysis.change')}</small>
            <strong className={analysis.change < 0 ? 'expense-text' : 'income-text'}>{main(analysis.change)}</strong>
          </div>
          <div className="highlight-item">
            <small>{t('accountAnalysis.assets')}</small>
            <strong>{main(analysis.assets)}</strong>
          </div>
          <div className="highlight-item">
            <small>{t('accountAnalysis.debts')}</small>
            <strong>{main(analysis.debts)}</strong>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>{t('accountAnalysis.balances')}</h2>
            <small className="muted">{t('accountAnalysis.balancesHint')}</small>
          </div>
        </div>
        <div className="account-bars">
          {analysis.accounts.map((row) => (
            <button
              key={row.account.id}
              type="button"
              className={`account-bar-row ${row.account.id === account.id ? 'active' : ''}`}
              aria-pressed={row.account.id === account.id}
              onClick={() => setSelectedId(row.account.id)}
            >
              <span className="account-bar-head">
                <strong>
                  {row.account.icon} {row.account.name}
                </strong>
                <strong className={row.closing < 0 ? 'expense-text' : ''}>{formatMoney(row.closing, row.account.currency)}</strong>
              </span>
              <span className="breakdown-bar">
                <span
                  style={{
                    width: `${largest > 0 ? (Math.abs(row.closingMain) / largest) * 100 : 0}%`,
                    background: row.closingMain < 0 ? 'var(--expense)' : row.account.color,
                  }}
                />
              </span>
              <small className="account-bar-foot">
                <span>
                  {row.share !== null
                    ? t('accountAnalysis.share', { percent: Math.round(row.share * 100) })
                    : row.closing < 0
                      ? t('accountAnalysis.debt')
                      : t('accountAnalysis.zero')}
                </span>
                {row.account.currency !== settings.mainCurrency && <span>≈ {main(row.closingMain)}</span>}
              </small>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t('accountAnalysis.movement', { month })}</h2>
        </div>
        <select
          className="text-input"
          value={account.id}
          onChange={(event) => setSelectedId(event.target.value)}
          aria-label={t('entrySheet.chooseAccount')}
        >
          {analysis.accounts.map((row) => (
            <option key={row.account.id} value={row.account.id}>
              {row.account.icon} {row.account.name} · {row.account.currency}
            </option>
          ))}
        </select>
        <dl className="account-statement">
          <div>
            <dt>{t('accountAnalysis.opening')}</dt>
            <dd>{own(selected.opening)}</dd>
          </div>
          <div>
            <dt>{t('cashflow.income')}</dt>
            <dd className="income-text">+{own(selected.income)}</dd>
          </div>
          <div>
            <dt>{t('accountAnalysis.transfersIn')}</dt>
            <dd className="income-text">+{own(selected.transfersIn)}</dd>
          </div>
          <div>
            <dt>{t('cashflow.expense')}</dt>
            <dd className="expense-text">−{own(selected.expense)}</dd>
          </div>
          <div>
            <dt>{t('accountAnalysis.transfersOut')}</dt>
            <dd className="expense-text">−{own(selected.transfersOut)}</dd>
          </div>
          <div className="total">
            <dt>{t('accountAnalysis.closing')}</dt>
            <dd className={selected.closing < 0 ? 'expense-text' : ''}>{own(selected.closing)}</dd>
          </div>
        </dl>
        <p className="hint-line">
          {selected.count === 0
            ? t('accountAnalysis.noMovement')
            : selected.count === 1
              ? t('entries.countSingular', { count: 1 })
              : t('entries.countPlural', { count: selected.count })}
          {topCategory && selected.topCategory && ` · ${t('charts.topCategory')}: ${topCategory} (${own(selected.topCategory.amount)})`}
        </p>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>{t('charts.balanceEvolution')}</h2>
            <small className="muted">
              {account.name} · {account.currency}
            </small>
          </div>
          <span className="muted small">{t('charts.last6')}</span>
        </div>
        <LineChart data={history} currency={account.currency} />
        <p className="hint-line">{t('accountAnalysis.notes', { currency: settings.mainCurrency })}</p>
      </section>
    </>
  );
}
