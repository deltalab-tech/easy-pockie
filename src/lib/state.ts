import type { Account, AiProvider, AppState, Budget, Category, Entry, FeeMode, ImportRecord, Receipt, Recurring, Settings, Tag, ThemeMode } from '../types';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { defaultRatesFor } from './currencies';
import { normalizeEntryStatus } from './entryStatus';
import { normalizeLanguage } from './i18n';
import { normalizeAutoLockDelay } from './appLock';

const GEMINI_OPENAI_COMPAT_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeSettings(raw: unknown): Settings {
  const base = DEFAULT_SETTINGS('USD');
  if (!isRecord(raw)) return base;
  const mainCurrency = typeof raw.mainCurrency === 'string' && raw.mainCurrency.length === 3 ? raw.mainCurrency : base.mainCurrency;
  const rates = isRecord(raw.rates)
    ? (Object.fromEntries(
        Object.entries(raw.rates).filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && value > 0),
      ) as Record<string, number>)
    : {};
  const enabled = Array.isArray(raw.enabledCurrencies)
    ? raw.enabledCurrencies.filter((code): code is string => typeof code === 'string' && code.length === 3)
    : base.enabledCurrencies;
  const theme: ThemeMode = raw.theme === 'light' || raw.theme === 'dark' || raw.theme === 'system' ? raw.theme : 'system';
  const lastSynced =
    typeof raw.driveLastSyncedAt === 'number' && Number.isFinite(raw.driveLastSyncedAt) && raw.driveLastSyncedAt > 0
      ? raw.driveLastSyncedAt
      : null;
  const ratesUpdatedAt =
    typeof raw.ratesUpdatedAt === 'number' && Number.isFinite(raw.ratesUpdatedAt) && raw.ratesUpdatedAt > 0 ? raw.ratesUpdatedAt : null;
  const ratesSource = typeof raw.ratesSource === 'string' ? raw.ratesSource.slice(0, 60) : '';
  const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const legacyGemini = raw.aiProvider === 'gemini';
  const legacyGeminiKey = text(raw.aiGeminiApiKey, 500);
  const legacyGeminiModel = text(raw.aiGeminiModel, 120);
  const migrateGemini = legacyGemini && legacyGeminiKey.length > 0;
  const aiProvider: AiProvider =
    raw.aiProvider === 'own' || raw.aiProvider === 'free' ? raw.aiProvider : migrateGemini ? 'own' : base.aiProvider;
  const lockPinHash = typeof raw.appLockPinHash === 'string' ? raw.appLockPinHash.slice(0, 200) : '';
  const lockPinSalt = typeof raw.appLockPinSalt === 'string' ? raw.appLockPinSalt.slice(0, 100) : '';
  const appLockEnabled = raw.appLockEnabled === true && lockPinHash.length > 0 && lockPinSalt.length > 0;
  const appLockCredentialId = typeof raw.appLockCredentialId === 'string' ? raw.appLockCredentialId.slice(0, 500) : '';
  const dataUpdatedAt =
    typeof raw.dataUpdatedAt === 'number' && Number.isFinite(raw.dataUpdatedAt) && raw.dataUpdatedAt > 0 ? raw.dataUpdatedAt : null;
  return {
    onboarded: raw.onboarded === true,
    userName: typeof raw.userName === 'string' ? raw.userName : '',
    mainCurrency,
    enabledCurrencies: Array.from(new Set([mainCurrency, ...enabled])),
    btcInSats: raw.btcInSats === true && mainCurrency === 'BTC',
    rates: { ...defaultRatesFor(mainCurrency), ...rates, [mainCurrency]: 1 },
    ratesUpdatedAt,
    ratesSource,
    theme,
    language: normalizeLanguage(raw.language),
    virtualKeypad: raw.virtualKeypad !== false,
    driveClientId: typeof raw.driveClientId === 'string' ? raw.driveClientId.trim().slice(0, 200) : '',
    driveAutoSync: raw.driveAutoSync !== false,
    driveLastSyncedAt: lastSynced,
    aiProvider,
    aiReceiptConsent: raw.aiReceiptConsent === true,
    aiConsistencyConsent: raw.aiConsistencyConsent === true,
    aiEvaluationConsent: raw.aiEvaluationConsent === true,
    aiOwnBaseUrl: migrateGemini ? GEMINI_OPENAI_COMPAT_URL : text(raw.aiOwnBaseUrl, 300),
    aiOwnApiKey: migrateGemini ? legacyGeminiKey : text(raw.aiOwnApiKey, 500),
    aiOwnModel: migrateGemini ? legacyGeminiModel || 'gemini-2.0-flash' : text(raw.aiOwnModel, 120),
    backupIncludeAiKeys: raw.backupIncludeAiKeys === true,
    sampleDataActive: raw.sampleDataActive === true,
    appLockEnabled,
    appLockPinHash: appLockEnabled ? lockPinHash : '',
    appLockPinSalt: appLockEnabled ? lockPinSalt : '',
    appLockBiometric: appLockEnabled && raw.appLockBiometric === true && appLockCredentialId.length > 0,
    appLockCredentialId: appLockEnabled ? appLockCredentialId : '',
    appLockAutoLockMs: normalizeAutoLockDelay(raw.appLockAutoLockMs),
    hideValuesByDefault: raw.hideValuesByDefault !== false,
    driveReconnectNoticeDismissed: raw.driveReconnectNoticeDismissed === true,
    dataUpdatedAt,
  };
}

const CURRENCY_CODE_RE = /^[A-Z0-9]{3,5}$/;

function positiveFinite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function sanitizeOperationFields(
  target: { opCurrency?: string; opAmount?: number; fee?: number; feeMode?: FeeMode; toCurrency?: string; toOpAmount?: number },
  record: Record<string, unknown>,
): void {
  const opCurrency = typeof record.opCurrency === 'string' && CURRENCY_CODE_RE.test(record.opCurrency) ? record.opCurrency : undefined;
  const opAmount = positiveFinite(record.opAmount);
  const fee = positiveFinite(record.fee);
  const feeMode: FeeMode | undefined = record.feeMode === 'add' || record.feeMode === 'deduct' ? record.feeMode : undefined;
  const toCurrency = typeof record.toCurrency === 'string' && CURRENCY_CODE_RE.test(record.toCurrency) ? record.toCurrency : undefined;
  const toOpAmount = positiveFinite(record.toOpAmount);
  if (opCurrency) target.opCurrency = opCurrency;
  else delete target.opCurrency;
  if (opAmount !== undefined) target.opAmount = opAmount;
  else delete target.opAmount;
  if (fee !== undefined) target.fee = fee;
  else delete target.fee;
  if (feeMode) target.feeMode = feeMode;
  else delete target.feeMode;
  if (toCurrency) target.toCurrency = toCurrency;
  else delete target.toCurrency;
  if (toOpAmount !== undefined) target.toOpAmount = toOpAmount;
  else delete target.toOpAmount;
}

function positiveInteger(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

function sanitizeEntry(entry: unknown): Entry {
  if (!isRecord(entry)) return entry as Entry;
  const next: Entry = { ...normalizeEntryStatus(entry as unknown as Entry) };
  sanitizeOperationFields(next, entry);
  const rateDate = typeof entry.rateDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.rateDate) ? entry.rateDate : undefined;
  const rateSource = typeof entry.rateSource === 'string' && entry.rateSource ? entry.rateSource.slice(0, 60) : undefined;
  if (rateDate) next.rateDate = rateDate;
  else delete next.rateDate;
  if (rateSource) next.rateSource = rateSource;
  else delete next.rateSource;
  const installmentGroupId =
    typeof entry.installmentGroupId === 'string' && entry.installmentGroupId.trim() ? entry.installmentGroupId.trim().slice(0, 100) : undefined;
  const installmentNumber = positiveInteger(entry.installmentNumber);
  const installmentCount = positiveInteger(entry.installmentCount);
  const validInstallments =
    installmentGroupId !== undefined &&
    installmentNumber !== undefined &&
    installmentCount !== undefined &&
    installmentCount >= 2 &&
    installmentNumber <= installmentCount;
  if (validInstallments) {
    next.installmentGroupId = installmentGroupId;
    next.installmentNumber = installmentNumber;
    next.installmentCount = installmentCount;
  } else {
    delete next.installmentGroupId;
    delete next.installmentNumber;
    delete next.installmentCount;
  }
  const invoiceKey = typeof entry.invoiceKey === 'string' && entry.invoiceKey.trim() ? entry.invoiceKey.trim().slice(0, 160) : undefined;
  if (invoiceKey) next.invoiceKey = invoiceKey;
  else delete next.invoiceKey;
  const importId = typeof entry.importId === 'string' && entry.importId.trim() ? entry.importId.trim().slice(0, 100) : undefined;
  if (importId) next.importId = importId;
  else delete next.importId;
  return next;
}

function sanitizeAccount(account: unknown): Account {
  if (!isRecord(account)) return account as Account;
  const next: Account = { ...(account as unknown as Account) };
  const validDay = (value: unknown): number | undefined => {
    const day = positiveInteger(value);
    return day !== undefined && day <= 31 ? day : undefined;
  };
  if (next.type === 'credit') {
    if (Object.is(next.initialBalance, -0)) next.initialBalance = 0;
    const closing = validDay(account.statementClosingDay);
    const due = validDay(account.paymentDueDay);
    const linked = typeof account.linkedAccountId === 'string' && account.linkedAccountId.trim() && account.linkedAccountId !== next.id
      ? account.linkedAccountId.trim().slice(0, 100)
      : undefined;
    if (closing !== undefined) next.statementClosingDay = closing;
    else delete next.statementClosingDay;
    if (due !== undefined) next.paymentDueDay = due;
    else delete next.paymentDueDay;
    if (linked) next.linkedAccountId = linked;
    else delete next.linkedAccountId;
    const lastScheduled =
      typeof account.lastScheduledInvoice === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(account.lastScheduledInvoice)
        ? account.lastScheduledInvoice
        : undefined;
    if (lastScheduled) next.lastScheduledInvoice = lastScheduled;
    else delete next.lastScheduledInvoice;
  } else {
    delete next.statementClosingDay;
    delete next.paymentDueDay;
    delete next.linkedAccountId;
    delete next.lastScheduledInvoice;
  }
  return next;
}

function sanitizeRecurring(rec: unknown): Recurring {
  if (!isRecord(rec)) return rec as Recurring;
  const next: Recurring = { ...(rec as unknown as Recurring) };
  sanitizeOperationFields(next, rec);
  const occurrenceCount = positiveInteger(rec.occurrenceCount);
  if (occurrenceCount !== undefined) next.occurrenceCount = occurrenceCount;
  else delete next.occurrenceCount;
  return next;
}

function sanitizeReceipt(receipt: unknown): Receipt {
  if (!isRecord(receipt)) return receipt as Receipt;
  const next = { ...receipt };
  delete next.image;
  return next as unknown as Receipt;
}

export function sanitizeState(raw: unknown): AppState | null {
  if (!isRecord(raw)) return null;
  if (!isRecord(raw.settings)) return null;
  if (!Array.isArray(raw.accounts) || !Array.isArray(raw.entries) || !Array.isArray(raw.categories)) return null;
  const settings = sanitizeSettings(raw.settings);
  return {
    version: 1,
    settings,
    accounts: raw.accounts.map((account) => sanitizeAccount(account)),
    categories: raw.categories as Category[],
    tags: Array.isArray(raw.tags) ? (raw.tags as Tag[]) : [],
    entries: raw.entries.map((entry) => sanitizeEntry(entry)),
    budgets: Array.isArray(raw.budgets) ? (raw.budgets as Budget[]) : [],
    recurring: Array.isArray(raw.recurring) ? raw.recurring.map((rec) => sanitizeRecurring(rec)) : [],
    receipts: Array.isArray(raw.receipts) ? raw.receipts.map((receipt) => sanitizeReceipt(receipt)) : [],
    imports: Array.isArray(raw.imports) ? (raw.imports as ImportRecord[]) : [],
  };
}

export function stateLastModifiedAt(state: AppState): number {
  const stored = state.settings.dataUpdatedAt;
  let latest = typeof stored === 'number' && Number.isFinite(stored) && stored > 0 ? stored : 0;
  const bump = (value: unknown) => {
    if (typeof value === 'number' && Number.isFinite(value) && value > latest) latest = value;
  };
  for (const entry of state.entries) {
    bump(entry.updatedAt);
    bump(entry.createdAt);
  }
  for (const receipt of state.receipts) bump(receipt.updatedAt);
  for (const budget of state.budgets) bump(budget.createdAt);
  for (const rec of state.recurring) bump(rec.createdAt);
  for (const record of state.imports) bump(record.importedAt);
  return latest;
}
