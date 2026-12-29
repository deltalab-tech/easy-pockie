import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Entry } from './types';
import { StoreProvider, useEffectiveTheme, useStore } from './store';
import { currentMonthKey, todayISO } from './lib/date';
import { isDuePendingEntry } from './lib/entryStatus';
import { getLocale, useT, type MessageKey } from './lib/i18n';
import { setMoneyValuesHidden } from './lib/currencies';
import { detectDevice } from './lib/device';
import { Dashboard } from './screens/Dashboard';
import { Entries } from './screens/Entries';
import { EntrySheet } from './components/EntrySheet';
import { PendingSheet } from './components/PendingSheet';
import { LockScreen } from './components/LockScreen';
import { ConsentDialog } from './components/Sheet';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BackupUnlockPrompt } from './components/BackupPassword';
import { InvoicePrompt } from './components/InvoicePrompt';
import { StorageNotices } from './components/StorageNotices';
import { ValuesVisibilityProvider } from './components/ValuesVisibility';
import { Icon, type IconName } from './components/Icons';
import type { AnalysisSection } from './screens/AnalysisScreen';
import type { OverviewSection } from './components/OverviewTabs';

const Onboarding = lazy(() => import('./screens/Onboarding').then((module) => ({ default: module.Onboarding })));
const Planning = lazy(() => import('./screens/Planning').then((module) => ({ default: module.Planning })));
const Investments = lazy(() => import('./screens/Investments').then((module) => ({ default: module.Investments })));
const AnalysisScreen = lazy(() => import('./screens/AnalysisScreen').then((module) => ({ default: module.AnalysisScreen })));
const More = lazy(() => import('./screens/More').then((module) => ({ default: module.More })));

export type TabId = OverviewSection | 'entries' | AnalysisSection | 'investments' | 'more';

const isAnalysis = (tab: TabId): tab is AnalysisSection => tab === 'charts' || tab === 'cashflow' || tab === 'accounts';
const isOverview = (tab: TabId): tab is OverviewSection => tab === 'dashboard' || tab === 'budgets' || tab === 'recurring';

/** Menu item that stands for each screen. */
const navItemOf = (tab: TabId): TabId => (isAnalysis(tab) ? 'charts' : isOverview(tab) ? 'dashboard' : tab);

const NAV_ITEMS: Array<{ id: TabId; labelKey: MessageKey; icon: IconName }> = [
  { id: 'dashboard', labelKey: 'nav.dashboard', icon: 'home' },
  { id: 'entries', labelKey: 'nav.entries', icon: 'list' },
  { id: 'charts', labelKey: 'nav.charts', icon: 'chart' },
  { id: 'investments', labelKey: 'nav.investments', icon: 'lineChart' },
  { id: 'more', labelKey: 'nav.more', icon: 'grid' },
];

function Splash() {
  const t = useT();
  return (
    <div className="splash" role="status" aria-live="polite">
      <img src="./icons/icon-192.png" alt="" width={72} height={72} />
      <span>{t('app.loading')}</span>
    </div>
  );
}

function MainApp() {
  const store = useStore();
  const { state } = store;
  const t = useT();
  const [tab, setTab] = useState<TabId>('dashboard');
  const [monthKey, setMonthKey] = useState(currentMonthKey());
  const [entriesMonth, setEntriesMonth] = useState<string | 'all'>(currentMonthKey());
  const [openAssetId, setOpenAssetId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [today, setToday] = useState(() => todayISO());
  const [pendingOpen, setPendingOpen] = useState(false);
  const [valuesHidden, setValuesHidden] = useState(state.settings.hideValuesByDefault);
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const [driveNoticeOpen, setDriveNoticeOpen] = useState(false);
  const seenDueIdsRef = useRef<Set<string>>(new Set());
  const driveNoticeShownRef = useRef(false);

  useEffect(() => {
    setValuesHidden(state.settings.hideValuesByDefault);
  }, [state.settings.hideValuesByDefault]);

  useEffect(() => {
    const updateOnline = () => setOnline(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  useEffect(() => {
    if (!store.drive.needsReconnect) {
      driveNoticeShownRef.current = false;
      setDriveNoticeOpen(false);
      return;
    }
    if (!online || state.settings.driveReconnectNoticeDismissed || driveNoticeShownRef.current) return;
    driveNoticeShownRef.current = true;
    setDriveNoticeOpen(true);
  }, [store.drive.needsReconnect, online, state.settings.driveReconnectNoticeDismissed]);

  setMoneyValuesHidden(valuesHidden);

  const duePending = useMemo(
    () => state.entries.filter((entry) => isDuePendingEntry(entry, today)),
    [state.entries, today],
  );

  useEffect(() => {
    const checkDay = () => {
      const next = todayISO();
      setToday((prev) => (prev === next ? prev : next));
    };
    const timer = window.setInterval(checkDay, 30_000);
    document.addEventListener('visibilitychange', checkDay);
    window.addEventListener('focus', checkDay);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkDay);
      window.removeEventListener('focus', checkDay);
    };
  }, []);

  useEffect(() => {
    if (!state.settings.onboarded) return;
    if (duePending.length === 0) {
      setPendingOpen(false);
      return;
    }
    const hasFresh = duePending.some((entry) => !seenDueIdsRef.current.has(entry.id));
    for (const entry of duePending) seenDueIdsRef.current.add(entry.id);
    if (hasFresh) setPendingOpen(true);
  }, [duePending, state.settings.onboarded]);

  const closePending = useCallback(() => setPendingOpen(false), []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = useCallback((message: string) => {
    setToast({ id: Date.now(), message });
  }, []);

  const navigate = useCallback((nextTab: TabId, options?: { month?: string }) => {
    setTab(nextTab);
    if (options?.month) {
      if (nextTab === 'entries') setEntriesMonth(options.month);
      else setMonthKey(options.month);
    }
  }, []);

  const openNewEntry = () => {
    setEditingEntry(null);
    setSheetOpen(true);
  };

  const openEditEntry = (entry: Entry) => {
    if (entry.investment) {
      setOpenAssetId(entry.investment.assetId);
      setTab('investments');
      return;
    }
    setEditingEntry(entry);
    setSheetOpen(true);
  };

  const retryRates = async () => {
    const result = await store.refreshRates();
    if (result.ok) notify(t('rates.refreshed'));
    else if (result.error) notify(result.error);
  };

  const handleDriveNoticeConnect = async (dontShowAgain: boolean) => {
    if (dontShowAgain) store.updateSettings({ driveReconnectNoticeDismissed: true });
    setDriveNoticeOpen(false);
    const result = await store.connectDrive();
    if (result.ok) notify(t('drive.connected'));
    else if (result.error) notify(result.error);
  };

  const handleDriveComparePush = async () => {
    store.clearDriveCompare();
    const result = await store.pushDrive();
    if (result.ok) notify(t('drive.pushDone'));
    else if (result.error) notify(result.error);
  };

  const handleDriveComparePull = async () => {
    store.clearDriveCompare();
    const result = await store.pullDrive();
    if (result.ok) notify(t('drive.pullDone'));
    else if (result.error) notify(result.error);
  };

  const handleDriveCompareIgnore = () => {
    store.ignoreDriveCompare();
    notify(t('drive.compareIgnored'));
  };

  const formatCompareTime = (timestamp: number | null): string =>
    timestamp ? new Date(timestamp).toLocaleString(getLocale()) : t('drive.compareUnknownTime');
  const driveCompare = store.drive.compare;

  return (
    <ValuesVisibilityProvider hidden={valuesHidden} toggle={() => setValuesHidden((value) => !value)}>
      <div className="app-shell">
      {duePending.length > 0 && (
        <div className="pending-alert" role="alert">
          <Icon name="calendar" size={18} />
          <span>
            {duePending.length === 1
              ? t('pending.bannerSingular', { count: 1 })
              : t('pending.bannerPlural', { count: duePending.length })}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPendingOpen(true)}>
            {t('pending.open')}
          </button>
        </div>
      )}
      {store.rates.error && (
        <div className="rates-alert" role="alert">
          <Icon name="warning" size={18} />
          <span>{store.rates.error}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={retryRates} disabled={store.rates.loading}>
            {store.rates.loading ? t('rates.loadingButton') : t('rates.retry')}
          </button>
        </div>
      )}
      <main className="app-main" key={navItemOf(tab)}>
        <Suspense fallback={null}>
        {tab === 'dashboard' && (
          <Dashboard
            monthKey={monthKey}
            setMonthKey={setMonthKey}
            onNavigate={navigate}
            onEditEntry={openEditEntry}
            notify={notify}
          />
        )}
        {tab === 'entries' && <Entries month={entriesMonth} setMonth={setEntriesMonth} onEditEntry={openEditEntry} notify={notify} />}
        {(tab === 'budgets' || tab === 'recurring') && <Planning section={tab} onChangeSection={setTab} monthKey={monthKey} setMonthKey={setMonthKey} notify={notify} />}
        {tab === 'investments' && <Investments openAssetId={openAssetId} onOpenAsset={setOpenAssetId} notify={notify} />}
        {isAnalysis(tab) && (
          <AnalysisScreen
            section={tab}
            onChangeSection={(section) => setTab(section)}
            monthKey={monthKey}
            setMonthKey={setMonthKey}
            onEditEntry={openEditEntry}
            notify={notify}
          />
        )}
        {tab === 'more' && <More notify={notify} />}
        </Suspense>
      </main>

      <button type="button" className="fab" onClick={openNewEntry} aria-label={t('app.newEntry')}>
        <Icon name="plus" size={28} />
      </button>

      <nav className="bottom-nav" aria-label={t('app.mainNav')}>
        <button type="button" className="nav-new-btn" onClick={openNewEntry}>
          <Icon name="plus" size={20} />
          <span>{t('app.newEntry')}</span>
        </button>
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${navItemOf(tab) === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
            aria-current={navItemOf(tab) === item.id ? 'page' : undefined}
          >
            <Icon name={item.icon} size={22} />
            <span>{t(item.labelKey)}</span>
          </button>
        ))}
      </nav>

      <EntrySheet open={sheetOpen} onClose={() => setSheetOpen(false)} entry={editingEntry} notify={notify} />
      <PendingSheet open={pendingOpen} onClose={closePending} entries={duePending} notify={notify} />

      <ConsentDialog
        open={driveNoticeOpen}
        title={t('drive.noticeTitle')}
        message={t('drive.noticeMessage')}
        checkboxLabel={t('consent.dontShowAgain')}
        cancelLabel={t('drive.noticeIgnore')}
        confirmLabel={t('drive.noticeConnect')}
        onCancel={(dontShowAgain) => {
          if (dontShowAgain) store.updateSettings({ driveReconnectNoticeDismissed: true });
          setDriveNoticeOpen(false);
        }}
        onConfirm={(dontShowAgain) => {
          void handleDriveNoticeConnect(dontShowAgain);
        }}
      />

      <InvoicePrompt />
      <BackupUnlockPrompt />

      {driveCompare && (
        <div className="sheet-backdrop center-dialog">
          <section className="dialog" role="dialog" aria-modal="true" aria-label={t('drive.compareTitle')}>
            <h3>{t('drive.compareTitle')}</h3>
            <p>{t('drive.compareMessage')}</p>
            <div className="compare-times">
              <div>
                <small>{t('drive.compareLocal')}</small>
                <strong>{formatCompareTime(driveCompare.localModifiedAt)}</strong>
              </div>
              <div>
                <small>{t('drive.compareRemote')}</small>
                <strong>{formatCompareTime(driveCompare.remoteModifiedAt)}</strong>
              </div>
            </div>
            <p className="compare-newer">
              {driveCompare.remoteNewer
                ? t('drive.compareRemoteNewer')
                : driveCompare.localModifiedAt !== null &&
                    (driveCompare.remoteModifiedAt === null || driveCompare.localModifiedAt > driveCompare.remoteModifiedAt)
                  ? t('drive.compareLocalNewer')
                  : t('drive.compareSame')}
            </p>
            <div className="choice-list">
              <button
                type="button"
                className={`btn ${driveCompare.remoteNewer ? 'btn-ghost' : 'btn-primary'} choice-option`}
                onClick={() => void handleDriveComparePush()}
              >
                <strong>{t('drive.compareSend')}</strong>
              </button>
              <button
                type="button"
                className={`btn ${driveCompare.remoteNewer ? 'btn-primary' : 'btn-ghost'} choice-option`}
                onClick={() => void handleDriveComparePull()}
              >
                <strong>{t('drive.compareReceive')}</strong>
              </button>
              <button type="button" className="btn btn-ghost choice-option" onClick={handleDriveCompareIgnore}>
                <strong>{t('drive.compareIgnore')}</strong>
                <small>{t('drive.compareIgnoreHint')}</small>
              </button>
            </div>
          </section>
        </div>
      )}

      {toast && (
        <div className="toast" role="status" key={toast.id}>
          <Icon name="check" size={16} /> {toast.message}
        </div>
      )}
      </div>
    </ValuesVisibilityProvider>
  );
}

function AppRouter() {
  const store = useStore();
  const { state, hydrated } = store;
  const t = useT();
  const theme = useEffectiveTheme(state.settings.theme);

  useEffect(() => {
    const applyDevice = () => {
      document.documentElement.dataset.device = detectDevice(window.innerWidth);
    };
    applyDevice();
    window.addEventListener('resize', applyDevice);
    return () => window.removeEventListener('resize', applyDevice);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#17141a' : '#2452b8');
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = getLocale();
  }, [t]);

  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  if (!hydrated) {
    setMoneyValuesHidden(false);
    return <Splash />;
  }
  if (store.needsOnboarding) {
    setMoneyValuesHidden(false);
    return (
      <Suspense fallback={<Splash />}>
        <Onboarding />
      </Suspense>
    );
  }
  if (store.loggedOut || store.locked) {
    setMoneyValuesHidden(false);
    return <LockScreen />;
  }
  return <MainApp key={store.users.find((user) => user.isActive)?.id ?? 'main'} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <StorageNotices />
        <AppRouter />
      </StoreProvider>
    </ErrorBoundary>
  );
}
