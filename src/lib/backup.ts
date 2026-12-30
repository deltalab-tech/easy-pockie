import type { AppState, InvestmentAsset, Settings } from '../types';
import { defaultRatesFor } from './currencies';
import { LOCK_SETTINGS_RESET, lockSettingsOf, mergePasskeySettings } from './appLock';
import { canEncryptBackups, encryptBackup } from './backupCrypto';
import { tr } from './i18n';
import { mergeAssetPrices } from './assetPrices';

export const BACKUP_FILE_PREFIX = 'easy-pockie-backup-';

/** easy-pockie-backup-YYYY-MM-DD-HH-MM-SS.json, in the device's local time. */
export function backupFileName(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const parts = [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()];
  return `${BACKUP_FILE_PREFIX}${parts.map(pad).join('-')}.json`;
}

/** Same quotes, expressed in another main currency. */
export function rebaseRates(rates: Record<string, number>, mainCurrency: string): Record<string, number> {
  const factor = rates[mainCurrency];
  if (!factor || !Number.isFinite(factor) || factor <= 0) return defaultRatesFor(mainCurrency);
  return { ...Object.fromEntries(Object.entries(rates).map(([code, rate]) => [code, rate / factor])), [mainCurrency]: 1 };
}

export function backupIncludesAiKeys(settings: Settings): boolean {
  return settings.backupIncludeAiKeys === true;
}

export function normalizeCardAccountsForBackup(state: AppState): AppState {
  let changed = false;
  const accounts = state.accounts.map((account) => {
    if (account.type !== 'credit' || account.initialBalance <= 0) return account;
    changed = true;
    return { ...account, initialBalance: -account.initialBalance };
  });
  return changed ? { ...state, accounts } : state;
}

/** Fetched prices, like exchange rates, are looked up again by each device; only the ones typed by the user are kept. */
function withoutFetchedPrices({ priceCheckedAt: _checked, ...asset }: InvestmentAsset): InvestmentAsset {
  return { ...asset, prices: asset.prices.filter((point) => point.manual) };
}

/** Keeps showing the prices this device already had until they are looked up again. */
function restoreFetchedPrices(incoming: AppState, current: AppState): InvestmentAsset[] {
  const known = new Map(current.assets.map((asset) => [asset.id, asset]));
  // The rates stored with the prices are relative to the main currency.
  const sameCurrency = incoming.settings.mainCurrency === current.settings.mainCurrency;
  return incoming.assets.map((asset) => {
    const local = known.get(asset.id);
    if (!sameCurrency || !local || local.symbol !== asset.symbol || local.currency !== asset.currency) return asset;
    const fetched = local.prices.filter((point) => !point.manual);
    return fetched.length > 0 ? { ...withoutFetchedPrices(asset), prices: mergeAssetPrices(asset.prices, fetched) } : asset;
  });
}

export function buildBackupSnapshot(state: AppState, syncedAt?: number): AppState {
  const keepKeys = backupIncludesAiKeys(state.settings);
  const settings: Settings = {
    ...state.settings,
    ...LOCK_SETTINGS_RESET,
    driveReconnectNoticeDismissed: false,
    driveSyncPaused: false,
    hideValuesByDefault: true,
    rates: {},
    ratesUpdatedAt: null,
    ratesSource: '',
    driveRemoteModifiedAt: null,
    backupKey: null,
  };
  if (syncedAt !== undefined) settings.driveLastSyncedAt = syncedAt;
  if (!keepKeys) {
    settings.aiOwnApiKey = '';
  }
  return normalizeCardAccountsForBackup({ ...state, assets: state.assets.map(withoutFetchedPrices), settings });
}

/** Backup text, encrypted when a password is set. Numbers, dates and codes never depend on the language. */
export async function serializeBackup(state: AppState, syncedAt?: number): Promise<string> {
  const snapshot = buildBackupSnapshot(state, syncedAt);
  const { backupKey } = state.settings;
  if (!backupKey) return JSON.stringify(snapshot, null, syncedAt === undefined ? 2 : undefined);
  if (!canEncryptBackups()) throw new Error(tr('backup.passwordUnsupported'));
  return encryptBackup(JSON.stringify(snapshot), backupKey);
}

export function restoreBackupSecrets(incoming: AppState, current: AppState | null): AppState {
  if (!current) return incoming;
  // The saved key only ever goes with the endpoint it was typed for: a backup without a key
  // must not redirect this device's key to another server.
  const endpoint = (settings: Settings) => settings.aiOwnBaseUrl.trim().replace(/\/+$/, '');
  const needsLocalKey = !incoming.settings.aiOwnApiKey && Boolean(current.settings.aiOwnApiKey);
  const keepOwnApi = needsLocalKey && endpoint(incoming.settings) !== endpoint(current.settings);
  const api = keepOwnApi ? current.settings : incoming.settings;
  const sameDestination =
    endpoint(api) === endpoint(current.settings) && incoming.settings.aiProvider === current.settings.aiProvider;
  return {
    ...incoming,
    assets: restoreFetchedPrices(incoming, current),
    settings: {
      ...incoming.settings,
      aiOwnBaseUrl: api.aiOwnBaseUrl,
      aiOwnApiKey: needsLocalKey ? current.settings.aiOwnApiKey : api.aiOwnApiKey,
      aiOwnModel: api.aiOwnModel,
      aiReceiptConsent: sameDestination && current.settings.aiReceiptConsent,
      aiConsistencyConsent: sameDestination && current.settings.aiConsistencyConsent,
      aiEvaluationConsent: sameDestination && current.settings.aiEvaluationConsent,
      rates: rebaseRates(current.settings.rates, incoming.settings.mainCurrency),
      ratesUpdatedAt: current.settings.ratesUpdatedAt,
      ratesSource: current.settings.ratesSource,
      // How this device is shown and protected does not come from a file.
      language: current.settings.language,
      backupKey: current.settings.backupKey ?? null,
      driveReconnectNoticeDismissed: current.settings.driveReconnectNoticeDismissed,
      driveSyncPaused: current.settings.driveSyncPaused,
      // Values are shown only because of the sample data; real data coming in hides them again.
      hideValuesByDefault: current.settings.hideValuesByDefault || (current.settings.sampleDataActive && !incoming.settings.sampleDataActive),
      ...lockSettingsOf(current.settings),
      ...mergePasskeySettings(incoming.settings, current.settings),
    },
  };
}
