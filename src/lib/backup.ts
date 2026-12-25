import type { AppState, Settings } from '../types';
import { LOCK_SETTINGS_RESET, lockSettingsOf } from './appLock';

export function backupIncludesAiKeys(settings: Settings): boolean {
  return settings.backupIncludeAiKeys === true;
}

export function buildBackupSnapshot(state: AppState, syncedAt?: number): AppState {
  const keepKeys = backupIncludesAiKeys(state.settings);
  const settings: Settings = { ...state.settings, ...LOCK_SETTINGS_RESET };
  if (syncedAt !== undefined) settings.driveLastSyncedAt = syncedAt;
  if (!keepKeys) {
    settings.aiOwnApiKey = '';
    settings.aiGeminiApiKey = '';
  }
  return { ...state, settings };
}

export function restoreBackupSecrets(incoming: AppState, current: AppState | null): AppState {
  if (!current) return incoming;
  return {
    ...incoming,
    settings: {
      ...incoming.settings,
      aiOwnApiKey: incoming.settings.aiOwnApiKey || current.settings.aiOwnApiKey,
      aiGeminiApiKey: incoming.settings.aiGeminiApiKey || current.settings.aiGeminiApiKey,
      ...lockSettingsOf(current.settings),
    },
  };
}
