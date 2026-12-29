import type { AppState } from '../types';
import { legacyKey, newerProfileCopy, parseProfileState, readProfileState, removeProfileState, saveProfileState, userStateKey, type StorageLike } from './profiles';
import { stateLastModifiedAt } from './state';

/** Larger storage used when `localStorage` (about 5 MB) is full. */
export interface OverflowStorage {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export type SaveResult = 'saved' | 'overflow' | 'failed';

const DB_NAME = 'easy-pockie';
const STORE = 'profiles';

export function createIndexedDbStorage(): OverflowStorage {
  let opening: Promise<IDBDatabase> | null = null;
  const open = () => {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('blocked'));
      // Some browsers never answer; the app must still open.
      setTimeout(() => reject(new Error('timeout')), 4000);
    }).catch((error) => {
      opening = null;
      throw error;
    });
    return opening;
  };
  const run = async <T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  };
  return {
    get: async (key) => {
      const value: unknown = await run('readonly', (store) => store.get(key));
      return typeof value === 'string' ? value : null;
    },
    put: async (key, value) => {
      await run('readwrite', (store) => store.put(value, key));
    },
    delete: async (key) => {
      await run('readwrite', (store) => store.delete(key));
    },
  };
}

export class ProfilePersistence {
  private readonly overflowed = new Set<string>();
  private readonly latest = new Map<string, number>();
  private queue: Promise<unknown> = Promise.resolve();
  private sequence = 0;

  constructor(
    private readonly local: StorageLike,
    private readonly overflow: OverflowStorage,
  ) {}

  /** Writes to `localStorage` right away and falls back to the larger storage when it is full. */
  save(id: string, state: AppState): Promise<SaveResult> {
    const ticket = ++this.sequence;
    this.latest.set(id, ticket);
    const isLatest = () => this.latest.get(id) === ticket;
    const key = userStateKey(id);
    try {
      saveProfileState(this.local, id, state);
      if (!this.overflowed.has(id)) return Promise.resolve('saved');
      return this.enqueue(async () => {
        if (isLatest()) {
          await this.overflow.delete(key);
          this.overflowed.delete(id);
        }
        return 'saved' as const;
      }).catch(() => 'saved' as const);
    } catch {
      this.overflowed.add(id);
      return this.enqueue(async () => {
        if (!isLatest()) return 'overflow' as const;
        await this.overflow.put(key, JSON.stringify(state));
        // The copy in localStorage is now outdated; removing it also frees room.
        if (isLatest()) removeProfileState(this.local, id);
        return 'overflow' as const;
      }).catch(() => 'failed' as const);
    }
  }

  /** Newest readable copy, whichever storage holds it. */
  async load(id: string): Promise<AppState | null> {
    const local = readProfileState(this.local, id);
    let stored: AppState | null = null;
    try {
      stored = parseProfileState(await this.readOverflow(id));
    } catch {
      stored = null;
    }
    if (!stored) return local;
    this.overflowed.add(id);
    return local && stateLastModifiedAt(local) >= stateLastModifiedAt(stored) ? local : stored;
  }

  /** Raw text, for rescuing data the app can no longer read. */
  async raw(id: string): Promise<string | null> {
    const local = this.local.getItem(userStateKey(id));
    if (local) return local;
    return this.readOverflow(id).catch(() => null);
  }

  remove(id: string): Promise<void> {
    this.latest.set(id, ++this.sequence);
    removeProfileState(this.local, id);
    this.overflowed.delete(id);
    return this.enqueue(async () => {
      await this.overflow.delete(userStateKey(id));
      await this.overflow.delete(legacyKey(userStateKey(id)));
    }).catch(() => undefined);
  }

  /** Also renames what older versions of the app saved. */
  private async readOverflow(id: string): Promise<string | null> {
    const key = userStateKey(id);
    const current = await this.overflow.get(key);
    const legacy = await this.overflow.get(legacyKey(key));
    if (!legacy) return current;
    const value = newerProfileCopy(current, legacy);
    try {
      if (value && value !== current) await this.overflow.put(key, value);
      await this.overflow.delete(legacyKey(key));
    } catch {
      // The old copy stays and is found again next time.
    }
    return value;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }
}
