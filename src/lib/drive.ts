import { BACKUP_FILE_PREFIX, backupFileName } from './backup';
import { LEGACY_DRIVE_BACKUP_NAME } from './legacyNames';
import { DRIVE_SESSION_PREFIX } from './profiles';

export type DriveErrorCode = 'auth' | 'denied' | 'cancelled' | 'script' | 'network' | 'api' | 'conflict';

export class DriveError extends Error {
  code: DriveErrorCode;

  constructor(code: DriveErrorCode, message: string) {
    super(message);
    this.name = 'DriveError';
    this.code = code;
  }
}

export interface DriveToken {
  accessToken: string;
  expiresAt: number;
}

export interface StoredDriveSession {
  accessToken: string;
  expiresAt: number;
  email: string | null;
  savedAt: number;
}

export interface DriveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface DriveTokenOptions {
  silent?: boolean;
  /** Account to renew, so that Google neither asks which one nor shows the consent page again. */
  loginHint?: string | null;
  timeoutMs?: number;
}


export function driveSessionKey(userId: string): string {
  return `${DRIVE_SESSION_PREFIX}${userId}`;
}

export function loadDriveSession(storage: DriveStorage, userId: string): StoredDriveSession | null {
  if (!userId) return null;
  try {
    const raw = storage.getItem(driveSessionKey(userId));
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<StoredDriveSession> | null;
    if (!data || typeof data !== 'object') return null;
    const savedAt = typeof data.savedAt === 'number' && Number.isFinite(data.savedAt) && data.savedAt > 0 ? data.savedAt : 0;
    if (!savedAt) return null;
    const accessToken = typeof data.accessToken === 'string' ? data.accessToken : '';
    const expiresAt = typeof data.expiresAt === 'number' && Number.isFinite(data.expiresAt) && data.expiresAt > 0 ? data.expiresAt : 0;
    const email = typeof data.email === 'string' && data.email ? data.email : null;
    return { accessToken, expiresAt, email, savedAt };
  } catch {
    return null;
  }
}

export function saveDriveSession(storage: DriveStorage, userId: string, session: Omit<StoredDriveSession, 'savedAt'>): void {
  if (!userId) return;
  try {
    storage.setItem(driveSessionKey(userId), JSON.stringify({ ...session, savedAt: Date.now() }));
  } catch {
    return;
  }
}

export function clearStoredDriveSession(storage: DriveStorage, userId: string): void {
  if (!userId) return;
  try {
    storage.removeItem(driveSessionKey(userId));
  } catch {
    return;
  }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client';
const DRIVE_SCOPE = 'openid email https://www.googleapis.com/auth/drive.appdata';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
/** Name used by older versions; still found, and renamed on the next upload. */

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrides?: { prompt?: string; login_hint?: string }) => void;
}

interface GoogleTokenClientConfig {
  client_id: string;
  scope: string;
  callback: (response: GoogleTokenResponse) => void;
  error_callback?: (error: { type?: string; message?: string }) => void;
}

interface GoogleOauth2 {
  initTokenClient: (config: GoogleTokenClientConfig) => GoogleTokenClient;
  revoke: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleOauth2;
      };
    };
  }
}

let gisPromise: Promise<void> | null = null;

export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new DriveError('script', 'Browser environment unavailable'));
  }
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisPromise) return gisPromise;
  const base = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-google-gis]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new DriveError('script', 'Failed to load Google script')));
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.googleGis = 'true';
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new DriveError('script', 'Failed to load Google script'));
    };
    document.head.appendChild(script);
  }).then(() => {
    if (!window.google?.accounts?.oauth2) throw new DriveError('script', 'Google Identity Services unavailable');
  });
  gisPromise = base.catch((error) => {
    gisPromise = null;
    throw error;
  });
  return gisPromise;
}

export async function requestDriveToken(clientId: string, options: DriveTokenOptions = {}): Promise<DriveToken> {
  await loadGoogleIdentityScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new DriveError('script', 'Google Identity Services unavailable');
  const silent = Boolean(options.silent);
  return new Promise<DriveToken>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      callback();
    };
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          const code: DriveErrorCode = response.error === 'access_denied' ? 'denied' : 'auth';
          finish(() => reject(new DriveError(code, response.error_description || response.error || 'Authorization failed')));
          return;
        }
        const expiresIn = typeof response.expires_in === 'number' ? response.expires_in : 3600;
        finish(() =>
          resolve({
            accessToken: response.access_token as string,
            expiresAt: Date.now() + Math.max(60, expiresIn - 60) * 1000,
          }),
        );
      },
      error_callback: (error) => {
        const type = error?.type || 'popup_closed';
        const code: DriveErrorCode = type === 'popup_closed' ? 'cancelled' : 'auth';
        finish(() => reject(new DriveError(code, error?.message || type)));
      },
    });
    const timeoutMs = options.timeoutMs ?? (silent ? 60000 : 180000);
    timer = setTimeout(() => {
      finish(() => reject(new DriveError('auth', 'Authorization timed out')));
    }, timeoutMs);
    try {
      const prompt = silent || options.loginHint ? '' : 'consent';
      client.requestAccessToken(options.loginHint ? { prompt, login_hint: options.loginHint } : { prompt });
    } catch (error) {
      finish(() => reject(new DriveError('auth', error instanceof Error ? error.message : String(error))));
    }
  });
}

export function revokeDriveToken(token: string): void {
  try {
    window.google?.accounts?.oauth2?.revoke(token, () => undefined);
  } catch {
    return;
  }
}

export async function fetchGoogleEmail(token: string): Promise<string | null> {
  try {
    const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { email?: string };
    return typeof data.email === 'string' ? data.email : null;
  } catch {
    return null;
  }
}

async function driveFetch(url: string, init: RequestInit, token: string): Promise<Response> {
  let response: Response;
  try {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` };
    response = await fetch(url, { ...init, headers });
  } catch (error) {
    throw new DriveError('network', error instanceof Error ? error.message : 'Network error');
  }
  if (response.status === 401) throw new DriveError('auth', 'Unauthorized');
  if (!response.ok) {
    let detail = `${response.status}`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (body.error?.message) detail = body.error.message;
    } catch {
      detail = `${response.status}`;
    }
    throw new DriveError('api', detail);
  }
  return response;
}

export interface DriveBackupMeta {
  id: string;
  modifiedTime: number | null;
  /** Device and user that sent the backup; missing in files sent by older versions. */
  source?: string;
  /** Last change of the data itself, which is always earlier than the upload. */
  dataUpdatedAt?: number | null;
}

const DEVICE_KEY = 'easy-pockie.device';
let temporaryDevice = '';

/** Identifies this browser and user in the backups they send. */
export function driveSource(storage: DriveStorage, userId: string): string {
  let device: string | null = null;
  try {
    device = storage.getItem(DEVICE_KEY);
  } catch {
    // Storage blocked: the id lasts until the page closes.
  }
  if (!device) {
    device = temporaryDevice ||= Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
    try {
      storage.setItem(DEVICE_KEY, device);
    } catch {
      // Same as above.
    }
  }
  return `${device}/${userId}`;
}

export async function getDriveBackupMeta(token: string): Promise<DriveBackupMeta | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `(name contains '${BACKUP_FILE_PREFIX}' or name = '${LEGACY_DRIVE_BACKUP_NAME}') and trashed = false`,
    fields: 'files(id,name,modifiedTime,appProperties)',
    pageSize: '10',
    orderBy: 'modifiedTime desc',
  });
  const response = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, { method: 'GET' }, token);
  const data = (await response.json()) as { files?: Array<{ id?: string; modifiedTime?: string; appProperties?: Record<string, string> }> };
  const file = data.files?.[0];
  if (!file?.id) return null;
  const meta: DriveBackupMeta = { id: file.id, modifiedTime: parseModifiedTime(file.modifiedTime) };
  if (file.appProperties?.source) {
    meta.source = file.appProperties.source;
    meta.dataUpdatedAt = Number(file.appProperties.dataUpdatedAt) || null;
  }
  return meta;
}

async function findDriveBackupId(token: string): Promise<string | null> {
  const meta = await getDriveBackupMeta(token);
  return meta?.id ?? null;
}

function parseModifiedTime(value: unknown): number | null {
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) && time > 0 ? time : null;
}

/**
 * Keeps a single backup file, renamed with the time of each upload. `mayOverwrite` receives the
 * file currently in Drive and can veto the upload when it came from somewhere else.
 */
export async function uploadBackupToDrive(
  token: string,
  payload: string,
  mayOverwrite: (remote: DriveBackupMeta) => boolean = () => true,
  origin?: { source: string; dataUpdatedAt: number },
): Promise<DriveBackupMeta> {
  const remote = await getDriveBackupMeta(token);
  if (remote && !mayOverwrite(remote)) throw new DriveError('conflict', 'Backup changed elsewhere');
  const metadata = {
    name: backupFileName(),
    ...(remote ? {} : { parents: ['appDataFolder'] }),
    ...(origin ? { appProperties: { source: origin.source, dataUpdatedAt: String(origin.dataUpdatedAt) } } : {}),
  };
  const boundary = `easy-pockie-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  const body = [
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${payload}\r\n--${boundary}--`,
  ].join('');
  const target = remote ? `/files/${encodeURIComponent(remote.id)}` : '/files';
  const response = await driveFetch(
    `${DRIVE_UPLOAD}${target}?uploadType=multipart&fields=id,modifiedTime`,
    { method: remote ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body },
    token,
  );
  const saved = (await response.json()) as { id?: string; modifiedTime?: string };
  if (!saved.id) throw new DriveError('api', 'Could not save backup file');
  return { id: saved.id, modifiedTime: parseModifiedTime(saved.modifiedTime) };
}

/** Tolerance for devices that synced before the Drive time was stored and whose clock may differ. */
const CLOCK_TOLERANCE_MS = 2 * 60_000;

/** True when the backup in Drive is not the one this device last sent or received. */
export function remoteChangedElsewhere(
  remote: DriveBackupMeta,
  known: { driveRemoteModifiedAt?: number | null; driveLastSyncedAt: number | null },
  source?: string,
): boolean {
  // Sent from here, even if the app closed before noting the time of the upload.
  if (source && remote.source === source) return false;
  if (remote.modifiedTime === null) return false;
  if (known.driveRemoteModifiedAt) return remote.modifiedTime !== known.driveRemoteModifiedAt;
  if (known.driveLastSyncedAt) return remote.modifiedTime > known.driveLastSyncedAt + CLOCK_TOLERANCE_MS;
  return true;
}

export async function downloadBackupFromDrive(token: string): Promise<{ text: string; modifiedTime: number | null } | null> {
  const remote = await getDriveBackupMeta(token);
  if (!remote) return null;
  const response = await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(remote.id)}?alt=media`, { method: 'GET' }, token);
  return { text: await response.text(), modifiedTime: remote.modifiedTime };
}

export async function deleteBackupFromDrive(token: string): Promise<boolean> {
  const fileId = await findDriveBackupId(token);
  if (!fileId) return false;
  await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' }, token);
  return true;
}
