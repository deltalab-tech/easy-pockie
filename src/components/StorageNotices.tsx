import { useState } from 'react';
import { useStore } from '../store';
import { backupFileName, serializeBackup } from '../lib/backup';
import { downloadText } from '../lib/download';
import { useMissingLanguage, useT } from '../lib/i18n';
import { Icon } from './Icons';
import { languageName } from './LanguageSelect';
import { ConfirmDialog } from './Sheet';

/** Storage problems the user must know about, whatever screen is open. */
export function StorageNotices() {
  const store = useStore();
  const t = useT();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const missingLanguage = useMissingLanguage();
  const count = store.unreadableProfiles.length;
  // The export would expose data, so it waits until the app is unlocked.
  const canExport = !store.locked && !store.loggedOut && !store.needsOnboarding;

  return (
    <>
      {missingLanguage && (
        <div className="rates-alert storage-notice" role="status">
          <Icon name="info" size={18} />
          <span>{t('language.offline', { language: languageName(missingLanguage) })}</span>
        </div>
      )}
      {store.saveFailed && canExport && (
        <div className="rates-alert storage-notice" role="alert">
          <Icon name="warning" size={18} />
          <span>{t('storage.failed')}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={async () => downloadText(backupFileName(), await serializeBackup(store.state), 'application/json')}
          >
            {t('storage.export')}
          </button>
        </div>
      )}
      {count > 0 && (
        <div className="rates-alert storage-notice" role="alert">
          <Icon name="warning" size={18} />
          <span>{t('profiles.unreadable', { count })}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={async () => downloadText('easy-pockie-rescue.json', await store.rescueUnreadableProfiles(), 'application/json')}
          >
            {t('profiles.unreadableDownload')}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(true)}>
            {t('profiles.unreadableRemove')}
          </button>
        </div>
      )}
      <ConfirmDialog
        open={confirmRemove}
        title={t('profiles.unreadableRemove')}
        message={t('profiles.unreadableRemoveConfirm')}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => {
          store.removeUnreadableProfiles();
          setConfirmRemove(false);
        }}
        onCancel={() => setConfirmRemove(false)}
      />
    </>
  );
}
