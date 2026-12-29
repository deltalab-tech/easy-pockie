import { useEffect, useState } from 'react';
import type { AssetPrice, InvestmentAsset } from '../types';
import { useStore } from '../store';
import { assetToDraft, draftToAsset, numberText, parseField, type AssetDraft } from '../lib/assetDraft';
import { currencyInfo, formatNumber, roundAmount } from '../lib/currencies';
import { todayISO } from '../lib/date';
import { useT } from '../lib/i18n';
import { amountsAgree, assetOperations, buildOperation, canUseAmountOnly, contractSizeOf, quantityAt, resolveTrade } from '../lib/investments';
import { rateOrOne } from '../lib/exchange';
import { uid } from '../lib/stats';
import { AmountFields, amountValues, EMPTY_AMOUNTS } from './AmountFields';
import { AccountOptions, AssetFields } from './AssetFields';
import { Icon } from './Icons';
import { MoneyInput } from './MoneyInput';
import { Sheet } from './Sheet';
import { useDatedRates } from './useDatedRates';

interface AssetSheetProps {
  asset: InvestmentAsset | null;
  onClose: () => void;
  notify: (message: string) => void;
}

function FormError({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p className="form-error" role="alert">
      <Icon name="warning" size={16} /> {text}
    </p>
  );
}

export function AssetEditSheet({ asset, onClose, notify }: AssetSheetProps) {
  const { state, saveInvestment } = useStore();
  const t = useT();
  const [draft, setDraft] = useState<AssetDraft | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setDraft(asset ? assetToDraft(asset) : null);
    setError('');
  }, [asset]);

  const operations = asset ? assetOperations(state.operations, asset.id) : [];
  const handleSave = () => {
    if (!asset || !draft) return;
    const next = draftToAsset(draft, asset.id, Date.now(), asset);
    if (!next.name) return setError(t('invest.errorName'));
    // These change what past operations are worth, so they cannot change after the first one.
    if (operations.length > 0 && (contractSizeOf(next) !== contractSizeOf(asset) || (next.position ?? 'long') !== (asset.position ?? 'long'))) return setError(t('invest.errorLocked'));
    const result = saveInvestment([next], []);
    if (!result.ok) return setError(result.error ?? '');
    notify(t('invest.assetUpdated'));
    onClose();
  };

  return (
    <Sheet open={asset !== null && draft !== null} onClose={onClose} title={t('invest.editAsset')}>
      {draft && (
        <div className="form-stack">
          <AssetFields
            draft={draft}
            onChange={(patch) => setDraft((prev) => (prev ? { ...prev, ...patch } : prev))}
            accounts={state.accounts.filter((account) => (account.type !== 'credit' && !account.archived) || account.id === draft.accountId)}
            currencies={[draft.currency, state.settings.mainCurrency, ...state.settings.enabledCurrencies]}
            currencyLocked={operations.length > 0}
          />
          <FormError text={error} />
          <button type="button" className="btn btn-primary btn-block" onClick={handleSave}>
            <Icon name="check" size={18} /> {t('common.save')}
          </button>
        </div>
      )}
    </Sheet>
  );
}

/** Manual valuation: the unit value or the total of everything held on a date. */
export function PriceSheet({ asset, onClose, notify }: AssetSheetProps) {
  const { state, saveInvestment } = useStore();
  const t = useT();
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [amounts, setAmounts] = useState(EMPTY_AMOUNTS);
  const [error, setError] = useState('');

  const held = asset ? quantityAt(assetOperations(state.operations, asset.id), date) : 0;
  useEffect(() => {
    if (!asset) return;
    setDate(todayISO());
    setError('');
  }, [asset]);
  useEffect(() => {
    setAmounts({ ...EMPTY_AMOUNTS, quantity: numberText(held) });
  }, [asset, held]);
  const dated = useDatedRates(asset !== null, date, asset ? [asset.currency] : []);

  const size = asset ? contractSizeOf(asset) : 1;
  const handleSave = () => {
    if (!asset) return;
    if (!date || date > today) return setError(t('invest.errorDate'));
    const { unit, total } = amountValues(amounts);
    const price = unit ?? (total !== null && held > 0 ? total / (held * size) : null);
    if (price === null) return setError(t('invest.errorPrice'));
    const point: AssetPrice = { date, price, manual: true };
    if (asset.currency !== state.settings.mainCurrency) point.rate = rateOrOne(dated.rates, asset.currency);
    const prices = [...asset.prices.filter((item) => item.date !== date), point].sort((a, b) => a.date.localeCompare(b.date));
    saveInvestment([{ ...asset, prices, updatedAt: Date.now() }], []);
    notify(t('invest.priceSaved'));
    onClose();
  };

  return (
    <Sheet open={asset !== null} onClose={onClose} title={t('invest.updateValue')}>
      {asset && (
        <div className="form-stack">
          <strong>{asset.name}</strong>
          <label className="labeled-input">
            <span>{t('invest.date')}</span>
            <input type="date" className="text-input" value={date} max={today} onChange={(event) => setDate(event.target.value)} />
          </label>
          <div className="form-row">
            {(['unit', 'total'] as const).map((field) => (
              <label key={field} className="labeled-input">
                <span>{t(field === 'unit' ? 'invest.unitPrice' : 'invest.positionValue')}</span>
                <MoneyInput
                  value={amounts[field]}
                  onChange={(text) => {
                    const other = field === 'unit' ? 'total' : 'unit';
                    const value = parseField(text);
                    const factor = held * size;
                    const derived = value === null || factor <= 0 ? null : field === 'unit' ? value * factor : value / factor;
                    setAmounts((prev) => ({ ...prev, [field]: text, [other]: numberText(derived === null ? null : other === 'total' ? roundAmount(derived, asset.currency) : derived) }));
                  }}
                  currency={asset.currency}
                  maxDecimals={field === 'unit' ? 8 : undefined}
                  prefix={currencyInfo(asset.currency).symbol}
                  ariaLabel={t(field === 'unit' ? 'invest.unitPrice' : 'invest.positionValue')}
                />
              </label>
            ))}
          </div>
          <small className="field-hint">{t('invest.priceHint', { quantity: formatNumber(held, 8, 0) })}</small>
          <FormError text={error} />
          <button type="button" className="btn btn-primary btn-block" onClick={handleSave}>
            <Icon name="check" size={18} /> {t('common.save')}
          </button>
        </div>
      )}
    </Sheet>
  );
}

/** Closes all or part of an asset and opens the next one, keeping both linked. */
export function RollSheet({ asset, onClose, notify, onSaved }: AssetSheetProps & { onSaved: (assetId: string) => void }) {
  const { state, saveInvestment } = useStore();
  const t = useT();
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [accountId, setAccountId] = useState('');
  const [close, setClose] = useState(EMPTY_AMOUNTS);
  const [closeFees, setCloseFees] = useState('');
  const [draft, setDraft] = useState<AssetDraft | null>(null);
  const [next, setNext] = useState(EMPTY_AMOUNTS);
  const [nextFees, setNextFees] = useState('');
  const [error, setError] = useState('');

  const operations = asset ? assetOperations(state.operations, asset.id) : [];
  const held = quantityAt(operations, date);

  useEffect(() => {
    if (!asset) return setDraft(null);
    const quantity = numberText(quantityAt(assetOperations(state.operations, asset.id)));
    setDate(todayISO());
    setAccountId(asset.accountId);
    setClose({ ...EMPTY_AMOUNTS, quantity });
    setCloseFees('');
    setNext(canUseAmountOnly(asset.kind) ? EMPTY_AMOUNTS : { ...EMPTY_AMOUNTS, quantity });
    setNextFees('');
    // The next contract has another maturity and, for options, another symbol.
    setDraft({ ...assetToDraft(asset), name: asset.kind === 'option' ? '' : asset.name, maturity: '', symbol: '', notes: '' });
    setError('');
  }, [asset]);

  const accounts = state.accounts.filter((account) => (account.type !== 'credit' && !account.archived) || account.id === asset?.accountId);
  const account = accounts.find((item) => item.id === accountId);
  const dated = useDatedRates(asset !== null, date, [asset?.currency ?? '', account?.currency ?? '']);
  const size = asset ? contractSizeOf(asset) : 1;
  const nextSize = asset && draft ? contractSizeOf(draftToAsset(draft, 'draft', 0)) : 1;

  const handleSave = () => {
    if (!asset || !draft) return;
    const now = Date.now();
    if (!account) return setError(t('invest.errorAccount'));
    if (!date || date > today) return setError(t('invest.errorDate'));
    if (!draft.maturity || draft.maturity <= date) return setError(t('invest.errorMaturity'));
    const newAsset: InvestmentAsset = { ...draftToAsset(draft, uid('asset'), now), rolledFromId: asset.id };
    if (!newAsset.name) return setError(t('invest.errorName'));
    const closing = resolveTrade('stock', amountValues(close), size, asset.currency, null);
    const opening = resolveTrade(asset.kind, amountValues(next), nextSize, asset.currency, null);
    if (!closing || !opening) return setError(t('invest.errorAmounts'));
    if (!amountsAgree(amountValues(close), size, asset.currency) || !amountsAgree(amountValues(next), nextSize, asset.currency)) return setError(t('invest.amountMismatch'));
    const fees = [closeFees, nextFees].map((text) => (text.trim() ? parseField(text) : 0));
    if (fees[0] === null || fees[1] === null) return setError(t('invest.errorFees'));
    const rollId = uid('roll');
    const shared = { accountId: account.id, cashCurrency: account.currency, date, rates: dated.rates, extra: { rollId } };
    const result = saveInvestment(
      [newAsset],
      [
        buildOperation({ ...shared, id: uid('op'), asset, kind: 'redeem', trade: Math.abs(closing.quantity - held) < 1e-6 ? { ...closing, quantity: held } : closing, fees: fees[0], now }),
        buildOperation({ ...shared, id: uid('op'), asset: newAsset, kind: 'buy', trade: opening, fees: fees[1], now: now + 1 }),
      ],
    );
    if (!result.ok) return setError(result.error ?? '');
    notify(t('invest.rolled'));
    onClose();
    onSaved(newAsset.id);
  };

  const feesField = (value: string, onChange: (text: string) => void) =>
    asset && (
      <label className="labeled-input">
        <span>{t('invest.fees')}</span>
        <MoneyInput value={value} onChange={onChange} currency={asset.currency} prefix={currencyInfo(asset.currency).symbol} ariaLabel={t('invest.fees')} />
      </label>
    );

  return (
    <Sheet open={asset !== null && draft !== null} onClose={onClose} title={t('invest.roll')}>
      {asset && draft && (
        <div className="form-stack">
          <small className="field-hint">{t('invest.rollHint')}</small>
          <div className="form-row">
            <label className="labeled-input">
              <span>{t('invest.date')}</span>
              <input type="date" className="text-input" value={date} max={today} onChange={(event) => setDate(event.target.value)} />
            </label>
            <label className="labeled-input">
              <span>{t('invest.cashAccount')}</span>
              <select className="text-input" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                <AccountOptions accounts={accounts} />
              </select>
            </label>
          </div>
          <span className="subsection-title">{t('invest.rollClose', { name: asset.name })}</span>
          <AmountFields value={close} onChange={setClose} currency={asset.currency} size={size} held={held} />
          {feesField(closeFees, setCloseFees)}
          <span className="subsection-title">{t('invest.rollOpen')}</span>
          <AssetFields draft={draft} onChange={(patch) => setDraft((prev) => (prev ? { ...prev, ...patch, kind: asset.kind } : prev))} accounts={accounts} currencies={[asset.currency]} currencyLocked />
          <AmountFields value={next} onChange={setNext} currency={asset.currency} size={nextSize} hint={canUseAmountOnly(asset.kind) ? t('invest.amountOnlyHint') : undefined} />
          {feesField(nextFees, setNextFees)}
          <FormError text={error} />
          <button type="button" className="btn btn-primary btn-block" onClick={handleSave}>
            <Icon name="repeat" size={18} /> {t('invest.roll')}
          </button>
        </div>
      )}
    </Sheet>
  );
}
