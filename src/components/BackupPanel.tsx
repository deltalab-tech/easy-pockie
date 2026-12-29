import { useRef, useState } from 'react';
import { useStore } from '../store';
import { backupFileName, serializeBackup } from '../lib/backup';
import { todayISO } from '../lib/date';
import { downloadText } from '../lib/download';
import { getLocale, useT } from '../lib/i18n';
import { investmentsToCsv } from '../lib/investmentsCsv';
import { entriesToCsv } from '../lib/stats';
import { BackupPasswordSettings } from './BackupPassword';
import { Icon } from './Icons';
import { ConfirmDialog } from './Sheet';

export function BackupPanel({ notify }: { notify: (message: string) => void }) {
  const store = useStore();
  const t = useT();
  const { state } = store;
  const { settings } = state;
  const [pendingImport, setPendingImport] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<'sample' | null>(null);
  const [confirmPullDrive, setConfirmPullDrive] = useState(false);
  const [confirmDeleteDrive, setConfirmDeleteDrive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportJson = async () => {
    try {
      downloadText(backupFileName(), await serializeBackup(state), 'application/json');
      notify(t('notify.backupExported'));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  };

  const handleExportCsv = () => {
    downloadText(`easy-pockie-entries-${todayISO()}.csv`, entriesToCsv(state), 'text/csv;charset=utf-8');
    notify(t('notify.csvExported'));
  };

  const handleExportInvestments = () => {
    downloadText(`easy-pockie-investments-${todayISO()}.csv`, investmentsToCsv(state), 'text/csv;charset=utf-8');
    notify(t('notify.csvExported'));
  };

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      setPendingImport(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.onerror = () => notify(t('notify.readError'));
    reader.readAsText(file);
  };

  const handleConnectDrive = async () => {
    const result = await store.connectDrive();
    if (result.ok) notify(t('drive.connected'));
    else if (result.error) notify(result.error);
  };

  const handlePushDrive = async () => {
    const result = await store.pushDrive();
    if (result.ok) notify(t('drive.pushDone'));
    else if (result.error) notify(result.error);
  };

  const handlePullDrive = async () => {
    setConfirmPullDrive(false);
    const result = await store.pullDrive();
    if (result.ok) notify(t('drive.pullDone'));
    else if (result.error) notify(result.error);
  };

  const handleDeleteDriveBackup = async () => {
    setConfirmDeleteDrive(false);
    const result = await store.deleteDriveBackup();
    if (result.ok) notify(t('drive.deleteDone'));
    else if (result.error) notify(result.error);
  };

  const drive = store.drive;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const lastSyncedLabel = settings.driveLastSyncedAt
    ? t('drive.lastSync', { date: new Date(settings.driveLastSyncedAt).toLocaleString(getLocale()) })
    : t('drive.neverSynced');

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>{t('more.dataBackup')}</h2>
        </div>
        <div className="data-actions">
          <button type="button" className="btn btn-ghost" onClick={handleExportJson}>
            <Icon name="download" size={18} /> {t('more.exportJson')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => fileInputRef.current?.click()}>
            <Icon name="upload" size={18} /> {t('more.importJson')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleExportCsv}>
            <Icon name="download" size={18} /> {t('more.exportCsv')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={handleExportInvestments} disabled={state.assets.length === 0}>
            <Icon name="download" size={18} /> {t('more.exportInvestmentsCsv')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset('sample')}>
            <Icon name="sparkles" size={18} /> {t('more.loadSample')}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) handleImportFile(file);
              event.target.value = '';
            }}
          />
        </div>
        <label className="toggle-row">
          <span>
            <strong>{t('more.includeAiKeys')}</strong>
            <small>{t('more.includeAiKeysHint')}</small>
          </span>
          <input
            type="checkbox"
            checked={settings.backupIncludeAiKeys}
            onChange={(event) => store.updateSettings({ backupIncludeAiKeys: event.target.checked })}
          />
        </label>
        <BackupPasswordSettings notify={notify} />
        <p className="hint-line">
          <Icon name="info" size={14} /> {t('more.dataHint')}
        </p>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>{t('drive.title')}</h2>
        </div>
        <label className="labeled-input">
          <span>{t('drive.clientIdLabel')}</span>
          <input
            className="text-input"
            value={settings.driveClientId}
            onChange={(event) => store.updateSettings({ driveClientId: event.target.value })}
            placeholder={t('drive.clientIdPlaceholder')}
            maxLength={200}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <p className="hint-line">{t('drive.clientIdHint', { origin })}</p>
        <p className="hint-line">
          <Icon name="info" size={14} /> {t('drive.originNote')}
        </p>
        <p className="hint-line">
          <Icon name="info" size={14} /> {t('drive.sessionHint')}
        </p>
        <p className="hint-line hint-warning">
          <Icon name="warning" size={14} /> {t('drive.accessBlockedHint')}
        </p>

        <div className="subsection">
          <p className={`hint-banner ${drive.connected ? '' : 'warning'}`}>
            <Icon name={drive.connected ? 'cloud' : 'info'} size={16} />
            {drive.connected
              ? t('drive.connectedAs', { email: drive.email ?? 'Google' })
              : !drive.connected && drive.needsReconnect
                ? drive.email
                  ? t('drive.expiredAs', { email: drive.email })
                  : t('drive.needsReconnect')
                : t('drive.notConnected')}
          </p>
          <div className="data-actions">
            {!drive.connected ? (
              <>
                <button type="button" className="btn btn-primary" onClick={handleConnectDrive} disabled={drive.connecting}>
                  <Icon name="cloud" size={18} />{' '}
                  {drive.connecting ? t('drive.connecting') : drive.needsReconnect ? t('drive.reconnect') : t('drive.connect')}
                </button>
                {drive.needsReconnect && (
                  <button type="button" className="btn btn-danger-ghost" onClick={() => store.disconnectDrive()}>
                    <Icon name="close" size={18} /> {t('drive.disconnect')}
                  </button>
                )}
              </>
            ) : (
              <>
                <button type="button" className="btn btn-danger" onClick={() => setConfirmDeleteDrive(true)} disabled={drive.syncing}>
                  <Icon name="trash" size={18} /> {t('drive.deleteBackup')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={handlePushDrive} disabled={drive.syncing}>
                  <Icon name="upload" size={18} /> {t('drive.push')}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmPullDrive(true)} disabled={drive.syncing}>
                  <Icon name="download" size={18} /> {t('drive.pull')}
                </button>
                <button type="button" className="btn btn-danger-ghost" onClick={() => store.disconnectDrive()}>
                  <Icon name="close" size={18} /> {t('drive.disconnect')}
                </button>
              </>
            )}
          </div>
          {settings.driveSyncPaused && settings.driveAutoSync && (
            <p className="hint-banner warning">
              <Icon name="warning" size={16} /> {t('drive.pausedNotice')}
            </p>
          )}
          {drive.syncing && (
            <p className="hint-line">
              <Icon name="repeat" size={14} /> {t('drive.syncing')}
            </p>
          )}
          <small className="muted small">{lastSyncedLabel}</small>
        </div>

        <label className="toggle-row">
          <span>
            <strong>{t('drive.autoSync')}</strong>
            <small>{t('drive.autoSyncHint')}</small>
          </span>
          <input
            type="checkbox"
            checked={settings.driveAutoSync}
            onChange={(event) => store.updateSettings({ driveAutoSync: event.target.checked, driveSyncPaused: false })}
          />
        </label>
      </section>

      <ConfirmDialog
        open={pendingImport !== null}
        title={t('more.importTitle')}
        message={t('more.importMessage')}
        confirmLabel={t('more.importConfirm')}
        danger
        onConfirm={async () => {
          setPendingImport(null);
          if (pendingImport === null) return;
          const result = await store.importState(pendingImport);
          if (result.ok) notify(t('notify.backupImported'));
          else if (result.error) notify(result.error);
        }}
        onCancel={() => setPendingImport(null)}
      />

      <ConfirmDialog
        open={confirmReset !== null}
        title={t('more.resetSampleTitle')}
        message={t('more.resetSampleMessage')}
        confirmLabel={t('more.resetSampleConfirm')}
        onConfirm={() => {
          if (confirmReset) {
            store.resetAll(true);
            notify(t('notify.sampleLoaded'));
          }
          setConfirmReset(null);
        }}
        onCancel={() => setConfirmReset(null)}
      />

      <ConfirmDialog
        open={confirmPullDrive}
        title={t('drive.pullTitle')}
        message={t('drive.pullMessage')}
        confirmLabel={t('drive.pullConfirm')}
        danger
        onConfirm={() => {
          void handlePullDrive();
        }}
        onCancel={() => setConfirmPullDrive(false)}
      />

      <ConfirmDialog
        open={confirmDeleteDrive}
        title={t('drive.deleteTitle')}
        message={t('drive.deleteMessage')}
        confirmLabel={t('drive.deleteConfirm')}
        danger
        onConfirm={() => {
          void handleDeleteDriveBackup();
        }}
        onCancel={() => setConfirmDeleteDrive(false)}
      />
    </>
  );
}
