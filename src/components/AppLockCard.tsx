import { useEffect, useState, type FormEvent } from 'react';
import { useStore } from '../store';
import { useT } from '../lib/i18n';
import {
  AUTO_LOCK_DELAY_OPTIONS,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  biometricPlatformAvailable,
  generateLockSalt,
  hashPin,
  isValidPin,
  normalizeAutoLockDelay,
  normalizePin,
  registerBiometricCredential,
  verifyPin,
} from '../lib/appLock';
import { Icon } from './Icons';

type Mode = 'idle' | 'setup' | 'change' | 'disable';

export function AppLockCard({ notify }: { notify: (message: string) => void }) {
  const store = useStore();
  const t = useT();
  const settings = store.state.settings;
  const [mode, setMode] = useState<Mode>('idle');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    biometricPlatformAvailable()
      .then((available) => {
        if (active) setBiometricAvailable(available);
      })
      .catch(() => {
        if (active) setBiometricAvailable(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const resetForm = (nextMode: Mode = 'idle') => {
    setMode(nextMode);
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setError(null);
  };

  const pinErrorMessage = (key: 'lock.pinInvalid' | 'lock.pinMismatch' | 'lock.enterCurrentPin' | 'lock.wrongCurrentPin') => {
    if (key === 'lock.pinInvalid') return t('lock.pinInvalid', { min: PIN_MIN_LENGTH, max: PIN_MAX_LENGTH });
    if (key === 'lock.pinMismatch') return t('lock.pinMismatch');
    if (key === 'lock.enterCurrentPin') return t('lock.enterCurrentPin');
    return t('lock.wrongCurrentPin');
  };

  const validateNewPin = (): boolean => {
    if (!isValidPin(newPin)) {
      setError(pinErrorMessage('lock.pinInvalid'));
      return false;
    }
    if (newPin !== confirmPin) {
      setError(pinErrorMessage('lock.pinMismatch'));
      return false;
    }
    return true;
  };

  const handleSetup = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!validateNewPin()) return;
    setBusy(true);
    const salt = generateLockSalt();
    const hash = await hashPin(newPin, salt);
    store.updateSettings({
      appLockEnabled: true,
      appLockPinHash: hash,
      appLockPinSalt: salt,
      appLockBiometric: false,
      appLockCredentialId: '',
    });
    store.unlockApp();
    setBusy(false);
    resetForm('idle');
    notify(t('lock.enabled'));
  };

  const handleChange = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!isValidPin(currentPin)) {
      setError(pinErrorMessage('lock.enterCurrentPin'));
      return;
    }
    if (!validateNewPin()) return;
    setBusy(true);
    const ok = await verifyPin(currentPin, settings);
    if (!ok) {
      setBusy(false);
      setCurrentPin('');
      setError(pinErrorMessage('lock.wrongCurrentPin'));
      return;
    }
    const salt = generateLockSalt();
    const hash = await hashPin(newPin, salt);
    store.updateSettings({ appLockPinHash: hash, appLockPinSalt: salt });
    setBusy(false);
    resetForm('idle');
    notify(t('lock.pinChanged'));
  };

  const handleDisable = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!isValidPin(currentPin)) {
      setError(pinErrorMessage('lock.enterCurrentPin'));
      return;
    }
    setBusy(true);
    const ok = await verifyPin(currentPin, settings);
    if (!ok) {
      setBusy(false);
      setCurrentPin('');
      setError(pinErrorMessage('lock.wrongCurrentPin'));
      return;
    }
    store.updateSettings({
      appLockEnabled: false,
      appLockPinHash: '',
      appLockPinSalt: '',
      appLockBiometric: false,
      appLockCredentialId: '',
    });
    store.unlockApp();
    setBusy(false);
    resetForm('idle');
    notify(t('lock.disabled'));
  };

  const handleBiometricToggle = async (enabled: boolean) => {
    if (busy) return;
    setError(null);
    if (!enabled) {
      store.updateSettings({ appLockBiometric: false, appLockCredentialId: '' });
      notify(t('lock.biometricOff'));
      return;
    }
    setBusy(true);
    const result = await registerBiometricCredential(settings.userName);
    setBusy(false);
    if (!result.ok) {
      setError(
        result.error === 'cancelled'
          ? t('lock.biometricCancelled')
          : result.error === 'unsupported'
            ? t('lock.biometricUnsupportedError')
            : t('lock.biometricRegisterFailed'),
      );
      return;
    }
    store.updateSettings({ appLockBiometric: true, appLockCredentialId: result.credentialId });
    notify(t('lock.biometricOn'));
  };

  const pinInput = (
    value: string,
    onChange: (value: string) => void,
    autoComplete: string,
    disabled: boolean,
  ) => (
    <input
      className="text-input"
      type="password"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete={autoComplete}
      maxLength={PIN_MAX_LENGTH}
      value={value}
      disabled={disabled}
      onChange={(event) => {
        onChange(normalizePin(event.target.value));
        if (error) setError(null);
      }}
      placeholder={t('lock.pinPlaceholder')}
    />
  );

  const errorBanner = error && (
    <div className="form-error" role="alert">
      <Icon name="warning" size={16} />
      <span>{error}</span>
    </div>
  );

  return (
    <section className="card">
      <div className="card-head">
        <h2>{t('lock.title')}</h2>
      </div>
      <div className="app-lock-body">
        {!settings.appLockEnabled && mode !== 'setup' && (
          <>
            <p className="hint-line">
              <Icon name="lock" size={14} /> {t('lock.intro')}
            </p>
            <button type="button" className="btn btn-primary btn-block" onClick={() => resetForm('setup')}>
              <Icon name="lock" size={18} /> {t('lock.enable')}
            </button>
          </>
        )}

        {mode === 'setup' && (
          <form className="form-stack" onSubmit={handleSetup}>
            <p className="hint-line">
              <Icon name="info" size={14} /> {t('lock.setupHint', { min: PIN_MIN_LENGTH, max: PIN_MAX_LENGTH })}
            </p>
            <label className="labeled-input">
              <span>{t('lock.newPin')}</span>
              {pinInput(newPin, setNewPin, 'new-password', busy)}
            </label>
            <label className="labeled-input">
              <span>{t('lock.confirmPin')}</span>
              {pinInput(confirmPin, setConfirmPin, 'new-password', busy)}
            </label>
            {errorBanner}
            <div className="form-actions">
              <button type="button" className="btn btn-ghost btn-grow" onClick={() => resetForm('idle')} disabled={busy}>
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary btn-grow" disabled={busy}>
                {busy ? t('lock.saving') : t('lock.enableConfirm')}
              </button>
            </div>
          </form>
        )}

        {settings.appLockEnabled && mode === 'idle' && (
          <>
            <p className="hint-banner">
              <Icon name="lock" size={16} />
              <span>{t('lock.active')}</span>
            </p>
            <div className="lock-actions">
              <button type="button" className="btn btn-ghost" onClick={() => store.lockApp()}>
                <Icon name="lock" size={18} /> {t('lock.lockNow')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => resetForm('change')}>
                <Icon name="lock" size={18} /> {t('lock.changePin')}
              </button>
              <button type="button" className="btn btn-danger-ghost" onClick={() => resetForm('disable')}>
                <Icon name="close" size={18} /> {t('lock.disable')}
              </button>
            </div>
            <label className="labeled-input">
              <span>{t('lock.autoLockLabel')}</span>
              <select
                className="text-input"
                value={normalizeAutoLockDelay(settings.appLockAutoLockMs)}
                onChange={(event) => store.updateSettings({ appLockAutoLockMs: normalizeAutoLockDelay(Number(event.target.value)) })}
              >
                {AUTO_LOCK_DELAY_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {value === 60_000
                      ? t('lock.autoLock1')
                      : value === 300_000
                        ? t('lock.autoLock5')
                        : value === 600_000
                          ? t('lock.autoLock10')
                          : t('lock.autoLockNever')}
                  </option>
                ))}
              </select>
              <small className="field-hint">{t('lock.autoLockHint')}</small>
            </label>
            {biometricAvailable === true && (
              <label className="toggle-row">
                <span>
                  <strong>{t('lock.biometric')}</strong>
                  <small>{t('lock.biometricHint')}</small>
                </span>
                <input
                  type="checkbox"
                  checked={settings.appLockBiometric}
                  disabled={busy}
                  onChange={(event) => void handleBiometricToggle(event.target.checked)}
                />
              </label>
            )}
            {biometricAvailable === false && (
              <p className="hint-line">
                <Icon name="info" size={14} /> {t('lock.biometricUnavailable')}
              </p>
            )}
            {errorBanner}
          </>
        )}

        {mode === 'change' && settings.appLockEnabled && (
          <form className="form-stack" onSubmit={handleChange}>
            <label className="labeled-input">
              <span>{t('lock.currentPin')}</span>
              {pinInput(currentPin, setCurrentPin, 'off', busy)}
            </label>
            <label className="labeled-input">
              <span>{t('lock.newPin')}</span>
              {pinInput(newPin, setNewPin, 'new-password', busy)}
            </label>
            <label className="labeled-input">
              <span>{t('lock.confirmPin')}</span>
              {pinInput(confirmPin, setConfirmPin, 'new-password', busy)}
            </label>
            {errorBanner}
            <div className="form-actions">
              <button type="button" className="btn btn-ghost btn-grow" onClick={() => resetForm('idle')} disabled={busy}>
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary btn-grow" disabled={busy}>
                {busy ? t('lock.saving') : t('lock.changeConfirm')}
              </button>
            </div>
          </form>
        )}

        {mode === 'disable' && settings.appLockEnabled && (
          <form className="form-stack" onSubmit={handleDisable}>
            <label className="labeled-input">
              <span>{t('lock.currentPin')}</span>
              {pinInput(currentPin, setCurrentPin, 'off', busy)}
            </label>
            {errorBanner}
            <div className="form-actions">
              <button type="button" className="btn btn-ghost btn-grow" onClick={() => resetForm('idle')} disabled={busy}>
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-danger btn-grow" disabled={busy}>
                {busy ? t('lock.saving') : t('lock.disableConfirm')}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
