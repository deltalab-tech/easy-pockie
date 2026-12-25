import { describe, expect, it } from 'vitest';
import type { AppState } from '../types';
import { createInitialState } from '../data/defaults';
import { translate } from './i18n';
import {
  LEGACY_STORAGE_KEY,
  PROFILES_INDEX_KEY,
  PROFILES_INDEX_VERSION,
  createProfileId,
  loadProfiles,
  parseProfilesIndex,
  profileInitials,
  removeProfileState,
  saveProfileState,
  saveProfilesIndex,
  userStateKey,
} from './profiles';

class MemoryStorage {
  private data = new Map<string, string>();

  getItem(key: string): string | null {
    return this.data.has(key) ? this.data.get(key)! : null;
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  keys(): string[] {
    return Array.from(this.data.keys());
  }
}

function onboardedState(userName: string): AppState {
  const state = createInitialState('BRL', 'pt');
  state.settings.onboarded = true;
  state.settings.userName = userName;
  return state;
}

describe('user profiles storage', () => {
  it('migrates the legacy single-user state into the first profile', () => {
    const storage = new MemoryStorage();
    const legacy = onboardedState('Ana');
    legacy.settings.theme = 'dark';
    storage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(legacy));

    const first = loadProfiles(storage);
    expect(first.migratedLegacy).toBe(true);
    expect(first.users).toHaveLength(1);
    expect(first.activeUserId).toBe(first.users[0].id);
    expect(first.users[0].state.settings.userName).toBe('Ana');
    expect(first.users[0].state.settings.theme).toBe('dark');
    expect(storage.getItem(LEGACY_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(PROFILES_INDEX_KEY)).not.toBeNull();
    expect(storage.getItem(userStateKey(first.users[0].id))).not.toBeNull();

    const second = loadProfiles(storage);
    expect(second.migratedLegacy).toBe(false);
    expect(second.users.map((profile) => profile.id)).toEqual([first.users[0].id]);
    expect(second.activeUserId).toBe(first.users[0].id);
    expect(second.users[0].state.settings.userName).toBe('Ana');
  });

  it('ignores a legacy state that never finished onboarding', () => {
    const storage = new MemoryStorage();
    const legacy = onboardedState('Rascunho');
    legacy.settings.onboarded = false;
    storage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(legacy));

    const loaded = loadProfiles(storage);
    expect(loaded.users).toEqual([]);
    expect(loaded.activeUserId).toBeNull();
    expect(loaded.migratedLegacy).toBe(false);
    expect(storage.getItem(LEGACY_STORAGE_KEY)).not.toBeNull();
  });

  it('round-trips multiple users and an explicit signed-out session', () => {
    const storage = new MemoryStorage();
    saveProfileState(storage, 'u-ana', onboardedState('Ana'));
    saveProfileState(storage, 'u-bruno', onboardedState('Bruno'));
    saveProfilesIndex(storage, { version: PROFILES_INDEX_VERSION, activeUserId: null, order: ['u-ana', 'u-bruno'] });

    const loggedOut = loadProfiles(storage);
    expect(loggedOut.users.map((profile) => profile.id)).toEqual(['u-ana', 'u-bruno']);
    expect(loggedOut.users.map((profile) => profile.state.settings.userName)).toEqual(['Ana', 'Bruno']);
    expect(loggedOut.activeUserId).toBeNull();

    saveProfilesIndex(storage, { version: PROFILES_INDEX_VERSION, activeUserId: 'u-bruno', order: ['u-ana', 'u-bruno'] });
    const active = loadProfiles(storage);
    expect(active.activeUserId).toBe('u-bruno');
    expect(active.users.map((profile) => profile.state.settings.userName)).toEqual(['Ana', 'Bruno']);
  });

  it('treats an existing index as authoritative and never resurrects the legacy key', () => {
    const storage = new MemoryStorage();
    storage.setItem(LEGACY_STORAGE_KEY, JSON.stringify(onboardedState('Antigo')));
    saveProfilesIndex(storage, { version: PROFILES_INDEX_VERSION, activeUserId: null, order: [] });

    const loaded = loadProfiles(storage);
    expect(loaded.users).toEqual([]);
    expect(loaded.activeUserId).toBeNull();
    expect(loaded.migratedLegacy).toBe(false);
    expect(storage.getItem(LEGACY_STORAGE_KEY)).not.toBeNull();
  });

  it('ignores an unknown active user and missing profile states', () => {
    const storage = new MemoryStorage();
    saveProfileState(storage, 'u-ana', onboardedState('Ana'));
    saveProfilesIndex(storage, {
      version: PROFILES_INDEX_VERSION,
      activeUserId: 'u-ghost',
      order: ['u-ana', 'u-sumiu'],
    });

    const loaded = loadProfiles(storage);
    expect(loaded.users.map((profile) => profile.id)).toEqual(['u-ana']);
    expect(loaded.activeUserId).toBeNull();
  });

  it('parses only valid index documents', () => {
    expect(parseProfilesIndex(null)).toBeNull();
    expect(parseProfilesIndex('not json')).toBeNull();
    expect(parseProfilesIndex(JSON.stringify({ version: 2, activeUserId: null, order: [] }))).toBeNull();
    expect(parseProfilesIndex(JSON.stringify({ version: 1, activeUserId: null, order: 'x' }))).toBeNull();
    expect(
      parseProfilesIndex(JSON.stringify({ version: 1, activeUserId: 'u-b', order: ['u-a', 'u-b', 'u-a', 7] })),
    ).toEqual({ version: 1, activeUserId: 'u-b', order: ['u-a', 'u-b'] });
    expect(parseProfilesIndex(JSON.stringify({ version: 1, activeUserId: 'u-x', order: ['u-a'] }))).toEqual({
      version: 1,
      activeUserId: null,
      order: ['u-a'],
    });
  });

  it('creates unique profile ids', () => {
    const taken = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const id = createProfileId(taken);
      expect(id.startsWith('u-')).toBe(true);
      expect(taken.has(id)).toBe(false);
      taken.add(id);
    }
  });

  it('builds initials from display names', () => {
    expect(profileInitials('')).toBe('?');
    expect(profileInitials('   ')).toBe('?');
    expect(profileInitials('Ana')).toBe('AN');
    expect(profileInitials('Ana Maria')).toBe('AM');
    expect(profileInitials('  ana   maria   clara ')).toBe('AC');
  });

  it('removes only the selected profile state', () => {
    const storage = new MemoryStorage();
    saveProfileState(storage, 'u-ana', onboardedState('Ana'));
    saveProfileState(storage, 'u-bruno', onboardedState('Bruno'));

    removeProfileState(storage, 'u-ana');
    expect(storage.getItem(userStateKey('u-ana'))).toBeNull();
    expect(storage.getItem(userStateKey('u-bruno'))).not.toBeNull();
    expect(storage.keys()).toEqual([userStateKey('u-bruno')]);
  });

  it('erases AI keys, Gemini credentials and Drive settings together with the profile', () => {
    const storage = new MemoryStorage();
    const ana = onboardedState('Ana');
    ana.settings.aiOwnApiKey = 'own-key';
    ana.settings.aiGeminiApiKey = 'gemini-key';
    ana.settings.driveClientId = 'drive-client';
    ana.settings.driveLastSyncedAt = 12345;
    const bruno = onboardedState('Bruno');
    bruno.settings.aiOwnApiKey = 'bruno-key';
    saveProfileState(storage, 'u-ana', ana);
    saveProfileState(storage, 'u-bruno', bruno);
    saveProfilesIndex(storage, { version: PROFILES_INDEX_VERSION, activeUserId: 'u-ana', order: ['u-ana', 'u-bruno'] });

    removeProfileState(storage, 'u-ana');
    saveProfilesIndex(storage, { version: PROFILES_INDEX_VERSION, activeUserId: null, order: ['u-bruno'] });

    const raw = storage.getItem(userStateKey('u-ana'));
    expect(raw).toBeNull();
    const loaded = loadProfiles(storage);
    expect(loaded.users.map((profile) => profile.id)).toEqual(['u-bruno']);
    expect(loaded.activeUserId).toBeNull();
    const kept = loaded.users[0]?.state.settings;
    expect(kept?.aiOwnApiKey).toBe('bruno-key');
    expect(kept?.aiGeminiApiKey).toBe('');
    expect(kept?.driveClientId).toBe('');
    expect(kept?.driveLastSyncedAt).toBeNull();
  });

  it('has user, profile and drive labels in all three languages', () => {
    expect(translate('pt', 'type.transfer')).toBe('Transferência');
    expect(translate('en', 'type.transfer')).toBe('Transfer');
    expect(translate('es', 'type.transfer')).toBe('Transferencia');
    for (const lang of ['pt', 'en', 'es'] as const) {
      expect(translate(lang, 'more.profile').length).toBeGreaterThan(0);
      expect(translate(lang, 'drive.deleteBackup').length).toBeGreaterThan(0);
      expect(translate(lang, 'drive.deleteDone').length).toBeGreaterThan(0);
      expect(translate(lang, 'receipt.attach').length).toBeGreaterThan(0);
      expect(translate(lang, 'receipt.remove').length).toBeGreaterThan(0);
    }
  });

  it('has user and onboarding labels in all three languages', () => {
    for (const lang of ['pt', 'en', 'es'] as const) {
      expect(translate(lang, 'users.chooseTitle').length).toBeGreaterThan(0);
      expect(translate(lang, 'users.create').length).toBeGreaterThan(0);
      expect(translate(lang, 'users.logout').length).toBeGreaterThan(0);
      expect(translate(lang, 'users.deleteMessage', { name: 'Ana' })).toContain('Ana');
      expect(translate(lang, 'onboarding.newUserTag').length).toBeGreaterThan(0);
      expect(translate(lang, 'onboarding.cancel').length).toBeGreaterThan(0);
    }
  });
});
