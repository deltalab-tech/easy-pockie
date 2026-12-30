import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Account, AppState, Budget, Category, Entry, EntryStatus, ImportRecord, InvestmentAsset, InvestmentOperation, Receipt, Recurring, Tag, ThemeMode } from './types';
import { createInitialState, defaultAccounts, localizeState, sampleState } from './data/defaults';
import { defaultRatesFor, setBitcoinInSats, setDecimalSeparator } from './lib/currencies';
import {
  applyAutomations,
  createRecurringSeriesState,
  deleteEntries,
  deleteImport,
  deleteRecurrence,
  postRecurringNow,
  rescheduleRecurringState,
  upsertEntries,
  withEntryStatus,
  type DeleteScope,
} from './lib/entryActions';
import { adjustClosedInvoices, applyDueCardInvoices, invoiceAdjustments, type InvoiceAdjustment } from './lib/creditCard';
import { formatDateTime, setDateFormat, todayISO } from './lib/date';
import { uid } from './lib/stats';
import { buildRatesFromUsdQuotes, fetchYahooQuotes, mergeRates } from './lib/rates';
import { serializeBackup, normalizeCardAccountsForBackup, restoreBackupSecrets } from './lib/backup';
import { clearLockAttempts, lockSettingsOf, normalizeAutoLockDelay, passkeySettingsOf } from './lib/appLock';
import { detectBrowserLanguage, detectSupportedBrowserLanguage, getLanguage, getLocale, loadLanguage, normalizeLanguage, setLanguage, tr, translate, type Language } from './lib/i18n';
import { sanitizeState, stateLastModifiedAt } from './lib/state';
import { withMainCurrency } from './lib/mainCurrency';
import { assetOperations, operationsFit, withClosings } from './lib/investments';
import { currencyQuotes, fetchAssetPrices, mergeAssetPrices } from './lib/assetPrices';
import {
  LEGACY_STORAGE_KEY,
  PROFILES_INDEX_VERSION,
  createProfileId,
  loadProfiles,
  PROFILES_INDEX_KEY,
  USER_STATE_PREFIX,
  parseProfilesIndex,
  readProfilesIndex,
  saveProfilesIndex,
  type UserProfile,
} from './lib/profiles';
import { canEncryptBackups, decryptBackup, deriveBackupKey, isEncryptedBackup, type BackupKey } from './lib/backupCrypto';
import { ProfilePersistence, createIndexedDbStorage } from './lib/persistence';
import {
  DriveError,
  clearStoredDriveSession,
  deleteBackupFromDrive,
  downloadBackupFromDrive,
  driveSource,
  fetchGoogleEmail,
  getDriveBackupMeta,
  remoteChangedElsewhere,
  loadDriveSession,
  loadGoogleIdentityScript,
  requestDriveToken,
  revokeDriveToken,
  saveDriveSession,
  uploadBackupToDrive,
  type DriveBackupMeta,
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
  appLockPasskey: boolean;
  appLockPasskeyIds: string[];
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
  /** Closed card bills affected by the change in progress, waiting for the user's answer. */
  invoicePrompt: InvoiceAdjustment[] | null;
  answerInvoicePrompt: (accepted: boolean) => void;
  saveFailed: boolean;
  unreadableProfiles: string[];
  rescueUnreadableProfiles: () => Promise<string>;
  removeUnreadableProfiles: () => void;
  drive: DriveState;
  rates: RatesState;
  refreshRates: () => Promise<ActionResult>;
  connectDrive: () => Promise<ActionResult>;
  disconnectDrive: () => void;
  pushDrive: () => Promise<ActionResult>;
  pullDrive: () => Promise<ActionResult>;
  deleteDriveBackup: () => Promise<ActionResult>;
  clearDriveCompare: () => void;
  /** Closes the comparison without syncing and pauses automatic uploads. */
  ignoreDriveCompare: () => void;
  setState: (updater: (prev: AppState) => AppState) => void;
  completeOnboarding: (options: { userName: string; mainCurrency: string; sample: boolean; language?: Language }) => void;
  /** The entry changes below resolve to `false` when the user declines updating a closed card bill. */
  saveEntries: (entries: Entry[]) => Promise<boolean>;
  setEntryStatus: (id: string, status: EntryStatus) => Promise<boolean>;
  deleteEntryScope: (id: string, scope: DeleteScope) => Promise<boolean>;
  saveAccount: (account: Account) => void;
  moveAccount: (id: string, direction: -1 | 1) => void;
  deleteAccount: (id: string) => ActionResult;
  saveCategory: (category: Category) => void;
  deleteCategory: (id: string) => ActionResult;
  saveTag: (tag: Tag) => void;
  deleteTag: (id: string) => void;
  saveBudget: (budget: Budget) => void;
  deleteBudget: (id: string) => void;
  createRecurringSeries: (rec: Recurring, firstEntry: Entry) => Promise<boolean>;
  updateRecurringSeries: (rec: Recurring, keepEntryId?: string) => void;
  deleteRecurringWithScope: (id: string, includeFutureEntries: boolean) => Promise<boolean>;
  setRecurringActive: (id: string, active: boolean) => void;
  runRecurringNow: (id: string) => Promise<boolean>;
  saveReceipt: (receipt: Receipt) => void;
  deleteReceipt: (id: string) => void;
  commitImport: (entries: Entry[], record: Omit<ImportRecord, 'id' | 'importedAt' | 'count'>) => Promise<ImportCommitResult>;
  deleteImportRecord: (importId: string, deleteEntryIds: string[]) => Promise<boolean>;
  updateSettings: (patch: Partial<AppState['settings']>) => void;
  /** Adds or updates assets and operations together. Fails when a redemption exceeds what was held. */
  saveInvestment: (assets: InvestmentAsset[], operations: InvestmentOperation[]) => ActionResult;
  deleteOperation: (id: string) => ActionResult;
  deleteAsset: (id: string) => void;
  /** Fetches prices for the assets with automatic quotes; `ids` limits it to some of them. */
  refreshAssetPrices: (options?: { force?: boolean; ids?: string[] }) => Promise<ActionResult>;
  pricesLoading: boolean;
  changeMainCurrency: (code: string) => void;
  setRate: (code: string, rate: number) => void;
  setEnabledCurrencies: (codes: string[]) => void;
  applyRecurring: () => number;
  /** Fails without an error message when the user cancels the password prompt. */
  importState: (raw: string) => Promise<ActionResult>;
  setBackupPassword: (password: string | null) => Promise<ActionResult>;
  /** Shown while an encrypted backup waits for its password. */
  backupPrompt: { wrong: boolean } | null;
  answerBackupPrompt: (password: string | null) => void;
  /** Starts over with empty default accounts, keeping the settings. */
  clearData: () => void;
}

const PRICE_REFRESH_MS = 60 * 60 * 1000;

const persistence = new ProfilePersistence(
  {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: (key) => localStorage.removeItem(key),
  },
  createIndexedDbStorage(),
);

/** Tells the other tabs about changes kept outside localStorage, which fires no event for them. */
const tabChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('easy-pockie');

const StoreContext = createContext<StoreValue | null>(null);

/** What the user entered or chose. Only changes here are worth a new backup. */
function contentSignature(state: AppState): string {
  const { settings, assets, ...rest } = state;
  return JSON.stringify({
    ...rest,
    // Fetched prices, like exchange rates, are not a change made by the user.
    assets: assets.map(({ prices, priceCheckedAt: _checked, ...asset }) => ({ ...asset, prices: prices.filter((point) => point.manual) })),
    settings: {
      onboarded: settings.onboarded,
      userName: settings.userName,
      mainCurrency: settings.mainCurrency,
      enabledCurrencies: settings.enabledCurrencies,
      btcInSats: settings.btcInSats,
      theme: settings.theme,
      language: settings.language,
      virtualKeypad: settings.virtualKeypad,
      decimalSeparator: settings.decimalSeparator,
      dateFormat: settings.dateFormat,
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
      backupKey: settings.backupKey?.salt ?? '',
      appLockPasskey: settings.appLockPasskey,
      appLockPasskeyIds: settings.appLockPasskeyIds,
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
    if (error.code === 'conflict') return tr('drive.errorConflict');
  }
  const detail = error instanceof Error ? error.message : String(error);
  return tr(fallbackKey, { error: detail });
}

function makeDraft(lang: Language): AppState {
  const fresh = createInitialState(detectMainCurrency(), lang);
  fresh.settings.onboarded = false;
  return fresh;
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
  const [pricesInFlight, setPricesLoading] = useState(0);
  const pricesLoading = pricesInFlight > 0;
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [appUnlocked, setAppUnlocked] = useState(false);
  const [invoicePrompt, setInvoicePrompt] = useState<InvoiceAdjustment[] | null>(null);
  const [backupPrompt, setBackupPrompt] = useState<{ wrong: boolean } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [unreadableProfiles, setUnreadableProfiles] = useState<string[]>([]);
  const [driveRetry, setDriveRetry] = useState(0);
  const [driveRenewArmed, setDriveRenewArmed] = useState(false);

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
  const driveFailuresRef = useRef(0);
  const persistedRef = useRef(new Map<string, AppState>());
  const backupAnswerRef = useRef<((password: string | null) => void) | null>(null);
  const invoiceAnswerRef = useRef<((accepted: boolean) => void) | null>(null);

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
  setDecimalSeparator(state.settings.decimalSeparator);
  setDateFormat(state.settings.dateFormat);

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
    setDriveRenewArmed(false);
    // What waited for the session is sent without the delay of earlier failures.
    driveFailuresRef.current = 0;
    persistDriveSession(userId, token, email);
  }, [persistDriveSession]);

  const applyDriveSession = useCallback((userId: string, session: StoredDriveSession | null) => {
    driveUserIdRef.current = userId;
    lastSyncedSignatureRef.current = null;
    setDriveRenewArmed(false);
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
    // An expired token is kept: it is renewed when there is something to send. An empty one means that renewing failed.
    const valid = Boolean(session.accessToken);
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

  /** The current token while it lasts, or the one another tab has just renewed. */
  const usableDriveToken = useCallback((userId: string): DriveToken | null => {
    const lasts = (token: DriveToken | null): token is DriveToken => token !== null && Boolean(token.accessToken) && token.expiresAt > Date.now() + 60_000;
    if (lasts(driveTokenRef.current)) return driveTokenRef.current;
    if (!driveSessionKnownRef.current) return null;
    const stored = loadDriveSession(localStorage, userId);
    if (!lasts(stored)) return null;
    const token = { accessToken: stored.accessToken, expiresAt: stored.expiresAt };
    applyFreshDriveToken(userId, token, stored.email);
    return token;
  }, [applyFreshDriveToken]);

  /**
   * Google opens a small window even to renew, and browsers only allow it right after a click or tap.
   * Throws when it fails; only a refusal asks the user to reconnect, not a network problem.
   */
  const renewDriveToken = useCallback(async (force = false): Promise<DriveToken | null> => {
    const userId = driveUserIdRef.current ?? activeUserIdRef.current;
    if (!userId || userId !== activeUserIdRef.current) return null;
    if (!driveSessionKnownRef.current) return null;
    const profile = profilesRef.current.find((item) => item.id === userId);
    const clientId = profile?.state.settings.driveClientId.trim() ?? '';
    if (!clientId) return null;
    const current = usableDriveToken(userId);
    if (!force && current) return current;
    if (driveRefreshRef.current) return driveRefreshRef.current;
    const task = (async (): Promise<DriveToken | null> => {
      try {
        const token = await requestDriveToken(clientId, { silent: true, loginHint: driveEmailRef.current });
        if (userId !== activeUserIdRef.current) return null;
        applyFreshDriveToken(userId, token, driveEmailRef.current);
        return token;
      } catch (error) {
        const temporary = !isBrowserOnline() || (error instanceof DriveError && (error.code === 'script' || error.code === 'network'));
        const existing = driveTokenRef.current;
        if (!temporary && userId === activeUserIdRef.current && (force || !existing || existing.expiresAt <= Date.now())) markDriveReconnect(userId);
        throw error;
      }
    })();
    driveRefreshRef.current = task;
    try {
      return await task;
    } finally {
      if (driveRefreshRef.current === task) driveRefreshRef.current = null;
    }
  }, [applyFreshDriveToken, markDriveReconnect, usableDriveToken]);

  const runDriveOperation = useCallback(async <T,>(operation: (accessToken: string) => Promise<T>): Promise<T> => {
    const userId = activeUserIdRef.current;
    if (!userId) throw new DriveError('auth', 'No active user');
    const known = driveSessionKnownRef.current && driveUserIdRef.current === userId;
    let token = known ? driveTokenRef.current : null;
    if (!token || token.expiresAt <= Date.now() + 30_000) {
      const renewed = await renewDriveToken(false);
      if (renewed) token = renewed;
    }
    if (!token || token.expiresAt <= Date.now()) throw new DriveError('auth', 'Session expired');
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
      }
      throw error;
    }
  }, [markDriveReconnect, renewDriveToken]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let loaded: Pick<ReturnType<typeof loadProfiles>, 'users' | 'activeUserId' | 'unreadableIds'> = { users: [], activeUserId: null, unreadableIds: [] };
      let index: ReturnType<typeof readProfilesIndex> = null;
      try {
        loaded = loadProfiles(localStorage);
        index = readProfilesIndex(localStorage);
      } catch {
        // Storage blocked by the browser: start empty.
      }
      const savedActiveId = index?.activeUserId ?? null;
      const order = index?.order ?? loaded.users.map((profile) => profile.id);
      const found = await Promise.all(order.map(async (id) => ({ id, state: await persistence.load(id) })));
      if (cancelled) return;
      let users = found.flatMap(({ id, state: saved }) => (saved?.settings.onboarded ? [{ id, state: saved }] : []));
      const activeId = users.some((profile) => profile.id === savedActiveId) ? savedActiveId : null;
      let nextLang = detectBrowserLanguage();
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
      // A slow connection must not keep the app closed: it opens in English and switches later.
      await Promise.race([loadLanguage(nextLang), new Promise((resolve) => window.setTimeout(resolve, 5000))]);
      if (cancelled) return;
      setLanguage(nextLang);
      setDraft(makeDraft(nextLang));
      setProfiles(users);
      setUnreadableProfiles(found.filter((item) => item.state === null).map((item) => item.id));
      setActiveUserId(activeId);
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Another tab changed the data: take its version instead of overwriting it with ours.
  useEffect(() => {
    if (!hydrated) return;
    const reload = async (id: string) => {
      const fresh = await persistence.load(id);
      if (!fresh?.settings.onboarded) return;
      persistedRef.current.set(id, fresh);
      if (id === activeUserIdRef.current) {
        // The tab that made the change is the one that uploads it, unless this one also has something to send.
        const { dataUpdatedAt, driveLastSyncedAt } = fresh.settings;
        const alreadySent = driveLastSyncedAt !== null && dataUpdatedAt !== null && driveLastSyncedAt >= dataUpdatedAt;
        const nothingToSend = stateRef.current !== null && lastSyncedSignatureRef.current === contentSignature(stateRef.current);
        if (alreadySent || nothingToSend) lastSyncedSignatureRef.current = contentSignature(fresh);
      }
      setProfiles((prev) =>
        prev.some((profile) => profile.id === id)
          ? prev.map((profile) => (profile.id === id ? { id, state: fresh } : profile))
          : [...prev, { id, state: fresh }],
      );
    };
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== localStorage || !event.key) return;
      if (event.key.startsWith(USER_STATE_PREFIX) && event.newValue !== null) {
        void reload(event.key.slice(USER_STATE_PREFIX.length));
      } else if (event.key === PROFILES_INDEX_KEY) {
        const order = parseProfilesIndex(event.newValue)?.order;
        if (!order) return;
        const known = profilesRef.current.map((profile) => profile.id);
        if (known.some((id) => !order.includes(id))) {
          setProfiles((prev) => prev.filter((profile) => order.includes(profile.id)));
          if (activeUserIdRef.current && !order.includes(activeUserIdRef.current)) setActiveUserId(null);
        }
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (typeof event.data === 'string') void reload(event.data);
    };
    window.addEventListener('storage', onStorage);
    tabChannel?.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('storage', onStorage);
      tabChannel?.removeEventListener('message', onMessage);
    };
  }, [hydrated]);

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
  }, [hydrated, activeUserId, creatingNewUser, applyDriveSession]);

  // Changes are waiting for a new token: the next click or tap allows the renewal.
  useEffect(() => {
    if (!driveRenewArmed || !driveToken) return;
    void loadGoogleIdentityScript().catch(() => undefined);
    const renew = () => {
      if (!isBrowserOnline()) return;
      void renewDriveToken(false).catch(() => undefined);
    };
    window.addEventListener('click', renew, { capture: true });
    return () => window.removeEventListener('click', renew, { capture: true });
  }, [driveRenewArmed, driveToken, renewDriveToken]);

  useEffect(() => {
    if (creatingNewUser || profiles.length === 0) return;
    setLanguage(state.settings.language);
  }, [state.settings.language, creatingNewUser, profiles.length]);

  useEffect(() => {
    if (!hydrated || creatingNewUser || !activeUserId) return;
    const profile = profiles.find((item) => item.id === activeUserId);
    if (!profile) return;
    if (persistedRef.current.get(activeUserId) === profile.state) return;
    persistedRef.current.set(activeUserId, profile.state);
    void persistence.save(activeUserId, profile.state).then((result) => {
      setSaveFailed(result === 'failed');
      if (result === 'overflow') tabChannel?.postMessage(activeUserId);
    });
  }, [hydrated, profiles, activeUserId, creatingNewUser]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      saveProfilesIndex(localStorage, {
        version: PROFILES_INDEX_VERSION,
        activeUserId: profiles.length > 0 ? activeUserId : null,
        order: [...profiles.map((profile) => profile.id), ...unreadableProfiles],
      });
    } catch {
      return;
    }
  }, [hydrated, profiles, activeUserId, unreadableProfiles]);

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

  const commitEntries = useCallback(async (updater: (prev: AppState) => AppState): Promise<boolean> => {
    const current = stateRef.current;
    if (!current) return false;
    const adjustments = invoiceAdjustments(current.accounts, current.entries, updater(current).entries);
    if (adjustments.length > 0) {
      invoiceAnswerRef.current?.(false);
      const accepted = await new Promise<boolean>((resolve) => {
        invoiceAnswerRef.current = resolve;
        setInvoicePrompt(adjustments);
      });
      if (!accepted) return false;
    }
    setState((prev) => adjustClosedInvoices(prev, updater(prev)));
    return true;
  }, [setState]);

  const answerInvoicePrompt = useCallback((accepted: boolean) => {
    const answer = invoiceAnswerRef.current;
    invoiceAnswerRef.current = null;
    setInvoicePrompt(null);
    answer?.(accepted);
  }, []);

  const answerBackupPrompt = useCallback((password: string | null) => {
    const answer = backupAnswerRef.current;
    backupAnswerRef.current = null;
    if (password === null) setBackupPrompt(null);
    answer?.(password);
  }, []);

  /** Reads a backup, asking for its password when needed. `null` means the user gave up. */
  const openBackup = useCallback(async (text: string): Promise<{ content: unknown; key: BackupKey | null } | null> => {
    const file: unknown = JSON.parse(text);
    if (!isEncryptedBackup(file)) return { content: file, key: null };
    if (!canEncryptBackups()) throw new Error(tr('backup.passwordUnsupported'));
    const saved = stateRef.current?.settings.backupKey;
    const opened = saved?.salt === file.kdf.salt ? await decryptBackup(file, saved) : null;
    if (saved && opened !== null) return { content: JSON.parse(opened), key: saved };
    for (let wrong = false; ; wrong = true) {
      const password = await new Promise<string | null>((resolve) => {
        backupAnswerRef.current?.(null);
        backupAnswerRef.current = resolve;
        setBackupPrompt({ wrong });
      });
      if (password === null) return null;
      const key = await deriveBackupKey(password, file.kdf.salt, file.kdf.iterations);
      const plain = await decryptBackup(file, key);
      if (plain === null) continue;
      setBackupPrompt(null);
      return { content: JSON.parse(plain), key };
    }
  }, []);

  useEffect(
    () => () => {
      answerInvoicePrompt(false);
      answerBackupPrompt(null);
    },
    [activeUserId, answerInvoicePrompt, answerBackupPrompt],
  );

  const markSynced = useCallback((userId: string, now: number, remoteModifiedAt: number | null) => {
    setProfiles((prev) =>
      prev.map((profile) =>
        profile.id === userId
          ? {
              ...profile,
              state: { ...profile.state, settings: { ...profile.state.settings, driveLastSyncedAt: now, driveRemoteModifiedAt: remoteModifiedAt, driveSyncPaused: false } },
            }
          : profile,
      ),
    );
  }, []);

  const setDriveSyncPaused = useCallback((paused: boolean) => {
    const userId = activeUserIdRef.current;
    setProfiles((prev) =>
      prev.map((profile) =>
        profile.id === userId && profile.state.settings.driveSyncPaused !== paused
          ? { ...profile, state: { ...profile.state, settings: { ...profile.state.settings, driveSyncPaused: paused } } }
          : profile,
      ),
    );
  }, []);

  const showDriveConflict = useCallback((local: AppState, remote: DriveBackupMeta | null) => {
    // The upload time is always later than the change, so it only serves for files without the latter.
    const remoteModifiedAt = remote?.dataUpdatedAt ?? remote?.modifiedTime ?? null;
    const compare: DriveCompare = {
      localModifiedAt: stateLastModifiedAt(local) || null,
      remoteModifiedAt,
      remoteNewer: (remoteModifiedAt ?? 0) > stateLastModifiedAt(local),
    };
    driveCompareRef.current = compare;
    setDriveCompare(compare);
  }, []);

  const ratesFailureMessage = useCallback((baseKey: 'rates.errorFetch' | 'rates.errorMissing'): string => {
    const settings = stateRef.current?.settings;
    if (settings?.ratesUpdatedAt) {
      return `${tr(baseKey)} ${tr('rates.basedOnLast', {
        date: formatDateTime(settings.ratesUpdatedAt),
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

  const refreshAssetPrices = useCallback(
    async (options: { force?: boolean; ids?: string[] } = {}): Promise<ActionResult> => {
      const current = stateRef.current;
      if (!current) return { ok: false, error: tr('store.notLoaded') };
      const due = current.assets.filter((asset) => {
        if (!asset.symbol || (options.ids && !options.ids.includes(asset.id))) return false;
        // A finished investment only needs the prices of the months it was held.
        if (asset.closing && asset.prices.some((point) => !point.manual)) return false;
        return options.force || !asset.priceCheckedAt || Date.now() - asset.priceCheckedAt > PRICE_REFRESH_MS;
      });
      if (due.length === 0) return { ok: true };
      setPricesLoading((count) => count + 1);
      const main = current.settings.mainCurrency;
      const firstDate = (id: string) => assetOperations(current.operations, id)[0]?.date ?? todayISO();
      const currencies = currencyQuotes(due.map((asset) => firstDate(asset.id)).sort()[0]);
      const failures: string[] = [];
      try {
        await Promise.all(
          due.map(async (asset) => {
            const result = await fetchAssetPrices(asset, main, firstDate(asset.id), currencies);
            if ('failure' in result) {
              failures.push(tr(result.failure === 'currency' ? 'invest.priceErrorCurrency' : 'invest.priceErrorFetch', { name: asset.name, currency: asset.currency }));
              return;
            }
            setState((prev) => {
              if (prev.settings.mainCurrency !== main) return prev;
              return {
                ...prev,
                assets: prev.assets.map((item) =>
                  item.id === asset.id && item.symbol === asset.symbol && item.currency === asset.currency
                    ? { ...item, prices: mergeAssetPrices(item.prices, result.prices), priceCheckedAt: Date.now() }
                    : item,
                ),
              };
            });
          }),
        );
      } finally {
        setPricesLoading((count) => count - 1);
      }
      return failures.length > 0 ? { ok: false, error: failures.join(' ') } : { ok: true };
    },
    [setState],
  );

  // Changes when an asset starts needing quotes, which fetches them right after it is saved.
  const uncheckedAssets = state.assets
    .filter((asset) => asset.symbol && !asset.priceCheckedAt)
    .map((asset) => `${asset.id}:${asset.symbol}`)
    .join('|');

  useEffect(() => {
    if (!hydrated || !activeUserId || !state.settings.onboarded) return;
    void refreshAssetPrices();
  }, [hydrated, activeUserId, state.settings.onboarded, uncheckedAssets, refreshAssetPrices]);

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
    if (!state.settings.driveAutoSync || state.settings.driveSyncPaused || driveCompare) return;
    const signature = contentSignature(state);
    if (lastSyncedSignatureRef.current === null) {
      const { dataUpdatedAt, driveLastSyncedAt } = state.settings;
      const unsent = driveLastSyncedAt !== null && dataUpdatedAt !== null && dataUpdatedAt > driveLastSyncedAt;
      lastSyncedSignatureRef.current = unsent ? '' : signature;
      if (!unsent) return;
    }
    if (signature === lastSyncedSignatureRef.current) return;
    const targetId = activeUserId;
    const timer = window.setTimeout(async () => {
      if (driveSyncingRef.current) return;
      const current = profilesRef.current.find((profile) => profile.id === targetId)?.state;
      if (!current || activeUserIdRef.current !== targetId || !isBrowserOnline()) return;
      if (!usableDriveToken(targetId) && !navigator.userActivation?.isActive) {
        setDriveRenewArmed(true);
        return;
      }
      driveSyncingRef.current = true;
      setDriveSyncing(true);
      const now = Date.now();
      const source = driveSource(localStorage, targetId);
      let conflict: DriveBackupMeta | null = null;
      try {
        const text = await serializeBackup(current, now);
        const saved = await runDriveOperation((accessToken) =>
          uploadBackupToDrive(accessToken, text, (remote) => {
            if (!remoteChangedElsewhere(remote, current.settings, source)) return true;
            conflict = remote;
            return false;
          }, { source, dataUpdatedAt: stateLastModifiedAt(current) }),
        );
        driveFailuresRef.current = 0;
        lastSyncedSignatureRef.current = contentSignature(current);
        if (activeUserIdRef.current === targetId) markSynced(targetId, now, saved.modifiedTime);
      } catch (error) {
        if (activeUserIdRef.current !== targetId) return;
        if (error instanceof DriveError && error.code === 'conflict') {
          showDriveConflict(current, conflict);
          return;
        }
        driveFailuresRef.current++;
        setDriveRetry((count) => count + 1);
      } finally {
        driveSyncingRef.current = false;
        setDriveSyncing(false);
      }
    }, Math.min(5 * 60_000, 2500 * 2 ** driveFailuresRef.current));
    return () => window.clearTimeout(timer);
  }, [hydrated, state, activeUserId, driveToken, driveCompare, driveRetry, creatingNewUser, runDriveOperation, usableDriveToken, markSynced, showDriveConflict]);

  useEffect(() => {
    const retryNow = () => {
      driveFailuresRef.current = 0;
      setDriveRetry((count) => count + 1);
    };
    window.addEventListener('online', retryNow);
    return () => window.removeEventListener('online', retryNow);
  }, []);

  const value = useMemo<StoreValue>(() => {
    const users: UserSummary[] = profiles.map((profile) => ({
      id: profile.id,
      name: profile.state.settings.userName.trim(),
      isActive: profile.id === activeUserId,
      appLockEnabled: profile.state.settings.appLockEnabled,
      appLockPinHash: profile.state.settings.appLockPinHash,
      appLockPinSalt: profile.state.settings.appLockPinSalt,
      appLockPasskey: profile.state.settings.appLockPasskey,
      appLockPasskeyIds: profile.state.settings.appLockPasskeyIds ?? [],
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
          void persistence.remove(id);
          clearLockAttempts(localStorage, id);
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
      backupPrompt,
      answerBackupPrompt,
      setBackupPassword: async (password) => {
        const userId = activeUserIdRef.current;
        try {
          const backupKey = password === null ? null : await deriveBackupKey(password);
          if (activeUserIdRef.current !== userId) return { ok: false };
          setState((prev) => ({ ...prev, settings: { ...prev.settings, backupKey } }));
          return { ok: true };
        } catch {
          return { ok: false, error: tr('backup.passwordUnsupported') };
        }
      },
      invoicePrompt,
      answerInvoicePrompt,
      saveFailed,
      unreadableProfiles,
      rescueUnreadableProfiles: async () => {
        const copies = await Promise.all(unreadableProfiles.map(async (id) => [id, await persistence.raw(id)] as const));
        return JSON.stringify(Object.fromEntries(copies), null, 2);
      },
      removeUnreadableProfiles: () => {
        for (const id of unreadableProfiles) void persistence.remove(id);
        setUnreadableProfiles([]);
      },
      drive: {
        connected: Boolean(driveToken),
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
          const token = await requestDriveToken(clientId, { loginHint: driveEmailRef.current });
          if (activeUserIdRef.current !== userId) return { ok: false, error: tr('drive.errorCancelled') };
          const email = (await fetchGoogleEmail(token.accessToken)) ?? driveEmailRef.current;
          if (activeUserIdRef.current !== userId) return { ok: false, error: tr('drive.errorCancelled') };
          const meta = await getDriveBackupMeta(token.accessToken);
          if (activeUserIdRef.current !== userId) return { ok: false, error: tr('drive.errorCancelled') };
          applyFreshDriveToken(userId, token, email);
          // Changes made while disconnected are sent by the automatic sync.
          lastSyncedSignatureRef.current = null;
          const local = stateRef.current ?? current;
          if (meta && remoteChangedElsewhere(meta, local.settings, driveSource(localStorage, userId))) {
            showDriveConflict(local, meta);
          } else {
            clearDriveCompare();
            setDriveSyncPaused(false);
          }
          return { ok: true };
        } catch (error) {
          return { ok: false, error: driveErrorMessage(error, 'drive.errorConnect') };
        } finally {
          setDriveConnecting(false);
        }
      },
      clearDriveCompare,
      ignoreDriveCompare: () => {
        clearDriveCompare();
        setDriveSyncPaused(true);
      },
      disconnectDrive: () => {
        setDriveSyncPaused(false);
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
          const text = await serializeBackup(current, now);
          const saved = await runDriveOperation((accessToken) =>
            uploadBackupToDrive(accessToken, text, undefined, { source: driveSource(localStorage, targetId), dataUpdatedAt: stateLastModifiedAt(current) }),
          );
          clearDriveCompare();
          lastSyncedSignatureRef.current = contentSignature(current);
          if (activeUserIdRef.current === targetId) markSynced(targetId, now, saved.modifiedTime);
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
        const targetId = activeUserIdRef.current;
        if (!targetId) return { ok: false, error: tr('store.notLoaded') };
        driveSyncingRef.current = true;
        setDriveSyncing(true);
        try {
          const raw = await runDriveOperation((accessToken) => downloadBackupFromDrive(accessToken));
          if (raw === null) return { ok: false, error: tr('drive.errorNoFile') };
          let opened: Awaited<ReturnType<typeof openBackup>>;
          try {
            opened = await openBackup(raw.text);
          } catch (error) {
            return { ok: false, error: error instanceof SyntaxError ? tr('store.invalidJson') : driveErrorMessage(error, 'drive.errorSync') };
          }
          if (!opened) return { ok: false };
          const cleanRaw = sanitizeState(opened.content);
          if (!cleanRaw) return { ok: false, error: tr('store.invalidBackup') };
          if (activeUserIdRef.current !== targetId) return { ok: false, error: tr('drive.errorCancelled') };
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
                driveRemoteModifiedAt: raw.modifiedTime,
              },
            },
            current,
          );
          // From now on this device protects the shared backup with the same password.
          if (opened.key) restored.settings.backupKey = opened.key;
          restored.settings.driveSyncPaused = false;
          const localized = localizeState(restored, restored.settings.language);
          lastSyncedSignatureRef.current = contentSignature(localized);
          clearDriveCompare();
          // Keeps the backup's own change time, so the data is not seen as a new local change.
          setProfiles((prev) => prev.map((profile) => (profile.id === targetId ? { ...profile, state: localized } : profile)));
          void refreshRates();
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
                  ? { ...profile, state: { ...profile.state, settings: { ...profile.state.settings, driveLastSyncedAt: null, driveRemoteModifiedAt: null, driveSyncPaused: false } } }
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
        // Made-up values have nothing to hide; hiding comes back when they are deleted.
        fresh.settings.hideValuesByDefault = !sample;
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
              ...passkeySettingsOf(existingProfile.state.settings),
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
      saveEntries: (entries) => commitEntries((prev) => upsertEntries(prev, entries)),
      setEntryStatus: (id, status) => commitEntries((prev) => withEntryStatus(prev, id, status, Date.now())),
      deleteEntryScope: (id, scope) => commitEntries((prev) => deleteEntries(prev, id, scope)),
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
        const invested = current.operations.some((operation) => operation.accountId === id) || current.assets.some((asset) => asset.accountId === id);
        if (invested) return { ok: false, error: tr('invest.accountInUse') };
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
      createRecurringSeries: (rec, firstEntry) =>
        commitEntries((prev) => createRecurringSeriesState(prev, rec, firstEntry, todayISO(), Date.now())),
      updateRecurringSeries: (rec, keepEntryId) => {
        setState((prev) => rescheduleRecurringState(prev, rec, todayISO(), Date.now(), keepEntryId));
      },
      deleteRecurringWithScope: (id, includeFutureEntries) =>
        commitEntries((prev) => deleteRecurrence(prev, id, includeFutureEntries, todayISO())),
      setRecurringActive: (id, active) => {
        setState((prev) => {
          const rec = prev.recurring.find((item) => item.id === id);
          if (!rec) return prev;
          return rescheduleRecurringState(prev, { ...rec, active }, todayISO(), Date.now());
        });
      },
      runRecurringNow: (id) => commitEntries((prev) => postRecurringNow(prev, id, todayISO(), Date.now())),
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
      commitImport: async (entries, record) => {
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
        const saved = await commitEntries((prev) => ({
          ...prev,
          entries: [...prev.entries, ...linked],
          imports: [importRecord, ...prev.imports],
        }));
        if (!saved) return { ok: false };
        return { ok: true, imported: accepted.length, skipped };
      },
      deleteImportRecord: (importId, deleteEntryIds) => commitEntries((prev) => deleteImport(prev, importId, deleteEntryIds)),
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
          const destinationChanged =
            next.settings.aiProvider !== prev.settings.aiProvider ||
            (next.settings.aiProvider === 'own' && next.settings.aiOwnBaseUrl !== prev.settings.aiOwnBaseUrl);
          if (destinationChanged) {
            // Consent was given for another recipient.
            next.settings = { ...next.settings, aiReceiptConsent: false, aiConsistencyConsent: false, aiEvaluationConsent: false };
          }
          if (normalizedPatch.language && language !== prev.settings.language) {
            return localizeState(next, language);
          }
          return next;
        });
      },
      saveInvestment: (assets, operations) => {
        const current = stateRef.current;
        if (!current) return { ok: false, error: tr('store.notLoaded') };
        const upsert = <T extends { id: string }>(list: T[], items: T[]) => {
          const updates = new Map(items.map((item) => [item.id, item]));
          return [...list.map((item) => updates.get(item.id) ?? item), ...items.filter((item) => !list.some((other) => other.id === item.id))];
        };
        const nextOperations = upsert(current.operations, operations);
        const touched = new Set(operations.map((operation) => operation.assetId));
        if ([...touched].some((id) => !operationsFit(assetOperations(nextOperations, id)))) return { ok: false, error: tr('invest.errorHeld') };
        setState((prev) => {
          const saved = upsert(prev.operations, operations);
          const nextAssets = upsert(prev.assets, assets).map((asset) => {
            const first = touched.has(asset.id) && asset.priceCheckedAt ? assetOperations(saved, asset.id)[0]?.date.slice(0, 7) : undefined;
            const known = asset.prices.find((point) => !point.manual)?.date.slice(0, 7);
            if (!first || !known || first >= known) return asset;
            // The new operation is older than the prices already fetched.
            const next = { ...asset };
            delete next.priceCheckedAt;
            return next;
          });
          return { ...prev, operations: saved, assets: withClosings(nextAssets, saved) };
        });
        return { ok: true };
      },
      deleteOperation: (id) => {
        const current = stateRef.current;
        const target = current?.operations.find((operation) => operation.id === id);
        if (!current || !target) return { ok: false, error: tr('store.notLoaded') };
        const left = current.operations.filter((operation) => operation.id !== id);
        if (!operationsFit(assetOperations(left, target.assetId))) return { ok: false, error: tr('invest.errorHeld') };
        setState((prev) => {
          const operations = prev.operations.filter((operation) => operation.id !== id);
          return { ...prev, operations, assets: withClosings(prev.assets, operations) };
        });
        return { ok: true };
      },
      deleteAsset: (id) => {
        setState((prev) => ({
          ...prev,
          operations: prev.operations.filter((operation) => operation.assetId !== id),
          assets: prev.assets
            .filter((asset) => asset.id !== id)
            .map((asset) => {
              if (asset.rolledFromId !== id) return asset;
              const next = { ...asset };
              delete next.rolledFromId;
              return next;
            }),
        }));
      },
      refreshAssetPrices,
      pricesLoading,
      changeMainCurrency: (code) => {
        setState((prev) => withMainCurrency(prev, code));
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
      importState: async (raw) => {
        const userId = activeUserIdRef.current;
        try {
          const opened = await openBackup(raw);
          if (!opened || activeUserIdRef.current !== userId) return { ok: false };
          const cleanRaw = sanitizeState(opened.content);
          if (!cleanRaw) return { ok: false, error: tr('store.invalidBackup') };
          const clean = normalizeCardAccountsForBackup(cleanRaw);
          const current = stateRef.current;
          const restored = restoreBackupSecrets(clean, current);
          // Drive sync times belong to this device, not to the imported file.
          const settings = {
            ...restored.settings,
            driveLastSyncedAt: current?.settings.driveLastSyncedAt ?? null,
            driveRemoteModifiedAt: current?.settings.driveRemoteModifiedAt ?? null,
          };
          setState(() => localizeState({ ...restored, settings }, settings.language));
          void refreshRates();
          return { ok: true };
        } catch {
          return { ok: false, error: tr('store.invalidJson') };
        }
      },
      clearData: () => {
        setState((prev) => {
          const currency = prev.settings.mainCurrency;
          const lang = prev.settings.language;
          const fresh = createInitialState(currency, lang);
          fresh.settings = { ...prev.settings, onboarded: true, sampleDataActive: false, hideValuesByDefault: prev.settings.sampleDataActive || prev.settings.hideValuesByDefault, dataUpdatedAt: Date.now() };
          fresh.accounts = defaultAccounts(currency, lang);
          return fresh;
        });
      },
    };
  }, [
    refreshAssetPrices,
    pricesLoading,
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
    setDriveSyncPaused,
    showDriveConflict,
    ratesLoading,
    ratesError,
    refreshRates,
    setState,
    commitEntries,
    markSynced,
    openBackup,
    backupPrompt,
    answerBackupPrompt,
    invoicePrompt,
    answerInvoicePrompt,
    saveFailed,
    unreadableProfiles,
    applyRecurring,
    applyFreshDriveToken,
    releaseDriveSession,
    runDriveOperation,
  ]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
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
