import { describe, expect, it } from 'vitest';
import {
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  biometricPlatformAvailable,
  decodeBase64Url,
  encodeBase64Url,
  generateLockSalt,
  hashPin,
  isValidPin,
  normalizePin,
  registerBiometricCredential,
  verifyBiometricCredential,
  verifyPin,
} from './appLock';
import { translate } from './i18n';

describe('app lock PIN', () => {
  it('normalizes PIN input to 4-8 numeric digits', () => {
    expect(normalizePin('12a3-4 56789')).toBe('12345678');
    expect(PIN_MIN_LENGTH).toBe(4);
    expect(PIN_MAX_LENGTH).toBe(8);
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('12345678')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('123456789')).toBe(false);
    expect(isValidPin('12a4')).toBe(false);
  });

  it('hashes and verifies the PIN with a random salt', async () => {
    const salt = generateLockSalt();
    const otherSalt = generateLockSalt();
    expect(salt).toMatch(/^[0-9a-f]{32}$/);
    expect(salt).not.toBe(otherSalt);
    const hash = await hashPin('4826', salt);
    expect(hash.startsWith('sha256:') || hash.startsWith('fallback:')).toBe(true);
    expect(hash).toBe(await hashPin('4826', salt));
    expect(hash).not.toBe(await hashPin('4826', otherSalt));
    expect(hash).not.toBe(await hashPin('4827', salt));
    expect(await verifyPin('4826', { appLockPinHash: hash, appLockPinSalt: salt })).toBe(true);
    expect(await verifyPin('4827', { appLockPinHash: hash, appLockPinSalt: salt })).toBe(false);
    expect(await verifyPin('', { appLockPinHash: hash, appLockPinSalt: salt })).toBe(false);
    expect(await verifyPin('4826', { appLockPinHash: '', appLockPinSalt: salt })).toBe(false);
  });

  it('round-trips credential ids as base64url', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const encoded = encodeBase64Url(bytes.buffer);
    expect(encoded).not.toMatch(/[+/=]/);
    expect(Array.from(new Uint8Array(decodeBase64Url(encoded)))).toEqual(Array.from(bytes));
  });

  it('reports biometrics as unavailable outside a browser', async () => {
    expect(await biometricPlatformAvailable()).toBe(false);
    expect(await verifyBiometricCredential('abc')).toBe(false);
    expect(await registerBiometricCredential('Ana')).toEqual({ ok: false, error: 'unsupported' });
  });

  it('has lock labels in all three languages', () => {
    for (const lang of ['pt', 'en', 'es'] as const) {
      expect(translate(lang, 'lock.title').length).toBeGreaterThan(0);
      expect(translate(lang, 'lock.unlock').length).toBeGreaterThan(0);
      expect(translate(lang, 'lock.biometric').length).toBeGreaterThan(0);
      expect(translate(lang, 'lock.wrongPin', { remaining: 3 })).toContain('3');
    }
  });
});
