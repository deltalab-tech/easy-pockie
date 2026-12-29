import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useStore, type UserSummary } from '../store';
import { useT } from '../lib/i18n';
import { MAX_PIN_ATTEMPTS, PIN_MAX_LENGTH, clearLockAttempts, loadLockAttempts, normalizePin, registerFailedAttempt, verifyBiometricCredential, verifyPin } from '../lib/appLock';
import { profileInitials } from '../lib/profiles';
import { Icon } from './Icons';

function userHasPin(user: UserSummary): boolean {
  return user.appLockEnabled && user.appLockPinHash.length > 0;
}

function UnlockForm({ user, onBack }: { user: UserSummary; onBack: () => void }) {
  const store = useStore();
  const t = useT();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState(() => loadLockAttempts(localStorage, user.id).blockedUntil);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const displayName = user.name || t('users.unnamed');
  const cooling = cooldownUntil > 0 && now < cooldownUntil;
  const cooldownLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const biometricReady = user.appLockBiometric && user.appLockCredentialId.length > 0;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (cooldownUntil <= 0) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= cooldownUntil) {
        setCooldownUntil(0);
        setError(null);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const complete = () => {
    setPin('');
    setError(null);
    clearLockAttempts(localStorage, user.id);
    if (user.isActive && store.locked) {
      store.unlockApp();
      return;
    }
    store.enterUser(user.id);
  };

  const submitPin = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || cooling) return;
    if (pin.length < 4) {
      setError(t('lock.enterPin'));
      return;
    }
    setBusy(true);
    const ok = await verifyPin(pin, user);
    setBusy(false);
    if (ok) {
      complete();
      return;
    }
    const next = registerFailedAttempt(localStorage, user.id);
    setPin('');
    inputRef.current?.focus();
    if (next.blockedUntil > 0) {
      setNow(Date.now());
      setCooldownUntil(next.blockedUntil);
      setError(null);
    } else {
      setError(t('lock.wrongPin', { remaining: MAX_PIN_ATTEMPTS - next.failed }));
    }
  };

  const unlockBiometric = async () => {
    if (busy || cooling || !biometricReady) return;
    setBusy(true);
    setError(null);
    const ok = await verifyBiometricCredential(user.appLockCredentialId);
    setBusy(false);
    if (ok) {
      complete();
      return;
    }
    setError(t('lock.biometricFailed'));
  };

  return (
    <div className="lock-card">
      <img src="./icons/icon-192.png" alt="" width={72} height={72} className="lock-logo" />
      <div className="lock-identity">
        <span className="user-avatar user-avatar-lg" aria-hidden="true">
          {profileInitials(displayName)}
        </span>
        <div className="lock-identity-text">
          <h1>{displayName}</h1>
          <p className="lock-subtitle">{t('users.pinPrompt', { name: displayName })}</p>
        </div>
      </div>
      <form className="form-stack lock-form" onSubmit={submitPin}>
        <label className="labeled-input">
          <span>{t('lock.pinLabel')}</span>
          <input
            ref={inputRef}
            className="text-input lock-pin-input"
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            maxLength={PIN_MAX_LENGTH}
            value={pin}
            disabled={cooling || busy}
            onChange={(event) => {
              setPin(normalizePin(event.target.value));
              if (error) setError(null);
            }}
            placeholder="••••"
            aria-invalid={error ? true : undefined}
          />
        </label>
        {error && (
          <div className="form-error" role="alert">
            <Icon name="warning" size={16} />
            <span>{error}</span>
          </div>
        )}
        {cooling && (
          <div className="form-error" role="alert">
            <Icon name="warning" size={16} />
            <span>{t('lock.tooMany', { seconds: cooldownLeft })}</span>
          </div>
        )}
        <button type="submit" className="btn btn-primary btn-large btn-block" disabled={busy || cooling || pin.length < 4}>
          <Icon name="lock" size={18} /> {busy ? t('lock.checking') : t('lock.unlock')}
        </button>
      </form>
      {biometricReady && (
        <button type="button" className="btn btn-ghost btn-block" onClick={unlockBiometric} disabled={busy || cooling}>
          <Icon name="fingerprint" size={18} /> {t('lock.useBiometric')}
        </button>
      )}
      <button type="button" className="btn btn-ghost btn-block" onClick={onBack} disabled={busy}>
        <Icon name="left" size={18} /> {t('users.switchUser')}
      </button>
      <p className="hint-line lock-hint">
        <Icon name="info" size={14} /> {t('lock.localHint')}
      </p>
    </div>
  );
}

export function LockScreen() {
  const store = useStore();
  const t = useT();
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const active = store.users.find((user) => user.isActive);
    return store.locked && active && userHasPin(active) ? active.id : null;
  });
  const selected = selectedId ? (store.users.find((user) => user.id === selectedId) ?? null) : null;

  const chooseUser = (user: UserSummary) => {
    if (!userHasPin(user)) {
      store.enterUser(user.id);
      return;
    }
    setSelectedId(user.id);
  };

  return (
    <div
      className="lock-screen"
      role="dialog"
      aria-modal="true"
      aria-label={selected ? t('lock.heading') : t('users.chooseTitle')}
    >
      {selected ? (
        <UnlockForm key={selected.id} user={selected} onBack={() => setSelectedId(null)} />
      ) : (
        <div className="lock-card lock-picker-card">
          <img src="./icons/icon-192.png" alt="" width={72} height={72} className="lock-logo" />
          <div className="lock-title">
            <Icon name="lock" size={18} />
            <h1>{t('users.chooseTitle')}</h1>
          </div>
          <p className="lock-subtitle">{t('users.pickSubtitle')}</p>
          <ul className="user-picker" aria-label={t('users.listAria')}>
            {store.users.map((user) => {
              const name = user.name || t('users.unnamed');
              const hasPin = userHasPin(user);
              return (
                <li key={user.id}>
                  <button type="button" className={`user-pick ${selectedId === user.id ? 'selected' : ''}`} onClick={() => chooseUser(user)}>
                    <span className="user-avatar" aria-hidden="true">
                      {profileInitials(name)}
                    </span>
                    <span className="user-pick-text">
                      <strong>{name}</strong>
                      <small>
                        {user.isActive && `${t('users.current')} · `}
                        {hasPin ? t('users.hasPin') : t('users.noPin')}
                      </small>
                    </span>
                    <span className="user-pick-icon" aria-hidden="true">
                      <Icon name={hasPin ? 'lock' : 'right'} size={hasPin ? 16 : 18} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => store.startNewUser()}>
            <Icon name="plus" size={18} /> {t('users.create')}
          </button>
          <p className="hint-line lock-hint">
            <Icon name="info" size={14} /> {t('users.localHint')}
          </p>
        </div>
      )}
    </div>
  );
}
