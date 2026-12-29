import { useEffect, useState } from 'react';
import type { Recurring, RepeatFrequency } from '../types';
import { useStore } from '../store';
import { currencyInfo, roundAmount } from '../lib/currencies';
import { convertCurrency } from '../lib/exchange';
import { FREQUENCIES, frequencyLabel, occurrenceEndFromCount, recurringFrequencyLabel } from '../lib/recurring';
import { parseAmountInput } from '../lib/math';
import { formatDateShort, todayISO } from '../lib/date';
import { previewRecurringPause, type PausePreview } from '../lib/entryActions';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';
import { ChoiceDialog, Sheet } from './Sheet';
import { MoneyInput } from './MoneyInput';
import { PauseRecurringDialog } from './PauseRecurringDialog';

export function RecurringSheet({
  open,
  onClose,
  rec,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  rec: Recurring | null;
  notify: (message: string) => void;
}) {
  const { updateRecurringSeries, deleteRecurringWithScope, state } = useStore();
  const t = useT();
  const [description, setDescription] = useState('');
  const [amountText, setAmountText] = useState('');
  const [frequency, setFrequency] = useState<RepeatFrequency>('monthly');
  const [interval, setInterval] = useState(1);
  const [nextDate, setNextDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [countText, setCountText] = useState('');
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pausePreview, setPausePreview] = useState<PausePreview | null>(null);

  useEffect(() => {
    if (!open || !rec) return;
    const opCurrency = rec.opCurrency || rec.currency;
    const opAmount = typeof rec.opAmount === 'number' && rec.opAmount > 0 ? rec.opAmount : rec.amount;
    setDescription(rec.description);
    setAmountText(String(opAmount));
    setFrequency(rec.frequency);
    setInterval(rec.interval);
    setNextDate(rec.nextDate);
    setEndDate(rec.endDate ?? '');
    setCountText(rec.occurrenceCount ? String(rec.occurrenceCount) : '');
    setActive(rec.active);
    setError('');
    setConfirmDelete(false);
    setPausePreview(null);
  }, [open, rec]);

  if (!rec) return null;

  const account = state.accounts.find((item) => item.id === rec.accountId);
  const currency = account?.currency ?? rec.currency;
  const operationCurrency = rec.opCurrency || currency;

  const handleSave = (pauseConfirmed = false) => {
    const amount = parseAmountInput(amountText);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t('recurring.amountError'));
      return;
    }
    if (!nextDate) {
      setError(t('recurring.nextDateError'));
      return;
    }
    if (endDate && endDate < nextDate) {
      setError(t('recurring.endDateError'));
      return;
    }
    if (!description.trim()) {
      setError(t('recurring.descError'));
      return;
    }
    const preview = active ? null : previewRecurringPause(state.entries, rec.id, todayISO());
    if (preview && !pauseConfirmed) {
      setPausePreview(preview);
      return;
    }
    const rounded = roundAmount(amount, operationCurrency);
    const step = Math.max(1, Math.min(999, Math.floor(interval) || 1));
    const parsedCount = countText.trim() !== '' ? Math.floor(Number(countText)) : null;
    const validCount = parsedCount !== null && Number.isFinite(parsedCount) && parsedCount >= 1 ? Math.min(999, parsedCount) : null;
    const nextChanged = nextDate !== rec.nextDate;
    const seriesStart = nextChanged ? nextDate : rec.startDate;
    const countEnd =
      validCount !== null ? occurrenceEndFromCount({ startDate: seriesStart, frequency, interval: step }, validCount) : null;
    let effectiveEnd = endDate || null;
    if (countEnd && (!effectiveEnd || countEnd < effectiveEnd)) effectiveEnd = countEnd;
    const updated: Recurring = {
      ...rec,
      description: description.trim(),
      amount: rec.opCurrency ? convertCurrency(rounded, operationCurrency, currency, state.settings.rates) : rounded,
      frequency,
      interval: step,
      startDate: seriesStart,
      nextDate,
      endDate: effectiveEnd,
      active,
    };
    if (rec.opCurrency) updated.opAmount = rounded;
    if (validCount !== null) updated.occurrenceCount = validCount;
    else delete updated.occurrenceCount;
    updateRecurringSeries(updated);
    notify(t('recurring.updated'));
    onClose();
  };

  const today = todayISO();
  const futureEntries = state.entries.filter((entry) => entry.recurringId === rec.id && entry.date >= today);
  const futureFrom = futureEntries.length > 0 ? futureEntries.map((entry) => entry.date).sort()[0] : rec.nextDate;

  const handleDeleteScope = async (scope: string) => {
    const includeFuture = scope === 'withFuture';
    setConfirmDelete(false);
    if (!(await deleteRecurringWithScope(rec.id, includeFuture))) return;
    notify(includeFuture ? t('recurring.deletedWithFuture', { count: futureEntries.length }) : t('recurring.deleted'));
    onClose();
  };

  return (
    <>
      <Sheet open={open} onClose={onClose} title={t('recurring.editTitle')}>
        <div className="form-stack">
          <p className="hint-banner">
            <Icon name="repeat" size={16} /> {recurringFrequencyLabel({ frequency, interval })} · {account?.name ?? t('planning.accountFallback')} · {currencyInfo(operationCurrency).code}
            {countText.trim() !== '' && Number(countText) >= 1 ? ` · ${t('recurring.timesCount', { count: Number(countText) })}` : ''}
          </p>
          <label className="labeled-input">
            <span>{t('recurring.description')}</span>
            <input className="text-input" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={80} />
          </label>
          <label className="labeled-input">
            <span>{t('recurring.amount', { currency: currencyInfo(operationCurrency).code })}</span>
            <MoneyInput
              value={amountText}
              onChange={setAmountText}
              currency={operationCurrency}
              prefix={currencyInfo(operationCurrency).symbol}
            />
          </label>
          <div className="form-row">
            <label className="labeled-input">
              <span>{t('recurring.frequency')}</span>
              <select className="text-input" value={frequency} onChange={(event) => setFrequency(event.target.value as RepeatFrequency)}>
                {FREQUENCIES.map((key) => (
                  <option key={key} value={key}>
                    {frequencyLabel(key)}
                  </option>
                ))}
              </select>
            </label>
            <label className="labeled-input">
              <span>{t('recurring.every')}</span>
              <input
                className="text-input"
                type="number"
                min={1}
                max={999}
                value={interval}
                onChange={(event) => setInterval(Math.max(1, Math.min(999, Number(event.target.value) || 1)))}
              />
            </label>
          </div>
          <div className="form-row">
            <label className="labeled-input">
              <span>{t('recurring.nextOccurrence')}</span>
              <input type="date" className="text-input" value={nextDate} onChange={(event) => setNextDate(event.target.value)} />
            </label>
            <label className="labeled-input">
              <span>{t('recurring.endsOn')}</span>
              <input type="date" className="text-input" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
            </label>
          </div>
          {endDate && (
            <button type="button" className="link-btn align-left" onClick={() => setEndDate('')}>
              {t('recurring.removeEnd')}
            </button>
          )}
          <label className="labeled-input">
            <span>{t('recurring.occurrenceCount')}</span>
            <input
              className="text-input"
              type="number"
              min={1}
              max={999}
              value={countText}
              onChange={(event) => setCountText(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
            />
          </label>
          <label className="toggle-row">
            <span>
              <strong>{t('recurring.active')}</strong>
              <small>{t('recurring.activeHint')}</small>
            </span>
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
          </label>

          {error && (
            <p className="form-error" role="alert">
              <Icon name="warning" size={16} /> {error}
            </p>
          )}

          <div className="form-actions">
            <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}>
              <Icon name="trash" size={18} /> {t('common.delete')}
            </button>
            <button type="button" className="btn btn-primary btn-grow" onClick={() => handleSave()}>
              <Icon name="check" size={18} /> {t('common.save')}
            </button>
          </div>
        </div>
      </Sheet>

      <PauseRecurringDialog
        preview={pausePreview}
        onConfirm={() => {
          setPausePreview(null);
          handleSave(true);
        }}
        onCancel={() => setPausePreview(null)}
      />
      <ChoiceDialog
        open={confirmDelete}
        title={t('recurring.scopeTitle')}
        message={t('recurring.scopeMessage')}
        options={[
          {
            value: 'only',
            label: t('recurring.scopeOnlyRule'),
            hint: t('recurring.scopeOnlyRuleHint'),
          },
          {
            value: 'withFuture',
            label: t('recurring.scopeWithFuture'),
            hint: t('recurring.scopeWithFutureHint', { count: futureEntries.length, date: formatDateShort(futureFrom) }),
            danger: true,
          },
        ]}
        onSelect={handleDeleteScope}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
