import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { Account, Entry, EntryStatus, EntryType, FeeMode, Receipt, ReceiptItem, RepeatFrequency, Recurring } from '../types';
import { useStore } from '../store';
import { COLORS } from '../data/defaults';
import {
  displayCaretForRaw,
  evaluateExpression,
  formatAmountExpression,
  formatExpressionNumber,
  normalizeAmountExpression,
  parseAmountInput,
  pressKeyAt,
  rawCaretFromDisplay,
  type AmountInputFormat,
} from '../lib/math';
import { addDays, addMonthsClamped, formatDateShort, todayISO } from '../lib/date';
import { CURRENCIES, currencyInfo, currencyName, formatMoney, formatMoneyValue, formatNumber, numberSeparators, roundAmount } from '../lib/currencies';
import { nextOccurrenceAfter, occurrenceEndFromCount } from '../lib/recurring';
import { entryStatus } from '../lib/entryStatus';
import { accountBalances, uid } from '../lib/stats';
import { ledgerState } from '../lib/investments';
import { previewRecurringPause, type PausePreview } from '../lib/entryActions';
import { PauseRecurringDialog } from './PauseRecurringDialog';
import { convertCurrency, feeModeOf, feeOf, netOperationAmount, rateOrOne, transferAmounts } from '../lib/exchange';
import { buildInstallmentEntries, MAX_INSTALLMENTS, splitInstallmentAmounts } from '../lib/installments';
import { resolveDatedRates } from '../lib/rates';
import { aiConsentMessage, aiConfigProblem, callAi, aiErrorText } from '../lib/ai';
import { buildReceiptMessages, parseReceiptDraft } from '../lib/receipt';
import { guessCategoryId } from '../lib/categorize';
import { compressReceiptImage } from '../lib/receiptImage';
import { useT, type MessageKey } from '../lib/i18n';
import { DateInput } from './DateInput';
import { Icon } from './Icons';
import { AlertDialog, ChoiceDialog, ConfirmDialog, ConsentDialog, OptionSheet, Sheet } from './Sheet';
import { MoneyInput } from './MoneyInput';

interface AttachedReceipt {
  id: string | null;
  merchant: string;
  notes: string;
  items: ReceiptItem[];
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

interface EditSnapshot {
  type: EntryType;
  opAmount: number;
  opCurrency: string;
  fee: number;
  feeMode: FeeMode;
  accountId: string;
  toAccountId: string;
  toCurrency: string;
  date: string;
}

interface DatedRatesState {
  rates: Record<string, number>;
  quoteDate: string;
  stale: boolean;
  loading: boolean;
}

function parseFeeInput(text: string): number | null {
  const clean = text.trim();
  if (!clean) return 0;
  const value = parseAmountInput(clean);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function formatRateNumber(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '—';
  const decimals = rate >= 100 ? 2 : rate >= 1 ? 4 : 8;
  return formatNumber(rate, decimals);
}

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
  const { settings, accounts, categories, tags: allTags, budgets, receipts, recurring } = state;
  const linkedRecurring = entry?.recurringId ? recurring.find((rec) => rec.id === entry.recurringId) : undefined;
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const amountInputRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const amountSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const pendingAmountCaretRef = useRef<number | null>(null);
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
  const [repeatCount, setRepeatCount] = useState('');
  const [repeatActive, setRepeatActive] = useState(true);
  const [picker, setPicker] = useState<'account' | 'toAccount' | 'category' | null>(null);
  const [newTagMode, setNewTagMode] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteScopeOpen, setDeleteScopeOpen] = useState(false);
  const [pausePreview, setPausePreview] = useState<PausePreview | null>(null);
  const [error, setError] = useState('');
  const [savedTick, setSavedTick] = useState(false);
  const [receipt, setReceipt] = useState<AttachedReceipt | null>(null);
  const [removedReceiptId, setRemovedReceiptId] = useState<string | null>(null);
  const [receiptProcessing, setReceiptProcessing] = useState(false);
  const [receiptError, setReceiptError] = useState('');
  const [receiptAiNotice, setReceiptAiNotice] = useState<string | null>(null);
  const [opCurrency, setOpCurrency] = useState('');
  const [toCurrency, setToCurrency] = useState('');
  const [opCurrencyTouched, setOpCurrencyTouched] = useState(false);
  const [toCurrencyTouched, setToCurrencyTouched] = useState(false);
  const [feeText, setFeeText] = useState('');
  const [feeMode, setFeeMode] = useState<FeeMode>('add');
  const [keypadHidden, setKeypadHidden] = useState(false);
  const [installmentCount, setInstallmentCount] = useState(1);
  const [receiptConsentTarget, setReceiptConsentTarget] = useState<'camera' | 'gallery' | null>(null);
  const [datedRates, setDatedRates] = useState<DatedRatesState>(() => ({
    rates: settings.rates,
    quoteDate: todayISO(),
    stale: false,
    loading: false,
  }));
  const editSnapshotRef = useRef<EditSnapshot | null>(null);

  const activeAccounts = useMemo(() => accounts.filter((account) => !account.archived), [accounts]);
  const balances = useMemo(() => accountBalances(open ? accounts : [], ledgerState(state).entries), [open, accounts, state]);
  const filteredCategories = useMemo(() => categories.filter((category) => category.type === (type === 'income' ? 'income' : 'expense')), [categories, type]);

  const today = todayISO();
  const yesterday = addDays(today, -1);
  const tomorrow = addDays(today, 1);

  useEffect(() => {
    if (!open) return;
    setError('');
    setReceiptError('');
    setReceiptAiNotice(null);
    setReceiptProcessing(false);
    setRemovedReceiptId(null);
    setKeypadHidden(false);
    setInstallmentCount(1);
    setReceiptConsentTarget(null);
    amountSelectionRef.current = null;
    pendingAmountCaretRef.current = null;
    setShowMore(false);
    setNewTagMode(false);
    setNewTagName('');
    setDeleteScopeOpen(false);
    setConfirmDelete(false);
    setPausePreview(null);
    setRepeat('none');
    setRepeatInterval(1);
    setRepeatEnd('');
    setRepeatCount('');
    setRepeatActive(true);
    if (entry) {
      const entryOpCurrency = entry.opCurrency || entry.currency;
      const storedOpAmount =
        typeof entry.opAmount === 'number' && Number.isFinite(entry.opAmount) && entry.opAmount > 0 ? entry.opAmount : entry.amount;
      const entryToAccount = entry.toAccountId ? accounts.find((account) => account.id === entry.toAccountId) : undefined;
      const entryToCurrency = entry.toCurrency || entryToAccount?.currency || entryOpCurrency;
      // Only transfers have a fee. Older expenses and income show the total, with their fee already in it.
      const entryFee = entry.type === 'transfer' ? feeOf(entry) : 0;
      const entryOpAmount =
        entry.type === 'transfer' || feeOf(entry) === 0
          ? storedOpAmount
          : roundAmount(netOperationAmount(entry.type, storedOpAmount, feeOf(entry), feeModeOf(entry)), entryOpCurrency);
      setType(entry.type);
      setExpression(formatExpressionNumber(entryOpAmount));
      setAccountId(entry.accountId);
      setToAccountId(entry.toAccountId ?? '');
      setOpCurrency(entryOpCurrency);
      setToCurrency(entryToCurrency);
      setOpCurrencyTouched(true);
      setToCurrencyTouched(true);
      setFeeText(entryFee > 0 ? formatExpressionNumber(entryFee) : '');
      const entryFeeMode = entry.type === 'transfer' ? feeModeOf(entry) : 'add';
      setFeeMode(entryFeeMode);
      editSnapshotRef.current = {
        type: entry.type,
        opAmount: entryOpAmount,
        opCurrency: entryOpCurrency,
        fee: entryFee,
        feeMode: entryFeeMode,
        accountId: entry.accountId,
        toAccountId: entry.toAccountId ?? '',
        toCurrency: entryToCurrency,
        date: entry.date,
      };
      setCategoryId(entry.categoryId ?? '');
      setDate(entry.date);
      setDescription(entry.description);
      setSelectedTags([...entry.tags]);
      setLocation(entry.location ?? '');
      setStatus(entryStatus(entry));
      setShowMore(Boolean(entry.location));
      if (linkedRecurring) {
        setRepeat(linkedRecurring.frequency);
        setRepeatInterval(linkedRecurring.interval);
        setRepeatEnd(linkedRecurring.endDate ?? '');
        setRepeatCount(linkedRecurring.occurrenceCount ? String(linkedRecurring.occurrenceCount) : '');
        setRepeatActive(linkedRecurring.active);
      }
      const linkedReceipt = entry.receiptId ? receiptsRef.current.find((item) => item.id === entry.receiptId) : undefined;
      setReceipt(
        linkedReceipt
          ? {
              id: linkedReceipt.id,
              merchant: linkedReceipt.merchant,
              notes: linkedReceipt.notes ?? '',
              items: linkedReceipt.items,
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
    const altAccount = activeAccounts.find((account) => account.id !== defaultAccountId) ?? accounts.find((account) => account.id !== defaultAccountId);
    const defaultCategory = categories.find((category) => category.type === (nextType === 'income' ? 'income' : 'expense'));
    editSnapshotRef.current = null;
    setType(nextType);
    setExpression('');
    setAccountId(defaultAccountId);
    setToAccountId(altAccount?.id ?? '');
    setOpCurrency(defaultAccount?.currency ?? settings.mainCurrency);
    setToCurrency(altAccount?.currency ?? settings.mainCurrency);
    setOpCurrencyTouched(false);
    setToCurrencyTouched(false);
    setFeeText('');
    setFeeMode('add');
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
  }, [open, entry, initialType, initialDate, startRecurring, activeAccounts, accounts, categories, settings.mainCurrency, linkedRecurring]);

  const fromAccount = accounts.find((account) => account.id === accountId);
  const toAccount = accounts.find((account) => account.id === toAccountId);
  const entryCurrency = fromAccount?.currency ?? settings.mainCurrency;
  const mainCurrency = settings.mainCurrency;
  const category = categories.find((item) => item.id === categoryId);
  const amountValue = evaluateExpression(expression);
  const resolvedOpCurrency = opCurrency || entryCurrency;
  const resolvedToCurrency = toCurrency || toAccount?.currency || entryCurrency;
  const feeCurrency = type === 'transfer' && feeMode === 'deduct' ? resolvedToCurrency : resolvedOpCurrency;
  const amountFormat = useMemo<AmountInputFormat>(() => {
    const separators = numberSeparators();
    return {
      maxDecimals: currencyInfo(resolvedOpCurrency).decimals,
      group: separators.group,
      decimal: separators.decimal,
    };
  }, [resolvedOpCurrency]);
  const formattedAmount = formatAmountExpression(expression, amountFormat);
  const feeValue = type === 'transfer' ? parseFeeInput(feeText) : 0;
  const needsDatedRates = useMemo(() => {
    const involved = [entryCurrency, resolvedOpCurrency];
    if (type === 'transfer') {
      involved.push(resolvedToCurrency);
      if (toAccount) involved.push(toAccount.currency);
    }
    if (receipt) involved.push(receipt.currency);
    return involved.some((code) => code !== mainCurrency);
  }, [entryCurrency, resolvedOpCurrency, type, resolvedToCurrency, toAccount, mainCurrency, receipt]);
  const rateCodesKey = useMemo(() => {
    const codes = new Set<string>([mainCurrency, entryCurrency, resolvedOpCurrency]);
    if (type === 'transfer') {
      codes.add(resolvedToCurrency);
      if (toAccount) codes.add(toAccount.currency);
    }
    if (receipt) codes.add(receipt.currency);
    return Array.from(codes)
      .filter((code) => CURRENCIES.some((item) => item.code === code))
      .sort()
      .join(',');
  }, [mainCurrency, entryCurrency, resolvedOpCurrency, type, resolvedToCurrency, toAccount, receipt]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    if (date >= today || !needsDatedRates) {
      setDatedRates({ rates: settings.rates, quoteDate: date <= today ? date : today, stale: false, loading: false });
      return;
    }
    const codes = rateCodesKey ? rateCodesKey.split(',') : [];
    setDatedRates({ rates: settings.rates, quoteDate: date, stale: false, loading: true });
    resolveDatedRates(date, mainCurrency, settings.rates, codes, { today })
      .then((result) => {
        if (cancelled) return;
        setDatedRates({ rates: result.rates, quoteDate: result.quoteDate, stale: result.stale, loading: false });
      })
      .catch(() => {
        if (cancelled) return;
        setDatedRates({ rates: settings.rates, quoteDate: date, stale: true, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [open, date, today, mainCurrency, settings.rates, needsDatedRates, rateCodesKey]);

  const activeRates = datedRates.rates;
  const rateDateISO = datedRates.quoteDate || today;
  const rateDateText = formatDateShort(rateDateISO);
  const relativeDate = date === today || date === yesterday || date === tomorrow;
  const accountAmount = amountValue !== null ? convertCurrency(amountValue, resolvedOpCurrency, entryCurrency, activeRates) : null;
  const mainAmount = accountAmount !== null ? accountAmount * rateOrOne(activeRates, entryCurrency) : null;
  const transferPreview =
    type === 'transfer' && fromAccount && toAccount && amountValue !== null && feeValue !== null
      ? transferAmounts({
          opAmount: amountValue,
          opCurrency: resolvedOpCurrency,
          fee: feeValue,
          feeCurrency,
          feeMode,
          fromCurrency: entryCurrency,
          toCurrency: resolvedToCurrency,
          toAccountCurrency: toAccount.currency,
          rates: activeRates,
        })
      : null;
  const showInstallments = !entry && type === 'expense' && fromAccount?.type === 'credit';
  const installmentTotal = showInstallments ? accountAmount : null;
  const installmentPreview =
    installmentTotal !== null && installmentCount > 1 ? splitInstallmentAmounts(installmentTotal, installmentCount, entryCurrency)[0] : null;
  const availableCurrencies = useMemo(() => {
    const codes = new Set<string>([mainCurrency, ...settings.enabledCurrencies, entryCurrency, resolvedOpCurrency, resolvedToCurrency]);
    if (toAccount) codes.add(toAccount.currency);
    if (receipt) codes.add(receipt.currency);
    return CURRENCIES.filter((item) => codes.has(item.code));
  }, [mainCurrency, settings.enabledCurrencies, entryCurrency, resolvedOpCurrency, resolvedToCurrency, toAccount, receipt]);
  const rateInfoCodes = useMemo(() => {
    const codes = new Set<string>([resolvedOpCurrency, entryCurrency]);
    if (type === 'transfer') {
      codes.add(resolvedToCurrency);
      if (toAccount) codes.add(toAccount.currency);
    }
    return Array.from(codes).filter((code) => code !== mainCurrency && CURRENCIES.some((item) => item.code === code));
  }, [resolvedOpCurrency, entryCurrency, type, resolvedToCurrency, toAccount, mainCurrency]);
  const showRateInfo = needsDatedRates;
  const rateStatus =
    showRateInfo && date < today
      ? datedRates.loading
        ? { kind: 'loading', text: t('entrySheet.ratesLoading', { date: formatDateShort(date) }) }
        : datedRates.stale
          ? {
              kind: 'warning',
              text: t('entrySheet.ratesFallback', { date: formatDateShort(date), quoteDate: formatDateShort(datedRates.quoteDate) }),
            }
          : { kind: 'ok', text: t('entrySheet.rateFromDate', { date: formatDateShort(datedRates.quoteDate) }) }
      : showRateInfo
        ? { kind: 'ok', text: '' }
        : null;

  const handleFeeModeChange = (next: FeeMode) => {
    setFeeMode(next);
    if (type === 'transfer' && feeText.trim()) {
      const nextCurrency = next === 'deduct' ? resolvedToCurrency : resolvedOpCurrency;
      const separators = numberSeparators();
      setFeeText(
        normalizeAmountExpression(feeText, {
          maxDecimals: currencyInfo(nextCurrency).decimals,
          group: separators.group,
          decimal: separators.decimal,
        }),
      );
    }
  };

  const handleTypeChange = (next: EntryType) => {
    setType(next);
    setError('');
    if (next === 'transfer') {
      setCategoryId('');
      let nextToId = toAccountId;
      if (!toAccountId || toAccountId === accountId) {
        nextToId = activeAccounts.find((account) => account.id !== accountId)?.id ?? '';
        setToAccountId(nextToId);
      }
      if (!toCurrencyTouched) {
        const dest = accounts.find((account) => account.id === nextToId);
        setToCurrency(dest?.currency ?? resolvedOpCurrency);
      }
    } else if (!category || category.type !== (next === 'income' ? 'income' : 'expense')) {
      setCategoryId(categories.find((item) => item.type === (next === 'income' ? 'income' : 'expense'))?.id ?? '');
    }
  };

  const handleAccountSelect = (id: string) => {
    setAccountId(id);
    if (toAccountId === id) {
      const nextToId = activeAccounts.find((account) => account.id !== id)?.id ?? '';
      setToAccountId(nextToId);
      if (!toCurrencyTouched) {
        const dest = accounts.find((account) => account.id === nextToId);
        setToCurrency(dest?.currency ?? resolvedOpCurrency);
      }
    }
    if (!opCurrencyTouched) {
      const nextAccount = accounts.find((item) => item.id === id);
      if (nextAccount) setOpCurrency(nextAccount.currency);
    }
  };

  const handleToAccountSelect = (id: string) => {
    setToAccountId(id);
    if (!toCurrencyTouched) {
      const dest = accounts.find((account) => account.id === id);
      if (dest) setToCurrency(dest.currency);
    }
  };

  const handleKey = (key: string) => {
    setError('');
    const input = amountInputRef.current;
    const active = input && document.activeElement === input;
    const selection = active
      ? {
          start: rawCaretFromDisplay(expression, input.selectionStart ?? input.value.length, amountFormat),
          end: rawCaretFromDisplay(expression, input.selectionEnd ?? input.value.length, amountFormat),
        }
      : amountSelectionRef.current;
    const result = pressKeyAt(expression, key, selection, amountFormat.maxDecimals);
    amountSelectionRef.current = { start: result.caret, end: result.caret };
    if (result.value !== expression) {
      pendingAmountCaretRef.current = result.caret;
      setExpression(result.value);
    } else if (active) {
      pendingAmountCaretRef.current = null;
      const displayCaret = displayCaretForRaw(expression, result.caret, amountFormat);
      try {
        input.setSelectionRange(displayCaret, displayCaret);
      } catch {
        return;
      }
    }
  };

  useEffect(() => {
    const pending = pendingAmountCaretRef.current;
    if (pending === null) return;
    pendingAmountCaretRef.current = null;
    const input = amountInputRef.current;
    if (!input) return;
    const caret = Math.max(0, Math.min(input.value.length, displayCaretForRaw(expression, pending, amountFormat)));
    if (document.activeElement === input) {
      try {
        input.setSelectionRange(caret, caret);
      } catch {
        return;
      }
    }
    amountSelectionRef.current = { start: pending, end: pending };
  }, [expression, amountFormat]);

  const rememberAmountSelection = (input: HTMLInputElement) => {
    amountSelectionRef.current = {
      start: rawCaretFromDisplay(expression, input.selectionStart ?? input.value.length, amountFormat),
      end: rawCaretFromDisplay(expression, input.selectionEnd ?? input.value.length, amountFormat),
    };
  };

  const handleAmountChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const raw = input.value;
    const displayCaret = input.selectionStart ?? raw.length;
    const previousDisplay = formattedAmount;
    const normalized = normalizeAmountExpression(raw, amountFormat, previousDisplay);
    const rawCaret = normalizeAmountExpression(raw.slice(0, displayCaret), amountFormat, previousDisplay).length;
    setError('');
    setExpression(normalized);
    amountSelectionRef.current = { start: rawCaret, end: rawCaret };
    const nextDisplay = formatAmountExpression(normalized, amountFormat);
    input.value = nextDisplay;
    const caret = displayCaretForRaw(normalized, rawCaret, amountFormat);
    if (normalized === expression) {
      pendingAmountCaretRef.current = null;
      try {
        input.setSelectionRange(caret, caret);
      } catch {
        return;
      }
    } else {
      pendingAmountCaretRef.current = rawCaret;
    }
  };

  const openDatePicker = () => {
    const input = dateInputRef.current;
    if (!input) return;
    try {
      if (typeof input.showPicker === 'function') input.showPicker();
      else input.focus();
    } catch {
      input.focus();
    }
  };

  const openReceiptPicker = (target: 'camera' | 'gallery') => {
    if (target === 'camera') cameraInputRef.current?.click();
    else galleryInputRef.current?.click();
  };

  const requestReceiptImage = (target: 'camera' | 'gallery') => {
    const problem = aiConfigProblem(settings);
    if (problem) {
      setReceiptAiNotice(problem);
      return;
    }
    if (!settings.aiReceiptConsent) {
      setReceiptConsentTarget(target);
      return;
    }
    openReceiptPicker(target);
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
    const problem = aiConfigProblem(settings);
    if (problem) {
      setReceiptAiNotice(problem);
      return;
    }
    if (!file.type.startsWith('image/')) {
      setReceiptError(t('receipt.invalidFile'));
      return;
    }
    setReceiptProcessing(true);
    try {
      const image = await compressReceiptImage(file);
      try {
        const response = await callAi(settings, buildReceiptMessages(image, resolvedOpCurrency));
        const draft = parseReceiptDraft(response, resolvedOpCurrency);
        if (!draft) {
          setReceiptError(t('receipt.aiParseError'));
          return;
        }
        const draftCurrency = CURRENCIES.some((item) => item.code === draft.currency) ? draft.currency : resolvedOpCurrency;
        const draftTotal = draft.total !== null && draft.total > 0 ? draft.total : null;
        setReceipt({
          id: null,
          merchant: draft.merchant,
          notes: draft.notes ?? '',
          items: draft.items,
          currency: draftCurrency,
          total: draftTotal,
          source: 'ai',
          createdAt: null,
        });
        if (draft.merchant.trim()) setDescription(draft.merchant.trim());
        if (draft.date) setDate(draft.date);
        if (draft.location) {
          setLocation(draft.location);
          setShowMore(true);
        }
        if (draft.installments && draft.installments > 1) {
          setInstallmentCount(Math.max(1, Math.min(MAX_INSTALLMENTS, Math.floor(draft.installments))));
        }
        if (type !== 'transfer') {
          const guessText = [draft.merchant, draft.notes ?? '', ...draft.items.map((item) => item.description)].join(' ');
          const guessed = guessCategoryId(guessText, type === 'income' ? 'income' : 'expense', categories);
          if (guessed) setCategoryId(guessed);
        }
        if (draftTotal !== null) {
          setOpCurrency(draftCurrency);
          setOpCurrencyTouched(true);
          setExpression(formatExpressionNumber(draftTotal));
        }
      } catch (error) {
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

  const handleSave = async (pauseConfirmed = false) => {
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
    const repeatStep = Math.max(1, Math.floor(repeatInterval) || 1);
    const parsedRepeatCount = repeat !== 'none' && repeatCount.trim() !== '' ? Math.floor(Number(repeatCount)) : null;
    const validRepeatCount =
      parsedRepeatCount !== null && Number.isFinite(parsedRepeatCount) && parsedRepeatCount >= 1
        ? Math.min(999, parsedRepeatCount)
        : null;
    const seriesStartDate = linkedRecurring?.startDate ?? date;
    const countEndDate =
      repeat !== 'none' && validRepeatCount !== null
        ? occurrenceEndFromCount({ startDate: seriesStartDate, frequency: repeat, interval: repeatStep }, validRepeatCount)
        : null;
    let effectiveRepeatEnd: string | null = repeat !== 'none' ? repeatEnd || null : null;
    if (countEndDate && (!effectiveRepeatEnd || countEndDate < effectiveRepeatEnd)) effectiveRepeatEnd = countEndDate;
    const fee = type === 'transfer' ? parseFeeInput(feeText) : 0;
    if (fee === null) {
      setError(t('entrySheet.errorFee'));
      return;
    }
    const effectiveFeeMode: FeeMode = type === 'transfer' ? feeMode : 'add';
    const snapshot = editSnapshotRef.current;
    const untouched = Boolean(
      entry &&
        snapshot &&
        snapshot.type === type &&
        snapshot.accountId === fromAccount.id &&
        snapshot.toAccountId === toAccountId &&
        snapshot.date === date &&
        snapshot.opCurrency === resolvedOpCurrency &&
        snapshot.toCurrency === resolvedToCurrency &&
        snapshot.opAmount === value &&
        snapshot.fee === fee &&
        snapshot.feeMode === effectiveFeeMode,
    );
    if (!untouched && datedRates.loading && date < today && needsDatedRates) {
      setError(t('entrySheet.ratesLoading', { date: formatDateShort(date) }));
      return;
    }
    const now = Date.now();
    const currency = fromAccount.currency;
    const cleanDescription = description.trim();
    const finalDescription =
      cleanDescription ||
      (type === 'transfer' ? `${fromAccount.name} → ${toAccount?.name ?? ''}` : category?.name ?? (type === 'income' ? t('type.income') : t('type.expense')));
    const baseTags = selectedTags.filter((id) => allTags.some((tag) => tag.id === id));
    const nextStatus: EntryStatus = date > today ? 'pending' : status;
    const effectiveInstallments =
      !entry && type === 'expense' && fromAccount.type === 'credit' && repeat === 'none'
        ? Math.max(1, Math.min(MAX_INSTALLMENTS, Math.floor(installmentCount) || 1))
        : 1;

    const nextEntry: Entry = {
      id: entry?.id ?? uid('entry'),
      type,
      amount: 0,
      currency,
      accountId: fromAccount.id,
      categoryId: type === 'transfer' ? undefined : categoryId || undefined,
      date,
      description: finalDescription,
      tags: baseTags,
      rate: 1,
      status: nextStatus,
      createdAt: entry?.createdAt ?? now,
      updatedAt: now,
    };
    if (location.trim()) nextEntry.location = location.trim();
    if (entry?.recurringId) nextEntry.recurringId = entry.recurringId;
    if (entry?.recurringId) nextEntry.recurrenceDate = entry.recurrenceDate ?? entry.date;
    if (entry?.invoiceKey) nextEntry.invoiceKey = entry.invoiceKey;
    if (entry?.importRef) nextEntry.importRef = entry.importRef;
    if (entry?.importId) nextEntry.importId = entry.importId;
    if (entry?.installmentGroupId && entry.installmentNumber && entry.installmentCount) {
      nextEntry.installmentGroupId = entry.installmentGroupId;
      nextEntry.installmentNumber = entry.installmentNumber;
      nextEntry.installmentCount = entry.installmentCount;
    }

    if (untouched && entry) {
      nextEntry.amount = entry.amount;
      nextEntry.currency = entry.currency;
      nextEntry.rate = entry.rate;
      if (entry.opCurrency) nextEntry.opCurrency = entry.opCurrency;
      if (entry.opAmount !== undefined) nextEntry.opAmount = entry.opAmount;
      if (entry.fee !== undefined) nextEntry.fee = entry.fee;
      if (entry.feeMode) nextEntry.feeMode = entry.feeMode;
      if (entry.toCurrency) nextEntry.toCurrency = entry.toCurrency;
      if (entry.toOpAmount !== undefined) nextEntry.toOpAmount = entry.toOpAmount;
      if (entry.rateDate) nextEntry.rateDate = entry.rateDate;
      if (entry.rateSource) nextEntry.rateSource = entry.rateSource;
      if (type === 'transfer' && entry.toAccountId) {
        nextEntry.toAccountId = entry.toAccountId;
        if (entry.toAmount !== undefined) nextEntry.toAmount = entry.toAmount;
      }
    } else {
      nextEntry.amount = convertCurrency(value, resolvedOpCurrency, currency, activeRates);
      nextEntry.rate = rateOrOne(activeRates, currency);
      nextEntry.opCurrency = resolvedOpCurrency;
      nextEntry.opAmount = value;
      nextEntry.rateDate = datedRates.quoteDate || date;
      nextEntry.rateSource =
        date < today && needsDatedRates
          ? datedRates.stale
            ? settings.ratesSource || 'Saved rates'
            : 'Yahoo Finance'
          : settings.ratesSource || 'Yahoo Finance';
      if (type === 'transfer' && toAccount) {
        const amounts = transferAmounts({
          opAmount: value,
          opCurrency: resolvedOpCurrency,
          fee,
          feeCurrency: effectiveFeeMode === 'deduct' ? resolvedToCurrency : resolvedOpCurrency,
          feeMode: effectiveFeeMode,
          fromCurrency: currency,
          toCurrency: resolvedToCurrency,
          toAccountCurrency: toAccount.currency,
          rates: activeRates,
        });
        nextEntry.toAccountId = toAccount.id;
        nextEntry.toAmount = amounts.credit;
        nextEntry.toCurrency = resolvedToCurrency;
        nextEntry.toOpAmount = amounts.toOpAmount;
        nextEntry.amount = amounts.debit;
      }
      if (fee > 0) nextEntry.fee = fee;
      if (fee > 0 || effectiveFeeMode === 'deduct') nextEntry.feeMode = effectiveFeeMode;
    }

    let receiptToSave: Receipt | null = null;
    if (receipt && effectiveInstallments === 1) {
      const receiptId = receipt.id ?? uid('receipt');
      const totalInReceiptCurrency =
        receipt.currency === resolvedOpCurrency ? value : convertCurrency(value, resolvedOpCurrency, receipt.currency, activeRates);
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
      };
      nextEntry.receiptId = receiptId;
    }

    const entriesToSave: Entry[] =
      effectiveInstallments > 1
        ? buildInstallmentEntries({
            template: nextEntry,
            total: nextEntry.amount,
            description: finalDescription,
            firstDate: date,
            count: effectiveInstallments,
            today,
            now,
            opTotal: nextEntry.opAmount,
            opCurrency: nextEntry.opCurrency,
          })
        : [nextEntry];

    const saveReceiptChanges = () => {
      if (receiptToSave) store.saveReceipt(receiptToSave);
      if (removedReceiptId && removedReceiptId !== receiptToSave?.id) store.deleteReceipt(removedReceiptId);
    };

    if (linkedRecurring?.active && !repeatActive && repeat !== 'none' && !pauseConfirmed) {
      const others = state.entries.filter((item) => item.id !== nextEntry.id);
      const preview = previewRecurringPause([...others, nextEntry], linkedRecurring.id, today);
      if (preview) {
        setPausePreview(preview);
        return;
      }
    }

    let recurringCreated = false;
    if (!entry && repeat !== 'none') {
      const recId = uid('rec');
      const interval = repeatStep;
      const nextDate = date > today ? date : nextOccurrenceAfter({ startDate: date, frequency: repeat, interval }, date);
      const rec: Recurring = {
        id: recId,
        type,
        amount: nextEntry.amount,
        currency,
        accountId: fromAccount.id,
        categoryId: type === 'transfer' ? undefined : categoryId || undefined,
        description: finalDescription,
        tags: baseTags,
        frequency: repeat,
        interval,
        startDate: date,
        endDate: effectiveRepeatEnd,
        nextDate,
        active: true,
        createdAt: now,
      };
      if (validRepeatCount !== null) rec.occurrenceCount = validRepeatCount;
      if (nextEntry.opCurrency) rec.opCurrency = nextEntry.opCurrency;
      if (nextEntry.opAmount !== undefined) rec.opAmount = nextEntry.opAmount;
      if (nextEntry.fee !== undefined) rec.fee = nextEntry.fee;
      if (nextEntry.feeMode) rec.feeMode = nextEntry.feeMode;
      if (nextEntry.toCurrency) rec.toCurrency = nextEntry.toCurrency;
      if (nextEntry.toOpAmount !== undefined) rec.toOpAmount = nextEntry.toOpAmount;
      if (type === 'transfer' && toAccount) rec.toAccountId = toAccount.id;
      nextEntry.recurringId = recId;
      if (!(await store.createRecurringSeries(rec, nextEntry))) return;
      saveReceiptChanges();
      recurringCreated = true;
    } else {
      if (!(await store.saveEntries(entriesToSave))) return;
      saveReceiptChanges();
      if (entry?.recurringId && linkedRecurring && repeat !== 'none') {
        const recurrenceChanged =
          repeat !== linkedRecurring.frequency ||
          repeatStep !== linkedRecurring.interval ||
          (effectiveRepeatEnd ?? null) !== (linkedRecurring.endDate ?? null) ||
          (validRepeatCount ?? undefined) !== linkedRecurring.occurrenceCount ||
          repeatActive !== linkedRecurring.active;
        if (recurrenceChanged) {
          const updatedRec: Recurring = {
            ...linkedRecurring,
            frequency: repeat,
            interval: repeatStep,
            endDate: effectiveRepeatEnd,
            active: repeatActive,
          };
          if (validRepeatCount !== null) updatedRec.occurrenceCount = validRepeatCount;
          else delete updatedRec.occurrenceCount;
          store.updateRecurringSeries(updatedRec, entry.id);
        }
      }
    }

    setSavedTick(true);
    window.setTimeout(() => setSavedTick(false), 350);
    notify?.(
      entry
        ? t('entrySheet.savedUpdated')
        : recurringCreated
          ? t('entrySheet.savedRecurring')
          : effectiveInstallments > 1
            ? t('entrySheet.savedInstallments', { count: effectiveInstallments })
            : type === 'income'
              ? t('entrySheet.savedIncome')
              : type === 'transfer'
                ? t('entrySheet.savedTransfer')
                : t('entrySheet.savedExpense'),
    );
    onClose();
  };

  const deleteFollowingEntries = useMemo(() => {
    if (!entry) return [] as Entry[];
    if (entry.installmentGroupId && entry.installmentNumber) {
      return state.entries
        .filter(
          (item) =>
            item.installmentGroupId === entry.installmentGroupId &&
            (item.installmentNumber ?? 0) >= (entry.installmentNumber ?? 0),
        )
        .sort((a, b) => (a.date === b.date ? (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0) : a.date.localeCompare(b.date)));
    }
    if (entry.recurringId) {
      return state.entries
        .filter((item) => item.recurringId === entry.recurringId && item.date >= entry.date)
        .sort((a, b) => a.date.localeCompare(b.date));
    }
    return [entry];
  }, [entry, state.entries]);
  const allInstallmentEntries = useMemo(() => {
    if (!entry?.installmentGroupId) return [] as Entry[];
    return state.entries
      .filter((item) => item.installmentGroupId === entry.installmentGroupId)
      .sort((a, b) => (a.date === b.date ? (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0) : a.date.localeCompare(b.date)));
  }, [entry, state.entries]);
  const hasInstallmentScope = Boolean(entry?.installmentGroupId && entry.installmentNumber);
  const hasRecurringScope = Boolean(entry?.recurringId);
  const hasDeleteScope = hasInstallmentScope || hasRecurringScope;

  const requestDelete = () => {
    if (!entry) return;
    if (hasDeleteScope) setDeleteScopeOpen(true);
    else setConfirmDelete(true);
  };

  const handleDelete = async () => {
    if (!entry) return;
    setConfirmDelete(false);
    if (!(await store.deleteEntryScope(entry.id, 'single'))) return;
    notify?.(t('entrySheet.deleted'));
    onClose();
  };

  const handleDeleteScope = async (scope: string) => {
    if (!entry) return;
    const resolvedScope: 'single' | 'following' | 'all' =
      scope === 'all' && hasInstallmentScope ? 'all' : scope === 'following' ? 'following' : 'single';
    const count =
      resolvedScope === 'all'
        ? allInstallmentEntries.length
        : resolvedScope === 'following'
          ? deleteFollowingEntries.length
          : 1;
    setDeleteScopeOpen(false);
    setConfirmDelete(false);
    if (!(await store.deleteEntryScope(entry.id, resolvedScope))) return;
    notify?.(count > 1 ? t('entrySheet.deletedMany', { count }) : t('entrySheet.deleted'));
    onClose();
  };

  const intervalUnit = repeat !== 'none' ? t(INTERVAL_UNIT_KEYS[repeat][repeatInterval === 1 ? 0 : 1]) : '';

  const categoryOptions = filteredCategories.map((item) => ({ value: item.id, label: item.name, icon: item.icon, color: item.color }));
  const accountHint = (account: Account) =>
    t('entrySheet.accountHint', { code: currencyInfo(account.currency).code, amount: formatMoney(balances[account.id] ?? 0, account.currency) });
  const accountOptions = activeAccounts.map((account) => ({
    value: account.id,
    label: account.name,
    hint: accountHint(account),
    icon: account.icon,
    color: account.color,
  }));
  const toAccountOptions = activeAccounts
    .filter((account) => account.id !== accountId)
    .map((account) => ({ value: account.id, label: account.name, hint: accountHint(account), icon: account.icon, color: account.color }));

  const title = entry ? t('entrySheet.editTitle') : startRecurring ? t('entrySheet.newRecurringTitle') : t('entrySheet.newTitle');
  const exprClass = formattedAmount.length > 13 ? 'tiny' : formattedAmount.length > 9 ? 'small' : '';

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
            <span className="entry-currency">{resolvedOpCurrency}</span>
            <input
              ref={amountInputRef}
              type="text"
              inputMode="decimal"
              dir="ltr"
              className={`entry-value entry-input ${exprClass}`}
              value={formattedAmount}
              placeholder={formatMoneyValue(0, resolvedOpCurrency)}
              onChange={handleAmountChange}
              onSelect={(event) => rememberAmountSelection(event.currentTarget)}
              onKeyUp={(event) => rememberAmountSelection(event.currentTarget)}
              onClick={(event) => rememberAmountSelection(event.currentTarget)}
              onFocus={(event) => rememberAmountSelection(event.currentTarget)}
              aria-label={t('entrySheet.amountAria')}
              autoComplete="off"
              spellCheck={false}
            />
            <div className="entry-amount-hint">
              {type === 'transfer' && fromAccount && toAccount ? (
                transferPreview ? (
                  <span>
                    {formatMoney(transferPreview.debit, fromAccount.currency)} → {formatMoney(transferPreview.credit, toAccount.currency)}
                  </span>
                ) : (
                  <span>{fromAccount.name} → {toAccount.name}</span>
                )
              ) : resolvedOpCurrency !== entryCurrency && accountAmount !== null ? (
                <span>{formatMoney(accountAmount, entryCurrency)}</span>
              ) : budgets.some((budget) => budget.categoryId === categoryId && budget.categoryId !== null) ? (
                <span>{t('entrySheet.budgetActive')}</span>
              ) : (
                <span>{currencyName(resolvedOpCurrency)}</span>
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
              <label className={`field-chip date-chip ${relativeDate ? '' : 'accent'}`}>
                <Icon name="calendar" size={16} />
                <input
                  ref={dateInputRef}
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value || today)}
                  onClick={openDatePicker}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') openDatePicker();
                  }}
                  aria-label={`${t('entrySheet.dateAria')}: ${formatDateShort(date)}`}
                />
                <span>
                  {t('entrySheet.dateLabel')}
                  {relativeDate ? '' : ` · ${formatDateShort(date)}`}
                </span>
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

            <div className="currency-block">
              <div className={`currency-row ${type === 'transfer' ? 'transfer' : ''}`}>
                <label className="labeled-input">
                  <span>{type === 'transfer' ? t('entrySheet.sourceCurrency') : t('entrySheet.currency')}</span>
                  <select
                    className="text-input"
                    value={resolvedOpCurrency}
                    onChange={(event) => {
                      setOpCurrency(event.target.value);
                      setOpCurrencyTouched(true);
                    }}
                    aria-label={type === 'transfer' ? t('entrySheet.sourceCurrencyAria') : t('entrySheet.currencyAria')}
                  >
                    {availableCurrencies.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.code} · {currencyName(item.code)}
                      </option>
                    ))}
                  </select>
                </label>
                {type === 'transfer' ? (
                  <label className="labeled-input">
                    <span>{t('entrySheet.destinationCurrency')}</span>
                    <select
                      className="text-input"
                      value={resolvedToCurrency}
                      onChange={(event) => {
                        setToCurrency(event.target.value);
                        setToCurrencyTouched(true);
                      }}
                      aria-label={t('entrySheet.destinationCurrencyAria')}
                    >
                      {availableCurrencies.map((item) => (
                        <option key={item.code} value={item.code}>
                          {item.code} · {currencyName(item.code)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
              {type === 'transfer' && (
                <>
                  <div className="fee-row">
                    <label className="labeled-input fee-field">
                      <span>{t('entrySheet.feeLabel', { currency: feeCurrency })}</span>
                      <MoneyInput
                        value={feeText}
                        onChange={setFeeText}
                        currency={feeCurrency}
                        placeholder={t('entrySheet.feePlaceholder')}
                        ariaLabel={t('entrySheet.feeAria')}
                        prefix={currencyInfo(feeCurrency).symbol}
                      />
                    </label>
                    <div className="fee-mode-control">
                      <span className="fee-mode-label">{t('entrySheet.feeDeductFrom')}</span>
                      <div className="segmented mini fee-mode-segmented" role="group" aria-label={t('entrySheet.feeModeAria')}>
                        <button
                          type="button"
                          className={feeMode === 'add' ? 'active' : ''}
                          aria-pressed={feeMode === 'add'}
                          onClick={() => handleFeeModeChange('add')}
                        >
                          {t('entrySheet.feeOrigin')}
                        </button>
                        <button
                          type="button"
                          className={feeMode === 'deduct' ? 'active' : ''}
                          aria-pressed={feeMode === 'deduct'}
                          onClick={() => handleFeeModeChange('deduct')}
                        >
                          {t('entrySheet.feeDestiny')}
                        </button>
                      </div>
                    </div>
                  </div>
                  <p className="field-hint fee-mode-hint">{t('entrySheet.feeModeHint')}</p>
                </>
              )}

              {type === 'transfer' && transferPreview && fromAccount && toAccount ? (
                <p className="rate-preview">
                  {t('entrySheet.rateDateLabel', { date: rateDateText })}
                  {resolvedOpCurrency !== resolvedToCurrency ? (
                    <>
                      {' · '}
                      {t('entrySheet.rateLine', {
                        from: resolvedOpCurrency,
                        rate: formatRateNumber(rateOrOne(activeRates, resolvedOpCurrency) / rateOrOne(activeRates, resolvedToCurrency)),
                        to: resolvedToCurrency,
                      })}
                    </>
                  ) : null}
                </p>
              ) : type !== 'transfer' && resolvedOpCurrency !== entryCurrency && accountAmount !== null ? (
                <p className="rate-preview">
                  {t('entrySheet.convertedTo', { amount: formatMoney(accountAmount, entryCurrency) })}
                  {' · '}
                  {t('entrySheet.rateLine', {
                    from: resolvedOpCurrency,
                    rate: formatRateNumber(rateOrOne(activeRates, resolvedOpCurrency) / rateOrOne(activeRates, entryCurrency)),
                    to: entryCurrency,
                  })}
                  {' · '}
                  {t('entrySheet.rateDateLabel', { date: rateDateText })}
                  {mainAmount !== null && entryCurrency !== mainCurrency ? (
                    <> · {t('entrySheet.convertedTo', { amount: formatMoney(mainAmount, mainCurrency) })}</>
                  ) : null}
                </p>
              ) : null}

              {showRateInfo && rateInfoCodes.length > 0 ? (
                <div className="rate-details">
                  {!datedRates.loading
                    ? rateInfoCodes.map((code) => (
                        <span key={code} className="rate-chip">
                          {t('entrySheet.rateLine', {
                            from: code,
                            rate: formatRateNumber(rateOrOne(activeRates, code) / rateOrOne(activeRates, mainCurrency)),
                            to: mainCurrency,
                          })}
                          {` · ${rateDateText}`}
                        </span>
                      ))
                    : null}
                  {rateStatus && rateStatus.text ? <p className={`rate-status ${rateStatus.kind}`}>{rateStatus.text}</p> : null}
                </div>
              ) : null}
            </div>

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
                    <span className="avatar avatar-sm" aria-hidden="true">
                      <Icon name="receipt" size={18} />
                    </span>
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
                    <button type="button" className="btn btn-ghost btn-sm" disabled={receiptProcessing} onClick={() => requestReceiptImage('camera')}>
                      <Icon name="camera" size={16} /> {t('receipt.capture')}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={receiptProcessing} onClick={() => requestReceiptImage('gallery')}>
                      <Icon name="upload" size={16} /> {t('receipt.chooseImage')}
                    </button>
                  </div>
                  {receiptProcessing && (
                    <p className="receipt-processing" role="status" aria-live="polite">
                      <Icon name="sparkles" size={16} /> {t('receipt.aiProcessing')}
                    </p>
                  )}
                  <p className="field-hint">{t('receipt.attachHint')}</p>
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

            {(!entry || linkedRecurring) && (
              <div className="repeat-block">
                <div className="section-mini-title">
                  <Icon name="repeat" size={15} /> {t('entrySheet.repeat')}
                </div>
                <div className="chip-row">
                  {REPEAT_OPTIONS.filter((option) => !entry || option.value !== 'none').map((option) => (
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
                      {t('entrySheet.repeatCountLabel')}
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={repeatCount}
                        onChange={(event) => setRepeatCount(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                        aria-label={t('entrySheet.repeatCountAria')}
                      />
                    </label>
                    <label className="inline-number">
                      {t('entrySheet.until')}
                      <DateInput value={repeatEnd} onChange={setRepeatEnd} ariaLabel={t('entrySheet.repeatEndAria')} />
                      {repeatEnd && (
                        <button type="button" className="icon-btn small" onClick={() => setRepeatEnd('')} aria-label={t('entrySheet.clearEndAria')}>
                          <Icon name="close" size={14} />
                        </button>
                      )}
                    </label>
                  </div>
                )}
                {entry?.recurringId && linkedRecurring && (
                  <label className="toggle-row">
                    <span>
                      <strong>{t('recurring.active')}</strong>
                      <small>{t('recurring.activeHint')}</small>
                    </span>
                    <input type="checkbox" checked={repeatActive} onChange={(event) => setRepeatActive(event.target.checked)} />
                  </label>
                )}
              </div>
            )}

            {showInstallments && repeat === 'none' && (
              <div className="repeat-block installment-block">
                <div className="section-mini-title">
                  <Icon name="receipt" size={15} /> {t('entrySheet.installmentTitle')}
                </div>
                <label className="inline-number">
                  {t('entrySheet.installmentCount')}
                  <input
                    type="number"
                    min={1}
                    max={MAX_INSTALLMENTS}
                    value={installmentCount}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      setInstallmentCount(Number.isFinite(next) ? Math.max(1, Math.min(MAX_INSTALLMENTS, Math.floor(next))) : 1);
                    }}
                    aria-label={t('entrySheet.installmentCountAria')}
                  />
                </label>
                {installmentCount > 1 && installmentPreview !== null && (
                  <p className="field-hint">
                    {t('entrySheet.installmentPreview', { count: installmentCount, amount: formatMoney(installmentPreview, entryCurrency) })}
                  </p>
                )}
                <p className="field-hint">{t('entrySheet.installmentHint')}</p>
              </div>
            )}

            {entry?.recurringId && linkedRecurring && (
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
              </div>
            )}
            {entry && (
              <button type="button" className="btn btn-danger-ghost" onClick={requestDelete}>
                <Icon name="trash" size={18} /> {t('entrySheet.deleteEntry')}
              </button>
            )}

            {error && (
              <p className="form-error" role="alert">
                <Icon name="warning" size={16} /> {error}
              </p>
            )}
          </div>

          {settings.virtualKeypad ? (
            <div className={`keypad ${settings.virtualKeypad && keypadHidden ? 'keypad-collapsed' : ''}`} role="group" aria-label={t('entrySheet.keypadAria')}>
              {!keypadHidden &&
                KEYPAD_KEYS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`key ${item.className ?? ''}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => handleKey(item.key)}
                  >
                    {item.label ?? item.key}
                  </button>
                ))}
              <button
                type="button"
                className="key key-fn key-toggle"
                aria-label={keypadHidden ? t('entrySheet.keypadShow') : t('entrySheet.keypadHide')}
                title={keypadHidden ? t('entrySheet.keypadShow') : t('entrySheet.keypadHide')}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setKeypadHidden((value) => !value)}
              >
                <Icon name="keyboard" size={18} />
                <Icon name={keypadHidden ? 'arrowUp' : 'arrowDown'} size={12} />
              </button>
              {!keypadHidden && (
                <>
                  <button type="button" className="key" onMouseDown={(event) => event.preventDefault()} onClick={() => handleKey('0')}>
                    0
                  </button>
                  <button type="button" className="key" onMouseDown={(event) => event.preventDefault()} onClick={() => handleKey('.')}>
                    .
                  </button>
                </>
              )}
              <button type="button" className="key key-save" onClick={() => void handleSave()}>
                <Icon name="check" size={22} />
                <span>{t('common.save')}</span>
              </button>
            </div>
          ) : (
            <div className="keypad keypad-native">
              <button type="button" className="key key-save key-save-full" onClick={() => void handleSave()}>
                <Icon name="check" size={22} />
                <span>{t('common.save')}</span>
              </button>
            </div>
          )}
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
        onSelect={handleToAccountSelect}
      />
      <OptionSheet
        open={picker === 'category'}
        title={t('entrySheet.chooseCategory')}
        onClose={() => setPicker(null)}
        options={categoryOptions}
        value={categoryId}
        onSelect={setCategoryId}
      />
      <PauseRecurringDialog
        preview={pausePreview}
        onConfirm={() => {
          setPausePreview(null);
          void handleSave(true);
        }}
        onCancel={() => setPausePreview(null)}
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
      <ChoiceDialog
        open={deleteScopeOpen}
        title={t('entrySheet.deleteTitle')}
        message={t('entrySheet.deleteScopeMessage')}
        options={[
          {
            value: 'single',
            label: t('entrySheet.deleteOnlyThis'),
            hint: t('entrySheet.deleteOnlyThisHint', {
              date: formatDateShort(entry?.date ?? today),
              amount: entry ? formatMoney(entry.opAmount ?? entry.amount, entry.opCurrency ?? entry.currency) : '',
            }),
          },
          {
            value: 'following',
            label: hasInstallmentScope ? t('entrySheet.deleteFollowingInstallments') : t('entrySheet.deleteFollowingRecurring'),
            hint: t(
              hasInstallmentScope ? 'entrySheet.deleteFollowingInstallmentsHint' : 'entrySheet.deleteFollowingRecurringHint',
              {
                count: deleteFollowingEntries.length,
                from: formatDateShort(deleteFollowingEntries[0]?.date ?? entry?.date ?? today),
                to: formatDateShort(deleteFollowingEntries[deleteFollowingEntries.length - 1]?.date ?? entry?.date ?? today),
              },
            ),
            danger: true,
          },
          ...(hasInstallmentScope
            ? [
                {
                  value: 'all',
                  label: t('entrySheet.deleteAllInstallments'),
                  hint: t('entrySheet.deleteAllInstallmentsHint', {
                    count: allInstallmentEntries.length,
                    from: formatDateShort(allInstallmentEntries[0]?.date ?? entry?.date ?? today),
                    to: formatDateShort(allInstallmentEntries[allInstallmentEntries.length - 1]?.date ?? entry?.date ?? today),
                  }),
                  danger: true,
                },
              ]
            : []),
        ]}
        onSelect={handleDeleteScope}
        onCancel={() => setDeleteScopeOpen(false)}
      />
      <AlertDialog
        open={receiptAiNotice !== null}
        title={t('receipt.aiConfigTitle')}
        message={receiptAiNotice ?? ''}
        onClose={() => setReceiptAiNotice(null)}
      />
      <ConsentDialog
        open={receiptConsentTarget !== null}
        title={t('consent.receiptTitle')}
        message={aiConsentMessage(settings, 'receipt')}
        checkboxLabel={t('consent.dontShowAgain')}
        confirmLabel={t('consent.confirmReceipt')}
        onCancel={() => setReceiptConsentTarget(null)}
        onConfirm={(dontShowAgain) => {
          if (dontShowAgain) store.updateSettings({ aiReceiptConsent: true });
          const target = receiptConsentTarget;
          setReceiptConsentTarget(null);
          if (target) openReceiptPicker(target);
        }}
      />
    </>
  );
}
