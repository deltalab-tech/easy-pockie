import { useEffect, useState } from 'react';
import type { InvestmentAsset } from '../types';
import { useStore } from '../store';
import { draftToAsset, emptyDraft, numberText, parseField, type AssetDraft } from '../lib/assetDraft';
import { currencyInfo, formatMoney, formatNumber } from '../lib/currencies';
import { todayISO } from '../lib/date';
import { useT } from '../lib/i18n';
import { assetOperations, contractSizeOf, exerciseKind, exerciseOperations, lastPremiumMode, quantityAt, summarizeAsset, underlyingOf, type PremiumMode } from '../lib/investments';
import { uid } from '../lib/stats';
import { AssetFields } from './AssetFields';
import { DateInput } from './DateInput';
import { Icon } from './Icons';
import { MoneyInput } from './MoneyInput';
import { AccountPicker, AssetPicker, NEW_ASSET } from './PickerField';
import { Sheet } from './Sheet';
import { useDatedRates } from './useDatedRates';

/** Proposes both operations of an exercise. Nothing is saved until the user confirms. */
export function ExerciseSheet({ option, onClose, notify }: { option: InvestmentAsset | null; onClose: () => void; notify: (message: string) => void }) {
  const { state, saveInvestment } = useStore();
  const t = useT();
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [accountId, setAccountId] = useState('');
  const [contractsText, setContractsText] = useState('');
  const [strikeText, setStrikeText] = useState('');
  const [feesText, setFeesText] = useState('');
  const [assetId, setAssetId] = useState(NEW_ASSET);
  const [draft, setDraft] = useState<AssetDraft>(() => emptyDraft('', 'USD'));
  const [premiumMode, setPremiumMode] = useState<PremiumMode>('result');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!option) return;
    const day = option.maturity && option.maturity < todayISO() ? option.maturity : todayISO();
    setDate(day);
    setAccountId(option.accountId);
    setContractsText(numberText(quantityAt(assetOperations(state.operations, option.id), day)));
    setStrikeText(numberText(option.strike));
    setFeesText('');
    setPremiumMode(lastPremiumMode(state.operations, state.assets));
    setAssetId(underlyingOf(option, state.assets)?.id ?? NEW_ASSET);
    setDraft({ ...emptyDraft(option.accountId, option.currency), name: option.underlying ?? '' });
    setError('');
    // Filled only when the sheet opens.
  }, [option]);

  const accounts = state.accounts.filter((account) => (account.type !== 'credit' && !account.archived) || account.id === option?.accountId);
  const account = accounts.find((item) => item.id === accountId);
  const dated = useDatedRates(option !== null, date, [option?.currency ?? '', account?.currency ?? '']);
  if (!option) return null;

  const kind = exerciseKind(option);
  const short = option.position === 'short';
  const held = quantityAt(assetOperations(state.operations, option.id), date);
  const averagePremium = summarizeAsset(option, assetOperations(state.operations, option.id), date).averagePrice;
  const candidates = state.assets.filter((asset) => asset.kind !== 'option' && asset.currency === option.currency && (kind === 'buy' || quantityAt(assetOperations(state.operations, asset.id), date) > 0));
  const saved = candidates.find((asset) => asset.id === assetId);
  const underlying = saved ?? (kind === 'buy' ? draftToAsset({ ...draft, accountId }, 'draft', 0) : null);
  const contracts = parseField(contractsText);
  const strike = parseField(strikeText);
  const fees = feesText.trim() ? parseField(feesText) : 0;
  const quantity = (contracts ?? 0) * contractSizeOf(option);
  const available = saved ? quantityAt(assetOperations(state.operations, saved.id), date) : 0;
  const build = (target: InvestmentAsset, ids: [string, string, string], now: number) =>
    account && contracts && strike && fees !== null
      ? exerciseOperations({
          ids,
          option,
          underlying: target,
          contracts: Math.abs(contracts - held) < 1e-6 ? held : contracts,
          strike,
          premium: premiumMode === 'cost' ? averagePremium : 0,
          accountId: account.id,
          cashCurrency: account.currency,
          date,
          fees,
          rates: dated.rates,
          now,
        })
      : null;
  const preview = underlying && build(underlying, ['', '', ''], 0);

  const handleSave = () => {
    if (!account) return setError(t('invest.errorAccount'));
    if (!date || date > today) return setError(t('invest.errorDate'));
    if (!contracts || contracts <= 0 || !strike || strike <= 0) return setError(t('invest.errorAmounts'));
    if (contracts > held + 1e-6) return setError(t('invest.errorHeld'));
    if (fees === null) return setError(t('invest.errorFees'));
    if (!underlying) return setError(t('invest.exerciseNoAsset'));
    if (!underlying.name) return setError(t('invest.errorName'));
    if (kind === 'redeem' && quantity > available + 1e-6) return setError(t('invest.exerciseShort', { name: underlying.name, held: formatNumber(available, 8, 0), needed: formatNumber(quantity, 8, 0) }));
    const now = Date.now();
    const target = saved ?? draftToAsset({ ...draft, accountId }, uid('asset'), now);
    const operations = build(target, [uid('op'), uid('op'), uid('exercise')], now);
    if (!operations) return setError(t('invest.errorAmounts'));
    if (operations[1].total <= 0) return setError(t('invest.errorAmounts'));
    const result = saveInvestment(saved ? [] : [target], operations);
    if (!result.ok) return setError(result.error ?? '');
    notify(t('invest.exercised'));
    onClose();
  };

  const field = (label: string, value: string, onChange: (text: string) => void, prefix: string, maxDecimals?: number) => (
    <label className="labeled-input">
      <span>{label}</span>
      <MoneyInput value={value} onChange={onChange} currency={option.currency} maxDecimals={maxDecimals} prefix={prefix} ariaLabel={label} />
    </label>
  );
  const symbol = currencyInfo(option.currency).symbol;

  return (
    <Sheet open onClose={onClose} title={t(short ? 'invest.assigned' : 'invest.exercise')}>
      <div className="form-stack">
        <strong>{option.name}</strong>
        <small className="field-hint">{t(kind === 'buy' ? 'invest.exerciseBuyHint' : 'invest.exerciseSellHint')}</small>
        <div className="form-row">
          <label className="labeled-input">
            <span>{t('invest.date')}</span>
            <DateInput className="text-input" value={date} max={today} onChange={setDate} />
          </label>
          <AccountPicker label={t('invest.cashAccount')} accounts={accounts} value={accountId} onSelect={setAccountId} />
        </div>
        <div className="form-row">
          {field(t('invest.contracts'), contractsText, setContractsText, '#', 8)}
          {field(t('invest.strike'), strikeText, setStrikeText, symbol, 8)}
          {field(t('invest.fees'), feesText, setFeesText, symbol)}
        </div>
        {averagePremium > 0 && (
          <label className="labeled-input">
            <span>{t('invest.premium')}</span>
            <select className="text-input" value={premiumMode} onChange={(event) => setPremiumMode(event.target.value as PremiumMode)}>
              <option value="result">{t('invest.premiumResult')}</option>
              <option value="cost">{t(kind === 'buy' ? 'invest.premiumCost' : 'invest.premiumSale')}</option>
            </select>
            <small className="field-hint">{t(premiumMode === 'result' ? 'invest.premiumResultHint' : kind === 'buy' ? 'invest.premiumCostHint' : 'invest.premiumSaleHint')}</small>
          </label>
        )}
        <AssetPicker label={t('invest.underlying')} assets={candidates} value={saved ? assetId : NEW_ASSET} onSelect={setAssetId} allowNew={kind === 'buy'} />
        {!saved && kind === 'buy' && <AssetFields draft={{ ...draft, accountId }} onChange={(patch) => { setDraft((prev) => ({ ...prev, ...patch })); if (patch.accountId) setAccountId(patch.accountId); }} accounts={accounts} currencyLocked />}
        {preview && account && underlying && (
          <section className="closing-card" aria-label={t('invest.exerciseReview')}>
            <strong>{t('invest.exerciseReview')}</strong>
            <ul className="exercise-review">
              <li>{t('invest.exerciseClose', { name: option.name, quantity: formatNumber(preview[0].quantity, 8, 0), price: formatMoney(preview[0].unitPrice, option.currency) })}</li>
              <li>
                {t(kind === 'buy' ? 'invest.exerciseBuy' : 'invest.exerciseSell', {
                  quantity: formatNumber(preview[1].quantity, 8, 0),
                  name: underlying.name || option.underlying || '—',
                  price: formatMoney(preview[1].unitPrice, option.currency),
                  total: formatMoney(preview[1].total, option.currency),
                })}
              </li>
              <li>{t('invest.exerciseCash', { account: account.name, amount: formatMoney(preview[0].cashAmount + preview[1].cashAmount, account.currency) })}</li>
            </ul>
          </section>
        )}
        <small className="field-hint">{t('invest.exerciseHint')}</small>
        {error && (
          <p className="form-error" role="alert">
            <Icon name="warning" size={16} /> {error}
          </p>
        )}
        <button type="button" className="btn btn-primary btn-block" onClick={handleSave}>
          <Icon name="check" size={18} /> {t('invest.exerciseConfirm')}
        </button>
      </div>
    </Sheet>
  );
}
