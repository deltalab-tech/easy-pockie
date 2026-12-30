import { sanitizeBackupKey } from './backupCrypto';
import type { Account, AiProvider, AppState, AssetPrice, Budget, Category, Entry, FeeMode, ImportRecord, InvestmentAsset, InvestmentOperation, Receipt, Recurring, Settings, Tag, ThemeMode } from '../types';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { defaultRatesFor } from './currencies';
import { normalizeEntryStatus } from './entryStatus';
import { ASSET_KINDS, OPERATION_KINDS, withClosings } from './investments';
import { normalizeLanguage } from './i18n';
import { AI_CONSENT_VERSION } from './ai';
import { normalizeAutoLockDelay, normalizePasskeyIds } from './appLock';

const GEMINI_OPENAI_COMPAT_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeSettings(raw: unknown): Settings {
  const base = DEFAULT_SETTINGS('USD');
  if (!isRecord(raw)) return base;
  const mainCurrency = typeof raw.mainCurrency === 'string' && CURRENCY_CODE_RE.test(raw.mainCurrency) ? raw.mainCurrency : base.mainCurrency;
  const rates = isRecord(raw.rates)
    ? (Object.fromEntries(
        Object.entries(raw.rates).filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && value > 0),
      ) as Record<string, number>)
    : {};
  const enabled = Array.isArray(raw.enabledCurrencies)
    ? raw.enabledCurrencies.filter((code): code is string => typeof code === 'string' && CURRENCY_CODE_RE.test(code))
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
  // Up to version 1.2 there was a single credential, known only to the device.
  const oldPasskey = raw.appLockBiometric === true && typeof raw.appLockCredentialId === 'string' && raw.appLockCredentialId !== '';
  const passkeyIds = Array.isArray(raw.appLockPasskeyIds)
    ? normalizePasskeyIds(raw.appLockPasskeyIds)
    : oldPasskey ? normalizePasskeyIds([raw.appLockCredentialId]) : undefined;
  const consentIsCurrent = raw.aiConsentVersion === AI_CONSENT_VERSION;
  const driveRemoteModifiedAt = positiveFinite(raw.driveRemoteModifiedAt) ?? null;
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
    decimalSeparator: raw.decimalSeparator === 'point' || raw.decimalSeparator === 'comma' ? raw.decimalSeparator : 'auto',
    dateFormat: raw.dateFormat === 'dmy' || raw.dateFormat === 'mdy' || raw.dateFormat === 'ymd' ? raw.dateFormat : 'auto',
    driveClientId: typeof raw.driveClientId === 'string' ? raw.driveClientId.trim().slice(0, 200) : '',
    driveAutoSync: raw.driveAutoSync !== false,
    driveLastSyncedAt: lastSynced,
    driveRemoteModifiedAt,
    aiProvider,
    // Consent given under an older, less specific notice is asked again.
    aiReceiptConsent: consentIsCurrent && raw.aiReceiptConsent === true,
    aiConsistencyConsent: consentIsCurrent && raw.aiConsistencyConsent === true,
    aiEvaluationConsent: consentIsCurrent && raw.aiEvaluationConsent === true,
    aiConsentVersion: AI_CONSENT_VERSION,
    aiOwnBaseUrl: migrateGemini ? GEMINI_OPENAI_COMPAT_URL : text(raw.aiOwnBaseUrl, 300),
    aiOwnApiKey: migrateGemini ? legacyGeminiKey : text(raw.aiOwnApiKey, 500),
    aiOwnModel: migrateGemini ? legacyGeminiModel || 'gemini-2.0-flash' : text(raw.aiOwnModel, 120),
    backupIncludeAiKeys: raw.backupIncludeAiKeys === true,
    backupKey: sanitizeBackupKey(raw.backupKey),
    sampleDataActive: raw.sampleDataActive === true,
    appLockEnabled,
    appLockPinHash: appLockEnabled ? lockPinHash : '',
    appLockPinSalt: appLockEnabled ? lockPinSalt : '',
    appLockPasskey: (raw.appLockPasskey === true || oldPasskey) && (passkeyIds?.length ?? 0) > 0,
    ...(passkeyIds ? { appLockPasskeyIds: passkeyIds } : {}),
    appLockAutoLockMs: normalizeAutoLockDelay(raw.appLockAutoLockMs),
    hideValuesByDefault: raw.hideValuesByDefault !== false,
    driveReconnectNoticeDismissed: raw.driveReconnectNoticeDismissed === true,
    driveSyncPaused: raw.driveSyncPaused === true,
    dataUpdatedAt,
  };
}

/** Fiat codes have 3 letters; cryptocurrencies go from 2 (OP) to 5 (MATIC). */
const CURRENCY_CODE_RE = /^[A-Z0-9]{2,5}$/;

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

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ACCOUNT_TYPES = ['cash', 'checking', 'savings', 'credit', 'investment', 'other'];
const FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly'];

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function hasId(value: unknown): value is Record<string, unknown> & { id: string } {
  return isRecord(value) && typeof value.id === 'string' && value.id.length > 0;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE_RE.test(value);
}

/** Applies `clean` to each item and drops the ones that cannot be used. */
function cleanList<T>(raw: unknown, clean: (value: unknown) => T | null): T[] {
  return Array.isArray(raw) ? raw.map(clean).filter((item): item is T => item !== null) : [];
}

function sanitizeEntry(raw: unknown): Entry | null {
  if (!hasId(raw) || !isIsoDate(raw.date) || typeof raw.amount !== 'number' || !Number.isFinite(raw.amount)) return null;
  if (raw.type !== 'expense' && raw.type !== 'income' && raw.type !== 'transfer') return null;
  const entry: Record<string, unknown> = {
    ...raw,
    accountId: str(raw.accountId),
    currency: str(raw.currency),
    description: str(raw.description),
    tags: stringList(raw.tags),
    rate: positiveFinite(raw.rate) ?? 1,
    createdAt: finite(raw.createdAt, 0),
    updatedAt: finite(raw.updatedAt, 0),
  };
  if (raw.toAmount !== undefined && !(typeof raw.toAmount === 'number' && Number.isFinite(raw.toAmount))) delete entry.toAmount;
  if (raw.recurrenceDate !== undefined && !isIsoDate(raw.recurrenceDate)) delete entry.recurrenceDate;
  if (raw.location !== undefined && typeof raw.location !== 'string') delete entry.location;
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

function sanitizeAccount(account: unknown): Account | null {
  if (!hasId(account)) return null;
  const next: Account = {
    ...(account as unknown as Account),
    name: str(account.name, account.id),
    type: ACCOUNT_TYPES.includes(account.type as string) ? (account.type as Account['type']) : 'other',
    currency: str(account.currency) || 'USD',
    initialBalance: finite(account.initialBalance, 0),
    color: str(account.color, '#64748B'),
    icon: str(account.icon, '🏦'),
  };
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

function sanitizeRecurring(rec: unknown): Recurring | null {
  if (!hasId(rec) || !isIsoDate(rec.startDate) || !FREQUENCIES.includes(rec.frequency as string)) return null;
  if (rec.type !== 'expense' && rec.type !== 'income' && rec.type !== 'transfer') return null;
  if (typeof rec.amount !== 'number' || !Number.isFinite(rec.amount)) return null;
  const next: Recurring = {
    ...(rec as unknown as Recurring),
    accountId: str(rec.accountId),
    currency: str(rec.currency),
    description: str(rec.description),
    tags: stringList(rec.tags),
    interval: positiveInteger(rec.interval) ?? 1,
    nextDate: isIsoDate(rec.nextDate) ? rec.nextDate : rec.startDate,
    endDate: isIsoDate(rec.endDate) ? rec.endDate : null,
    active: rec.active !== false,
    createdAt: finite(rec.createdAt, 0),
  };
  const skipped = stringList(rec.skippedDates).filter(isIsoDate);
  if (skipped.length > 0) next.skippedDates = skipped;
  else delete next.skippedDates;
  sanitizeOperationFields(next, rec);
  const occurrenceCount = positiveInteger(rec.occurrenceCount);
  if (occurrenceCount !== undefined) next.occurrenceCount = occurrenceCount;
  else delete next.occurrenceCount;
  return next;
}

function sanitizeReceipt(receipt: unknown): Receipt | null {
  if (!hasId(receipt)) return null;
  const next: Record<string, unknown> = {
    ...receipt,
    merchant: str(receipt.merchant),
    date: str(receipt.date),
    currency: str(receipt.currency),
    total: typeof receipt.total === 'number' && Number.isFinite(receipt.total) ? receipt.total : null,
    items: Array.isArray(receipt.items) ? receipt.items.filter((item) => isRecord(item) && typeof item.description === 'string') : [],
  };
  delete next.image;
  return next as unknown as Receipt;
}

function sanitizeCategory(raw: unknown): Category | null {
  if (!hasId(raw)) return null;
  return {
    ...(raw as unknown as Category),
    name: str(raw.name, raw.id),
    type: raw.type === 'income' ? 'income' : 'expense',
    icon: str(raw.icon, '🧾'),
    color: str(raw.color, '#64748B'),
  };
}

function sanitizeTag(raw: unknown): Tag | null {
  return hasId(raw) ? { ...(raw as unknown as Tag), name: str(raw.name, raw.id), color: str(raw.color, '#64748B') } : null;
}

function sanitizeBudget(raw: unknown): Budget | null {
  if (!hasId(raw) || typeof raw.amount !== 'number' || !Number.isFinite(raw.amount) || typeof raw.startMonth !== 'string') return null;
  return {
    ...(raw as unknown as Budget),
    categoryId: typeof raw.categoryId === 'string' ? raw.categoryId : null,
    createdAt: finite(raw.createdAt, 0),
  };
}

function sanitizeImport(raw: unknown): ImportRecord | null {
  if (!hasId(raw)) return null;
  return {
    ...(raw as unknown as ImportRecord),
    fileName: str(raw.fileName),
    accountId: str(raw.accountId),
    kind: raw.kind === 'credit' ? 'credit' : 'bank',
    format: raw.format === 'ofx' ? 'ofx' : 'csv',
    count: finite(raw.count, 0),
    importedAt: finite(raw.importedAt, 0),
  };
}

function sanitizePrice(raw: unknown): AssetPrice | null {
  if (!isRecord(raw) || !isIsoDate(raw.date) || typeof raw.price !== 'number' || !Number.isFinite(raw.price) || raw.price < 0) return null;
  const next: AssetPrice = { date: raw.date, price: raw.price };
  const rate = positiveFinite(raw.rate);
  if (rate) next.rate = rate;
  if (raw.manual === true) next.manual = true;
  return next;
}

const ASSET_TEXTS = ['symbol', 'exchange', 'identifier', 'manager', 'benchmark', 'issuer', 'index', 'underlying', 'strategy', 'notes', 'rolledFromId'] as const;

function sanitizeAsset(raw: unknown): InvestmentAsset | null {
  if (!hasId(raw)) return null;
  const next: InvestmentAsset = {
    id: raw.id,
    kind: ASSET_KINDS.find((kind) => kind === raw.kind) ?? 'other',
    name: str(raw.name, raw.id),
    currency: str(raw.currency) || 'USD',
    accountId: str(raw.accountId),
    prices: cleanList(raw.prices, sanitizePrice),
    createdAt: finite(raw.createdAt, 0),
    updatedAt: finite(raw.updatedAt, 0),
  };
  for (const key of ASSET_TEXTS) {
    const value = str(raw[key]).trim();
    if (value) next[key] = value;
  }
  for (const key of ['strike', 'contractSize', 'expenseRatio', 'priceCheckedAt'] as const) {
    const value = positiveFinite(raw[key]);
    if (value) next[key] = value;
  }
  if (typeof raw.interestRate === 'number' && Number.isFinite(raw.interestRate)) next.interestRate = raw.interestRate;
  if (isIsoDate(raw.maturity)) next.maturity = raw.maturity;
  if (raw.right === 'call' || raw.right === 'put') next.right = raw.right;
  if (raw.position === 'long' || raw.position === 'short') next.position = raw.position;
  return next;
}

function sanitizeOperation(raw: unknown): InvestmentOperation | null {
  if (!hasId(raw) || !isIsoDate(raw.date)) return null;
  const kind = OPERATION_KINDS.find((item) => item === raw.kind);
  if (!kind || typeof raw.total !== 'number' || !Number.isFinite(raw.total)) return null;
  const next: InvestmentOperation = {
    id: raw.id,
    assetId: str(raw.assetId),
    kind,
    accountId: str(raw.accountId),
    date: raw.date,
    quantity: Math.max(0, finite(raw.quantity, 0)),
    unitPrice: Math.max(0, finite(raw.unitPrice, 0)),
    total: Math.max(0, raw.total),
    fees: Math.max(0, finite(raw.fees, 0)),
    rate: positiveFinite(raw.rate) ?? 1,
    cashAmount: finite(raw.cashAmount, 0),
    cashCurrency: str(raw.cashCurrency) || 'USD',
    cashRate: positiveFinite(raw.cashRate) ?? 1,
    createdAt: finite(raw.createdAt, 0),
    updatedAt: finite(raw.updatedAt, 0),
  };
  if (raw.proceedsKind === 'dividend' || raw.proceedsKind === 'interest' || raw.proceedsKind === 'rent' || raw.proceedsKind === 'other') next.proceedsKind = raw.proceedsKind;
  const rollId = str(raw.rollId);
  if (rollId) next.rollId = rollId;
  const exerciseId = str(raw.exerciseId);
  if (exerciseId) next.exerciseId = exerciseId;
  const notes = str(raw.notes).trim();
  if (notes) next.notes = notes;
  return next;
}

export function sanitizeState(raw: unknown): AppState | null {
  if (!isRecord(raw)) return null;
  if (!isRecord(raw.settings)) return null;
  if (!Array.isArray(raw.accounts) || !Array.isArray(raw.entries) || !Array.isArray(raw.categories)) return null;
  const settings = sanitizeSettings(raw.settings);
  const cleanAssets = cleanList(raw.assets, sanitizeAsset);
  const assetIds = new Set(cleanAssets.map((asset) => asset.id));
  const operations = cleanList(raw.operations, sanitizeOperation).filter((operation) => assetIds.has(operation.assetId));
  return {
    version: 1,
    settings,
    accounts: cleanList(raw.accounts, sanitizeAccount),
    categories: cleanList(raw.categories, sanitizeCategory),
    tags: cleanList(raw.tags, sanitizeTag),
    entries: cleanList(raw.entries, sanitizeEntry),
    budgets: cleanList(raw.budgets, sanitizeBudget),
    recurring: cleanList(raw.recurring, sanitizeRecurring),
    receipts: cleanList(raw.receipts, sanitizeReceipt),
    imports: cleanList(raw.imports, sanitizeImport),
    assets: withClosings(cleanAssets, operations),
    operations,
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
  for (const asset of state.assets) bump(asset.updatedAt);
  for (const operation of state.operations) bump(operation.updatedAt);
  return latest;
}
