import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { AssetSheet } from '../components/AssetSheet';
import { LineChart } from '../components/Charts';
import { Icon } from '../components/Icons';
import { MonthNav } from '../components/MonthNav';
import { OperationSheet, type OperationTarget } from '../components/OperationSheet';
import { SectionTabs } from '../components/SectionTabs';
import { ValuesVisibilityButton } from '../components/ValuesVisibility';
import { formatMoney, formatPercent } from '../lib/currencies';
import { currentMonthKey, formatDateShort, monthLabel, monthShortLabel } from '../lib/date';
import { useT } from '../lib/i18n';
import { isMatured, KIND_ICONS, portfolioMonths, portfolioRows, weightsBy, type PortfolioMonth, type PortfolioRow } from '../lib/investments';
import type { Account, AssetKind } from '../types';

type Section = 'portfolio' | 'monthly' | 'charts';
type WeightMode = 'asset' | 'kind' | 'account';

const tone = (value: number) => (value < 0 ? 'expense-text' : value > 0 ? 'income-text' : '');

export function Investments({ openAssetId, onOpenAsset, notify }: { openAssetId: string | null; onOpenAsset: (assetId: string | null) => void; notify: (message: string) => void }) {
  const { state, refreshAssetPrices, pricesLoading } = useStore();
  const t = useT();
  const main = state.settings.mainCurrency;
  const [section, setSection] = useState<Section>('portfolio');
  const [selectedMonth, setSelectedMonth] = useState(currentMonthKey());
  const [operation, setOperation] = useState<OperationTarget | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const month = selectedMonth > currentMonthKey() ? currentMonthKey() : selectedMonth;

  const rows = useMemo(() => portfolioRows(state, month), [state, month]);
  const months = useMemo(() => portfolioMonths(state, month), [state, month]);
  const money = (value: number) => formatMoney(value, main);
  const hasQuotes = state.assets.some((asset) => asset.autoPrice && asset.symbol && !asset.closing);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [section]);

  const updatePrices = async () => {
    const result = await refreshAssetPrices({ force: true });
    notify(result.ok ? t('invest.pricesUpdated') : result.error ?? '');
  };

  const openRows = rows.filter((row) => row.summary.quantity > 0 || !row.asset.closing);
  const closedRows = rows.filter((row) => row.summary.quantity === 0 && row.asset.closing);
  const listed = showClosed ? closedRows : openRows;
  const current = months[months.length - 1];
  const matured = openRows.filter((row) => isMatured(row.asset, row.summary.quantity));
  const stale = openRows.filter((row) => row.stale && !matured.includes(row));

  return (
    <div className="screen investments-screen">
      <header className="screen-header">
        <div>
          <small className="eyebrow">{t('invest.eyebrow')}</small>
          <h1>{t('invest.title')}</h1>
        </div>
        <div className="screen-header-actions">
          <ValuesVisibilityButton />
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setOperation({})}>
            <Icon name="plus" size={18} /> {t('invest.newShort')}
          </button>
        </div>
      </header>

      {state.assets.length === 0 ? (
        <div className="empty-state card">
          <span className="empty-emoji">📈</span>
          <p>{t('invest.empty')}</p>
          <button type="button" className="btn btn-primary" onClick={() => setOperation({})}>
            <Icon name="plus" size={18} /> {t('invest.addFirst')}
          </button>
          <p className="hint-line">{t('invest.opHint.opening')}</p>
        </div>
      ) : (
        <>
          <SectionTabs
            ariaLabel={t('invest.sectionsAria')}
            active={section}
            onSelect={setSection}
            tabs={[
              { id: 'portfolio', label: t('invest.tabPortfolio'), icon: 'wallet' },
              { id: 'monthly', label: t('invest.tabMonthly'), icon: 'calendar' },
              { id: 'charts', label: t('invest.tabCharts'), icon: 'lineChart' },
            ]}
          />
          <MonthNav monthKey={month} onChange={setSelectedMonth} />

          {stale.length > 0 && (
            <p className="hint-banner warning" role="status">
              <Icon name="warning" size={16} /> <span>{t('invest.staleNotice', { names: stale.map((row) => row.asset.name).join(', ') })}</span>
            </p>
          )}

          {matured.length > 0 && (
            <div className="hint-banner warning matured" role="status">
              <Icon name="calendar" size={16} />
              <span>
                {t('invest.maturedNotice')}
                <span className="asset-actions">
                  {matured.map((row) => (
                    <button key={row.asset.id} type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenAsset(row.asset.id)}>
                      {row.asset.name}
                    </button>
                  ))}
                </span>
              </span>
            </div>
          )}

          {section === 'portfolio' && (
            <>
              <section className="hero-card subtle">
                <small>{t('invest.portfolioValue', { currency: main })}</small>
                <strong className={`hero-balance ${(current?.value ?? 0) < 0 ? 'negative' : ''}`}>{money(current?.value ?? 0)}</strong>
                <small>
                  {t('invest.monthReturn')}: {current && current.monthReturn !== null ? formatPercent(current.monthReturn, { signed: true }) : '—'} · {t('invest.accumulated')}:{' '}
                  {current ? formatPercent(current.accumulated, { signed: true }) : '—'}
                </small>
              </section>
              {current && <MonthSummary item={current} money={money} title={t('invest.monthSummary', { month: monthLabel(month) })} />}

              <section className="card">
                <div className="card-head">
                  <h2>{t('invest.assets')}</h2>
                  {hasQuotes && (
                    <button type="button" className="link-btn" disabled={pricesLoading} onClick={() => void updatePrices()}>
                      {t(pricesLoading ? 'invest.pricesLoading' : 'invest.refreshPrices')}
                    </button>
                  )}
                </div>
                {closedRows.length > 0 && (
                  <div className="segmented small" role="tablist" aria-label={t('invest.assets')}>
                    <button type="button" role="tab" aria-selected={!showClosed} className={showClosed ? '' : 'active'} onClick={() => setShowClosed(false)}>
                      {t('invest.openAssets', { count: openRows.length })}
                    </button>
                    <button type="button" role="tab" aria-selected={showClosed} className={showClosed ? 'active' : ''} onClick={() => setShowClosed(true)}>
                      {t('invest.closedAssets', { count: closedRows.length })}
                    </button>
                  </div>
                )}
                {listed.length === 0 ? (
                  <p className="muted center empty-inline">{t('invest.noneInMonth')}</p>
                ) : (
                  <div className="entry-list">
                    {listed.map((row) => (
                      <AssetRow key={row.asset.id} row={row} main={main} account={state.accounts.find((account) => account.id === row.asset.accountId)} onOpen={() => onOpenAsset(row.asset.id)} />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {section === 'monthly' && (
            <section className="card">
              <div className="card-head">
                <h2>{t('invest.tabMonthly')}</h2>
                <span className="muted small">{main}</span>
              </div>
              {months.length === 0 ? (
                <p className="muted center empty-inline">{t('invest.noneInMonth')}</p>
              ) : (
                <div className="cf-month-list">
                  {[...months].reverse().map((item) => (
                    <div key={item.month} className="cf-month-row">
                      <div className="cf-month-head">
                        <strong>{monthShortLabel(item.month)}</strong>
                        <strong className={tone(item.monthReturn ?? 0)}>{item.monthReturn === null ? '—' : formatPercent(item.monthReturn, { signed: true })}</strong>
                      </div>
                      <MonthGrid item={item} money={money} />
                    </div>
                  ))}
                </div>
              )}
              <p className="hint-line">{t('invest.monthlyNotes')}</p>
            </section>
          )}

          {section === 'charts' && <InvestmentCharts rows={openRows} months={months} />}
        </>
      )}

      <AssetSheet assetId={openAssetId} onClose={() => onOpenAsset(null)} onOpen={onOpenAsset} notify={notify} />
      <OperationSheet target={operation} onClose={() => setOperation(null)} notify={notify} onSaved={onOpenAsset} />
    </div>
  );
}

function MonthGrid({ item, money }: { item: PortfolioMonth; money: (value: number) => string }) {
  const t = useT();
  return (
    <div className="cf-month-grid">
      <span>
        <small>{t('invest.invested')}</small>
        <strong>{money(item.invested)}</strong>
      </span>
      <span>
        <small>{t('invest.redeemed')}</small>
        <strong>{money(item.redeemed)}</strong>
      </span>
      <span>
        <small>{t('invest.proceeds')}</small>
        <strong>{money(item.proceeds)}</strong>
      </span>
      <span>
        <small>{t('invest.fees')}</small>
        <strong>{money(item.fees)}</strong>
      </span>
      <span>
        <small>{t('invest.monthResult')}</small>
        <strong className={tone(item.profit)}>{money(item.profit)}</strong>
      </span>
      <span>
        <small>{t('invest.finalValue')}</small>
        <strong>{money(item.value)}</strong>
      </span>
    </div>
  );
}

function MonthSummary({ item, money, title }: { item: PortfolioMonth; money: (value: number) => string; title: string }) {
  return (
    <section className="card">
      <div className="card-head">
        <h2>{title}</h2>
      </div>
      <MonthGrid item={item} money={money} />
    </section>
  );
}

function AssetRow({ row, main, account, onOpen }: { row: PortfolioRow; main: string; account?: Account; onOpen: () => void }) {
  const t = useT();
  const { asset, summary } = row;
  const closed = summary.quantity === 0 && asset.closing;
  const result = closed ? asset.closing : summary;
  return (
    <button type="button" className="entry-row" onClick={onOpen}>
      <span className="avatar" aria-hidden="true">
        {KIND_ICONS[asset.kind]}
      </span>
      <span className="entry-row-main">
        <strong className="entry-row-title">
          {asset.name}
          {asset.symbol && asset.symbol !== asset.name && <span className="ticker">{asset.symbol}</span>}
        </strong>
        <small className="entry-row-meta">
          {t(`invest.kind.${asset.kind}`)}
          {closed && asset.closing
            ? ` · ${t('invest.closedOn', { date: formatDateShort(asset.closing.date) })}`
            : row.weight !== null
              ? ` · ${t('invest.weightOf', { percent: formatPercent(row.weight) })}`
              : ''}
        </small>
        {account && (
          <small className="entry-row-meta">
            {account.icon} {account.name}
          </small>
        )}
        {isMatured(asset, summary.quantity) && asset.maturity && (
          <span className="entry-row-badges">
            <small className="entry-row-badge warning">{t(asset.kind === 'option' ? 'invest.expiredOn' : 'invest.maturedOn', { date: formatDateShort(asset.maturity) })}</small>
          </span>
        )}
      </span>
      <span className="entry-row-amount">
        <strong className={closed ? tone(result?.netProfit ?? 0) : ''}>{formatMoney(closed ? result?.netProfit ?? 0 : summary.value, asset.currency)}</strong>
        {!closed && asset.currency !== main && <small>≈ {formatMoney(row.valueMain, main)}</small>}
        {result && result.netReturn !== null && <small className={tone(result.netReturn)}>{formatPercent(result.netReturn, { signed: true })}</small>}
      </span>
    </button>
  );
}

function InvestmentCharts({ rows, months }: { rows: PortfolioRow[]; months: PortfolioMonth[] }) {
  const { state } = useStore();
  const t = useT();
  const main = state.settings.mainCurrency;
  const [mode, setMode] = useState<WeightMode>('asset');
  const [range, setRange] = useState<6 | 12 | 0>(12);
  const labelOf = (key: string): string => {
    if (mode === 'asset') return state.assets.find((asset) => asset.id === key)?.name ?? key;
    if (mode === 'kind') return `${KIND_ICONS[key as AssetKind]} ${t(`invest.kind.${key as AssetKind}`)}`;
    const account = state.accounts.find((item) => item.id === key);
    return account ? `${account.icon} ${account.name}` : t('entry.removedAccount');
  };
  const weights = weightsBy(rows, (row) => (mode === 'asset' ? row.asset.id : mode === 'kind' ? row.asset.kind : row.asset.accountId));
  const shown = range === 0 ? months : months.slice(-range);
  const label = (month: string) => monthShortLabel(month);

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>{t('invest.weights')}</h2>
        </div>
        <div className="segmented small" role="tablist" aria-label={t('invest.weights')}>
          {(['asset', 'kind', 'account'] as const).map((item) => (
            <button key={item} type="button" role="tab" aria-selected={mode === item} className={mode === item ? 'active' : ''} onClick={() => setMode(item)}>
              {t(`invest.weightBy.${item}`)}
            </button>
          ))}
        </div>
        {weights.length === 0 ? (
          <p className="muted center empty-inline">{t('invest.noneInMonth')}</p>
        ) : (
          <ul className="weight-list">
            {weights.map((item) => (
              <li key={item.key} title={`${labelOf(item.key)}: ${formatMoney(item.value, main)}`}>
                <span className="weight-head">
                  <span>{labelOf(item.key)}</span>
                  <strong>{formatPercent(item.weight)}</strong>
                </span>
                <span className="weight-bar">
                  <span style={{ width: `${Math.max(0.5, item.weight * 100)}%` }} />
                </span>
                <small className="muted">{formatMoney(item.value, main)}</small>
              </li>
            ))}
          </ul>
        )}
        {rows.some((row) => row.valueMain < 0) && <p className="hint-line">{t('invest.weightsShortHint')}</p>}
      </section>

      <div className="segmented small" role="tablist" aria-label={t('invest.period')}>
        {([6, 12, 0] as const).map((item) => (
          <button key={item} type="button" role="tab" aria-selected={range === item} className={range === item ? 'active' : ''} onClick={() => setRange(item)}>
            {item === 0 ? t('invest.periodAll') : t('invest.periodMonths', { count: item })}
          </button>
        ))}
      </div>

      <section className="card">
        <div className="card-head">
          <h2>{t('invest.evolution')}</h2>
          <span className="muted small">{main}</span>
        </div>
        <LineChart data={shown.map((item) => ({ label: label(item.month), value: item.value }))} currency={main} />
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>{t('invest.accumulatedReturn')}</h2>
            {months.length > 0 && <small className="muted">{t('invest.since', { month: monthLabel(months[0].month) })}</small>}
          </div>
        </div>
        <LineChart data={shown.map((item) => ({ label: label(item.month), value: item.accumulated }))} currency={main} format={(value) => formatPercent(value, { signed: true })} />
        <p className="hint-line">{t('invest.returnNotes')}</p>
      </section>
    </>
  );
}
