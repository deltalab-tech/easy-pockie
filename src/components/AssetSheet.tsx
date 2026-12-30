import { useEffect, useState } from 'react';
import type { InvestmentAsset, OperationKind } from '../types';
import { useStore } from '../store';
import { KIND_FIELDS } from '../lib/assetDraft';
import { fetchCloseOn } from '../lib/assetSearch';
import { formatMoney, formatNumber, formatPercent } from '../lib/currencies';
import { formatDateShort } from '../lib/date';
import { useT, type MessageKey } from '../lib/i18n';
import { assetOperations, exerciseOutlook, isMatured, KIND_ICONS, operationLabelKey, quantityAt, summarizeAsset, underlyingOf, type PriceInfo } from '../lib/investments';
import { AssetEditSheet, PriceSheet, RollSheet } from './AssetSheets';
import { ExerciseSheet } from './ExerciseSheet';
import { Icon } from './Icons';
import { OperationSheet, type OperationTarget } from './OperationSheet';
import { ConfirmDialog, Sheet } from './Sheet';

const tone = (value: number) => (value < 0 ? 'expense-text' : value > 0 ? 'income-text' : '');

/** Everything about one asset: result, actions, details, valuations and operations. */
export function AssetSheet({ assetId, onClose, onOpen, notify }: { assetId: string | null; onClose: () => void; onOpen: (assetId: string) => void; notify: (message: string) => void }) {
  const { state, deleteAsset, saveInvestment, refreshAssetPrices, pricesLoading } = useStore();
  const t = useT();
  const [operation, setOperation] = useState<OperationTarget | null>(null);
  const [editing, setEditing] = useState<InvestmentAsset | null>(null);
  const [pricing, setPricing] = useState<InvestmentAsset | null>(null);
  const [rolling, setRolling] = useState<InvestmentAsset | null>(null);
  const [exercising, setExercising] = useState<InvestmentAsset | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [close, setClose] = useState<(PriceInfo & { assetId: string }) | null>(null);

  const asset = state.assets.find((item) => item.id === assetId);
  // Saved prices are monthly; the likely outcome of an option needs the one of its expiration day.
  const expired = asset?.kind === 'option' && isMatured(asset, quantityAt(assetOperations(state.operations, asset.id))) ? asset : undefined;
  const underlyingSymbol = expired && underlyingOf(expired, state.assets)?.symbol;
  useEffect(() => {
    if (!expired?.maturity || !underlyingSymbol) return;
    const controller = new AbortController();
    void fetchCloseOn(underlyingSymbol, expired.maturity, { signal: controller.signal }).then((found) => {
      if (found && !controller.signal.aborted && found.currency === expired.currency) setClose({ assetId: expired.id, price: found.price, date: found.date });
    });
    return () => controller.abort();
  }, [expired?.id, expired?.maturity, expired?.currency, underlyingSymbol]);
  if (!asset) return null;

  const operations = assetOperations(state.operations, asset.id);
  const summary = summarizeAsset(asset, operations);
  const account = state.accounts.find((item) => item.id === asset.accountId);
  const previous = state.assets.find((item) => item.id === asset.rolledFromId);
  const following = state.assets.filter((item) => item.rolledFromId === asset.id);
  const money = (value: number) => formatMoney(value, asset.currency);
  const result = (profit: number, ratio: number | null) => `${money(profit)}${ratio === null ? '' : ` (${formatPercent(ratio, { signed: true })})`}`;
  const open = summary.quantity > 0;
  const fields = KIND_FIELDS[asset.kind];
  const outlook = asset.kind === 'option' && isMatured(asset, summary.quantity) ? exerciseOutlook(asset, state.assets, state.operations, close?.assetId === asset.id ? close : null) : null;
  const exerciseLabel = t(asset.position === 'short' ? 'invest.assigned' : 'invest.exercise');
  const start = (kind: OperationKind) => setOperation({ asset, kind });

  const metrics: Array<[MessageKey, string, string?]> = [
    ...(open
      ? ([
          ['invest.positionValue', money(summary.value)],
          ['invest.quantity', formatNumber(summary.quantity, 8, 0)],
          ['invest.averagePrice', formatMoney(summary.averagePrice, asset.currency)],
          ['invest.lastPrice', summary.price ? `${money(summary.price.price)} · ${formatDateShort(summary.price.date)}` : '—'],
        ] satisfies Array<[MessageKey, string]>)
      : []),
    ['invest.invested', money(summary.invested)],
    ['invest.redeemed', money(summary.redeemed)],
    ['invest.proceeds', money(summary.proceeds)],
    ['invest.fees', money(summary.fees)],
    ['invest.grossResult', result(summary.grossProfit, summary.grossReturn), tone(summary.grossProfit)],
    ['invest.netResult', result(summary.netProfit, summary.netReturn), tone(summary.netProfit)],
  ];

  const text = (label: MessageKey, value?: string) => (value ? [[label, value] as const] : []);
  const details = [
    ...text('invest.account', account ? `${account.icon} ${account.name}` : undefined),
    ...text('invest.currency', asset.currency),
    ...text('invest.symbol', asset.symbol),
    ...text('invest.exchange', asset.exchange),
    ...text('invest.manager', asset.manager),
    ...text('invest.benchmark', asset.benchmark),
    ...text('invest.expenseRatio', asset.expenseRatio ? `${formatNumber(asset.expenseRatio, 4, 0)}%` : undefined),
    ...text('invest.issuer', asset.issuer),
    ...text('invest.index', asset.index),
    ...text('invest.interestRate', asset.interestRate ? `${formatNumber(asset.interestRate, 4, 0)}%` : undefined),
    ...text('invest.underlying', asset.underlying),
    ...text('invest.right', asset.right && asset.right.charAt(0).toUpperCase() + asset.right.slice(1)),
    ...text('invest.position', asset.position && t(asset.position === 'short' ? 'invest.positionShort' : 'invest.positionLong')),
    ...text('invest.strike', asset.strike ? money(asset.strike) : undefined),
    ...text(asset.kind === 'option' ? 'invest.expiration' : 'invest.maturity', asset.maturity ? formatDateShort(asset.maturity) : undefined),
    ...text('invest.contractSize', asset.contractSize ? String(asset.contractSize) : undefined),
    ...text('invest.strategy', asset.strategy),
    ...text('invest.identifier', asset.identifier),
    ...text('invest.notes', asset.notes),
  ];
  const valuations = asset.prices.filter((point) => point.manual).reverse();

  return (
    <>
      <Sheet open onClose={onClose} title={`${KIND_ICONS[asset.kind]} ${asset.name}`}>
        <div className="form-stack">
          <small className="muted">
            {t(`invest.kind.${asset.kind}`)}
            {account ? ` · ${account.name}` : ''} · {asset.currency}
          </small>

          {asset.closing && (
            <section className="closing-card" aria-label={t('invest.closedResult')}>
              <strong>{t('invest.closedOn', { date: formatDateShort(asset.closing.date) })}</strong>
              <div className="closing-grid">
                <span>
                  <small>{t('invest.grossResult')}</small>
                  <strong className={tone(asset.closing.grossProfit)}>{result(asset.closing.grossProfit, asset.closing.grossReturn)}</strong>
                </span>
                <span>
                  <small>{t('invest.netResult')}</small>
                  <strong className={tone(asset.closing.netProfit)}>{result(asset.closing.netProfit, asset.closing.netReturn)}</strong>
                </span>
              </div>
            </section>
          )}

          {isMatured(asset, summary.quantity) && asset.maturity && (
            <section className="hint-banner warning matured" role="status">
              <Icon name="warning" size={16} />
              <span>
                <strong>{t(asset.kind === 'option' ? 'invest.expiredOn' : 'invest.maturedOn', { date: formatDateShort(asset.maturity) })}</strong> {t(asset.kind === 'option' ? 'invest.expiredHint' : 'invest.maturedHint')}
                {outlook && (
                  <>
                    {' '}
                    {t(outlook.outcome === 'exercise' ? 'invest.outlookExercise' : 'invest.outlookWorthless', {
                      name: asset.underlying ?? '',
                      price: money(outlook.price),
                      date: formatDateShort(outlook.date),
                      strike: money(asset.strike ?? 0),
                    })}
                  </>
                )}
                <span className="asset-actions">
                  {asset.kind === 'option' && (
                    <button type="button" className={`btn ${outlook?.outcome === 'exercise' ? 'btn-primary' : 'btn-ghost'} btn-sm`} onClick={() => setExercising(asset)}>
                      {exerciseLabel}
                    </button>
                  )}
                  {asset.kind === 'option' && (
                    <button type="button" className={`btn ${outlook?.outcome === 'worthless' ? 'btn-primary' : 'btn-ghost'} btn-sm`} onClick={() => setOperation({ asset, kind: 'redeem', settle: 'worthless' })}>
                      {t('invest.settleWorthless')}
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOperation({ asset, kind: 'redeem', settle: 'value' })}>
                    {t('invest.settleValue')}
                  </button>
                </span>
              </span>
            </section>
          )}

          <div className="asset-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => start('buy')}>
              <Icon name="plus" size={16} /> {t('invest.contribute')}
            </button>
            {open && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => start('redeem')}>
                <Icon name="arrowDown" size={16} /> {t('invest.redeem')}
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => start('proceeds')}>
              <Icon name="coins" size={16} /> {t('invest.proceeds')}
            </button>
            {open && fields.includes('maturity') && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRolling(asset)}>
                <Icon name="repeat" size={16} /> {t('invest.roll')}
              </button>
            )}
            {open && asset.kind === 'option' && !isMatured(asset, summary.quantity) && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExercising(asset)}>
                <Icon name="check" size={16} /> {exerciseLabel}
              </button>
            )}
            {open && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPricing(asset)}>
                <Icon name="edit" size={16} /> {t('invest.updateValue')}
              </button>
            )}
            {open && asset.symbol && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={pricesLoading}
                onClick={async () => {
                  const response = await refreshAssetPrices({ force: true, ids: [asset.id] });
                  notify(response.ok ? t('invest.pricesUpdated') : response.error ?? '');
                }}
              >
                <Icon name="cloud" size={16} /> {t(pricesLoading ? 'invest.pricesLoading' : 'invest.fetchPrice')}
              </button>
            )}
          </div>

          <dl className="account-statement">
            {metrics.map(([label, value, className]) => (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd className={className}>{value}</dd>
              </div>
            ))}
          </dl>
          <small className="field-hint">{t('invest.resultHint')}</small>

          {(previous || following.length > 0) && (
            <div className="asset-actions">
              {previous && (
                <button type="button" className="link-btn" onClick={() => onOpen(previous.id)}>
                  <Icon name="left" size={14} /> {t('invest.rolledFrom', { name: previous.name })}
                </button>
              )}
              {following.map((item) => (
                <button key={item.id} type="button" className="link-btn" onClick={() => onOpen(item.id)}>
                  {t('invest.rolledTo', { name: item.name })} <Icon name="right" size={14} />
                </button>
              ))}
            </div>
          )}

          <span className="subsection-title">{t('invest.history')}</span>
          {operations.length === 0 ? (
            <p className="muted center empty-inline">{t('invest.noOperations')}</p>
          ) : (
            <div className="entry-list card-list">
              {[...operations].reverse().map((item) => (
                <button key={item.id} type="button" className="entry-row" onClick={() => setOperation({ asset, operation: item })}>
                  <span className="entry-row-main">
                    <strong className="entry-row-title">{item.kind === 'proceeds' && item.proceedsKind ? t(`invest.proceeds.${item.proceedsKind}`) : t(operationLabelKey(item.kind))}</strong>
                    <small className="entry-row-meta">
                      {formatDateShort(item.date)}
                      {item.quantity > 0 ? ` · ${formatNumber(item.quantity, 8, 0)} × ${money(item.unitPrice)}` : ''}
                      {item.notes ? ` · ${item.notes}` : ''}
                    </small>
                    {item.exerciseId && (
                      <span className="entry-row-badges">
                        <small className="entry-row-badge">
                          <span>{t('invest.exerciseBadge')}</span>
                        </small>
                      </span>
                    )}
                    {item.rollId && (
                      <span className="entry-row-badges">
                        <small className="entry-row-badge">
                          <span>↻ {t('invest.rollBadge')}</span>
                        </small>
                      </span>
                    )}
                  </span>
                  <span className="entry-row-amount">
                    <strong>{money(item.total)}</strong>
                    {item.fees > 0 && <small>{t('invest.feesShort', { amount: money(item.fees) })}</small>}
                  </span>
                </button>
              ))}
            </div>
          )}

          {valuations.length > 0 && (
            <>
              <span className="subsection-title">{t('invest.valuations')}</span>
              <div className="valuation-list">
                {valuations.map((point) => (
                  <div key={point.date}>
                    <span>{formatDateShort(point.date)}</span>
                    <strong>{money(point.price)}</strong>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t('invest.deleteValuation', { date: formatDateShort(point.date) })}
                      onClick={() => {
                        saveInvestment([{ ...asset, prices: asset.prices.filter((other) => other !== point), updatedAt: Date.now() }], []);
                        notify(t('invest.valuationDeleted'));
                      }}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          <span className="subsection-title">{t('invest.details')}</span>
          <dl className="account-statement">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          <div className="form-actions">
            <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size={18} /> {t('common.delete')}
            </button>
            <button type="button" className="btn btn-ghost btn-grow" onClick={() => setEditing(asset)}>
              <Icon name="edit" size={18} /> {t('invest.editAsset')}
            </button>
          </div>
        </div>
      </Sheet>

      <OperationSheet target={operation} onClose={() => setOperation(null)} notify={notify} />
      <AssetEditSheet asset={editing} onClose={() => setEditing(null)} notify={notify} />
      <PriceSheet asset={pricing} onClose={() => setPricing(null)} notify={notify} />
      <ExerciseSheet option={exercising} onClose={() => setExercising(null)} notify={notify} />
      <RollSheet asset={rolling} onClose={() => setRolling(null)} notify={notify} onSaved={onOpen} />
      <ConfirmDialog
        open={confirmDelete}
        title={t('invest.deleteAssetTitle')}
        message={t('invest.deleteAssetMessage', { name: asset.name, count: operations.length })}
        confirmLabel={t('common.delete')}
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          deleteAsset(asset.id);
          notify(t('invest.assetDeleted'));
          onClose();
        }}
      />
    </>
  );
}
