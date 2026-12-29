import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppState } from '../types';
import { createInitialState, defaultAccounts, localizeState, sampleState } from '../data/defaults';
import { buildBackupSnapshot, restoreBackupSecrets, serializeBackup } from './backup';
import { decryptBackup, deriveBackupKey, verifyBackupPassword, encryptBackup, isEncryptedBackup } from './backupCrypto';
import { CURRENCIES } from './currencies';
import { LANGUAGES, setLanguage, translate } from './i18n';
import { parseStatement } from './importers';
import { sanitizeState } from './state';
import { entriesToCsv, totalBalanceMain } from './stats';

const reload = (state: AppState) => sanitizeState(JSON.parse(JSON.stringify(state)))!;

afterEach(() => {
  setLanguage('en');
  vi.unstubAllGlobals();
});

describe('currency codes', () => {
  it('keeps every supported currency after reloading', () => {
    for (const { code } of CURRENCIES) {
      const state = createInitialState(code, 'pt');
      state.settings.enabledCurrencies = CURRENCIES.map((currency) => currency.code);
      state.accounts = defaultAccounts(code, 'pt');
      const saved = reload(state);
      expect(saved.settings.mainCurrency).toBe(code);
      expect(saved.settings.enabledCurrencies).toHaveLength(CURRENCIES.length);
      expect(saved.accounts.every((account) => account.currency === code)).toBe(true);
    }
  });
});

describe('regional settings', () => {
  it('writes the same backup whatever the language in use', async () => {
    const state = sampleState('BRL', 'pt');
    const files = [];
    for (const lang of LANGUAGES) {
      setLanguage(lang);
      files.push(await serializeBackup(state));
    }
    expect(new Set(files).size).toBe(1);
  });

  it('restores a backup from a device with another language and currency', () => {
    const source = sampleState('BRL', 'pt');
    source.settings.rates = { BRL: 1, USD: 5 };
    const current = createInitialState('USD', 'en');
    current.settings.rates = { USD: 1, BRL: 0.2 };
    setLanguage('en');
    const restored = restoreBackupSecrets(reload(buildBackupSnapshot(source)), current);
    const shown = localizeState(restored, restored.settings.language);
    expect([shown.settings.language, shown.settings.mainCurrency, shown.settings.rates.USD]).toEqual(['en', 'BRL', 5]);
    expect(shown.entries.map((entry) => [entry.date, entry.amount])).toEqual(source.entries.map((entry) => [entry.date, entry.amount]));
    expect(totalBalanceMain(shown.accounts, shown.entries, shown.settings)).toBeCloseTo(totalBalanceMain(source.accounts, source.entries, source.settings));
    expect(shown.entries[0].description).toBe(translate('en', 'sample.salary'));
  });

  it('exports CSV dates that read the same everywhere', () => {
    const state = sampleState('BRL', 'pt');
    for (const lang of LANGUAGES) {
      const parsed = parseStatement(entriesToCsv(state, lang), 'x.csv', { defaultDateOrder: 'mdy' });
      expect(parsed.dateOrder).toBeUndefined();
      expect(parsed.transactions.map((tx) => tx.date)).toEqual(state.entries.map((entry) => entry.date).sort());
    }
  });
});

describe('backup password', () => {
  const secret = 'long and secret phrase';

  it('encrypts the backup and opens it only with the right password', async () => {
    const state = sampleState('BRL', 'pt');
    state.settings.backupKey = await deriveBackupKey(secret, undefined, 1000);
    const text = await serializeBackup(state);
    expect(text).not.toContain('sample-1');
    expect(text).not.toContain(state.settings.backupKey.key);
    const file = JSON.parse(text);
    expect(isEncryptedBackup(file)).toBe(true);
    const open = async (password: string) => decryptBackup(file, await deriveBackupKey(password, file.kdf.salt, file.kdf.iterations));
    expect(await open('some other password')).toBeNull();
    const opened = JSON.parse((await open(secret))!);
    expect(opened.entries).toHaveLength(state.entries.length);
    expect(opened.settings.backupKey).toBeNull();
  });

  it('never repeats the encrypted output and detects changes', async () => {
    const key = await deriveBackupKey(secret, undefined, 1000);
    const [first, second] = [JSON.parse(await encryptBackup('naïve café', key)), JSON.parse(await encryptBackup('naïve café', key))];
    expect(first.data).not.toBe(second.data);
    expect(await decryptBackup(first, key)).toBe('naïve café');
    first.data = (first.data[0] === 'A' ? 'B' : 'A') + first.data.slice(1);
    expect(await decryptBackup(first, key)).toBeNull();
  });

  it('accepts the same password in either accent encoding', async () => {
    const composed = await deriveBackupKey('café crème!', undefined, 1000);
    expect(await deriveBackupKey('café crème!'.normalize('NFD'), composed.salt, 1000)).toEqual(composed);
    expect(await verifyBackupPassword('café crème!'.normalize('NFD'), composed)).toBe(true);
    expect(await verifyBackupPassword('cafe creme!', composed)).toBe(false);
  });

  it('uses a strong key by default and refuses files asking for absurd work', async () => {
    const key = await deriveBackupKey(secret);
    expect(key.iterations).toBe(600_000);
    const file = JSON.parse(await encryptBackup('{}', key));
    file.kdf.iterations = 1e12;
    expect(isEncryptedBackup(file)).toBe(false);
  });

  it('does not write an open backup when encryption is unavailable', async () => {
    const state = sampleState('BRL', 'pt');
    state.settings.backupKey = await deriveBackupKey(secret, undefined, 1000);
    vi.stubGlobal('crypto', {});
    await expect(serializeBackup(state)).rejects.toThrow();
  });

  it("keeps the device's password when a file is imported", () => {
    const current = createInitialState('BRL', 'pt');
    current.settings.backupKey = { key: 'AAAA', salt: 'BBBB', iterations: 1000 };
    const incoming = createInitialState('BRL', 'pt');
    incoming.settings.backupKey = { key: 'CCCC', salt: 'DDDD', iterations: 1000 };
    expect(restoreBackupSecrets(incoming, current).settings.backupKey).toEqual(current.settings.backupKey);
    expect(reload(current).settings.backupKey).toEqual(current.settings.backupKey);
  });
});
