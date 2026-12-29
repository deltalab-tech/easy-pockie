import { useEffect, useMemo, useState } from 'react';
import type { InvestmentAsset, InvestmentOperation, OperationKind, ProceedsKind } from '../types';
import { useStore } from '../store';
import { assetToDraft, draftToAsset, emptyDraft, numberText, parseField, type AssetDraft } from '../lib/assetDraft';
import { currencyInfo, formatMoney } from '../lib/currencies';
import { todayISO } from '../lib/date';
import { useT } from '../lib/i18n';
import { amountsAgree, assetOperations, buildOperation, canUseAmountOnly, contractSizeOf, OPERATION_KINDS, operationLabelKey, priceAt, quantityAt, resolveTrade } from '../lib/investments';
import { uid } from '../lib/stats';
import { AmountFields, amountTexts, amountValues, EMPTY_AMOUNTS } from './AmountFields';
import { AccountOptions, AssetFields } from './AssetFields';
import { Icon } from './Icons';
import { MoneyInput } from './MoneyInput';
import { ConfirmDialog, Sheet } from './Sheet';
import { useDatedRates } from './useDatedRates';

export interface OperationTarget {
  asset?: InvestmentAsset;
  kind?: OperationKind;
  operation?: InvestmentOperation;
}

const PROCEEDS: ProceedsKind[] = ['dividend', 'interest', 'rent', 'other'];
const NEW_ASSET = '';

/** Records or edits an operation; with no asset chosen, the asset is created together with it. */
export function OperationSheet({ target, onClose, notify, onSaved }: { target: OperationTarget | null; onClose: () => void; notify: (message: string) => void; onSaved?: (assetId: string) => void }) {
  const { state, saveInvestment, deleteOperation } = useStore();
  const t = useT();
  const { accounts, assets, operations, settings } = state;
  const editing = target?.operation;
  const open = target !== null;
  const today = todayISO();

  const usable = useMemo(
    () => accounts.filter((account) => (account.type !== 'credit' && !account.archived) || account.id === editing?.accountId || account.id === target?.asset?.accountId),
    [accounts, editing, target],
  );

  const [assetId, setAssetId] = useState(NEW_ASSET);
  const [draft, setDraft] = useState<AssetDraft>(() => emptyDraft('', settings.mainCurrency));
  const [kind, setKind] = useState<OperationKind>('buy');
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(today);
  const [amounts, setAmounts] = useState(EMPTY_AMOUNTS);
  const [feesText, setFeesText] = useState('');
  const [cash, setCash] = useState({ key: '', text: '' });
  const [proceedsKind, setProceedsKind] = useState<ProceedsKind>('dividend');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!target) return;
    const { asset, operation } = target;
    const fallback = usable.find((account) => account.type === 'investment') ?? usable[0];
    setError('');
    setConfirmDelete(false);
    setAssetId(asset?.id ?? NEW_ASSET);
    setDraft(asset ? assetToDraft(asset) : emptyDraft(fallback?.id ?? '', fallback?.currency ?? settings.mainCurrency));
    setKind(operation?.kind ?? target.kind ?? 'buy');
    setAccountId(operation?.accountId ?? asset?.accountId ?? fallback?.id ?? '');
    setDate(operation?.date ?? todayISO());
    setAmounts(operation ? (operation.kind === 'proceeds' ? { ...EMPTY_AMOUNTS, total: numberText(operation.total) } : amountTexts(operation.quantity, operation.unitPrice, operation.total)) : EMPTY_AMOUNTS);
    setFeesText(operation?.fees ? numberText(operation.fees) : '');
    setCash(
      operation && asset && operation.cashCurrency !== asset.currency
        ? { key: [numberText(operation.total), numberText(operation.fees), operation.date, operation.accountId, operation.kind].join('|'), text: numberText(Math.abs(operation.cashAmount)) }
        : { key: '', text: '' },
    );
    setProceedsKind(operation?.proceedsKind ?? (asset?.kind === 'reit' ? 'rent' : asset?.kind === 'bond' || asset?.kind === 'deposit' ? 'interest' : 'dividend'));
    setNotes(operation?.notes ?? '');
    // Filled only when the sheet opens.
  }, [target]);

  const saved = assets.find((asset) => asset.id === assetId);
  const isNew = !saved;
  const asset = saved ?? draftToAsset(draft, 'draft', 0);
  const account = usable.find((item) => item.id === (isNew ? draft.accountId : accountId));
  const others = saved ? assetOperations(operations, saved.id).filter((operation) => operation.id !== editing?.id) : [];
  const size = contractSizeOf(asset);
  const held = quantityAt(others, date);
  const kinds = isNew ? OPERATION_KINDS.filter((item) => item === 'buy' || item === 'opening') : OPERATION_KINDS;
  const isProceeds = kind === 'proceeds';

  const dated = useDatedRates(open, date, [asset.currency, account?.currency ?? asset.currency]);
  // An edited operation keeps its rates while the date and the account stay the same.
  const keepsRates = editing && saved && editing.date === date && editing.accountId === accountId;
  const rates = keepsRates ? { ...settings.rates, [editing.cashCurrency]: editing.cashRate, [asset.currency]: editing.rate } : dated.rates;

  const values = amountValues(amounts);
  const fees = feesText.trim() ? parseField(feesText) : 0;
  const trade = isProceeds
    ? values.total ? { quantity: 0, unitPrice: 0, total: values.total } : null
    : resolveTrade(asset.kind, values, size, asset.currency, priceAt(asset, others, date)?.price ?? null);
  const foreign = account !== undefined && account.currency !== asset.currency;
  const cashKey = [numberText(values.total), numberText(fees), date, account?.id, kind].join('|');
  const build = (forAsset: InvestmentAsset, id: string, now: number, typedCash: number | null) =>
    account && trade && fees !== null
      ? buildOperation({
          id,
          asset: forAsset,
          kind,
          accountId: account.id,
          cashCurrency: account.currency,
          date,
          trade: Math.abs(trade.quantity - held) < 1e-6 && kind === 'redeem' ? { ...trade, quantity: held } : trade,
          fees,
          rates,
          cash: typedCash,
          extra: { proceedsKind, rollId: editing?.rollId, notes: notes.trim() },
          base: editing,
          now,
        })
      : null;
  const preview = build(asset, 'preview', 0, null);
  const cashText = cash.key === cashKey ? cash.text : numberText(preview ? Math.abs(preview.cashAmount) : null);

  const chooseAsset = (id: string) => {
    setAssetId(id);
    setError('');
    const next = assets.find((item) => item.id === id);
    if (next) setAccountId(next.accountId);
    else if (kind !== 'buy' && kind !== 'opening') setKind('buy');
  };

  const handleSave = () => {
    const now = Date.now();
    if (isNew && !asset.name) return setError(t('invest.errorName'));
    if (!account) return setError(t('invest.errorAccount'));
    if (!date || date > today) return setError(t('invest.errorDate'));
    if (!trade) return setError(t(isProceeds ? 'invest.errorTotal' : 'invest.errorAmounts'));
    if (fees === null) return setError(t('invest.errorFees'));
    if (isProceeds && fees > trade.total) return setError(t('invest.errorFees'));
    if (!isProceeds && !amountsAgree(values, size, asset.currency)) return setError(t('invest.amountMismatch'));
    const finalAsset = isNew ? draftToAsset(draft, uid('asset'), now) : asset;
    const typed = foreign && cash.key === cashKey ? parseField(cash.text) : null;
    const operation = build(finalAsset, editing?.id ?? uid('op'), now, typed);
    if (!operation) return setError(t('invest.errorAmounts'));
    const result = saveInvestment(isNew ? [finalAsset] : [], [operation]);
    if (!result.ok) return setError(result.error ?? '');
    notify(t(editing ? 'invest.operationUpdated' : 'invest.operationSaved'));
    onClose();
    onSaved?.(finalAsset.id);
  };

  return (
    <>
      <Sheet open={open} onClose={onClose} title={t(editing ? 'invest.editOperation' : 'invest.newOperation')}>
        <div className="form-stack">
          {!editing && (
            <label className="labeled-input">
              <span>{t('invest.asset')}</span>
              <select className="text-input" value={assetId} onChange={(event) => chooseAsset(event.target.value)}>
                <option value={NEW_ASSET}>＋ {t('invest.newAsset')}</option>
                {assets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.currency}
                    {item.closing ? ` (${t('invest.closed')})` : ''}
                  </option>
                ))}
              </select>
              <small className="field-hint">{t('invest.assetHint')}</small>
            </label>
          )}
          {editing && <strong>{asset.name}</strong>}

          {isNew && (
            <AssetFields
              draft={draft}
              onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
              accounts={usable}
              currencies={[account?.currency ?? settings.mainCurrency, settings.mainCurrency, ...settings.enabledCurrencies]}
              currencyLocked={false}
            />
          )}

          <label className="labeled-input">
            <span>{t('invest.operationKind')}</span>
            <select className="text-input" value={kind} onChange={(event) => setKind(event.target.value as OperationKind)}>
              {kinds.map((item) => (
                <option key={item} value={item}>
                  {t(operationLabelKey(item))}
                </option>
              ))}
            </select>
            <small className="field-hint">{t(`invest.opHint.${kind}`)}</small>
          </label>

          <div className="form-row">
            <label className="labeled-input">
              <span>{t('invest.date')}</span>
              <input type="date" className="text-input" value={date} max={today} onChange={(event) => setDate(event.target.value)} />
            </label>
            {!isNew && (
              <label className="labeled-input">
                <span>{t(kind === 'opening' ? 'invest.account' : 'invest.cashAccount')}</span>
                <select className="text-input" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                  <AccountOptions accounts={usable} />
                </select>
              </label>
            )}
            {isProceeds && (
              <label className="labeled-input">
                <span>{t('invest.proceedsKind')}</span>
                <select className="text-input" value={proceedsKind} onChange={(event) => setProceedsKind(event.target.value as ProceedsKind)}>
                  {PROCEEDS.map((item) => (
                    <option key={item} value={item}>
                      {t(`invest.proceeds.${item}`)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {isProceeds ? (
            <label className="labeled-input">
              <span>{t('invest.totalGross')}</span>
              <MoneyInput value={amounts.total} onChange={(total) => setAmounts({ ...EMPTY_AMOUNTS, total })} currency={asset.currency} prefix={currencyInfo(asset.currency).symbol} ariaLabel={t('invest.totalGross')} />
            </label>
          ) : (
            <AmountFields
              value={amounts}
              onChange={setAmounts}
              currency={asset.currency}
              size={size}
              held={kind === 'redeem' ? held : undefined}
              hint={canUseAmountOnly(asset.kind) ? t('invest.amountOnlyHint') : undefined}
            />
          )}

          <label className="labeled-input">
            <span>{t('invest.fees')}</span>
            <MoneyInput value={feesText} onChange={setFeesText} currency={asset.currency} prefix={currencyInfo(asset.currency).symbol} ariaLabel={t('invest.fees')} />
            <small className="field-hint">{t('invest.feesHint')}</small>
          </label>

          {foreign && account && kind !== 'opening' && (
            <label className="labeled-input">
              <span>{t('invest.cashAmount', { currency: account.currency })}</span>
              <MoneyInput value={cashText} onChange={(text) => setCash({ key: cashKey, text })} currency={account.currency} prefix={currencyInfo(account.currency).symbol} ariaLabel={t('invest.cashAmount', { currency: account.currency })} />
              <small className="field-hint">{dated.loading && !keepsRates ? t('rates.loading') : t('invest.cashAmountHint')}</small>
            </label>
          )}

          <label className="labeled-input">
            <span>{t('invest.operationNotes')}</span>
            <input className="text-input" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={300} />
          </label>

          {preview && account && (
            <p className="hint-banner" role="status">
              <Icon name="wallet" size={16} />
              <span>
                {kind === 'opening'
                  ? t('invest.effectNone')
                  : t(preview.cashAmount < 0 ? 'invest.effectDebit' : 'invest.effectCredit', { amount: formatMoney(parseField(cashText) ?? 0, account.currency), account: account.name })}
              </span>
            </p>
          )}

          {error && (
            <p className="form-error" role="alert">
              <Icon name="warning" size={16} /> {error}
            </p>
          )}
          <div className="form-actions">
            {editing && (
              <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" size={18} /> {t('common.delete')}
              </button>
            )}
            <button type="button" className="btn btn-primary btn-grow" onClick={handleSave}>
              <Icon name="check" size={18} /> {t('invest.saveOperation')}
            </button>
          </div>
        </div>
      </Sheet>
      <ConfirmDialog
        open={confirmDelete}
        title={t('invest.deleteOperationTitle')}
        message={t('invest.deleteOperationMessage')}
        confirmLabel={t('common.delete')}
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          if (!editing) return;
          const result = deleteOperation(editing.id);
          if (!result.ok) return setError(result.error ?? '');
          notify(t('invest.operationDeleted'));
          onClose();
        }}
      />
    </>
  );
}
