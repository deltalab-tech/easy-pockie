import type { Account, AppState, Budget, Category, Entry, ImportRecord, Receipt, Recurring, Settings, Tag, ThemeMode } from '../types';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { defaultRatesFor } from './currencies';
import { normalizeEntryStatus } from './entryStatus';
import { normalizeLanguage } from './i18n';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeSettings(raw: unknown): Settings {
  const base = DEFAULT_SETTINGS('BRL');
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
  const aiProvider =
    raw.aiProvider === 'own' || raw.aiProvider === 'gemini' || raw.aiProvider === 'free' ? raw.aiProvider : base.aiProvider;
  const features = isRecord(raw.aiFeatures) ? raw.aiFeatures : {};
  const lockPinHash = typeof raw.appLockPinHash === 'string' ? raw.appLockPinHash.slice(0, 200) : '';
  const lockPinSalt = typeof raw.appLockPinSalt === 'string' ? raw.appLockPinSalt.slice(0, 100) : '';
  const appLockEnabled = raw.appLockEnabled === true && lockPinHash.length > 0 && lockPinSalt.length > 0;
  const appLockCredentialId = typeof raw.appLockCredentialId === 'string' ? raw.appLockCredentialId.slice(0, 500) : '';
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
    driveClientId: typeof raw.driveClientId === 'string' ? raw.driveClientId.trim().slice(0, 200) : '',
    driveAutoSync: raw.driveAutoSync !== false,
    driveLastSyncedAt: lastSynced,
    aiProvider,
    aiFeatures: {
      receipt: features.receipt === true,
      consistency: features.consistency === true,
      evaluation: features.evaluation === true,
    },
    aiOwnBaseUrl: text(raw.aiOwnBaseUrl, 300),
    aiOwnApiKey: text(raw.aiOwnApiKey, 500),
    aiOwnModel: text(raw.aiOwnModel, 120),
    aiGeminiApiKey: text(raw.aiGeminiApiKey, 500),
    aiGeminiModel: text(raw.aiGeminiModel, 120) || base.aiGeminiModel,
    backupIncludeAiKeys: raw.backupIncludeAiKeys === true,
    sampleDataActive: raw.sampleDataActive === true,
    appLockEnabled,
    appLockPinHash: appLockEnabled ? lockPinHash : '',
    appLockPinSalt: appLockEnabled ? lockPinSalt : '',
    appLockBiometric: appLockEnabled && raw.appLockBiometric === true && appLockCredentialId.length > 0,
    appLockCredentialId: appLockEnabled ? appLockCredentialId : '',
  };
}

export function sanitizeState(raw: unknown): AppState | null {
  if (!isRecord(raw)) return null;
  if (!isRecord(raw.settings)) return null;
  if (!Array.isArray(raw.accounts) || !Array.isArray(raw.entries) || !Array.isArray(raw.categories)) return null;
  const settings = sanitizeSettings(raw.settings);
  return {
    version: 1,
    settings,
    accounts: raw.accounts as Account[],
    categories: raw.categories as Category[],
    tags: Array.isArray(raw.tags) ? (raw.tags as Tag[]) : [],
    entries: (raw.entries as Entry[]).map((entry) => normalizeEntryStatus(entry)),
    budgets: Array.isArray(raw.budgets) ? (raw.budgets as Budget[]) : [],
    recurring: Array.isArray(raw.recurring) ? (raw.recurring as Recurring[]) : [],
    receipts: Array.isArray(raw.receipts) ? (raw.receipts as Receipt[]) : [],
    imports: Array.isArray(raw.imports) ? (raw.imports as ImportRecord[]) : [],
  };
}
