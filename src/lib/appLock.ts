import type { Settings } from '../types';
import { LOCK_ATTEMPTS_PREFIX } from './profiles';

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 8;
export const AUTO_LOCK_DELAY_MS = 60_000;
export const AUTO_LOCK_DELAY_OPTIONS = [60_000, 300_000, 600_000, 0] as const;

export function normalizeAutoLockDelay(value: unknown): number {
  return typeof value === 'number' && (AUTO_LOCK_DELAY_OPTIONS as readonly number[]).includes(value) ? value : AUTO_LOCK_DELAY_MS;
}

export type LockSettings = Pick<
  Settings,
  'appLockEnabled' | 'appLockPinHash' | 'appLockPinSalt' | 'appLockBiometric' | 'appLockCredentialId' | 'appLockAutoLockMs'
>;

export const LOCK_SETTINGS_RESET: LockSettings = {
  appLockEnabled: false,
  appLockPinHash: '',
  appLockPinSalt: '',
  appLockBiometric: false,
  appLockCredentialId: '',
  appLockAutoLockMs: AUTO_LOCK_DELAY_MS,
};

export function lockSettingsOf(settings: Settings): LockSettings {
  return {
    appLockEnabled: settings.appLockEnabled,
    appLockPinHash: settings.appLockPinHash,
    appLockPinSalt: settings.appLockPinSalt,
    appLockBiometric: settings.appLockBiometric,
    appLockCredentialId: settings.appLockCredentialId,
    appLockAutoLockMs: normalizeAutoLockDelay(settings.appLockAutoLockMs),
  };
}

export function normalizePin(value: string): string {
  return value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH);
}

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_MIN_LENGTH},${PIN_MAX_LENGTH}}$`).test(pin);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function fallbackHash(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  for (let round = 0; round < 256; round++) {
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  }
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

async function digestPin(pin: string, salt: string): Promise<string> {
  const input = `${salt}:${pin}`;
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    try {
      const hash = await subtle.digest('SHA-256', new TextEncoder().encode(input));
      return `sha256:${toHex(new Uint8Array(hash))}`;
    } catch {
      return `fallback:${fallbackHash(input)}`;
    }
  }
  return `fallback:${fallbackHash(input)}`;
}

export function generateLockSalt(): string {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return toHex(bytes);
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  return digestPin(normalizePin(pin), salt);
}

function equalStrings(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export async function verifyPin(pin: string, settings: Pick<Settings, 'appLockPinHash' | 'appLockPinSalt'>): Promise<boolean> {
  const normalized = normalizePin(pin);
  if (!isValidPin(normalized) || !settings.appLockPinHash || !settings.appLockPinSalt) return false;
  const computed = await digestPin(normalized, settings.appLockPinSalt);
  return equalStrings(computed, settings.appLockPinHash);
}

export function encodeBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBase64Url(value: string): ArrayBuffer {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(length));
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function webAuthnAvailable(): boolean {
  if (typeof window === 'undefined' || !window.isSecureContext) return false;
  if (typeof navigator === 'undefined' || !navigator.credentials) return false;
  return typeof window.PublicKeyCredential !== 'undefined';
}

export async function biometricPlatformAvailable(): Promise<boolean> {
  if (!webAuthnAvailable()) return false;
  try {
    if (typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

export type BiometricRegisterResult =
  | { ok: true; credentialId: string }
  | { ok: false; error: 'unsupported' | 'cancelled' | 'failed' };

export async function registerBiometricCredential(userName: string): Promise<BiometricRegisterResult> {
  if (!webAuthnAvailable()) return { ok: false, error: 'unsupported' };
  try {
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(32),
        rp: { name: 'Easy Pockie' },
        user: {
          id: randomBytes(16),
          name: userName.trim() || 'easy-pockie',
          displayName: userName.trim() || 'Easy Pockie',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60_000,
        attestation: 'none',
      },
    });
    if (!credential || credential.type !== 'public-key') return { ok: false, error: 'failed' };
    return { ok: true, credentialId: encodeBase64Url((credential as PublicKeyCredential).rawId) };
  } catch (error) {
    if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError')) {
      return { ok: false, error: 'cancelled' };
    }
    if (error instanceof DOMException && (error.name === 'NotSupportedError' || error.name === 'InvalidStateError')) {
      return { ok: false, error: 'unsupported' };
    }
    return { ok: false, error: 'failed' };
  }
}

export async function verifyBiometricCredential(credentialId: string): Promise<boolean> {
  if (!webAuthnAvailable() || !credentialId) return false;
  try {
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: randomBytes(32),
        allowCredentials: [
          {
            id: decodeBase64Url(credentialId),
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60_000,
      },
    });
    return Boolean(assertion);
  } catch {
    return false;
  }
}

export const MAX_PIN_ATTEMPTS = 5;
export const PIN_COOLDOWN_MS = 30_000;

export interface LockAttempts {
  failed: number;
  blockedUntil: number;
}

type AttemptStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const lockAttemptsKey = (userId: string) => `${LOCK_ATTEMPTS_PREFIX}${userId}`;

/** Kept in storage so reloading the page does not reset the count or the waiting time. */
export function loadLockAttempts(storage: AttemptStorage, userId: string, now = Date.now()): LockAttempts {
  try {
    const data = JSON.parse(storage.getItem(lockAttemptsKey(userId)) ?? 'null') as Partial<LockAttempts> | null;
    const failed = Number(data?.failed) || 0;
    // Never longer than one cooldown, even if the device clock was moved back.
    const blockedUntil = Math.min(Number(data?.blockedUntil) || 0, now + PIN_COOLDOWN_MS);
    return { failed, blockedUntil: blockedUntil > now ? blockedUntil : 0 };
  } catch {
    return { failed: 0, blockedUntil: 0 };
  }
}

export function registerFailedAttempt(storage: AttemptStorage, userId: string, now = Date.now()): LockAttempts {
  const failed = loadLockAttempts(storage, userId, now).failed + 1;
  const next = failed >= MAX_PIN_ATTEMPTS ? { failed: 0, blockedUntil: now + PIN_COOLDOWN_MS } : { failed, blockedUntil: 0 };
  try {
    storage.setItem(lockAttemptsKey(userId), JSON.stringify(next));
  } catch {
    // Without storage the limit still applies while the screen is open.
  }
  return next;
}

export function clearLockAttempts(storage: AttemptStorage, userId: string): void {
  try {
    storage.removeItem(lockAttemptsKey(userId));
  } catch {
    // Nothing to clear.
  }
}
