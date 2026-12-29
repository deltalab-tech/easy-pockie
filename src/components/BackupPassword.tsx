import { useEffect, useState, type FormEvent } from 'react';
import { useStore } from '../store';
import { BACKUP_PASSWORD_MIN_LENGTH, canEncryptBackups } from '../lib/backupCrypto';
import { useT } from '../lib/i18n';
import { ConfirmDialog } from './Sheet';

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

/** Lets the user protect exported files and the Google Drive backup with a password. */
export function BackupPasswordSettings({ notify }: { notify: (message: string) => void }) {
  const store = useStore();
  const t = useT();
  const active = Boolean(store.state.settings.backupKey);
  const supported = canEncryptBackups();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    setEditing(false);
    setPassword('');
    setRepeat('');
    setError('');
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < BACKUP_PASSWORD_MIN_LENGTH) {
      setError(t('backup.passwordShort', { min: BACKUP_PASSWORD_MIN_LENGTH }));
      return;
    }
    if (password !== repeat) {
      setError(t('backup.passwordMismatch'));
      return;
    }
    setBusy(true);
    const result = await store.setBackupPassword(password);
    setBusy(false);
    if (result.ok) {
      close();
      notify(t('backup.passwordSaved'));
    } else if (result.error) setError(result.error);
  };

  return (
    <div className="subsection">
      <span className="subsection-title">{t('backup.password')}</span>
      <p className="hint-line">{supported ? t(active ? 'backup.passwordOn' : 'backup.passwordOff') : t('backup.passwordUnsupported')}</p>
      <div className="data-actions">
        <button type="button" className="btn btn-ghost" disabled={!supported} onClick={() => setEditing(true)}>
          {t(active ? 'backup.passwordChange' : 'backup.passwordSet')}
        </button>
        {active && (
          <button type="button" className="btn btn-ghost" onClick={() => setRemoving(true)}>
            {t('backup.passwordRemove')}
          </button>
        )}
      </div>

      {editing && (
        <div className="sheet-backdrop center-dialog">
          <form className="dialog" role="dialog" aria-modal="true" aria-label={t('backup.password')} onSubmit={(event) => void save(event)}>
            <h3>{t('backup.password')}</h3>
            <p>{t('backup.passwordWarning', { min: BACKUP_PASSWORD_MIN_LENGTH })}</p>
            <label className="labeled-input">
              <span>{t('backup.passwordField')}</span>
              <input className="text-input" type="password" autoComplete="new-password" autoFocus value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label className="labeled-input">
              <span>{t('backup.passwordRepeat')}</span>
              <input className="text-input" type="password" autoComplete="new-password" value={repeat} onChange={(event) => setRepeat(event.target.value)} />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="dialog-actions">
              <button type="button" className="btn btn-ghost" onClick={close}>
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {t('backup.passwordSet')}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={removing}
        title={t('backup.passwordRemove')}
        message={t('backup.passwordRemoveMessage')}
        confirmLabel={t('backup.passwordRemove')}
        danger
        onConfirm={() => {
          setRemoving(false);
          void store.setBackupPassword(null).then((result) => result.ok && notify(t('backup.passwordRemoved')));
        }}
        onCancel={() => setRemoving(false)}
      />
    </div>
  );
}
