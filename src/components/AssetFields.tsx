import type { Account } from '../types';
import { CURRENCIES, currencyInfo, currencyName } from '../lib/currencies';
import { KIND_FIELDS, suggestedName, type AssetDraft, type AssetField } from '../lib/assetDraft';
import { ASSET_KINDS, KIND_ICONS } from '../lib/investments';
import { useT, type MessageKey } from '../lib/i18n';
import { useStore } from '../store';
import { MoneyInput } from './MoneyInput';
import { AccountPicker } from './PickerField';
import { SuggestInput } from './SuggestInput';
import { SymbolField } from './SymbolField';

const EXCHANGES = ['NYSE', 'NASDAQ', 'B3', 'XETRA', 'Frankfurt', 'Euronext Paris', 'Euronext Amsterdam', 'BME', 'Borsa Italiana', 'LSE', 'SIX', 'TSX', 'JPX', 'HKEX', 'ASX', 'CBOE', 'CME', 'Eurex', 'Binance', 'Coinbase', 'Kraken'];
const STRATEGIES = ['Covered call', 'Cash-secured put', 'Protective put', 'Collar', 'Vertical spread', 'Calendar spread', 'Diagonal spread', 'Straddle', 'Strangle', 'Butterfly', 'Iron condor'];
const INDEXES = ['CDI', 'SELIC', 'IPCA', 'Euribor', '€STR', 'SOFR', 'SONIA', 'CPI', 'HICP'];

const TEXT_LABELS: Partial<Record<AssetField, MessageKey>> = {
  exchange: 'invest.exchange',
  identifier: 'invest.identifier',
  manager: 'invest.manager',
  benchmark: 'invest.benchmark',
  issuer: 'invest.issuer',
  index: 'invest.index',
  underlying: 'invest.underlying',
  strategy: 'invest.strategy',
};

const NUMBER_LABELS: Partial<Record<AssetField, MessageKey>> = {
  expenseRatio: 'invest.expenseRatio',
  interestRate: 'invest.interestRate',
  strike: 'invest.strike',
  contractSize: 'invest.contractSize',
};

const LISTS: Partial<Record<AssetField, string[]>> = { exchange: EXCHANGES, strategy: STRATEGIES, index: INDEXES };

/** Fields of an asset; only those of the chosen kind are shown. */
export function AssetFields({
  draft,
  onChange,
  accounts,
  currencyLocked,
}: {
  draft: AssetDraft;
  onChange: (patch: Partial<AssetDraft>) => void;
  accounts: Account[];
  currencyLocked: boolean;
}) {
  const t = useT();
  const fields = KIND_FIELDS[draft.kind];
  const account = accounts.find((item) => item.id === draft.accountId);
  const { settings, accounts: allAccounts } = useStore().state;
  // Those of the accounts and those turned on in the settings; the current one always shows.
  const wanted = new Set([draft.currency, settings.mainCurrency, ...settings.enabledCurrencies, ...allAccounts.filter((item) => !item.archived).map((item) => item.currency)]);
  const currencies = CURRENCIES.filter((item) => wanted.has(item.code)).map((item) => item.code);

  const renderField = (field: AssetField) => {
    if (field === 'symbol') {
      return <SymbolField key={field} draft={draft} onChange={onChange} currencyLocked={currencyLocked} supported={(code) => CURRENCIES.some((item) => item.code === code)} />;
    }
    if (field === 'maturity') {
      return (
        <label key={field} className="labeled-input">
          <span>{t(draft.kind === 'option' ? 'invest.expiration' : 'invest.maturity')}</span>
          <input type="date" className="text-input" value={draft.maturity} onChange={(event) => onChange({ maturity: event.target.value })} />
        </label>
      );
    }
    if (field === 'right') {
      return (
        <label key={field} className="labeled-input">
          <span>{t('invest.right')}</span>
          <select className="text-input" value={draft.right} onChange={(event) => onChange({ right: event.target.value as AssetDraft['right'] })}>
            <option value="call">Call</option>
            <option value="put">Put</option>
          </select>
        </label>
      );
    }
    if (field === 'position') {
      return (
        <label key={field} className="labeled-input">
          <span>{t('invest.position')}</span>
          <select className="text-input" value={draft.position} onChange={(event) => onChange({ position: event.target.value as AssetDraft['position'] })}>
            <option value="long">{t('invest.positionLong')}</option>
            <option value="short">{t('invest.positionShort')}</option>
          </select>
        </label>
      );
    }
    const numberLabel = NUMBER_LABELS[field];
    if (numberLabel) {
      return (
        <label key={field} className="labeled-input">
          <span>{t(numberLabel)}</span>
          <MoneyInput
            value={draft[field]}
            onChange={(value) => onChange({ [field]: value })}
            currency={draft.currency}
            maxDecimals={field === 'contractSize' ? 0 : field === 'strike' ? 8 : 4}
            prefix={field === 'strike' ? currencyInfo(draft.currency).symbol : field === 'contractSize' ? '×' : '%'}
            ariaLabel={t(numberLabel)}
          />
        </label>
      );
    }
    const label = TEXT_LABELS[field];
    if (!label) return null;
    const list = LISTS[field];
    if (list) {
      return <SuggestInput key={field} label={t(label)} value={draft[field]} onChange={(value) => onChange({ [field]: value })} suggestions={list.map((value) => ({ value }))} />;
    }
    return (
      <label key={field} className="labeled-input">
        <span>{t(label)}</span>
        <input className="text-input" value={draft[field]} onChange={(event) => onChange({ [field]: event.target.value })} />
      </label>
    );
  };

  return (
    <div className="form-stack">
      <label className="labeled-input">
        <span>{t('invest.kindLabel')}</span>
        <select className="text-input" value={draft.kind} onChange={(event) => onChange({ kind: event.target.value as AssetDraft['kind'] })}>
          {ASSET_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {KIND_ICONS[kind]} {t(`invest.kind.${kind}`)}
            </option>
          ))}
        </select>
        <small className="field-hint">{t(`invest.kindHint.${draft.kind}`)}</small>
      </label>

      <label className="labeled-input">
        <span>{t('invest.name')}</span>
        <input className="text-input" value={draft.name} onChange={(event) => onChange({ name: event.target.value })} placeholder={suggestedName(draft)} maxLength={80} />
      </label>

      <div className="form-row">
        <AccountPicker
          label={t('invest.account')}
          accounts={accounts}
          value={draft.accountId}
          onSelect={(accountId) => {
            const next = accounts.find((item) => item.id === accountId);
            // The currency follows the account until the user picks another one.
            const follows = !currencyLocked && draft.currency === account?.currency;
            onChange({ accountId, ...(follows && next ? { currency: next.currency } : {}) });
          }}
        />
        <label className="labeled-input">
          <span>{t('invest.currency')}</span>
          <select className="text-input" value={draft.currency} disabled={currencyLocked} onChange={(event) => onChange({ currency: event.target.value })}>
            {currencies.map((code) => (
              <option key={code} value={code}>
                {code} — {currencyName(code)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <small className="field-hint">{t(currencyLocked ? 'invest.currencyLocked' : 'invest.currencyHint')}</small>

      <div className="form-row">{fields.map(renderField)}</div>

      {fields.includes('symbol') && (
        <label className="toggle-row">
          <span>
            <strong>{t('invest.autoPrice')}</strong>
            <small>{t('invest.autoPriceHint')}</small>
          </span>
          <input type="checkbox" checked={draft.autoPrice} onChange={(event) => onChange({ autoPrice: event.target.checked })} />
        </label>
      )}

      <label className="labeled-input">
        <span>{t('invest.notes')}</span>
        <input className="text-input" value={draft.notes} onChange={(event) => onChange({ notes: event.target.value })} maxLength={300} />
      </label>
    </div>
  );
}
