import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Account, AppState, Budget, Category, Entry, EntryStatus, ImportRecord, Receipt, Recurring, Tag, ThemeMode } from './types';
import { createInitialState, defaultAccounts, localizeState, sampleState } from './data/defaults';
import { defaultRatesFor, CURRENCIES, roundAmount, setBitcoinInSats } from './lib/currencies';
import {
  advanceOccurrence,
  anchorDayOf,
  applyDueRecurring,
  createEntryFromRecurring,
  nextOccurrenceAfter,
  recurringEntriesForRange,
  recurringMaterializationWindow,
  recurringOccurrenceDates,
} from './lib/recurring';
import { applyDueCardInvoices } from './lib/creditCard';
import { todayISO } from './lib/date';
import { uid } from './lib/stats';
import { buildRatesFromUsdQuotes, fetchYahooQuotes, mergeRates } from './lib/rates';
import { buildBackupSnapshot, normalizeCardAccountsForBackup, restoreBackupSecrets } from './lib/backup';
import { lockSettingsOf, normalizeAutoLockDelay } from './lib/appLock';
import { detectBrowserLanguage, detectSupportedBrowserLanguage, getLanguage, getLocale, normalizeLanguage, setLanguage, tr, translate, type Language } from './lib/i18n';
import { sanitizeState, stateLastModifiedAt } from './lib/state';
import {
  LEGACY_STORAGE_KEY,
  PROFILES_INDEX_VERSION,
  createProfileId,
  loadProfiles,
  removeProfileState,
  saveProfileState,
  saveProfilesIndex,
  type UserProfile,
} from './lib/profiles';
import {
  DriveError,
  clearStoredDriveSession,
  deleteBackupFromDrive,
  downloadBackupFromDrive,
  fetchGoogleEmail,
  getDriveBackupMeta,
  loadDriveSession,
  requestDriveToken,
  revokeDriveToken,
  saveDriveSession,
  uploadBackupToDrive,
  type DriveToken,
  type StoredDriveSession,
} from './lib/drive';

export interface ActionResult {
  ok: boolean;
  error?: string;
}

export interface DriveCompare {
  localModifiedAt: number | null;
  remoteModifiedAt: number | null;
  remoteNewer: boolean;
}

export interface DriveState {
  connected: boolean;
  email: string | null;
  connecting: boolean;
  syncing: boolean;
  needsReconnect: boolean;
  compare: DriveCompare | null;
}

export interface RatesState {
  loading: boolean;
  error: string | null;
  updatedAt: number | null;
  source: string;
}

export interface ImportCommitResult extends ActionResult {
  imported?: number;
  skipped?: number;
}

export interface UserSummary {
  id: string;
  name: string;
  isActive: boolean;
  appLockEnabled: boolean;
  appLockPinHash: string;
  appLockPinSalt: string;
  appLockBiometric: boolean;
  appLockCredentialId: string;
}

export interface StoreValue {
  state: AppState;
  hydrated: boolean;
  users: UserSummary[];
  needsOnboarding: boolean;
  canCancelOnboarding: boolean;
  cancelOnboarding: () => void;
  startNewUser: () => void;
  loggedOut: boolean;
  locked: boolean;
  lockApp: () => void;
  unlockApp: () => void;
  enterUser: (userId: string) => void;
  logout: () => void;
  deleteActiveUser: () => void;
  drive: DriveState;
  rates: RatesState;
  refreshRates: () => Promise<ActionResult>;
  connectDrive: () => Promise<ActionResult>;
  disconnectDrive: () => void;
  pushDrive: () => Promise<ActionResult>;
  pullDrive: () => Promise<ActionResult>;
  deleteDriveBackup: () => Promise<ActionResult>;
  clearDriveCompare: () => void;
  setState: (updater: (prev: AppState) => AppState) => void;
  completeOnboarding: (options: { userName: string; mainCurrency: string; sample: boolean; language?: Language }) => void;
  saveEntry: (entry: Entry) => void;
  setEntryStatus: (id: string, status: EntryStatus) => void;
  deleteEntry: (id: string) => void;
  deleteEntryScope: (id: string, scope: 'single' | 'following' | 'all') => void;
  saveAccount: (account: Account) => void;
  moveAccount: (id: string, direction: -1 | 1) => void;
  deleteAccount: (id: string) => ActionResult;
  saveCategory: (category: Category) => void;
  deleteCategory: (id: string) => ActionResult;
  saveTag: (tag: Tag) => void;
  deleteTag: (id: string) => void;
  saveBudget: (budget: Budget) => void;
  deleteBudget: (id: string) => void;
  saveRecurring: (rec: Recurring) => void;
  createRecurringSeries: (rec: Recurring, firstEntry: Entry) => void;
  updateRecurringSeries: (rec: Recurring, keepEntryId?: string) => void;
  deleteRecurring: (id: string) => void;
  deleteRecurringWithScope: (id: string, includeFutureEntries: boolean) => void;
  setRecurringActive: (id: string, active: boolean) => void;
  runRecurringNow: (id: string) => void;
  saveReceipt: (receipt: Receipt) => void;
  deleteReceipt: (id: string) => void;
  commitImport: (entries: Entry[], record: Omit<ImportRecord, 'id' | 'importedAt' | 'count'>) => ImportCommitResult;
  deleteImportRecord: (importId: string, deleteEntryIds: string[]) => void;
  updateSettings: (patch: Partial<AppState['settings']>) => void;
  changeMainCurrency: (code: string) => void;
  setRate: (code: string, rate: number) => void;
  setEnabledCurrencies: (codes: string[]) => void;
  applyRecurring: () => number;
  importState: (raw: string) => ActionResult;
  resetAll: (sample: boolean) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

function stateSignature(state: AppState | null): string {
  if (!state) return '';
  const { settings, ...rest } = state;
  return JSON.stringify({
    ...rest,
    settings: {
      ...settings,
      driveLastSyncedAt: null,
      ratesUpdatedAt: null,
      ratesSource: '',
      appLockEnabled: false,
      appLockPinHash: '',
      appLockPinSalt: '',
      appLockBiometric: false,
      appLockCredentialId: '',
      appLockAutoLockMs: 0,
      driveReconnectNoticeDismissed: false,
      hideValuesByDefault: true,
      dataUpdatedAt: null,
    },
  });
}

function contentSignature(state: AppState): string {
  const { settings, ...rest } = state;
  return JSON.stringify({
    ...rest,
    settings: {
      onboarded: settings.onboarded,
      userName: settings.userName,
      mainCurrency: settings.mainCurrency,
      enabledCurrencies: settings.enabledCurrencies,
      btcInSats: settings.btcInSats,
      theme: settings.theme,
      language: settings.language,
      virtualKeypad: settings.virtualKeypad,
      driveClientId: settings.driveClientId,
      driveAutoSync: settings.driveAutoSync,
      aiProvider: settings.aiProvider,
      aiReceiptConsent: settings.aiReceiptConsent,
      aiConsistencyConsent: settings.aiConsistencyConsent,
      aiEvaluationConsent: settings.aiEvaluationConsent,
      aiOwnBaseUrl: settings.aiOwnBaseUrl,
      aiOwnApiKey: settings.aiOwnApiKey,
      aiOwnModel: settings.aiOwnModel,
      backupIncludeAiKeys: settings.backupIncludeAiKeys,
      sampleDataActive: settings.sampleDataActive,
    },
  });
}

function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function driveErrorMessage(error: unknown, fallbackKey: 'drive.errorConnect' | 'drive.errorSync'): string {
  if (error instanceof DriveError) {
    if (error.code === 'script') return tr('drive.errorScript');
    if (error.code === 'cancelled') return tr('drive.errorCancelled');
    if (error.code === 'denied') return tr('drive.errorDenied');
    if (error.code === 'auth') return tr('drive.errorAuth');
  }
  const detail = error instanceof Error ? error.message : String(error);
  return tr(fallbackKey, { error: detail });
}

function makeDraft(lang: Language): AppState {
  const fresh = createInitialState(detectMainCurrency(), lang);
  fresh.settings.onboarded = false;
  return fresh;
}

function applyAutomations(state: AppState, today: string, now: number = Date.now()): { state: AppState; created: number } {
  const recurring = applyDueRecurring(state, today, now);
  const invoices = applyDueCardInvoices(recurring.state, today, now);
  return { state: invoices.state, created: recurring.created + invoices.created };
}

function pruneRemovedReceipts(prev: AppState, remainingEntries: Entry[], removedEntries: Entry[]): AppState['receipts'] {
  const removedReceiptIds = new Set(
    removedEntries.map((entry) => entry.receiptId).filter((receiptId): receiptId is string => Boolean(receiptId)),
  );
  if (removedReceiptIds.size === 0) return prev.receipts;
  const stillUsed = new Set(
    remainingEntries.map((entry) => entry.receiptId).filter((receiptId): receiptId is string => Boolean(receiptId)),
  );
  return prev.receipts.filter((receipt) => !removedReceiptIds.has(receipt.id) || stillUsed.has(receipt.id));
}

function createRecurringSeriesState(prev: AppState, rec: Recurring, firstEntry: Entry, today: string, now: number): AppState {
  const futureEntries = recurringEntriesForRange(rec, prev, firstEntry.date, today, now).map((entry) => {
    if (firstEntry.location && !entry.location) return { ...entry, location: firstEntry.location };
    return entry;
  });
  const first: Entry = { ...firstEntry, recurringId: rec.id };
  if (first.date > today) first.status = 'pending';
  const nextDate = first.date > today ? first.date : nextOccurrenceAfter(rec, first.date);
  const storedRec: Recurring = { ...rec, nextDate };
  return {
    ...prev,
    recurring: [...prev.recurring, storedRec],
    entries: [...prev.entries, first, ...futureEntries],
  };
}

function rescheduleRecurringState(
  prev: AppState,
  rec: Recurring,
  today: string,
  now: number,
  keepEntryId?: string,
): AppState {
  const existing = prev.recurring.find((item) => item.id === rec.id);
  if (!existing) return prev;
  const keepEntry = keepEntryId
    ? prev.entries.find((entry) => entry.id === keepEntryId && entry.recurringId === rec.id)
    : undefined;
  const scheduledDates =
    keepEntry && keepEntry.date > today && rec.active
      ? new Set(recurringOccurrenceDates(rec, today, recurringMaterializationWindow(rec, today)))
      : new Set<string>();
  const keepId = keepEntry && (keepEntry.date <= today || scheduledDates.has(keepEntry.date)) ? keepEntry.id : null;
  const removedFuture = prev.entries.filter(
    (entry) => entry.recurringId === rec.id && entry.date > today && entry.id !== keepId,
  );
  const removeIds = new Set(removedFuture.map((entry) => entry.id));
  const remainingEntries = prev.entries.filter((entry) => !removeIds.has(entry.id));
  const base: AppState = {
    ...prev,
    entries: remainingEntries,
    receipts: pruneRemovedReceipts(prev, remainingEntries, removedFuture),
  };
  const existingFutureDates = new Set(
    remainingEntries
      .filter((entry) => entry.recurringId === rec.id && entry.date > today)
      .map((entry) => entry.date),
  );
  const generatedFuture = rec.active
    ? recurringEntriesForRange(rec, base, today, today, now).filter((entry) => !existingFutureDates.has(entry.date))
    : [];
  const futureDates = [
    ...existingFutureDates,
    ...generatedFuture.map((entry) => entry.date),
  ].sort();
  const nextDate = rec.active
    ? (futureDates[0] ?? nextOccurrenceAfter(rec, today))
    : nextOccurrenceAfter(rec, today);
  const storedRec: Recurring = { ...rec, nextDate };
  return {
    ...base,
    recurring: prev.recurring.map((item) => (item.id === rec.id ? storedRec : item)),
    entries: [...base.entries, ...generatedFuture],
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [creatingNewUser, setCreatingNewUser] = useState(false);
  const [draft, setDraft] = useState<AppState>(() => makeDraft(detectBrowserLanguage()));
  const [hydrated, setHydrated] = useState(false);
  const [driveToken, setDriveToken] = useState<DriveToken | null>(null);
  const [driveEmail, setDriveEmail] = useState<string | null>(null);
  const [driveConnecting, setDriveConnecting] = useState(false);
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [driveNeedsReconnect, setDriveNeedsReconnect] = useState(false);
  const [driveCompare, setDriveCompare] = useState<DriveCompare | null>(null);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [appUnlocked, setAppUnlocked] = useState(false);

  const profilesRef = useRef(profiles);
  const activeUserIdRef = useRef(activeUserId);
  const creatingNewUserRef = useRef(creatingNewUser);
  const draftRef = useRef(draft);
  const stateRef = useRef<AppState | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const driveTokenRef = useRef<DriveToken | null>(null);
  const driveEmailRef = useRef<string | null>(null);
  const driveNeedsReconnectRef = useRef(false);
  const driveCompareRef = useRef<DriveCompare | null>(null);
  const driveUserIdRef = useRef<string | null>(null);
  const driveSessionKnownRef = useRef(false);
  const driveRefreshRef = useRef<Promise<DriveToken | null> | null>(null);
  const driveSyncingRef = useRef(false);
  const ratesInFlightRef = useRef(false);
  const lastSyncedSignatureRef = useRef<string | null>(null);

  profilesRef.current = profiles;
  activeUserIdRef.current = activeUserId;
  creatingNewUserRef.current = creatingNewUser;
  draftRef.current = draft;
  driveTokenRef.current = driveToken;
  driveEmailRef.current = driveEmail;
  driveNeedsReconnectRef.current = driveNeedsReconnect;
  driveCompareRef.current = driveCompare;

  const onboarding = profiles.length === 0 || creatingNewUser;
  const activeProfile = onboarding ? null : (profiles.find((profile) => profile.id === activeUserId) ?? null);
  const state = activeProfile ? activeProfile.state : draft;
  const loggedOut = !onboarding && profiles.length > 0 && activeProfile === null;
  const locked = Boolean(activeProfile && activeProfile.state.settings.appLockEnabled && !appUnlocked);
  stateRef.current = state;
  setBitcoinInSats(state.settings.btcInSats);

  const persistDriveSession = useCallback((userId: string, token: DriveToken | null, email: string | null) => {
    if (!userId) return;
    try {
      if (token) {
        saveDriveSession(localStorage, userId, { accessToken: token.accessToken, expiresAt: token.expiresAt, email });
      } else {
        saveDriveSession(localStorage, userId, { accessToken: '', expiresAt: 0, email });
      }
    } catch {
      return;
    }
  }, []);

  const applyFreshDriveToken = useCallback((userId: string, token: DriveToken, email: string | null) => {
    driveUserIdRef.current = userId;
    driveTokenRef.current = token;
    driveSessionKnownRef.current = true;
    driveEmailRef.current = email;
    driveNeedsReconnectRef.current = false;
    setDriveToken(token);
    setDriveEmail(email);
    setDriveNeedsReconnect(false);
    persistDriveSession(userId, token, email);
  }, [persistDriveSession]);

  const applyDriveSession = useCallback((userId: string, session: StoredDriveSession | null) => {
    driveUserIdRef.current = userId;
    lastSyncedSignatureRef.current = null;
    if (!session) {
      driveTokenRef.current = null;
      driveSessionKnownRef.current = false;
      driveEmailRef.current = null;
      driveNeedsReconnectRef.current = false;
      setDriveToken(null);
      setDriveEmail(null);
      setDriveNeedsReconnect(false);
      return;
    }
    const valid = Boolean(session.accessToken && session.expiresAt > Date.now());
    const token = valid ? { accessToken: session.accessToken, expiresAt: session.expiresAt } : null;
    driveTokenRef.current = token;
    driveSessionKnownRef.current = true;
    driveEmailRef.current = session.email;
    driveNeedsReconnectRef.current = !valid;
    setDriveToken(token);
    setDriveEmail(session.email);
    setDriveNeedsReconnect(!valid);
  }, []);

  const markDriveReconnect = useCallback((userId: string) => {
    const email = driveEmailRef.current;
    driveTokenRef.current = null;
    driveSessionKnownRef.current = true;
    driveUserIdRef.current = userId;
    driveNeedsReconnectRef.current = true;
    setDriveToken(null);
    setDriveNeedsReconnect(true);
    persistDriveSession(userId, null, email);
  }, [persistDriveSession]);

  const clearDriveCompare = useCallback(() => {
    driveCompareRef.current = null;
    setDriveCompare(null);
  }, []);

  const releaseDriveSession = useCallback(() => {
    driveRefreshRef.current = null;
    driveTokenRef.current = null;
    driveUserIdRef.current = null;
    driveSessionKnownRef.current = false;
    driveEmailRef.current = null;
    driveNeedsReconnectRef.current = false;
    lastSyncedSignatureRef.current = null;
    driveCompareRef.current = null;
    setDriveToken(null);
    setDriveEmail(null);
    setDriveNeedsReconnect(false);
    setDriveCompare(null);
  }, []);

  const renewDriveToken = useCallback(async (force = false): Promise<DriveToken | null> => {
    const userId = driveUserIdRef.current ?? activeUserIdRef.current;
    if (!userId || userId !== activeUserIdRef.current) return null;
    if (!driveSessionKnownRef.current) return null;
    const profile = profilesRef.current.find((item) => item.id === userId);
    const clientId = profile?.state.settings.driveClientId.trim() ?? '';
    if (!clientId) return null;
    const current = driveTokenRef.current;
    if (!force && current && current.expiresAt > Date.now() + 60_000) return current;
    if (driveRefreshRef.current) return driveRefreshRef.current;
    const task = (async (): Promise<DriveToken | null> => {
      try {
        const token = await requestDriveToken(clientId, { silent: true });
        if (userId !== activeUserIdRef.current) return null;
        applyFreshDriveToken(userId, token, driveEmailRef.current);
        return token;
      } catch {
        return null;
      }
    })();
    driveRefreshRef.current = task;
    try {
      const token = await task;
      if (!token && userId === activeUserIdRef.current && isBrowserOnline()) {
        const existing = driveTokenRef.current;
        if (!existing || existing.expiresAt <= Date.now()) markDriveReconnect(userId);
      }
      return token;
    } finally {
      if (driveRefreshRef.current === task) driveRefreshRef.current = null;
    }
  }, [applyFreshDriveToken, markDriveReconnect]);

  const runDriveOperation = useCallback(async <T,>(operation: (accessToken: string) => Promise<T>): Promise<T> => {
    const userId = activeUserIdRef.current;
    if (!userId) throw new DriveError('auth', 'No active user');
    const known = driveSessionKnownRef.current && driveUserIdRef.current === userId;
    let token = known ? driveTokenRef.current : null;
    if (!token || token.expiresAt <= Date.now() + 30_000) {
      const renewed = await renewDriveToken(false);
      if (renewed) token = renewed;
    }
    if (!token || token.expiresAt <= Date.now()) {
      if (userId === activeUserIdRef.current && isBrowserOnline()) markDriveReconnect(userId);
      throw new DriveError('auth', 'Session expired');
    }
    try {
      return await operation(token.accessToken);
    } catch (error) {
      if (error instanceof DriveError && error.code === 'auth') {
        const renewed = await renewDriveToken(true);
        if (renewed && userId === activeUserIdRef.current) {
          try {
            return await operation(renewed.accessToken);
          } catch (retryError) {
            if (retryError instanceof DriveError && retryError.code === 'auth' && userId === activeUserIdRef.current && isBrowserOnline()) {
              markDriveReconnect(userId);
            }
            throw retryError;
          }
        }
        if (userId === activeUserIdRef.current && isBrowserOnline()) markDriveReconnect(userId);
      }
      throw error;
    }
  }, [markDriveReconnect, renewDriveToken]);

  useEffect(() => {
    let loaded: { users: UserProfile[]; activeUserId: string | null } = { users: [], activeUserId: null };
    try {
      loaded = loadProfiles(localStorage);
    } catch {
      loaded = { users: [], activeUserId: null };
    }
    let nextLang = detectBrowserLanguage();
    let users = loaded.users;
    const activeId = loaded.activeUserId;
    if (users.length > 0) {
      const langSource = (activeId ? users.find((profile) => profile.id === activeId) : undefined) ?? users[0];
      nextLang = langSource.state.settings.language;
      if (activeId) {
        users = users.map((profile) => {
          if (profile.id !== activeId) return profile;
          const localized = localizeState(profile.state, nextLang);
          return { ...profile, state: applyAutomations(localized, todayISO()).state };
        });
      }
    }
    setLanguage(nextLang);
    setDraft(makeDraft(nextLang));
    setProfiles(users);
    setActiveUserId(users.length > 0 ? activeId : null);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || creatingNewUser || !activeUserId) return;
    const profile = profilesRef.current.find((item) => item.id === activeUserId);
    if (!profile || !profile.state.settings.onboarded) return;
    if (driveUserIdRef.current === activeUserId) return;
    let stored: StoredDriveSession | null = null;
    try {
      stored = loadDriveSession(localStorage, activeUserId);
    } catch {
      stored = null;
    }
    applyDriveSession(activeUserId, stored);
    if (stored && !(stored.accessToken && stored.expiresAt > Date.now() + 5 * 60_000)) {
      void renewDriveToken(false);
    }
  }, [hydrated, activeUserId, creatingNewUser, applyDriveSession, renewDriveToken]);

  useEffect(() => {
    if (!hydrated || !activeUserId || creatingNewUser) return;
    const maybeRenew = () => {
      if (document.visibilityState === 'hidden') return;
      if (driveUserIdRef.current !== activeUserIdRef.current) return;
      if (!driveSessionKnownRef.current || driveNeedsReconnectRef.current) return;
      const token = driveTokenRef.current;
      if (!token) return;
      if (token.expiresAt > Date.now() + 5 * 60_000) return;
      void renewDriveToken(false);
    };
    const timer = window.setInterval(maybeRenew, 60_000);
    document.addEventListener('visibilitychange', maybeRenew);
    window.addEventListener('focus', maybeRenew);
    window.addEventListener('online', maybeRenew);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', maybeRenew);
      window.removeEventListener('focus', maybeRenew);
      window.removeEventListener('online', maybeRenew);
    };
  }, [hydrated, activeUserId, creatingNewUser, driveToken, renewDriveToken]);

  useEffect(() => {
    if (creatingNewUser || profiles.length === 0) return;
    setLanguage(state.settings.language);
  }, [state.settings.language, creatingNewUser, profiles.length]);

  useEffect(() => {
    if (!hydrated || creatingNewUser || !activeUserId) return;
    const profile = profiles.find((item) => item.id === activeUserId);
    if (!profile) return;
    try {
      saveProfileState(localStorage, activeUserId, profile.state);
    } catch {
      return;
    }
  }, [hydrated, profiles, activeUserId, creatingNewUser]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      saveProfilesIndex(localStorage, {
        version: PROFILES_INDEX_VERSION,
        activeUserId: profiles.length > 0 ? activeUserId : null,
        order: profiles.map((profile) => profile.id),
      });
    } catch {
      return;
    }
  }, [hydrated, profiles, activeUserId]);

  const setState = useCallback((updater: (prev: AppState) => AppState) => {
    const apply = (prev: AppState): AppState => {
      const next = updater(prev);
      if (next === prev) return next;
      if (contentSignature(next) === contentSignature(prev)) return next;
      return { ...next, settings: { ...next.settings, dataUpdatedAt: Date.now() } };
    };
    if (creatingNewUserRef.current || profilesRef.current.length === 0) {
      setDraft((prev) => apply(prev));
      return;
    }
    const id = activeUserIdRef.current;
    if (!id) return;
    setProfiles((prev) => prev.map((profile) => (profile.id === id ? { ...profile, state: apply(profile.state) } : profile)));
  }, []);

  const ratesFailureMessage = useCallback((baseKey: 'rates.errorFetch' | 'rates.errorMissing'): string => {
    const settings = stateRef.current?.settings;
    if (settings?.ratesUpdatedAt) {
      return `${tr(baseKey)} ${tr('rates.basedOnLast', {
        date: new Date(settings.ratesUpdatedAt).toLocaleString(getLocale()),
        source: settings.ratesSource || 'Yahoo Finance',
      })}`;
    }
    return `${tr(baseKey)} ${tr('rates.noLast')}`;
  }, []);

  const refreshRates = useCallback(async (): Promise<ActionResult> => {
    if (!stateRef.current) return { ok: false, error: tr('store.notLoaded') };
    if (stateRef.current.settings.onboarded === false) return { ok: false, error: tr('store.notLoaded') };
    if (ratesInFlightRef.current) return { ok: true };
    ratesInFlightRef.current = true;
    setRatesLoading(true);
    setRatesError(null);
    try {
      const quotes = await fetchYahooQuotes();
      const mainNow = stateRef.current?.settings.mainCurrency ?? 'USD';
      const computed = buildRatesFromUsdQuotes(quotes, mainNow);
      if (!computed) {
        const message = ratesFailureMessage('rates.errorMissing');
        setRatesError(message);
        return { ok: false, error: message };
      }
      const now = Date.now();
      setState((prev) => {
        const main = prev.settings.mainCurrency;
        const updates = buildRatesFromUsdQuotes(quotes, main);
        if (!updates) return prev;
        return {
          ...prev,
          settings: {
            ...prev.settings,
            rates: mergeRates(prev.settings.rates, updates, main),
            ratesUpdatedAt: now,
            ratesSource: 'Yahoo Finance',
          },
        };
      });
      return { ok: true };
    } catch {
      const message = ratesFailureMessage('rates.errorFetch');
      setRatesError(message);
      return { ok: false, error: message };
    } finally {
      ratesInFlightRef.current = false;
      setRatesLoading(false);
    }
  }, [ratesFailureMessage, setState]);

  useEffect(() => {
    if (!hydrated || !activeUserId || !state.settings.onboarded) return;
    void refreshRates();
  }, [hydrated, activeUserId, state.settings.onboarded, refreshRates]);

  const applyRecurring = useCallback((): number => {
    if (creatingNewUserRef.current) return 0;
    const id = activeUserIdRef.current;
    if (!id) return 0;
    const profile = profilesRef.current.find((item) => item.id === id);
    if (!profile) return 0;
    const result = applyAutomations(profile.state, todayISO());
    if (result.state !== profile.state) {
      setProfiles((prev) => prev.map((item) => (item.id === id ? { ...item, state: result.state } : item)));
    }
    return result.created;
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      applyRecurring();
    }, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') applyRecurring();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [applyRecurring]);

  useEffect(() => {
    const autoLockDelay = (): number => {
      const settings = stateRef.current?.settings;
      if (!settings?.appLockEnabled) return 0;
      return normalizeAutoLockDelay(settings.appLockAutoLockMs);
    };
    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }
      const hiddenAt = hiddenAtRef.current;
      hiddenAtRef.current = null;
      lastActivityRef.current = Date.now();
      const delay = autoLockDelay();
      if (hiddenAt !== null && delay > 0 && Date.now() - hiddenAt >= delay) setAppUnlocked(false);
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const delay = autoLockDelay();
      if (delay <= 0) return;
      if (Date.now() - lastActivityRef.current >= delay) setAppUnlocked(false);
    }, 5000);
    const activityEvents: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'wheel'];
    for (const eventName of activityEvents) window.addEventListener(eventName, markActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      for (const eventName of activityEvents) window.removeEventListener(eventName, markActivity);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!hydrated || !state.settings.onboarded || creatingNewUser) return;
    if (!activeUserId || !driveToken) return;
    if (!state.settings.driveAutoSync) return;
    const signature = stateSignature(state);
    if (lastSyncedSignatureRef.current === null) {
      lastSyncedSignatureRef.current = signature;
      return;
    }
    if (signature === lastSyncedSignatureRef.current) return;
    const targetId = activeUserId;
    const timer = window.setTimeout(async () => {
      if (driveSyncingRef.current) return;
      const current = profilesRef.current.find((profile) => profile.id === targetId)?.state;
      if (!current || activeUserIdRef.current !== targetId) return;
      driveSyncingRef.current = true;
      setDriveSyncing(true);
      const now = Date.now();
      const signatureState: AppState = { ...current, settings: { ...current.settings, driveLastSyncedAt: now } };
      const snapshot = buildBackupSnapshot(current, now);
      try {
        await runDriveOperation((accessToken) => uploadBackupToDrive(accessToken, JSON.stringify(snapshot)));
        lastSyncedSignatureRef.current = stateSignature(signatureState);
        if (activeUserIdRef.current === targetId) {
          setProfiles((prev) =>
            prev.map((profile) =>
              profile.id === targetId ? { ...profile, state: { ...profile.state, settings: { ...profile.state.settings, driveLastSyncedAt: now } } } : profile,
            ),
          );
        }
      } catch {
        lastSyncedSignatureRef.current = null;
      } finally {
        driveSyncingRef.current = false;
        setDriveSyncing(false);
      }
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [hydrated, state, activeUserId, driveToken, creatingNewUser, runDriveOperation]);

  const value = useMemo<StoreValue>(() => {
    const users: UserSummary[] = profiles.map((profile) => ({
      id: profile.id,
      name: profile.state.settings.userName.trim(),
      isActive: profile.id === activeUserId,
      appLockEnabled: profile.state.settings.appLockEnabled,
      appLockPinHash: profile.state.settings.appLockPinHash,
      appLockPinSalt: profile.state.settings.appLockPinSalt,
      appLockBiometric: profile.state.settings.appLockBiometric,
      appLockCredentialId: profile.state.settings.appLockCredentialId,
    }));

    return {
      state,
      hydrated,
      users,
      needsOnboarding: onboarding,
      canCancelOnboarding: profiles.length > 0,
      cancelOnboarding: () => {
        if (profilesRef.current.length === 0) return;
        setCreatingNewUser(false);
        const active = profilesRef.current.find((profile) => profile.id === activeUserIdRef.current);
        const lang = active ? active.state.settings.language : getLanguage();
        setLanguage(lang);
        setDraft(makeDraft(lang));
      },
      startNewUser: () => {
        const active = profilesRef.current.find((profile) => profile.id === activeUserIdRef.current);
        const fallbackLang = active ? active.state.settings.language : getLanguage();
        const lang = detectSupportedBrowserLanguage() ?? fallbackLang;
        setLanguage(lang);
        setDraft(makeDraft(lang));
        setCreatingNewUser(true);
      },
      loggedOut,
      locked,
      lockApp: () => {
        hiddenAtRef.current = null;
        setAppUnlocked(false);
      },
      unlockApp: () => {
        lastActivityRef.current = Date.now();
        setAppUnlocked(true);
      },
      enterUser: (userId) => {
        const target = profilesRef.current.find((profile) => profile.id === userId);
        if (!target) return;
        const switching = activeUserIdRef.current !== userId;
        if (switching) {
          const lang = target.state.settings.language;
          setLanguage(lang);
          const localized = localizeState(target.state, lang);
          const withRecurring = applyAutomations(localized, todayISO()).state;
          setProfiles((prev) => prev.map((profile) => (profile.id === userId ? { ...profile, state: withRecurring } : profile)));
          releaseDriveSession();
        }
        setActiveUserId(userId);
        setCreatingNewUser(false);
        lastActivityRef.current = Date.now();
        setAppUnlocked(true);
        hiddenAtRef.current = null;
      },
      logout: () => {
        const active = profilesRef.current.find((profile) => profile.id === activeUserIdRef.current);
        const lang = active ? active.state.settings.language : getLanguage();
        setLanguage(lang);
        setDraft(makeDraft(lang));
        setActiveUserId(null);
        setCreatingNewUser(false);
        setAppUnlocked(false);
        hiddenAtRef.current = null;
        releaseDriveSession();
      },
      deleteActiveUser: () => {
        const id = activeUserIdRef.current;
        if (!id) return;
        const active = profilesRef.current.find((profile) => profile.id === id);
        const remaining = profilesRef.current.filter((profile) => profile.id !== id);
        try {
          removeProfileState(localStorage, id);
          clearStoredDriveSession(localStorage, id);
          if (remaining.length === 0) localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
          return;
        }
        const token = driveTokenRef.current;
        if (token) revokeDriveToken(token.accessToken);
        releaseDriveSession();
        const lang = remaining[0]?.state.settings.language ?? active?.state.settings.language ?? getLanguage();
        setLanguage(lang);
        setDraft(makeDraft(lang));
        setProfiles(remaining);
        setActiveUserId(null);
        setCreatingNewUser(false);
        setAppUnlocked(false);
        hiddenAtRef.current = null;
      },
      drive: {
        connected: Boolean(driveToken && driveToken.expiresAt > Date.now()),
        email: driveEmail,
        connecting: driveConnecting,
        syncing: driveSyncing,
        needsReconnect: driveNeedsReconnect,
        compare: driveCompare,
      },
      rates: {
        loading: ratesLoading,
        error: ratesError,
        updatedAt: state.settings.ratesUpdatedAt,
        source: state.settings.ratesSource,
      },
      refreshRates,
      connectDrive: async () => {
        const current = stateRef.current;
        if (!current || !current.settings.onboarded) return { ok: false, error: tr('store.notLoaded') };
        const clientId = current.settings.driveClientId.trim();
        if (!clientId) return { ok: false, error: tr('drive.errorClientId') };
        setDriveConnecting(true);
        const userId = activeUserIdRef.current;
        if (!userId) {
          setDriveConnecting(false);
          return { ok: false, error: tr('store.notLoaded') };
        }
        try {
          const token = await requestDriveToken(clientId);
          if (activeUserIdRef.current !== userId) return { ok: false, error: tr('drive.errorCancelled') };
          const email = await fetchGoogleEmail(token.accessToken);
          if (activeUserIdRef.current !== userId) return { ok: false, error: tr('drive.errorCancelled') };
          const meta = await getDriveBackupMeta(token.accessToken);
          if (activeUserIdRef.current !== userId) return { ok: false, error: tr('drive.errorCancelled') };
          applyFreshDriveToken(userId, token, email);
          lastSyncedSignatureRef.current = stateSignature(stateRef.current);
          if (meta) {
            const localModifiedAt = stateLastModifiedAt(stateRef.current ?? current);
            const localTime = localModifiedAt > 0 ? localModifiedAt : null;
            const remoteTime = meta.modifiedTime;
            const compare: DriveCompare = {
              localModifiedAt: localTime,
              remoteModifiedAt: remoteTime,
              remoteNewer: remoteTime !== null && (localTime === null || remoteTime > localTime),
            };
            driveCompareRef.current = compare;
            setDriveCompare(compare);
          } else {
            clearDriveCompare();
          }
          return { ok: true };
        } catch (error) {
          return { ok: false, error: driveErrorMessage(error, 'drive.errorConnect') };
        } finally {
          setDriveConnecting(false);
        }
      },
      clearDriveCompare,
      disconnectDrive: () => {
        const userId = driveUserIdRef.current ?? activeUserIdRef.current;
        const token = driveTokenRef.current;
        if (token) revokeDriveToken(token.accessToken);
        if (userId) {
          try {
            clearStoredDriveSession(localStorage, userId);
          } catch {
            return;
          }
        }
        driveUserIdRef.current = userId;
        driveRefreshRef.current = null;
        driveTokenRef.current = null;
        driveSessionKnownRef.current = false;
        driveEmailRef.current = null;
        driveNeedsReconnectRef.current = false;
        lastSyncedSignatureRef.current = null;
        driveCompareRef.current = null;
        setDriveToken(null);
        setDriveEmail(null);
        setDriveNeedsReconnect(false);
        setDriveCompare(null);
      },
      pushDrive: async () => {
        const current = stateRef.current;
        if (!current || !current.settings.onboarded) return { ok: false, error: tr('store.notLoaded') };
        const hasSession =
          Boolean(driveTokenRef.current) || (driveSessionKnownRef.current && driveUserIdRef.current === activeUserIdRef.current);
        if (!hasSession) return { ok: false, error: tr('drive.needConnection') };
        if (driveSyncingRef.current) return { ok: false, error: tr('drive.syncing') };
        const targetId = activeUserIdRef.current;
        if (!targetId) return { ok: false, error: tr('store.notLoaded') };
        driveSyncingRef.current = true;
        setDriveSyncing(true);
        try {
          const now = Date.now();
          const signatureState: AppState = { ...current, settings: { ...current.settings, driveLastSyncedAt: now } };
          const snapshot = buildBackupSnapshot(current, now);
          await runDriveOperation((accessToken) => uploadBackupToDrive(accessToken, JSON.stringify(snapshot)));
          clearDriveCompare();
          lastSyncedSignatureRef.current = stateSignature(signatureState);
          if (activeUserIdRef.current === targetId) {
            setProfiles((prev) =>
              prev.map((profile) =>
                profile.id === targetId ? { ...profile, state: { ...profile.state, settings: { ...profile.state.settings, driveLastSyncedAt: now } } } : profile,
              ),
            );
          }
          return { ok: true };
        } catch (error) {
          return { ok: false, error: driveErrorMessage(error, 'drive.errorSync') };
        } finally {
          driveSyncingRef.current = false;
          setDriveSyncing(false);
        }
      },
      pullDrive: async () => {
        const hasSession =
          Boolean(driveTokenRef.current) || (driveSessionKnownRef.current && driveUserIdRef.current === activeUserIdRef.current);
        if (!hasSession) return { ok: false, error: tr('drive.needConnection') };
        if (driveSyncingRef.current) return { ok: false, error: tr('drive.syncing') };
        if (!activeUserIdRef.current) return { ok: false, error: tr('store.notLoaded') };
        driveSyncingRef.current = true;
        setDriveSyncing(true);
        try {
          const raw = await runDriveOperation((accessToken) => downloadBackupFromDrive(accessToken));
          if (raw === null) return { ok: false, error: tr('drive.errorNoFile') };
          let parsed: unknown;
          try {
            parsed = JSON.parse(raw);
          } catch {
            return { ok: false, error: tr('store.invalidJson') };
          }
          const cleanRaw = sanitizeState(parsed);
          if (!cleanRaw) return { ok: false, error: tr('store.invalidBackup') };
          const clean = normalizeCardAccountsForBackup(cleanRaw);
          const current = stateRef.current;
          const now = Date.now();
          const restored: AppState = restoreBackupSecrets(
            {
              ...clean,
              settings: {
                ...clean.settings,
                driveClientId: clean.settings.driveClientId || current?.settings.driveClientId || '',
                driveLastSyncedAt: now,
              },
            },
            current,
          );
          setLanguage(restored.settings.language);
          const localized = localizeState(restored, restored.settings.language);
          lastSyncedSignatureRef.current = stateSignature(localized);
          clearDriveCompare();
          setState(() => localized);
          return { ok: true };
        } catch (error) {
          return { ok: false, error: driveErrorMessage(error, 'drive.errorSync') };
        } finally {
          driveSyncingRef.current = false;
          setDriveSyncing(false);
        }
      },
      deleteDriveBackup: async () => {
        const hasSession =
          Boolean(driveTokenRef.current) || (driveSessionKnownRef.current && driveUserIdRef.current === activeUserIdRef.current);
        if (!hasSession) return { ok: false, error: tr('drive.needConnection') };
        if (driveSyncingRef.current) return { ok: false, error: tr('drive.syncing') };
        driveSyncingRef.current = true;
        setDriveSyncing(true);
        try {
          const deleted = await runDriveOperation((accessToken) => deleteBackupFromDrive(accessToken));
          if (!deleted) return { ok: false, error: tr('drive.errorNoFile') };
          clearDriveCompare();
          lastSyncedSignatureRef.current = null;
          const targetId = activeUserIdRef.current;
          if (targetId) {
            setProfiles((prev) =>
              prev.map((profile) =>
                profile.id === targetId
                  ? { ...profile, state: { ...profile.state, settings: { ...profile.state.settings, driveLastSyncedAt: null } } }
                  : profile,
              ),
            );
          }
          return { ok: true };
        } catch (error) {
          return { ok: false, error: driveErrorMessage(error, 'drive.errorSync') };
        } finally {
          driveSyncingRef.current = false;
          setDriveSyncing(false);
        }
      },
      setState,
      completeOnboarding: ({ userName, mainCurrency, sample, language }) => {
        const lang = normalizeLanguage(language ?? draftRef.current.settings.language);
        const currentProfiles = profilesRef.current;
        const currentActiveId = activeUserIdRef.current;
        const existingProfile = creatingNewUserRef.current ? undefined : currentProfiles.find((profile) => profile.id === currentActiveId);
        const requestedName = userName.trim();
        let resolvedName = requestedName;
        if (!resolvedName) {
          const fallback = translate(lang, 'users.unnamed');
          const names = new Set(
            currentProfiles
              .filter((profile) => profile.id !== existingProfile?.id)
              .map((profile) => profile.state.settings.userName.trim())
              .filter(Boolean),
          );
          resolvedName = fallback;
          let suffix = 2;
          while (names.has(resolvedName)) {
            resolvedName = `${fallback} ${suffix}`;
            suffix++;
          }
        }
        const fresh = createInitialState(mainCurrency, lang);
        fresh.settings.onboarded = true;
        fresh.settings.userName = resolvedName;
        fresh.settings.language = lang;
        fresh.settings.sampleDataActive = sample;
        fresh.settings.dataUpdatedAt = Date.now();
        let nextState: AppState;
        if (sample) {
          const seeded = sampleState(mainCurrency, lang);
          seeded.settings = fresh.settings;
          nextState = seeded;
        } else {
          fresh.accounts = defaultAccounts(mainCurrency, lang);
          nextState = fresh;
        }
        setLanguage(lang);
        if (existingProfile) {
          nextState = {
            ...nextState,
            settings: {
              ...nextState.settings,
              driveClientId: existingProfile.state.settings.driveClientId,
              driveAutoSync: existingProfile.state.settings.driveAutoSync,
              driveReconnectNoticeDismissed: existingProfile.state.settings.driveReconnectNoticeDismissed,
              ...lockSettingsOf(existingProfile.state.settings),
            },
          };
          setProfiles((prev) => prev.map((profile) => (profile.id === existingProfile.id ? { ...profile, state: nextState } : profile)));
          setCreatingNewUser(false);
          setAppUnlocked(true);
          return;
        }
        const id = createProfileId(currentProfiles.map((profile) => profile.id));
        setProfiles((prev) => [...prev, { id, state: nextState }]);
        setActiveUserId(id);
        setCreatingNewUser(false);
        setAppUnlocked(true);
        hiddenAtRef.current = null;
        releaseDriveSession();
        setDraft(makeDraft(lang));
      },
      saveEntry: (entry) => {
        setState((prev) => {
          const exists = prev.entries.some((item) => item.id === entry.id);
          const entries = exists ? prev.entries.map((item) => (item.id === entry.id ? entry : item)) : [...prev.entries, entry];
          return { ...prev, entries };
        });
      },
      setEntryStatus: (id, status) => {
        setState((prev) => ({
          ...prev,
          entries: prev.entries.map((entry) => (entry.id === id ? { ...entry, status, updatedAt: Date.now() } : entry)),
        }));
      },
      deleteEntry: (id) => {
        setState((prev) => ({ ...prev, entries: prev.entries.filter((entry) => entry.id !== id) }));
      },
      deleteEntryScope: (id, scope) => {
        setState((prev) => {
          const target = prev.entries.find((entry) => entry.id === id);
          if (!target) return prev;
          const removeIds = new Set<string>([id]);
          let removeRecurringId: string | null = null;
          if (scope === 'all') {
            if (target.installmentGroupId) {
              for (const entry of prev.entries) {
                if (entry.installmentGroupId === target.installmentGroupId) removeIds.add(entry.id);
              }
            } else if (target.recurringId) {
              removeRecurringId = target.recurringId;
              for (const entry of prev.entries) {
                if (entry.recurringId === target.recurringId) removeIds.add(entry.id);
              }
            }
          } else if (scope === 'following') {
            if (target.installmentGroupId && target.installmentNumber) {
              for (const entry of prev.entries) {
                if (
                  entry.installmentGroupId === target.installmentGroupId &&
                  (entry.installmentNumber ?? 0) >= target.installmentNumber
                ) {
                  removeIds.add(entry.id);
                }
              }
            } else if (target.recurringId) {
              removeRecurringId = target.recurringId;
              for (const entry of prev.entries) {
                if (entry.recurringId === target.recurringId && entry.date >= target.date) removeIds.add(entry.id);
              }
            }
          }
          const removedReceiptIds = new Set(
            prev.entries
              .filter((entry) => removeIds.has(entry.id) && entry.receiptId)
              .map((entry) => entry.receiptId as string),
          );
          const remainingEntries = prev.entries.filter((entry) => !removeIds.has(entry.id));
          const stillUsedReceipts = new Set(
            remainingEntries.map((entry) => entry.receiptId).filter((receiptId): receiptId is string => Boolean(receiptId)),
          );
          return {
            ...prev,
            entries: remainingEntries,
            receipts: prev.receipts.filter(
              (receipt) => !removedReceiptIds.has(receipt.id) || stillUsedReceipts.has(receipt.id),
            ),
            recurring: removeRecurringId ? prev.recurring.filter((rec) => rec.id !== removeRecurringId) : prev.recurring,
          };
        });
      },
      saveAccount: (account) => {
        setState((prev) => {
          const exists = prev.accounts.some((item) => item.id === account.id);
          const accounts = exists ? prev.accounts.map((item) => (item.id === account.id ? account : item)) : [...prev.accounts, account];
          return applyDueCardInvoices({ ...prev, accounts }, todayISO()).state;
        });
      },
      moveAccount: (id, direction) => {
        setState((prev) => {
          const index = prev.accounts.findIndex((account) => account.id === id);
          const target = index + direction;
          if (index < 0 || target < 0 || target >= prev.accounts.length) return prev;
          const accounts = [...prev.accounts];
          const [moved] = accounts.splice(index, 1);
          accounts.splice(target, 0, moved);
          return { ...prev, accounts };
        });
      },
      deleteAccount: (id) => {
        const current = stateRef.current;
        if (!current) return { ok: false, error: tr('store.notLoaded') };
        if (current.accounts.length <= 1) return { ok: false, error: tr('store.keepOneAccount') };
        const used = current.entries.some((entry) => entry.accountId === id || entry.toAccountId === id);
        if (used) return { ok: false, error: tr('store.accountHasEntries') };
        const referenced = current.recurring.some((rec) => rec.accountId === id || rec.toAccountId === id);
        if (referenced) return { ok: false, error: tr('store.accountInRecurring') };
        setState((prev) => ({
          ...prev,
          accounts: prev.accounts
            .filter((account) => account.id !== id)
            .map((account) => {
              if (account.linkedAccountId !== id) return account;
              const next = { ...account };
              delete next.linkedAccountId;
              delete next.lastScheduledInvoice;
              return next;
            }),
        }));
        return { ok: true };
      },
      saveCategory: (category) => {
        setState((prev) => {
          const exists = prev.categories.some((item) => item.id === category.id);
          const categories = exists ? prev.categories.map((item) => (item.id === category.id ? category : item)) : [...prev.categories, category];
          return { ...prev, categories };
        });
      },
      deleteCategory: (id) => {
        const current = stateRef.current;
        if (!current) return { ok: false, error: tr('store.notLoaded') };
        const usedByEntry = current.entries.some((entry) => entry.categoryId === id);
        const usedByBudget = current.budgets.some((budget) => budget.categoryId === id);
        const usedByRecurring = current.recurring.some((rec) => rec.categoryId === id);
        if (usedByEntry || usedByBudget || usedByRecurring) {
          return { ok: false, error: tr('store.categoryInUse') };
        }
        setState((prev) => ({ ...prev, categories: prev.categories.filter((category) => category.id !== id) }));
        return { ok: true };
      },
      saveTag: (tag) => {
        setState((prev) => {
          const exists = prev.tags.some((item) => item.id === tag.id);
          const tags = exists ? prev.tags.map((item) => (item.id === tag.id ? tag : item)) : [...prev.tags, tag];
          return { ...prev, tags };
        });
      },
      deleteTag: (id) => {
        setState((prev) => ({
          ...prev,
          tags: prev.tags.filter((tag) => tag.id !== id),
          entries: prev.entries.map((entry) => (entry.tags.includes(id) ? { ...entry, tags: entry.tags.filter((tagId) => tagId !== id) } : entry)),
          recurring: prev.recurring.map((rec) => (rec.tags.includes(id) ? { ...rec, tags: rec.tags.filter((tagId) => tagId !== id) } : rec)),
        }));
      },
      saveBudget: (budget) => {
        setState((prev) => {
          const exists = prev.budgets.some((item) => item.id === budget.id);
          const budgets = exists ? prev.budgets.map((item) => (item.id === budget.id ? budget : item)) : [...prev.budgets, budget];
          return { ...prev, budgets };
        });
      },
      deleteBudget: (id) => {
        setState((prev) => ({ ...prev, budgets: prev.budgets.filter((budget) => budget.id !== id) }));
      },
      saveRecurring: (rec) => {
        setState((prev) => {
          const exists = prev.recurring.some((item) => item.id === rec.id);
          const recurring = exists ? prev.recurring.map((item) => (item.id === rec.id ? rec : item)) : [...prev.recurring, rec];
          return { ...prev, recurring };
        });
      },
      createRecurringSeries: (rec, firstEntry) => {
        setState((prev) => createRecurringSeriesState(prev, rec, firstEntry, todayISO(), Date.now()));
      },
      updateRecurringSeries: (rec, keepEntryId) => {
        setState((prev) => rescheduleRecurringState(prev, rec, todayISO(), Date.now(), keepEntryId));
      },
      deleteRecurring: (id) => {
        setState((prev) => ({ ...prev, recurring: prev.recurring.filter((rec) => rec.id !== id) }));
      },
      deleteRecurringWithScope: (id, includeFutureEntries) => {
        setState((prev) => {
          if (!includeFutureEntries) {
            return { ...prev, recurring: prev.recurring.filter((rec) => rec.id !== id) };
          }
          const today = todayISO();
          const removed = prev.entries.filter((entry) => entry.recurringId === id && entry.date >= today);
          const removedIds = new Set(removed.map((entry) => entry.id));
          const removedReceiptIds = new Set(
            removed.map((entry) => entry.receiptId).filter((receiptId): receiptId is string => Boolean(receiptId)),
          );
          const remainingEntries = prev.entries.filter((entry) => !removedIds.has(entry.id));
          const stillUsedReceipts = new Set(
            remainingEntries.map((entry) => entry.receiptId).filter((receiptId): receiptId is string => Boolean(receiptId)),
          );
          return {
            ...prev,
            entries: remainingEntries,
            receipts: prev.receipts.filter(
              (receipt) => !removedReceiptIds.has(receipt.id) || stillUsedReceipts.has(receipt.id),
            ),
            recurring: prev.recurring.filter((rec) => rec.id !== id),
          };
        });
      },
      setRecurringActive: (id, active) => {
        setState((prev) => {
          const rec = prev.recurring.find((item) => item.id === id);
          if (!rec) return prev;
          return rescheduleRecurringState(prev, { ...rec, active }, todayISO(), Date.now());
        });
      },
      runRecurringNow: (id) => {
        setState((prev) => {
          const rec = prev.recurring.find((item) => item.id === id);
          if (!rec || !rec.active) return prev;
          const today = todayISO();
          const now = Date.now();
          if (rec.nextDate <= today) {
            const due = applyAutomations(prev, today);
            return due.state !== prev ? due.state : prev;
          }
          const futurePending = prev.entries
            .filter(
              (entry) =>
                entry.recurringId === id &&
                entry.date > today &&
                (entry.status === 'pending' || !entry.status),
            )
            .sort((a, b) => a.date.localeCompare(b.date));
          if (futurePending.length > 0) {
            const target = futurePending[0];
            const nextDate = rec.nextDate === target.date ? advanceRecurring(rec, rec.nextDate) : rec.nextDate;
            return {
              ...prev,
              entries: prev.entries.map((entry) =>
                entry.id === target.id ? { ...entry, date: today, status: 'confirmed', updatedAt: now } : entry,
              ),
              recurring: prev.recurring.map((item) => (item.id === id ? { ...item, nextDate } : item)),
            };
          }
          const entry = createEntryFromRecurring(rec, today, prev, now);
          entry.status = 'confirmed';
          return { ...prev, entries: [...prev.entries, entry] };
        });
      },
      saveReceipt: (receipt) => {
        setState((prev) => {
          const exists = prev.receipts.some((item) => item.id === receipt.id);
          const receipts = exists ? prev.receipts.map((item) => (item.id === receipt.id ? receipt : item)) : [...prev.receipts, receipt];
          return { ...prev, receipts };
        });
      },
      deleteReceipt: (id) => {
        setState((prev) => ({
          ...prev,
          receipts: prev.receipts.filter((receipt) => receipt.id !== id),
          entries: prev.entries.map((entry) => {
            if (entry.receiptId !== id) return entry;
            const next = { ...entry };
            delete next.receiptId;
            return next;
          }),
        }));
      },
      commitImport: (entries, record) => {
        const current = stateRef.current;
        if (!current) return { ok: false, error: tr('store.notLoaded') };
        const existingRefs = new Set(current.entries.map((entry) => entry.importRef).filter((ref): ref is string => Boolean(ref)));
        const accepted: Entry[] = [];
        let skipped = 0;
        for (const entry of entries) {
          if (entry.importRef) {
            if (existingRefs.has(entry.importRef)) {
              skipped++;
              continue;
            }
            existingRefs.add(entry.importRef);
          }
          accepted.push(entry);
        }
        if (accepted.length === 0) {
          return { ok: false, error: tr('import.nothingNew'), imported: 0, skipped };
        }
        const now = Date.now();
        const importRecord: ImportRecord = {
          ...record,
          id: uid('import'),
          count: accepted.length,
          importedAt: now,
        };
        const linked = accepted.map((entry) => ({ ...entry, importId: importRecord.id }));
        setState((prev) => ({
          ...prev,
          entries: [...prev.entries, ...linked],
          imports: [importRecord, ...prev.imports],
        }));
        return { ok: true, imported: accepted.length, skipped };
      },
      deleteImportRecord: (importId, deleteEntryIds) => {
        setState((prev) => {
          const removeIds = new Set(deleteEntryIds);
          const removed = prev.entries.filter((entry) => entry.importId === importId && removeIds.has(entry.id));
          const removedIds = new Set(removed.map((entry) => entry.id));
          const removedReceiptIds = new Set(
            removed.map((entry) => entry.receiptId).filter((receiptId): receiptId is string => Boolean(receiptId)),
          );
          const remainingEntries = prev.entries
            .filter((entry) => !removedIds.has(entry.id))
            .map((entry) => {
              if (entry.importId !== importId) return entry;
              const next = { ...entry };
              delete next.importId;
              return next;
            });
          const stillUsedReceipts = new Set(
            remainingEntries.map((entry) => entry.receiptId).filter((receiptId): receiptId is string => Boolean(receiptId)),
          );
          return {
            ...prev,
            entries: remainingEntries,
            receipts: prev.receipts.filter(
              (receipt) => !removedReceiptIds.has(receipt.id) || stillUsedReceipts.has(receipt.id),
            ),
            imports: prev.imports.filter((record) => record.id !== importId),
          };
        });
      },
      updateSettings: (patch) => {
        if (patch.language) setLanguage(normalizeLanguage(patch.language));
        const normalizedPatch: Partial<AppState['settings']> = { ...patch };
        if ('appLockAutoLockMs' in patch) {
          normalizedPatch.appLockAutoLockMs = normalizeAutoLockDelay(patch.appLockAutoLockMs);
        }
        setState((prev) => {
          const language = normalizeLanguage(normalizedPatch.language ?? prev.settings.language);
          const next: AppState = {
            ...prev,
            settings: { ...prev.settings, ...normalizedPatch, language },
          };
          if (normalizedPatch.language && language !== prev.settings.language) {
            return localizeState(next, language);
          }
          return next;
        });
      },
      changeMainCurrency: (code) => {
        setState((prev) => {
          const oldMain = prev.settings.mainCurrency;
          if (code === oldMain) return prev;
          const factor = prev.settings.rates[code] || 1;
          const rates = defaultRatesFor(code);
          for (const currency of CURRENCIES) {
            const oldRate = prev.settings.rates[currency.code];
            if (oldRate && Number.isFinite(oldRate) && oldRate > 0) rates[currency.code] = oldRate / factor;
          }
          rates[code] = 1;
          const enabled = Array.from(new Set([code, ...prev.settings.enabledCurrencies]));
          return {
            ...prev,
            settings: { ...prev.settings, mainCurrency: code, rates, enabledCurrencies: enabled, btcInSats: code === 'BTC' ? prev.settings.btcInSats : false },
            entries: prev.entries.map((entry) => ({ ...entry, rate: (entry.rate || 1) / factor })),
            budgets: prev.budgets.map((budget) => ({ ...budget, amount: roundAmount(budget.amount / factor, code) })),
          };
        });
      },
      setRate: (code, rate) => {
        if (!Number.isFinite(rate) || rate <= 0) return;
        setState((prev) => ({ ...prev, settings: { ...prev.settings, rates: { ...prev.settings.rates, [code]: rate } } }));
      },
      setEnabledCurrencies: (codes) => {
        setState((prev) => {
          const main = prev.settings.mainCurrency;
          const enabled = Array.from(new Set([main, ...codes]));
          const rates = { ...prev.settings.rates };
          const defaults = defaultRatesFor(main);
          for (const code of enabled) {
            if (!rates[code] || !Number.isFinite(rates[code]) || rates[code] <= 0) rates[code] = defaults[code] ?? 1;
          }
          return { ...prev, settings: { ...prev.settings, enabledCurrencies: enabled, rates } };
        });
      },
      applyRecurring,
      importState: (raw) => {
        try {
          const parsed = JSON.parse(raw);
          const cleanRaw = sanitizeState(parsed);
          if (!cleanRaw) return { ok: false, error: tr('store.invalidBackup') };
          const clean = normalizeCardAccountsForBackup(cleanRaw);
          setLanguage(clean.settings.language);
          setState(() => localizeState(restoreBackupSecrets(clean, stateRef.current), clean.settings.language));
          return { ok: true };
        } catch {
          return { ok: false, error: tr('store.invalidJson') };
        }
      },
      resetAll: (sample) => {
        setState((prev) => {
          const currency = prev.settings.mainCurrency;
          const lang = prev.settings.language;
          const fresh = createInitialState(currency, lang);
          fresh.settings = { ...prev.settings, onboarded: true, sampleDataActive: sample, dataUpdatedAt: Date.now() };
          if (sample) {
            const seeded = sampleState(currency, lang);
            seeded.settings = fresh.settings;
            return seeded;
          }
          fresh.accounts = defaultAccounts(currency, lang);
          return fresh;
        });
      },
    };
  }, [
    state,
    hydrated,
    profiles,
    activeUserId,
    onboarding,
    loggedOut,
    locked,
    driveToken,
    driveEmail,
    driveConnecting,
    driveSyncing,
    driveNeedsReconnect,
    driveCompare,
    clearDriveCompare,
    ratesLoading,
    ratesError,
    refreshRates,
    setState,
    applyRecurring,
    applyFreshDriveToken,
    releaseDriveSession,
    runDriveOperation,
  ]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

function advanceRecurring(rec: Recurring, fromDate: string): string {
  const anchor = anchorDayOf(rec.startDate);
  let cursor = fromDate;
  let guard = 0;
  do {
    cursor = advanceOccurrence(cursor, rec.frequency, rec.interval, anchor);
    guard++;
  } while (cursor <= fromDate && guard < 5);
  return cursor;
}

export function detectMainCurrency(): string {
  return 'USD';
}

export function useStore(): StoreValue {
  const context = useContext(StoreContext);
  if (!context) throw new Error('useStore deve ser usado dentro de StoreProvider');
  return context;
}

export function useEffectiveTheme(mode: ThemeMode): 'light' | 'dark' {
  const [systemDark, setSystemDark] = useState(() => {
    try {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    let media: MediaQueryList;
    try {
      media = window.matchMedia('(prefers-color-scheme: dark)');
    } catch {
      return;
    }
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);
  if (mode === 'system') return systemDark ? 'dark' : 'light';
  return mode;
}
