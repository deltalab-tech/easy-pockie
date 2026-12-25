import { useEffect, useMemo, useRef, useState } from 'react';
import type { Entry, EntryStatus, EntryType, Receipt, ReceiptItem, RepeatFrequency, Recurring } from '../types';
import { useStore } from '../store';
import { COLORS } from '../data/defaults';
import { evaluateExpression, formatExpressionNumber, pressKey } from '../lib/math';
import { addDays, addMonthsClamped, formatDateShort, todayISO } from '../lib/date';
import { CURRENCIES, currencyInfo, currencyName, formatMoney, roundAmount } from '../lib/currencies';
import { anchorDayOf } from '../lib/recurring';
import { entryStatus } from '../lib/entryStatus';
import { transferConversion, uid } from '../lib/stats';
import { callAi, aiErrorText } from '../lib/ai';
import { buildReceiptMessages, parseReceiptDraft } from '../lib/receipt';
import { guessCategoryId } from '../lib/categorize';
import { compressReceiptImage } from '../lib/receiptImage';
import { useT, type MessageKey } from '../lib/i18n';
import { Icon } from './Icons';
import { ConfirmDialog, OptionSheet, Sheet } from './Sheet';

interface AttachedReceipt {
  id: string | null;
  merchant: string;
  notes: string;
  items: ReceiptItem[];
  image: string;
  currency: string;
  total: number | null;
  source: 'ai' | 'manual';
  createdAt: number | null;
}

const KEYPAD_KEYS: Array<{ key: string; label?: string; className?: string; span?: number }> = [
  { key: 'C', className: 'key-fn' },
  { key: '⌫', className: 'key-fn' },
  { key: '÷', className: 'key-op' },
  { key: '×', className: 'key-op' },
  { key: '7' },
  { key: '8' },
  { key: '9' },
  { key: '−', className: 'key-op' },
  { key: '4' },
  { key: '5' },
  { key: '6' },
  { key: '+', className: 'key-op' },
  { key: '1' },
  { key: '2' },
  { key: '3' },
  { key: '=', className: 'key-fn' },
  { key: '0', span: 2 },
  { key: '.' },
];

const REPEAT_OPTIONS: Array<{ value: 'none' | RepeatFrequency; labelKey: MessageKey }> = [
  { value: 'none', labelKey: 'repeat.none' },
  { value: 'daily', labelKey: 'repeat.daily' },
  { value: 'weekly', labelKey: 'repeat.weekly' },
  { value: 'monthly', labelKey: 'repeat.monthly' },
  { value: 'yearly', labelKey: 'repeat.yearly' },
];

const INTERVAL_UNIT_KEYS: Record<RepeatFrequency, [MessageKey, MessageKey]> = {
  daily: ['unit.day', 'unit.days'],
  weekly: ['unit.week', 'unit.weeks'],
  monthly: ['unit.month', 'unit.months'],
  yearly: ['unit.year', 'unit.years'],
};

export interface EntrySheetProps {
  open: boolean;
  onClose: () => void;
  entry?: Entry | null;
  initialType?: EntryType;
  initialDate?: string;
  startRecurring?: boolean;
  notify?: (message: string) => void;
}

export function EntrySheet({ open, onClose, entry, initialType, initialDate, startRecurring, notify }: EntrySheetProps) {
  const store = useStore();
  const t = useT();
  const { state } = store;
  const { settings, accounts, categories, tags: allTags, budgets, receipts } = state;
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const receiptsRef = useRef(receipts);
  receiptsRef.current = receipts;

  const [type, setType] = useState<EntryType>('expense');
  const [expression, setExpression] = useState('');
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(todayISO());
  const [status, setStatus] = useState<EntryStatus>('confirmed');
  const [description, setDescription] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [location, setLocation] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [repeat, setRepeat] = useState<'none' | RepeatFrequency>('none');
  const [repeatInterval, setRepeatInterval] = useState(1);
  const [repeatEnd, setRepeatEnd] = useState('');
  const [picker, setPicker] = useState<'account' | 'toAccount' | 'category' | null>(null);
  const [newTagMode, setNewTagMode] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [savedTick, setSavedTick] = useState(false);
  const [receipt, setReceipt] = useState<AttachedReceipt | null>(null);
  const [removedReceiptId, setRemovedReceiptId] = useState<string | null>(null);
  const [receiptProcessing, setReceiptProcessing] = useState(false);
  const [receiptError, setReceiptError] = useState('');

  const activeAccounts = useMemo(() => accounts.filter((account) => !account.archived), [accounts]);
  const filteredCategories = useMemo(() => categories.filter((category) => category.type === (type === 'income' ? 'income' : 'expense')), [categories, type]);

  const today = todayISO();
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);

  useEffect(() => {
    if (!open) return;
    setError('');
    setReceiptError('');
    setReceiptProcessing(false);
    setRemovedReceiptId(null);
    setShowMore(false);
    setNewTagMode(false);
    setNewTagName('');
    setRepeat('none');
    setRepeatInterval(1);
    setRepeatEnd('');
    if (entry) {
      setType(entry.type);
      setExpression(formatExpressionNumber(entry.amount));
      setAccountId(entry.accountId);
      setToAccountId(entry.toAccountId ?? '');
      setCategoryId(entry.categoryId ?? '');
      setDate(entry.date);
      setDescription(entry.description);
      setSelectedTags([...entry.tags]);
      setLocation(entry.location ?? '');
      setStatus(entryStatus(entry));
      setShowMore(Boolean(entry.location));
      const linkedReceipt = entry.receiptId ? receiptsRef.current.find((item) => item.id === entry.receiptId) : undefined;
      setReceipt(
        linkedReceipt
          ? {
              id: linkedReceipt.id,
              merchant: linkedReceipt.merchant,
              notes: linkedReceipt.notes ?? '',
              items: linkedReceipt.items,
              image: linkedReceipt.image ?? '',
              currency: linkedReceipt.currency,
              total: linkedReceipt.total,
              source: linkedReceipt.source,
              createdAt: linkedReceipt.createdAt,
            }
          : null,
      );
      return;
    }
    const nextType = initialType ?? 'expense';
    const defaultAccount = activeAccounts.find((account) => account.type === 'checking') ?? activeAccounts[0] ?? accounts[0];
    const defaultAccountId = defaultAccount?.id ?? '';
    const defaultCategory = categories.find((category) => category.type === (nextType === 'income' ? 'income' : 'expense'));
    setType(nextType);
    setExpression('');
    setAccountId(defaultAccountId);
    setToAccountId(activeAccounts.find((account) => account.id !== defaultAccountId)?.id ?? '');
    setCategoryId(defaultCategory?.id ?? '');
    setDate(initialDate ?? today);
    setStatus('confirmed');
    setDescription('');
    setSelectedTags([]);
    setLocation('');
    setReceipt(null);
    if (startRecurring) {
      setRepeat('monthly');
      setRepeatInterval(1);
    }
  }, [open, entry, initialType, initialDate, startRecurring, activeAccounts, accounts, categories]);

  const fromAccount = accounts.find((account) => account.id === accountId);
  const toAccount = accounts.find((account) => account.id === toAccountId);
  const entryCurrency = fromAccount?.currency ?? settings.mainCurrency;
  const category = categories.find((item) => item.id === categoryId);
  const amountValue = evaluateExpression(expression);
  const convertedAmount =
    type === 'transfer' && fromAccount && toAccount && amountValue !== null
      ? transferConversion(amountValue, fromAccount.currency, toAccount.currency, settings.rates)
      : null;

  const handleTypeChange = (next: EntryType) => {
    setType(next);
    setError('');
    if (next === 'transfer') {
      setCategoryId('');
      if (!toAccountId || toAccountId === accountId) {
        setToAccountId(activeAccounts.find((account) => account.id !== accountId)?.id ?? '');
      }
    } else if (!category || category.type !== (next === 'income' ? 'income' : 'expense')) {
      setCategoryId(categories.find((item) => item.type === (next === 'income' ? 'income' : 'expense'))?.id ?? '');
    }
  };

  const handleAccountSelect = (id: string) => {
    setAccountId(id);
    if (toAccountId === id) {
      setToAccountId(activeAccounts.find((account) => account.id !== id)?.id ?? '');
    }
    if (entry) {
      const acc = accounts.find((item) => item.id === id);
      if (acc && acc.currency !== entry.currency) {
        const converted = (entry.amount * (settings.rates[entry.currency] ?? 1)) / (settings.rates[acc.currency] ?? 1);
        setExpression(formatExpressionNumber(roundAmount(converted, acc.currency)));
      }
    }
  };

  const handleKey = (key: string) => {
    setError('');
    setExpression((prev) => pressKey(prev, key));
  };

  const addNewTag = () => {
    const name = newTagName.trim();
    if (!name) {
      setNewTagMode(false);
      return;
    }
    const existing = allTags.find((tag) => tag.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setSelectedTags((prev) => (prev.includes(existing.id) ? prev : [...prev, existing.id]));
    } else {
      const id = uid('tag');
      store.saveTag({ id, name, color: COLORS[Math.floor(Math.random() * COLORS.length)] });
      setSelectedTags((prev) => [...prev, id]);
    }
    setNewTagName('');
    setNewTagMode(false);
  };

  const handleReceiptFile = async (file: File) => {
    setReceiptError('');
    if (!file.type.startsWith('image/')) {
      setReceiptError(t('receipt.invalidFile'));
      return;
    }
    setReceiptProcessing(true);
    try {
      const image = await compressReceiptImage(file);
      const manualReceipt: AttachedReceipt = {
        id: null,
        merchant: '',
        notes: '',
        items: [],
        image,
        currency: entryCurrency,
        total: null,
        source: 'manual',
        createdAt: null,
      };
      if (!settings.aiFeatures.receipt) {
        setReceipt(manualReceipt);
        return;
      }
      try {
        const response = await callAi(settings, buildReceiptMessages(image, entryCurrency));
        const draft = parseReceiptDraft(response, entryCurrency);
        if (!draft) {
          setReceipt(manualReceipt);
          setReceiptError(t('receipt.aiParseError'));
          return;
        }
        const draftCurrency = CURRENCIES.some((item) => item.code === draft.currency) ? draft.currency : entryCurrency;
        const draftTotal = draft.total !== null && draft.total > 0 ? draft.total : null;
        setReceipt({
          id: null,
          merchant: draft.merchant,
          notes: draft.notes ?? '',
          items: draft.items,
          image,
          currency: draftCurrency,
          total: draftTotal,
          source: 'ai',
          createdAt: null,
        });
        if (draft.merchant.trim()) setDescription(draft.merchant.trim());
        if (draft.date) setDate(draft.date);
        if (type !== 'transfer') {
          const guessText = [draft.merchant, draft.notes ?? '', ...draft.items.map((item) => item.description)].join(' ');
          const guessed = guessCategoryId(guessText, type === 'income' ? 'income' : 'expense', categories);
          if (guessed) setCategoryId(guessed);
        }
        if (draftTotal !== null) {
          const draftRate = settings.rates[draftCurrency] ?? 1;
          const targetRate = settings.rates[entryCurrency] ?? 1;
          const converted = draftCurrency === entryCurrency ? draftTotal : (draftTotal * draftRate) / targetRate;
          setExpression(formatExpressionNumber(Math.max(0, roundAmount(converted, entryCurrency))));
        }
      } catch (error) {
        setReceipt(manualReceipt);
        setReceiptError(aiErrorText(error));
      }
    } catch {
      setReceiptError(t('receipt.imageError'));
    } finally {
      setReceiptProcessing(false);
    }
  };

  const handleRemoveReceipt = () => {
    if (receipt?.id) setRemovedReceiptId(receipt.id);
    setReceipt(null);
    setReceiptError('');
  };

  const handleSave = () => {
    const value = evaluateExpression(expression);
    if (value === null || value <= 0) {
      setError(t('entrySheet.errorAmount'));
      return;
    }
    if (!fromAccount) {
      setError(t('entrySheet.errorAccount'));
      return;
    }
    if (type === 'transfer') {
      if (!toAccount) {
        setError(t('entrySheet.errorToAccount'));
        return;
      }
      if (toAccount.id === fromAccount.id) {
        setError(t('entrySheet.errorSameAccount'));
        return;
      }
    }
    if (!date) {
      setError(t('entrySheet.errorDate'));
      return;
    }
    if (repeat !== 'none' && repeatEnd && repeatEnd < date) {
      setError(t('entrySheet.errorRepeatEnd'));
      return;
    }
    const now = Date.now();
    const currency = fromAccount.currency;
    const rate = settings.rates[currency] ?? 1;
    const cleanDescription = description.trim();
    const finalDescription =
      cleanDescription ||
      (type === 'transfer' ? `${fromAccount.name} → ${toAccount?.name ?? ''}` : category?.name ?? (type === 'income' ? t('type.income') : t('type.expense')));
    const baseTags = selectedTags.filter((id) => allTags.some((tag) => tag.id === id));
    const nextStatus: EntryStatus = date > today ? 'pending' : status;

    const nextEntry: Entry = {
      id: entry?.id ?? uid('entry'),
      type,
      amount: value,
      currency,
      accountId: fromAccount.id,
      categoryId: type === 'transfer' ? undefined : categoryId || undefined,
      date,
      description: finalDescription,
      tags: baseTags,
      rate,
      status: nextStatus,
      createdAt: entry?.createdAt ?? now,
      updatedAt: now,
    };
    if (location.trim()) nextEntry.location = location.trim();
    if (type === 'transfer' && toAccount) {
      nextEntry.toAccountId = toAccount.id;
      nextEntry.toAmount = transferConversion(value, fromAccount.currency, toAccount.currency, settings.rates);
    }
    if (entry?.recurringId) nextEntry.recurringId = entry.recurringId;

    let receiptToSave: Receipt | null = null;
    if (receipt) {
      const receiptId = receipt.id ?? uid('receipt');
      const receiptRate = settings.rates[receipt.currency] ?? 1;
      const totalInReceiptCurrency = receipt.currency === currency ? value : (value * rate) / receiptRate;
      const roundedTotal = Math.max(0, roundAmount(totalInReceiptCurrency, receipt.currency));
      const receiptCategory =
        type !== 'transfer' && categoryId && categories.some((item) => item.id === categoryId && item.type === (type === 'income' ? 'income' : 'expense'))
          ? categoryId
          : undefined;
      receiptToSave = {
        id: receiptId,
        createdAt: receipt.createdAt ?? now,
        updatedAt: now,
        merchant: receipt.merchant.trim() || cleanDescription || category?.name || t('receipt.defaultDescription'),
        date,
        total: roundedTotal > 0 ? roundedTotal : null,
        currency: receipt.currency,
        items: receipt.items,
        source: receipt.source,
        ...(receiptCategory ? { categoryId: receiptCategory } : {}),
        ...(receipt.notes.trim() ? { notes: receipt.notes.trim() } : {}),
        ...(receipt.image ? { image: receipt.image } : {}),
      };
      nextEntry.receiptId = receiptId;
    }

    const finalizeSavedEntry = () => {
      store.saveEntry(nextEntry);
      if (receiptToSave) store.saveReceipt(receiptToSave);
      if (removedReceiptId && removedReceiptId !== receiptToSave?.id) store.deleteReceipt(removedReceiptId);
    };

    let recurringCreated = false;
    if (!entry && repeat !== 'none') {
      const recId = uid('rec');
      const interval = Math.max(1, Math.floor(repeatInterval) || 1);
      const anchor = anchorDayOf(date);
      let nextDate: string;
      if (repeat === 'daily') nextDate = addDays(date, interval);
      else if (repeat === 'weekly') nextDate = addDays(date, 7 * interval);
      else if (repeat === 'monthly') nextDate = addMonthsClamped(date, interval, anchor);
      else nextDate = addMonthsClamped(date, 12 * interval, anchor);
      const rec: Recurring = {
        id: recId,
        type,
        amount: value,
        currency,
        accountId: fromAccount.id,
        categoryId: type === 'transfer' ? undefined : categoryId || undefined,
        description: finalDescription,
        tags: baseTags,
        frequency: repeat,
        interval,
        startDate: date,
        endDate: repeatEnd || null,
        nextDate,
        active: true,
        createdAt: now,
      };
      if (type === 'transfer' && toAccount) rec.toAccountId = toAccount.id;
      store.saveRecurring(rec);
      recurringCreated = true;
      if (date <= today) {
        nextEntry.recurringId = recId;
        finalizeSavedEntry();
      }
    } else {
      finalizeSavedEntry();
    }

    setSavedTick(true);
    window.setTimeout(() => setSavedTick(false), 350);
    notify?.(
      entry
        ? t('entrySheet.savedUpdated')
        : recurringCreated
          ? t('entrySheet.savedRecurring')
          : type === 'income'
            ? t('entrySheet.savedIncome')
            : type === 'transfer'
              ? t('entrySheet.savedTransfer')
              : t('entrySheet.savedExpense'),
    );
    onClose();
  };

  const handleDelete = () => {
    if (!entry) return;
    if (entry.receiptId) store.deleteReceipt(entry.receiptId);
    store.deleteEntry(entry.id);
    setConfirmDelete(false);
    notify?.(t('entrySheet.deleted'));
    onClose();
  };

  const intervalUnit = repeat !== 'none' ? t(INTERVAL_UNIT_KEYS[repeat][repeatInterval === 1 ? 0 : 1]) : '';

  const categoryOptions = filteredCategories.map((item) => ({ value: item.id, label: item.name, icon: item.icon, color: item.color }));
  const accountOptions = activeAccounts.map((account) => ({
    value: account.id,
    label: account.name,
    hint: t('entrySheet.accountHint', { code: currencyInfo(account.currency).code, amount: formatMoney(account.initialBalance, account.currency) }),
    icon: account.icon,
    color: account.color,
  }));
  const toAccountOptions = activeAccounts
    .filter((account) => account.id !== accountId)
    .map((account) => ({ value: account.id, label: account.name, hint: `${account.currency} · ${currencyName(account.currency)}`, icon: account.icon, color: account.color }));

  const title = entry ? t('entrySheet.editTitle') : startRecurring ? t('entrySheet.newRecurringTitle') : t('entrySheet.newTitle');
  const exprClass = expression.length > 13 ? 'tiny' : expression.length > 9 ? 'small' : '';

  return (
    <>
      <Sheet open={open} onClose={onClose} title={title} full>
        <div className={`entry-sheet ${savedTick ? 'saved' : ''}`}>
          <div className="type-tabs" role="tablist" aria-label={t('entrySheet.typeAria')}>
            <button type="button" role="tab" aria-selected={type === 'expense'} className={`type-tab expense ${type === 'expense' ? 'active' : ''}`} onClick={() => handleTypeChange('expense')}>
              <Icon name="arrowDown" size={16} /> {t('type.expense')}
            </button>
            <button type="button" role="tab" aria-selected={type === 'income'} className={`type-tab income ${type === 'income' ? 'active' : ''}`} onClick={() => handleTypeChange('income')}>
              <Icon name="arrowUp" size={16} /> {t('type.income')}
            </button>
            <button type="button" role="tab" aria-selected={type === 'transfer'} className={`type-tab transfer ${type === 'transfer' ? 'active' : ''}`} onClick={() => handleTypeChange('transfer')}>
              <Icon name="swap" size={16} /> {t('type.transfer')}
            </button>
          </div>

          <div className={`entry-amount ${type}`}>
            <span className="entry-currency">{entryCurrency}</span>
            <div className={`entry-value ${exprClass} ${expression === '' ? 'placeholder' : ''}`} aria-live="polite">
              {expression === '' ? formatMoney(0, entryCurrency) : expression.replace(/([+−×÷])/g, ' $1 ')}
            </div>
            <div className="entry-amount-hint">
              {type === 'transfer' && fromAccount && toAccount ? (
                convertedAmount !== null ? (
                  <span>
                    {formatMoney(amountValue ?? 0, fromAccount.currency)} → {formatMoney(convertedAmount, toAccount.currency)}
                  </span>
                ) : (
                  <span>{fromAccount.name} → {toAccount.name}</span>
                )
              ) : budgets.some((budget) => budget.categoryId === categoryId && budget.categoryId !== null) ? (
                <span>{t('entrySheet.budgetActive')}</span>
              ) : (
                <span>{currencyName(entryCurrency)}</span>
              )}
            </div>
          </div>

          <div className="entry-form">
            <div className="chip-row">
              <button type="button" className={`field-chip ${date === today ? 'accent' : ''}`} onClick={() => setDate(today)}>
                {t('date.today')}
              </button>
              <button type="button" className={`field-chip ${date === yesterday ? 'accent' : ''}`} onClick={() => setDate(yesterday)}>
                {t('date.yesterday')}
              </button>
              <button type="button" className={`field-chip ${date === tomorrow ? 'accent' : ''}`} onClick={() => setDate(tomorrow)}>
                {t('date.tomorrow')}
              </button>
              <label className="field-chip date-chip">
                <Icon name="calendar" size={16} />
                <input type="date" value={date} onChange={(event) => setDate(event.target.value || today)} aria-label={t('entrySheet.dateAria')} />
                <span>{date === today ? t('date.today') : date === yesterday ? t('date.yesterday') : date === tomorrow ? t('date.tomorrow') : formatDateShort(date)}</span>
              </label>
            </div>
            {date < today ? (
              <p className="date-status past">
                <Icon name="calendar" size={14} /> {t('entrySheet.datePastHint')}
              </p>
            ) : date > today ? (
              <p className="date-status future">
                <Icon name="calendar" size={14} /> {t('entrySheet.dateFutureHint')}
              </p>
            ) : null}

            {entry && date <= today && (
              <div className="status-block">
                <div className="section-mini-title">
                  <Icon name="check" size={15} /> {t('entrySheet.status')}
                </div>
                <div className="chip-row">
                  {(status === 'pending' || entryStatus(entry) === 'pending') && (
                    <button
                      type="button"
                      className={`field-chip ${status === 'pending' ? 'accent' : ''}`}
                      onClick={() => setStatus('pending')}
                    >
                      {t('entrySheet.statusPending')}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`field-chip ${status === 'confirmed' ? 'accent' : ''}`}
                    onClick={() => setStatus('confirmed')}
                  >
                    {t('entrySheet.statusConfirmed')}
                  </button>
                  <button
                    type="button"
                    className={`field-chip ${status === 'not_done' ? 'accent' : ''}`}
                    onClick={() => setStatus('not_done')}
                  >
                    {t('entrySheet.statusNotDone')}
                  </button>
                </div>
                {status === 'pending' && (
                  <p className="date-status future">
                    <Icon name="calendar" size={14} /> {t('entrySheet.statusHintPending')}
                  </p>
                )}
                {status === 'not_done' && (
                  <p className="date-status not-done">
                    <Icon name="close" size={14} /> {t('entrySheet.statusHintNotDone')}
                  </p>
                )}
              </div>
            )}

            <div className="entry-fields">
              <button type="button" className="select-field" onClick={() => setPicker('account')}>
                <span className="avatar avatar-sm" style={{ background: fromAccount ? `${fromAccount.color}22` : 'var(--surface-2)' }}>
                  {fromAccount?.icon ?? '🏦'}
                </span>
                <span className="select-field-text">
                  <small>{type === 'transfer' ? t('entrySheet.from') : t('entrySheet.account')}</small>
                  <strong>{fromAccount?.name ?? t('entrySheet.chooseAccount')}</strong>
                </span>
                <Icon name="down" size={18} />
              </button>

              {type === 'transfer' ? (
                <button type="button" className="select-field" onClick={() => setPicker('toAccount')}>
                  <span className="avatar avatar-sm" style={{ background: toAccount ? `${toAccount.color}22` : 'var(--surface-2)' }}>
                    {toAccount?.icon ?? '🏦'}
                  </span>
                  <span className="select-field-text">
                    <small>{t('entrySheet.to')}</small>
                    <strong>{toAccount?.name ?? t('entrySheet.chooseAccount')}</strong>
                  </span>
                  <Icon name="down" size={18} />
                </button>
              ) : (
                <button type="button" className="select-field" onClick={() => setPicker('category')}>
                  <span className="avatar avatar-sm" style={{ background: category ? `${category.color}22` : 'var(--surface-2)' }}>
                    {category?.icon ?? '🏷️'}
                  </span>
                  <span className="select-field-text">
                    <small>{t('common.category')}</small>
                    <strong>{category?.name ?? t('entrySheet.chooseCategory')}</strong>
                  </span>
                  <Icon name="down" size={18} />
                </button>
              )}
            </div>

            <input
              className="text-input"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t('entrySheet.descriptionPlaceholder')}
              aria-label={t('entrySheet.descriptionAria')}
            />

            <div className="receipt-attach">
              <div className="section-mini-title">
                <Icon name="receipt" size={15} /> {t('receipt.attach')}
              </div>
              {receipt ? (
                <>
                  <div className="receipt-attached">
                    {receipt.image ? (
                      <img src={receipt.image} alt="" />
                    ) : (
                      <span className="avatar avatar-sm" aria-hidden="true">
                        <Icon name="receipt" size={18} />
                      </span>
                    )}
                    <span className="receipt-attached-info">
                      <strong>{receipt.merchant.trim() || description.trim() || category?.name || t('receipt.unnamed')}</strong>
                      <small>
                        {receipt.source === 'ai' ? t('receipt.sourceAi') : t('receipt.sourceManual')}
                        {receipt.total !== null ? ` · ${formatMoney(receipt.total, receipt.currency)}` : ''}
                      </small>
                    </span>
                    <button type="button" className="icon-btn small" onClick={handleRemoveReceipt} aria-label={t('receipt.remove')} title={t('receipt.remove')}>
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                  {receipt.source === 'ai' && <p className="field-hint">{t('receipt.aiFilledHint')}</p>}
                  {receipt.items.length > 0 && (
                    <details className="receipt-attached-items">
                      <summary>
                        {t('receipt.items')} ({receipt.items.length})
                      </summary>
                      <ul>
                        {receipt.items.map((item, index) => (
                          <li key={`${item.description}-${index}`}>
                            <span>{item.description}</span>
                            {item.total !== undefined && <strong>{formatMoney(item.total, receipt.currency)}</strong>}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              ) : (
                <>
                  <div className="receipt-actions">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={receiptProcessing} onClick={() => cameraInputRef.current?.click()}>
                      <Icon name="camera" size={16} /> {receiptProcessing ? t('receipt.processing') : t('receipt.capture')}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={receiptProcessing} onClick={() => galleryInputRef.current?.click()}>
                      <Icon name="upload" size={16} /> {t('receipt.chooseImage')}
                    </button>
                  </div>
                  <p className="field-hint">
                    {settings.aiFeatures.receipt ? t('receipt.aiOnHint') : t('receipt.aiOffHint')} {t('receipt.attachHint')}
                  </p>
                </>
              )}
              {receiptError && (
                <p className="form-error" role="alert">
                  <Icon name="warning" size={16} /> {receiptError}
                </p>
              )}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleReceiptFile(file);
                  event.target.value = '';
                }}
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleReceiptFile(file);
                  event.target.value = '';
                }}
              />
            </div>

            <div className="tags-block">
              <div className="tags-list">
                {allTags.map((tag) => {
                  const active = selectedTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      className={`tag-chip ${active ? 'active' : ''}`}
                      style={active ? { background: tag.color, borderColor: tag.color } : { borderColor: `${tag.color}66`, color: tag.color }}
                      onClick={() => setSelectedTags((prev) => (active ? prev.filter((id) => id !== tag.id) : [...prev, tag.id]))}
                    >
                      <Icon name="tag" size={12} /> {tag.name}
                    </button>
                  );
                })}
                {newTagMode ? (
                  <span className="new-tag">
                    <input
                      autoFocus
                      value={newTagName}
                      onChange={(event) => setNewTagName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') addNewTag();
                        if (event.key === 'Escape') setNewTagMode(false);
                      }}
                      placeholder={t('entrySheet.newTagPlaceholder')}
                      aria-label={t('entrySheet.newTagAria')}
                      maxLength={24}
                    />
                    <button type="button" className="mini-btn" onClick={addNewTag} aria-label={t('entrySheet.addTagAria')}>
                      <Icon name="check" size={14} />
                    </button>
                  </span>
                ) : (
                  <button type="button" className="tag-chip add" onClick={() => setNewTagMode(true)}>
                    <Icon name="plus" size={12} /> {t('entrySheet.addTag')}
                  </button>
                )}
              </div>
            </div>

            {!entry && (
              <div className="repeat-block">
                <div className="section-mini-title">
                  <Icon name="repeat" size={15} /> {t('entrySheet.repeat')}
                </div>
                <div className="chip-row">
                  {REPEAT_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={`field-chip ${repeat === option.value ? 'accent' : ''}`}
                      onClick={() => setRepeat(option.value)}
                    >
                      {t(option.labelKey)}
                    </button>
                  ))}
                </div>
                {repeat !== 'none' && (
                  <div className="repeat-config">
                    <label className="inline-number">
                      {t('entrySheet.every')}
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={repeatInterval}
                        onChange={(event) => setRepeatInterval(Math.max(1, Math.min(999, Number(event.target.value) || 1)))}
                        aria-label={t('entrySheet.intervalAria')}
                      />
                      {intervalUnit}
                    </label>
                    <label className="inline-number">
                      {t('entrySheet.until')}
                      <input type="date" value={repeatEnd} onChange={(event) => setRepeatEnd(event.target.value)} aria-label={t('entrySheet.repeatEndAria')} />
                      {repeatEnd && (
                        <button type="button" className="icon-btn small" onClick={() => setRepeatEnd('')} aria-label={t('entrySheet.clearEndAria')}>
                          <Icon name="close" size={14} />
                        </button>
                      )}
                    </label>
                  </div>
                )}
              </div>
            )}

            {entry?.recurringId && (
              <p className="hint-line">
                <Icon name="repeat" size={14} /> {t('entrySheet.recurringHint')}
              </p>
            )}

            <button type="button" className="disclosure" onClick={() => setShowMore((value) => !value)} aria-expanded={showMore}>
              <span>
                <Icon name="filter" size={15} /> {t('entrySheet.moreDetails')}
              </span>
              <Icon name={showMore ? 'down' : 'right'} size={16} />
            </button>
            {showMore && (
              <div className="more-fields">
                <label className="labeled-input">
                  <span>{t('entrySheet.location')}</span>
                  <input className="text-input" value={location} onChange={(event) => setLocation(event.target.value)} placeholder={t('entrySheet.locationPlaceholder')} />
                </label>
                {entry && (
                  <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}>
                    <Icon name="trash" size={18} /> {t('entrySheet.deleteEntry')}
                  </button>
                )}
              </div>
            )}

            {error && (
              <p className="form-error" role="alert">
                <Icon name="warning" size={16} /> {error}
              </p>
            )}
          </div>

          <div className="keypad" role="group" aria-label={t('entrySheet.keypadAria')}>
            {KEYPAD_KEYS.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`key ${item.className ?? ''}`}
                style={item.span ? { gridColumn: `span ${item.span}` } : undefined}
                onClick={() => handleKey(item.key)}
              >
                {item.label ?? item.key}
              </button>
            ))}
            <button type="button" className="key key-save" onClick={handleSave}>
              <Icon name="check" size={22} />
              <span>{t('common.save')}</span>
            </button>
          </div>
        </div>
      </Sheet>

      <OptionSheet
        open={picker === 'account'}
        title={type === 'transfer' ? t('entrySheet.originAccount') : t('entrySheet.chooseAccount')}
        onClose={() => setPicker(null)}
        options={accountOptions}
        value={accountId}
        onSelect={handleAccountSelect}
      />
      <OptionSheet
        open={picker === 'toAccount'}
        title={t('entrySheet.destinationAccount')}
        onClose={() => setPicker(null)}
        options={toAccountOptions}
        value={toAccountId}
        onSelect={setToAccountId}
      />
      <OptionSheet
        open={picker === 'category'}
        title={t('entrySheet.chooseCategory')}
        onClose={() => setPicker(null)}
        options={categoryOptions}
        value={categoryId}
        onSelect={setCategoryId}
      />
      <ConfirmDialog
        open={confirmDelete}
        title={t('entrySheet.deleteTitle')}
        message={t('entrySheet.deleteMessage')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
