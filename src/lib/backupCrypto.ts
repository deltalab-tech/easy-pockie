/** Password protection for backups: PBKDF2-SHA-256 derives an AES-256-GCM key from the password. */

export const BACKUP_PASSWORD_MIN_LENGTH = 8;
const ITERATIONS = 600_000;
// A file must not be able to freeze the app with an absurd amount of work.
const MAX_ITERATIONS = 5_000_000;

/** Derived key kept on the device, so automatic sync works without storing the password itself. */
export interface BackupKey {
  key: string;
  salt: string;
  iterations: number;
}

export interface EncryptedBackup {
  app: 'easy-pockie';
  format: 'encrypted-backup';
  version: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  data: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isBase64 = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
const validIterations = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_ITERATIONS;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Browsers only offer encryption on HTTPS or localhost. */
export function canEncryptBackups(): boolean {
  return Boolean(globalThis.crypto?.subtle);
}

export function sanitizeBackupKey(raw: unknown): BackupKey | null {
  if (!isRecord(raw) || !isBase64(raw.key) || !isBase64(raw.salt) || !validIterations(raw.iterations)) return null;
  return { key: raw.key, salt: raw.salt, iterations: raw.iterations };
}

export async function deriveBackupKey(
  password: string,
  salt: string = toBase64(crypto.getRandomValues(new Uint8Array(16))),
  iterations: number = ITERATIONS,
): Promise<BackupKey> {
  // The same password typed on another keyboard or system must give the same key.
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64(salt), iterations }, material, 256);
  return { key: toBase64(new Uint8Array(bits)), salt, iterations };
}

export async function verifyBackupPassword(password: string, saved: BackupKey): Promise<boolean> {
  return (await deriveBackupKey(password, saved.salt, saved.iterations)).key === saved.key;
}

const importKey = (key: string, usage: 'encrypt' | 'decrypt') => crypto.subtle.importKey('raw', fromBase64(key), 'AES-GCM', false, [usage]);

export async function encryptBackup(text: string, backupKey: BackupKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await importKey(backupKey.key, 'encrypt'), new TextEncoder().encode(text));
  const file: EncryptedBackup = {
    app: 'easy-pockie',
    format: 'encrypted-backup',
    version: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: backupKey.iterations, salt: backupKey.salt },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    data: toBase64(new Uint8Array(data)),
  };
  return JSON.stringify(file);
}

export function isEncryptedBackup(value: unknown): value is EncryptedBackup {
  return (
    isRecord(value) &&
    value.format === 'encrypted-backup' &&
    value.version === 1 &&
    isRecord(value.kdf) &&
    validIterations(value.kdf.iterations) &&
    isBase64(value.kdf.salt) &&
    isRecord(value.cipher) &&
    isBase64(value.cipher.iv) &&
    isBase64(value.data)
  );
}

/** `null` when the key is wrong or the file was changed. */
export async function decryptBackup(file: EncryptedBackup, backupKey: BackupKey): Promise<string | null> {
  try {
    const key = await importKey(backupKey.key, 'decrypt');
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(file.cipher.iv) }, key, fromBase64(file.data));
    return new TextDecoder().decode(data);
  } catch {
    return null;
  }
}
