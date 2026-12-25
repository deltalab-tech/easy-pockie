import { useEffect, useMemo, useState } from 'react';
import type { Budget } from '../types';
import { useStore } from '../store';
import { currencyInfo, formatMoney, roundAmount } from '../lib/currencies';
import { currentMonthKey } from '../lib/date';
import { uid } from '../lib/stats';
import { parseAmountInput } from '../lib/math';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';
import { ConfirmDialog, OptionSheet, Sheet } from './Sheet';

export function BudgetSheet({
  open,
  onClose,
  budget,
  monthKey,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  budget?: Budget | null;
  monthKey: string;
  notify: (message: string) => void;
}) {
  const { state, saveBudget, deleteBudget } = useStore();
  const t = useT();
  const { budgets, categories, settings } = state;
  const [categoryKey, setCategoryKey] = useState('overall');
  const [amountText, setAmountText] = useState('');
  const [startMonth, setStartMonth] = useState(monthKey);
  const [endMonth, setEndMonth] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDelete(false);
    if (budget) {
      setCategoryKey(budget.categoryId ?? 'overall');
      setAmountText(String(budget.amount).replace('.', ','));
      setStartMonth(budget.startMonth);
      setEndMonth(budget.endMonth ?? '');
    } else {
      setCategoryKey('overall');
      setAmountText('');
      setStartMonth(monthKey || currentMonthKey());
      setEndMonth('');
    }
  }, [open, budget, monthKey]);

  const options = useMemo(
    () => [
      { value: 'overall', label: t('budget.overall'), hint: t('budget.overallHint'), icon: '🎯', color: '#2452B8' },
      ...categories
        .filter((category) => category.type === 'expense')
        .map((category) => ({ value: category.id, label: category.name, hint: t('budget.expenseCategoryHint'), icon: category.icon, color: category.color })),
    ],
    [categories, t],
  );
  const selected = options.find((option) => option.value === categoryKey) ?? options[0];
  const categoryId = categoryKey === 'overall' ? null : categoryKey;

  const handleSave = () => {
    const amount = parseAmountInput(amountText);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t('budget.amountError'));
      return;
    }
    if (!startMonth) {
      setError(t('budget.startError'));
      return;
    }
    if (endMonth && endMonth < startMonth) {
      setError(t('budget.endBeforeStart'));
      return;
    }
    const overlap = budgets.some((item) => {
      if (item.id === budget?.id) return false;
      if (item.categoryId !== categoryId) return false;
      const itemEnd = item.endMonth ?? '9999-12';
      const newEnd = endMonth || '9999-12';
      return item.startMonth <= newEnd && startMonth <= itemEnd;
    });
    if (overlap) {
      setError(t('budget.overlap'));
      return;
    }
    const next: Budget = {
      id: budget?.id ?? uid('budget'),
      categoryId,
      amount: roundAmount(amount, settings.mainCurrency),
      startMonth,
      endMonth: endMonth || null,
      createdAt: budget?.createdAt ?? Date.now(),
    };
    saveBudget(next);
    notify(budget ? t('budget.updated') : t('budget.created'));
    onClose();
  };

  const handleDelete = () => {
    if (!budget) return;
    deleteBudget(budget.id);
    setConfirmDelete(false);
    notify(t('budget.deleted'));
    onClose();
  };

  return (
    <>
      <Sheet open={open} onClose={onClose} title={budget ? t('budget.editTitle') : t('budget.newTitle')}>
        <div className="form-stack">
          <button type="button" className="select-field" onClick={() => setPickerOpen(true)}>
            <span className="avatar avatar-sm" style={{ background: `${selected.color}22` }}>
              {selected.icon}
            </span>
            <span className="select-field-text">
              <small>{t('budget.categoryLabel')}</small>
              <strong>{selected.label}</strong>
            </span>
            <Icon name="down" size={18} />
          </button>

          <label className="labeled-input">
            <span>{t('budget.monthlyLimit', { currency: currencyInfo(settings.mainCurrency).code })}</span>
            <div className="money-input">
              <span>{currencyInfo(settings.mainCurrency).symbol}</span>
              <input
                className="text-input"
                inputMode="decimal"
                value={amountText}
                onChange={(event) => setAmountText(event.target.value)}
                placeholder={t('common.amountPlaceholder')}
                aria-label={t('budget.monthlyLimitAria')}
              />
            </div>
            <small className="field-hint">{t('budget.example', { amount: formatMoney(500, settings.mainCurrency) })}</small>
          </label>

          <div className="form-row">
            <label className="labeled-input">
              <span>{t('budget.start')}</span>
              <input type="month" className="text-input" value={startMonth} onChange={(event) => setStartMonth(event.target.value)} />
            </label>
            <label className="labeled-input">
              <span>{t('budget.endOptional')}</span>
              <input type="month" className="text-input" value={endMonth} onChange={(event) => setEndMonth(event.target.value)} />
            </label>
          </div>
          {endMonth && (
            <button type="button" className="link-btn align-left" onClick={() => setEndMonth('')}>
              {t('budget.removeEnd')}
            </button>
          )}

          {error && (
            <p className="form-error" role="alert">
              <Icon name="warning" size={16} /> {error}
            </p>
          )}

          <div className="form-actions">
            {budget && (
              <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" size={18} /> {t('common.delete')}
              </button>
            )}
            <button type="button" className="btn btn-primary btn-grow" onClick={handleSave}>
              <Icon name="check" size={18} /> {t('budget.save')}
            </button>
          </div>
        </div>
      </Sheet>

      <OptionSheet open={pickerOpen} title={t('budget.pickerTitle')} onClose={() => setPickerOpen(false)} options={options} value={categoryKey} onSelect={setCategoryKey} searchable />

      <ConfirmDialog
        open={confirmDelete}
        title={t('budget.deleteTitle')}
        message={t('budget.deleteMessage')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
