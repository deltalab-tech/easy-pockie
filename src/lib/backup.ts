import type { AppState, Settings } from '../types';
import { LOCK_SETTINGS_RESET, lockSettingsOf } from './appLock';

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

export function buildBackupSnapshot(state: AppState, syncedAt?: number): AppState {
  const keepKeys = backupIncludesAiKeys(state.settings);
  const settings: Settings = {
    ...state.settings,
    ...LOCK_SETTINGS_RESET,
    driveReconnectNoticeDismissed: false,
    hideValuesByDefault: true,
  };
  if (syncedAt !== undefined) settings.driveLastSyncedAt = syncedAt;
  if (!keepKeys) {
    settings.aiOwnApiKey = '';
  }
  return normalizeCardAccountsForBackup({ ...state, settings });
}

export function restoreBackupSecrets(incoming: AppState, current: AppState | null): AppState {
  if (!current) return incoming;
  return {
    ...incoming,
    settings: {
      ...incoming.settings,
      aiOwnApiKey: incoming.settings.aiOwnApiKey || current.settings.aiOwnApiKey,
      driveReconnectNoticeDismissed: current.settings.driveReconnectNoticeDismissed,
      hideValuesByDefault: current.settings.hideValuesByDefault,
      ...lockSettingsOf(current.settings),
    },
  };
}
