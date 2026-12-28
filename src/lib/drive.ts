export type DriveErrorCode = 'auth' | 'denied' | 'cancelled' | 'script' | 'network' | 'api';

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
  timeoutMs?: number;
}

export const DRIVE_SESSION_PREFIX = 'financas.easy-pockie.drive.';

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
export const DRIVE_BACKUP_NAME = 'financas-backup.json';

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrides?: { prompt?: string }) => void;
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
    const timeoutMs = options.timeoutMs ?? (silent ? 20000 : 180000);
    timer = setTimeout(() => {
      finish(() => reject(new DriveError('auth', 'Authorization timed out')));
    }, timeoutMs);
    try {
      client.requestAccessToken(silent ? { prompt: '' } : { prompt: 'consent' });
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
}

export async function getDriveBackupMeta(token: string): Promise<DriveBackupMeta | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${DRIVE_BACKUP_NAME}' and trashed = false`,
    fields: 'files(id,name,modifiedTime)',
    pageSize: '10',
    orderBy: 'modifiedTime desc',
  });
  const response = await driveFetch(`${DRIVE_API}/files?${params.toString()}`, { method: 'GET' }, token);
  const data = (await response.json()) as { files?: Array<{ id?: string; modifiedTime?: string }> };
  const file = data.files?.[0];
  if (!file?.id) return null;
  const parsedTime = typeof file.modifiedTime === 'string' ? Date.parse(file.modifiedTime) : Number.NaN;
  return { id: file.id, modifiedTime: Number.isFinite(parsedTime) && parsedTime > 0 ? parsedTime : null };
}

async function findDriveBackupId(token: string): Promise<string | null> {
  const meta = await getDriveBackupMeta(token);
  return meta?.id ?? null;
}

export async function uploadBackupToDrive(token: string, payload: string): Promise<string> {
  let fileId = await findDriveBackupId(token);
  if (!fileId) {
    const createResponse = await driveFetch(
      `${DRIVE_API}/files?fields=id`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: DRIVE_BACKUP_NAME, parents: ['appDataFolder'] }),
      },
      token,
    );
    const created = (await createResponse.json()) as { id?: string };
    if (!created.id) throw new DriveError('api', 'Could not create backup file');
    fileId = created.id;
  }
  await driveFetch(
    `${DRIVE_UPLOAD}/files/${encodeURIComponent(fileId)}?uploadType=media`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    },
    token,
  );
  return fileId;
}

export async function downloadBackupFromDrive(token: string): Promise<string | null> {
  const fileId = await findDriveBackupId(token);
  if (!fileId) return null;
  const response = await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, { method: 'GET' }, token);
  return response.text();
}

export async function deleteBackupFromDrive(token: string): Promise<boolean> {
  const fileId = await findDriveBackupId(token);
  if (!fileId) return false;
  await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' }, token);
  return true;
}
