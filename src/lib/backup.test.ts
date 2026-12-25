import { describe, expect, it } from 'vitest';
import { buildBackupSnapshot, restoreBackupSecrets } from './backup';
import { DEFAULT_SETTINGS, createInitialState } from '../data/defaults';
import type { AppState, Settings } from '../types';
import { translate } from './i18n';
import { sanitizeSettings } from './state';

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    onboarded: true,
    userName: '',
    mainCurrency: 'BRL',
    enabledCurrencies: ['BRL', 'USD'],
    btcInSats: false,
    rates: { BRL: 1, USD: 5 },
    ratesUpdatedAt: null,
    ratesSource: '',
    theme: 'system',
    language: 'pt',
    driveClientId: 'client-id',
    driveAutoSync: true,
    driveLastSyncedAt: null,
    aiProvider: 'gemini',
    aiFeatures: { receipt: false, consistency: false, evaluation: false },
    aiOwnBaseUrl: 'https://api.openai.com/v1',
    aiOwnApiKey: 'own-secret',
    aiOwnModel: 'gpt-4o-mini',
    aiGeminiApiKey: 'gemini-secret',
    aiGeminiModel: 'gemini-2.0-flash',
    backupIncludeAiKeys: false,
    sampleDataActive: false,
    appLockEnabled: false,
    appLockPinHash: '',
    appLockPinSalt: '',
    appLockBiometric: false,
    appLockCredentialId: '',
    ...overrides,
  };
}

function makeState(overrides: Partial<AppState> = {}): AppState {
  return {
    ...createInitialState('BRL'),
    settings: makeSettings(),
    ...overrides,
  };
}

describe('AI keys in backups', () => {
  it('excludes AI keys by default', () => {
    expect(DEFAULT_SETTINGS().backupIncludeAiKeys).toBe(false);
    expect(makeState().settings.backupIncludeAiKeys).toBe(false);
  });

  it('strips own and Gemini keys from backup snapshots when disabled', () => {
    const state = makeState();
    const snapshot = buildBackupSnapshot(state, 12345);
    expect(snapshot.settings.aiOwnApiKey).toBe('');
    expect(snapshot.settings.aiGeminiApiKey).toBe('');
    expect(snapshot.settings.aiOwnBaseUrl).toBe('https://api.openai.com/v1');
    expect(snapshot.settings.aiGeminiModel).toBe('gemini-2.0-flash');
    expect(snapshot.settings.driveLastSyncedAt).toBe(12345);
    expect(snapshot.settings.backupIncludeAiKeys).toBe(false);
    expect(state.settings.aiOwnApiKey).toBe('own-secret');
    expect(state.settings.aiGeminiApiKey).toBe('gemini-secret');
  });

  it('includes own and Gemini keys when enabled', () => {
    const state = makeState({ settings: makeSettings({ backupIncludeAiKeys: true }) });
    const snapshot = buildBackupSnapshot(state, 999);
    expect(snapshot.settings.aiOwnApiKey).toBe('own-secret');
    expect(snapshot.settings.aiGeminiApiKey).toBe('gemini-secret');
    expect(snapshot.settings.driveLastSyncedAt).toBe(999);
    expect(snapshot.settings.backupIncludeAiKeys).toBe(true);
  });

  it('preserves local keys when importing or pulling a backup without keys', () => {
    const current = makeState();
    const incoming = makeState({
      settings: makeSettings({ aiOwnApiKey: '', aiGeminiApiKey: '', aiGeminiModel: 'gemini-2.5-flash' }),
    });
    const restored = restoreBackupSecrets(incoming, current);
    expect(restored.settings.aiOwnApiKey).toBe('own-secret');
    expect(restored.settings.aiGeminiApiKey).toBe('gemini-secret');
    expect(restored.settings.aiGeminiModel).toBe('gemini-2.5-flash');
    expect(restored.settings.backupIncludeAiKeys).toBe(false);
  });

  it('uses keys from the backup when present', () => {
    const current = makeState();
    const incoming = makeState({
      settings: makeSettings({ aiOwnApiKey: 'new-own', aiGeminiApiKey: 'new-gemini', backupIncludeAiKeys: true }),
    });
    const restored = restoreBackupSecrets(incoming, current);
    expect(restored.settings.aiOwnApiKey).toBe('new-own');
    expect(restored.settings.aiGeminiApiKey).toBe('new-gemini');
    expect(restored.settings.backupIncludeAiKeys).toBe(true);
  });

  it('returns the incoming state unchanged when there is no current state', () => {
    const incoming = makeState();
    expect(restoreBackupSecrets(incoming, null)).toBe(incoming);
  });

  it('has labels for the toggle in all three languages', () => {
    for (const lang of ['pt', 'en', 'es'] as const) {
      expect(translate(lang, 'more.includeAiKeys').length).toBeGreaterThan(0);
      expect(translate(lang, 'more.includeAiKeysHint').length).toBeGreaterThan(0);
    }
  });

  it('keeps the satoshi display preference in backups', () => {
    const state = makeState({ settings: makeSettings({ mainCurrency: 'BTC', btcInSats: true }) });
    expect(buildBackupSnapshot(state).settings.btcInSats).toBe(true);
    expect(makeState().settings.btcInSats).toBe(false);
    for (const lang of ['pt', 'en', 'es'] as const) {
      expect(translate(lang, 'btcToggle.aria').length).toBeGreaterThan(0);
      expect(translate(lang, 'btcToggle.bitcoin')).toBe('Bitcoin');
      expect(translate(lang, 'btcToggle.sats')).toBe('Sats');
    }
  });

  it('only keeps the sats preference when Bitcoin is the main currency', () => {
    expect(sanitizeSettings({ ...makeSettings(), mainCurrency: 'BTC', btcInSats: true }).btcInSats).toBe(true);
    expect(sanitizeSettings({ ...makeSettings(), mainCurrency: 'BRL', btcInSats: true }).btcInSats).toBe(false);
  });

  it('never exports app lock settings and keeps local lock on restore', () => {
    const locked = makeState({
      settings: makeSettings({
        appLockEnabled: true,
        appLockPinHash: 'sha256:abc',
        appLockPinSalt: 'salt',
        appLockBiometric: true,
        appLockCredentialId: 'credential',
      }),
    });
    const snapshot = buildBackupSnapshot(locked);
    expect(snapshot.settings.appLockEnabled).toBe(false);
    expect(snapshot.settings.appLockPinHash).toBe('');
    expect(snapshot.settings.appLockPinSalt).toBe('');
    expect(snapshot.settings.appLockBiometric).toBe(false);
    expect(snapshot.settings.appLockCredentialId).toBe('');
    expect(locked.settings.appLockEnabled).toBe(true);

    const incoming = makeState({
      settings: makeSettings({
        appLockEnabled: false,
        appLockPinHash: '',
        appLockPinSalt: '',
        appLockBiometric: false,
        appLockCredentialId: '',
      }),
    });
    const restored = restoreBackupSecrets(incoming, locked);
    expect(restored.settings.appLockEnabled).toBe(true);
    expect(restored.settings.appLockPinHash).toBe('sha256:abc');
    expect(restored.settings.appLockPinSalt).toBe('salt');
    expect(restored.settings.appLockBiometric).toBe(true);
    expect(restored.settings.appLockCredentialId).toBe('credential');
  });

  it('does not carry a lock from a backup onto a device without a lock', () => {
    const current = makeState();
    const incoming = makeState({
      settings: makeSettings({
        appLockEnabled: false,
        appLockPinHash: '',
        appLockPinSalt: '',
        appLockBiometric: false,
        appLockCredentialId: '',
      }),
    });
    const restored = restoreBackupSecrets(incoming, current);
    expect(restored.settings.appLockEnabled).toBe(false);
    expect(restored.settings.appLockPinHash).toBe('');
  });
});
