import { useEffect, useState, type FormEvent } from 'react';
import { useStore } from '../store';
import {
  MAX_PIN_ATTEMPTS,
  PIN_MAX_LENGTH,
  clearLockAttempts,
  isValidPin,
  loadLockAttempts,
  normalizePin,
  registerFailedAttempt,
  verifyPin,
} from '../lib/appLock';
import { BACKUP_PASSWORD_MIN_LENGTH, canEncryptBackups, verifyBackupPassword } from '../lib/backupCrypto';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';

/** Asks for the password of an encrypted backup being imported or downloaded. */
export function BackupUnlockPrompt() {
  const { backupPrompt, answerBackupPrompt } = useStore();
  const t = useT();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPassword('');
    setBusy(false);
  }, [backupPrompt]);
  if (!backupPrompt) return null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    answerBackupPrompt(password);
  };

  return (
    <div className="sheet-backdrop center-dialog">
      <form className="dialog" role="dialog" aria-modal="true" aria-label={t('backup.unlockTitle')} onSubmit={submit}>
        <h3>{t('backup.unlockTitle')}</h3>
        <p>{t('backup.unlockMessage')}</p>
        <label className="labeled-input">
          <span>{t('backup.passwordField')}</span>
          <input className="text-input" type="password" autoComplete="off" autoFocus value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        {backupPrompt.wrong && !busy && (
          <p className="form-error" role="alert">
            {t('backup.unlockWrong')}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={() => answerBackupPrompt(null)}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={!password || busy}>
            {t('backup.unlockConfirm')}
          </button>
        </div>
      </form>
    </div>
  );
}

type PasswordAction = 'set' | 'change' | 'remove';

/** Changing or removing asks for the current password or, when it was forgotten, for the PIN if the app has one. */
function BackupPasswordDialog({ action, onClose, onDone }: { action: PasswordAction; onClose: () => void; onDone: () => void }) {
  const store = useStore();
  const t = useT();
  const { settings } = store.state;
  const userId = store.users.find((user) => user.isActive)?.id ?? '';
  const [forgot, setForgot] = useState(false);
  const [current, setCurrent] = useState('');
  const [pin, setPin] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const asksCurrent = action !== 'set' && !forgot;
  const asksPin = forgot && settings.appLockEnabled && settings.appLockPinHash.length > 0;
  const title = t(action === 'set' ? 'backup.passwordSet' : action === 'change' ? 'backup.passwordChange' : 'backup.passwordRemove');

  /** Error to show, or an empty string when the person may go on. */
  const checkIdentity = async (): Promise<string> => {
    if (asksCurrent) {
      const saved = settings.backupKey;
      return saved && !(await verifyBackupPassword(current, saved)) ? t('backup.wrongCurrentPassword') : '';
    }
    if (!asksPin) return '';
    const waiting = () => {
      const left = loadLockAttempts(localStorage, userId).blockedUntil - Date.now();
      return left > 0 ? t('lock.tooMany', { seconds: Math.ceil(left / 1000) }) : '';
    };
    const blocked = waiting();
    if (blocked) return blocked;
    if (await verifyPin(pin, settings)) {
      clearLockAttempts(localStorage, userId);
      return '';
    }
    const { failed } = registerFailedAttempt(localStorage, userId);
    return waiting() || t('lock.wrongPin', { remaining: MAX_PIN_ATTEMPTS - failed });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (action !== 'remove') {
      if (password.length < BACKUP_PASSWORD_MIN_LENGTH) {
        setError(t('backup.passwordShort', { min: BACKUP_PASSWORD_MIN_LENGTH }));
        return;
      }
      if (password !== repeat) {
        setError(t('backup.passwordMismatch'));
        return;
      }
    }
    setBusy(true);
    setError('');
    const problem = await checkIdentity().catch(() => t('backup.passwordUnsupported'));
    if (problem) {
      setBusy(false);
      setCurrent('');
      setPin('');
      setError(problem);
      return;
    }
    const result = await store.setBackupPassword(action === 'remove' ? null : password);
    setBusy(false);
    if (result.ok) onDone();
    else if (result.error) setError(result.error);
  };

  return (
    <div className="sheet-backdrop center-dialog">
      <form className="dialog" role="dialog" aria-modal="true" aria-label={title} onSubmit={(event) => void submit(event)}>
        <h3>{title}</h3>
        <p>{action === 'remove' ? t('backup.passwordRemoveMessage') : t('backup.passwordWarning', { min: BACKUP_PASSWORD_MIN_LENGTH })}</p>
        {forgot && <p role="status">{t('backup.forgotPasswordMessage')}</p>}
        {asksCurrent && (
          <label className="labeled-input">
            <span>{t('backup.currentPassword')}</span>
            <input className="text-input" type="password" autoComplete="off" autoFocus value={current} onChange={(event) => setCurrent(event.target.value)} />
          </label>
        )}
        {asksPin && (
          <label className="labeled-input">
            <span>{t('lock.currentPin')}</span>
            <input
              className="text-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              maxLength={PIN_MAX_LENGTH}
              value={pin}
              onChange={(event) => setPin(normalizePin(event.target.value))}
            />
          </label>
        )}
        {action !== 'remove' && (
          <>
            <label className="labeled-input">
              <span>{t(action === 'set' ? 'backup.passwordField' : 'backup.newPassword')}</span>
              <input
                className="text-input"
                type="password"
                autoComplete="new-password"
                autoFocus={action === 'set'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label className="labeled-input">
              <span>{t('backup.passwordRepeat')}</span>
              <input className="text-input" type="password" autoComplete="new-password" value={repeat} onChange={(event) => setRepeat(event.target.value)} />
            </label>
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {asksCurrent && (
          <button
            type="button"
            className="link-btn"
            disabled={busy}
            onClick={() => {
              setForgot(true);
              setCurrent('');
              setError('');
            }}
          >
            {t('backup.forgotPassword')}
          </button>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className={`btn ${action === 'remove' ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy || (asksCurrent && !current) || (asksPin && !isValidPin(pin))}
          >
            {title}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Lets the user protect exported files and the Google Drive backup with a password. */
export function BackupPasswordSettings({ notify }: { notify: (message: string) => void }) {
  const store = useStore();
  const t = useT();
  const active = Boolean(store.state.settings.backupKey);
  const locked = store.state.settings.appLockEnabled;
  const supported = canEncryptBackups();
  const [action, setAction] = useState<PasswordAction | null>(null);

  return (
    <div className="subsection">
      <span className="subsection-title">{t('backup.password')}</span>
      <p className="hint-line">{supported ? t(active ? 'backup.passwordOn' : 'backup.passwordOff') : t('backup.passwordUnsupported')}</p>
      {supported && !locked && (
        <p className="hint-line hint-warning">
          <Icon name="lock" size={14} /> {t('backup.passwordNeedsLock')}
        </p>
      )}
      <div className="data-actions">
        <button type="button" className="btn btn-ghost" disabled={!supported || !locked} onClick={() => setAction(active ? 'change' : 'set')}>
          {t(active ? 'backup.passwordChange' : 'backup.passwordSet')}
        </button>
        {active && (
          <button type="button" className="btn btn-ghost" onClick={() => setAction('remove')}>
            {t('backup.passwordRemove')}
          </button>
        )}
      </div>

      {action && (
        <BackupPasswordDialog
          action={action}
          onClose={() => setAction(null)}
          onDone={() => {
            setAction(null);
            notify(t(action === 'remove' ? 'backup.passwordRemoved' : 'backup.passwordSaved'));
          }}
        />
      )}
    </div>
  );
}
