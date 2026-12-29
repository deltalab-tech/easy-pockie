import { useState } from 'react';
import { currencyInfo, formatNumber } from '../lib/currencies';
import { numberText, parseField } from '../lib/assetDraft';
import { amountsAgree, deriveAmount, type AmountField, type AmountValues } from '../lib/investments';
import { useT, type MessageKey } from '../lib/i18n';
import { Icon } from './Icons';
import { MoneyInput } from './MoneyInput';

export interface AmountTexts {
  quantity: string;
  unit: string;
  total: string;
  /** Field filled in by the app, which keeps following the other two. */
  computed: AmountField | null;
}

export const EMPTY_AMOUNTS: AmountTexts = { quantity: '', unit: '', total: '', computed: null };

const FIELDS: AmountField[] = ['quantity', 'unit', 'total'];
const LABELS: Record<AmountField, MessageKey> = { quantity: 'invest.quantity', unit: 'invest.unitPrice', total: 'invest.total' };

export function amountValues(texts: AmountTexts): AmountValues {
  return { quantity: parseField(texts.quantity), unit: parseField(texts.unit), total: parseField(texts.total) };
}

export function amountTexts(quantity: number, unit: number, total: number): AmountTexts {
  return { quantity: numberText(quantity), unit: numberText(unit), total: numberText(total), computed: 'total' };
}

function fill(texts: AmountTexts, field: AmountField, size: number, currency: string): AmountTexts {
  return { ...texts, [field]: numberText(deriveAmount(field, amountValues(texts), size, currency)), computed: field };
}

/** Typing in two fields fills in the third, which follows them until the user types in it. */
export function typeAmount(texts: AmountTexts, field: AmountField, text: string, size: number, currency: string): AmountTexts {
  const next: AmountTexts = { ...texts, [field]: text, computed: texts.computed === field ? null : texts.computed };
  if (!next.computed) {
    const empty = FIELDS.filter((item) => next[item] === '');
    if (empty.length === 1 && empty[0] !== field) next.computed = empty[0];
  }
  return next.computed ? fill(next, next.computed, size, currency) : next;
}

/** Entering a field recalculates it from the other two, even when it already has a value. */
export function focusAmount(texts: AmountTexts, field: AmountField, size: number, currency: string): AmountTexts {
  const values = amountValues(texts);
  if (deriveAmount(field, values, size, currency) === null) return texts;
  if (values[field] !== null && amountsAgree(values, size, currency)) return texts;
  return fill(texts, field, size, currency);
}

export function AmountFields({
  value,
  onChange,
  currency,
  size = 1,
  held,
  hint,
}: {
  value: AmountTexts;
  onChange: (next: AmountTexts) => void;
  currency: string;
  size?: number;
  /** Quantity offered by the "everything" shortcut. */
  held?: number;
  hint?: string;
}) {
  const t = useT();
  const [touched, setTouched] = useState(false);
  const mismatch = touched && !amountsAgree(amountValues(value), size, currency);
  const symbol = currencyInfo(currency).symbol;

  return (
    <div className="form-stack amount-fields">
      <div className="amount-fields-grid">
        {FIELDS.map((field) => (
          <label key={field} className="labeled-input">
            <span>{t(LABELS[field])}</span>
            <MoneyInput
              value={value[field]}
              onChange={(text) => {
                setTouched(true);
                onChange(typeAmount(value, field, text, size, currency));
              }}
              onFocus={() => {
                const next = focusAmount(value, field, size, currency);
                if (next !== value) onChange(next);
              }}
              currency={currency}
              maxDecimals={field === 'total' ? undefined : 8}
              prefix={field === 'quantity' ? '#' : symbol}
              ariaLabel={t(LABELS[field])}
            />
          </label>
        ))}
      </div>
      {held !== undefined && held > 0 && (
        <button type="button" className="link-btn align-left" onClick={() => onChange(typeAmount(value, 'quantity', numberText(held), size, currency))}>
          {t('invest.useAll', { quantity: formatNumber(held, 8, 0) })}
        </button>
      )}
      {mismatch ? (
        <p className="hint-banner warning" role="status">
          <Icon name="warning" size={16} /> <span>{t('invest.amountMismatch')}</span>
        </p>
      ) : (
        <small className="field-hint">{hint ?? t('invest.amountHint')}</small>
      )}
    </div>
  );
}
