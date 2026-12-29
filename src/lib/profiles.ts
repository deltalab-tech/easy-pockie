import type { AppState } from '../types';
import { LEGACY_KEY_PREFIX } from './legacyNames';
import { isRecord, sanitizeState, stateLastModifiedAt } from './state';

const KEY_PREFIX = 'easy-pockie.';
/** Single-user data from before the app had several users. */
export const LEGACY_STORAGE_KEY = `${LEGACY_KEY_PREFIX}v1`;
export const PROFILES_INDEX_KEY = `${KEY_PREFIX}users.v1`;
export const USER_STATE_PREFIX = `${KEY_PREFIX}user.`;
export const DRIVE_SESSION_PREFIX = `${KEY_PREFIX}drive.`;
export const LOCK_ATTEMPTS_PREFIX = `${KEY_PREFIX}lock.`;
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

/** The same key as named by older versions of the app. */
export function legacyKey(key: string): string {
  return `${LEGACY_KEY_PREFIX}${key.slice(KEY_PREFIX.length)}`;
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

export function readProfilesIndex(storage: StorageLike): ProfilesIndex | null {
  return parseProfilesIndex(storage.getItem(PROFILES_INDEX_KEY)) ?? parseProfilesIndex(storage.getItem(legacyKey(PROFILES_INDEX_KEY)));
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
  storage.removeItem(legacyKey(userStateKey(id)));
}

export function parseProfileState(raw: string | null): AppState | null {
  if (!raw) return null;
  try {
    return sanitizeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Of two copies of the same user, the one changed last; a copy that cannot be read never wins over one that can. */
export function newerProfileCopy(current: string | null, legacy: string | null): string | null {
  if (!current || !legacy) return current || legacy;
  const legacyState = parseProfileState(legacy);
  if (!legacyState) return current;
  const currentState = parseProfileState(current);
  return currentState && stateLastModifiedAt(currentState) >= stateLastModifiedAt(legacyState) ? current : legacy;
}

/** Leaves the old copy in place unless the new one was written. */
function moveLegacyKey(storage: StorageLike, key: string, choose = (current: string | null, legacy: string) => current ?? legacy): void {
  const from = legacyKey(key);
  const legacy = storage.getItem(from);
  if (legacy === null) return;
  const current = storage.getItem(key);
  const value = choose(current, legacy);
  if (value !== current) {
    // Removed first because a full storage has no room for both copies.
    storage.removeItem(from);
    try {
      storage.setItem(key, value);
    } catch {
      storage.setItem(from, legacy);
      return;
    }
  }
  storage.removeItem(from);
}

/** Renames what older versions saved. A tab still running one of them may write the old names again, so this runs on every start. */
export function migrateLegacyKeys(storage: StorageLike): void {
  const legacyIndex = parseProfilesIndex(storage.getItem(legacyKey(PROFILES_INDEX_KEY)));
  if (!legacyIndex) return;
  for (const id of legacyIndex.order) {
    moveLegacyKey(storage, userStateKey(id), (current, legacy) => newerProfileCopy(current, legacy) ?? legacy);
    moveLegacyKey(storage, `${DRIVE_SESSION_PREFIX}${id}`);
    moveLegacyKey(storage, `${LOCK_ATTEMPTS_PREFIX}${id}`);
  }
  // Last, so an interrupted migration is completed on the next start.
  moveLegacyKey(storage, PROFILES_INDEX_KEY, (current, legacy) => {
    const index = parseProfilesIndex(current);
    if (!index) return legacy;
    const added = legacyIndex.order.filter((id) => !index.order.includes(id) && storage.getItem(userStateKey(id)) !== null);
    return added.length === 0 ? (current as string) : JSON.stringify({ ...index, order: [...index.order, ...added] });
  });
}

export function readProfileState(storage: StorageLike, id: string): AppState | null {
  return parseProfileState(storage.getItem(userStateKey(id)) ?? storage.getItem(legacyKey(userStateKey(id))));
}

export function loadProfiles(storage: StorageLike): LoadedProfiles {
  try {
    migrateLegacyKeys(storage);
  } catch {
    // Whatever was not renamed is still read by its old name.
  }
  const index = readProfilesIndex(storage);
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
