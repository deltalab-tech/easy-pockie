import type { AppState } from '../types';
import { isRecord, sanitizeState } from './state';

export const LEGACY_STORAGE_KEY = 'financas.easy-pockie.v1';
export const PROFILES_INDEX_KEY = 'financas.easy-pockie.users.v1';
export const USER_STATE_PREFIX = 'financas.easy-pockie.user.';
export const PROFILES_INDEX_VERSION = 1;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface UserProfile {
  id: string;
  state: AppState;
}

export interface ProfilesIndex {
  version: number;
  activeUserId: string | null;
  order: string[];
}

export interface LoadedProfiles {
  users: UserProfile[];
  activeUserId: string | null;
  migratedLegacy: boolean;
  /** Listed users whose saved data is missing here or cannot be read. Never dropped silently. */
  unreadableIds: string[];
}

export function userStateKey(id: string): string {
  return `${USER_STATE_PREFIX}${id}`;
}

export function createProfileId(existing: Iterable<string> = []): string {
  const taken = new Set(existing);
  let id = '';
  do {
    const random = Math.random().toString(36).slice(2, 10);
    id = `u-${Date.now().toString(36)}-${random}`;
  } while (taken.has(id));
  return id;
}

export function profileInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function parseProfilesIndex(raw: string | null): ProfilesIndex | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return null;
    if (data.version !== PROFILES_INDEX_VERSION || !Array.isArray(data.order)) return null;
    const order = Array.from(new Set(data.order.filter((id): id is string => typeof id === 'string' && id.length > 0)));
    const activeUserId = typeof data.activeUserId === 'string' && order.includes(data.activeUserId) ? data.activeUserId : null;
    return { version: PROFILES_INDEX_VERSION, activeUserId, order };
  } catch {
    return null;
  }
}

export function saveProfilesIndex(storage: StorageLike, index: ProfilesIndex): void {
  storage.setItem(
    PROFILES_INDEX_KEY,
    JSON.stringify({ version: PROFILES_INDEX_VERSION, activeUserId: index.activeUserId, order: index.order }),
  );
}

export function saveProfileState(storage: StorageLike, id: string, state: AppState): void {
  storage.setItem(userStateKey(id), JSON.stringify(state));
}

export function removeProfileState(storage: StorageLike, id: string): void {
  storage.removeItem(userStateKey(id));
}

export function readProfileState(storage: StorageLike, id: string): AppState | null {
  const raw = storage.getItem(userStateKey(id));
  if (!raw) return null;
  try {
    return sanitizeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function loadProfiles(storage: StorageLike): LoadedProfiles {
  const index = parseProfilesIndex(storage.getItem(PROFILES_INDEX_KEY));
  if (index) {
    const users: UserProfile[] = [];
    const unreadableIds: string[] = [];
    for (const id of index.order) {
      const state = readProfileState(storage, id);
      if (!state) unreadableIds.push(id);
      else if (state.settings.onboarded) users.push({ id, state });
    }
    const activeUserId = index.activeUserId && users.some((user) => user.id === index.activeUserId) ? index.activeUserId : null;
    return { users, activeUserId, migratedLegacy: false, unreadableIds };
  }

  try {
    const raw = storage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return { users: [], activeUserId: null, migratedLegacy: false, unreadableIds: [] };
    const state = sanitizeState(JSON.parse(raw));
    if (!state || !state.settings.onboarded) return { users: [], activeUserId: null, migratedLegacy: false, unreadableIds: [] };
    const id = createProfileId();
    const users = [{ id, state }];
    saveProfileState(storage, id, state);
    saveProfilesIndex(storage, { version: PROFILES_INDEX_VERSION, activeUserId: id, order: [id] });
    storage.removeItem(LEGACY_STORAGE_KEY);
    return { users, activeUserId: id, migratedLegacy: true, unreadableIds: [] };
  } catch {
    return { users: [], activeUserId: null, migratedLegacy: false, unreadableIds: [] };
  }
}
