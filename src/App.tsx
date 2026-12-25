import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Entry } from './types';
import { StoreProvider, useEffectiveTheme, useStore } from './store';
import { currentMonthKey, todayISO } from './lib/date';
import { isDuePendingEntry } from './lib/entryStatus';
import { localeFor, useT, type MessageKey } from './lib/i18n';
import { detectDevice } from './lib/device';
import { Onboarding } from './screens/Onboarding';
import { Dashboard } from './screens/Dashboard';
import { Entries } from './screens/Entries';
import { Planning } from './screens/Planning';
import { ChartsScreen } from './screens/ChartsScreen';
import { CashflowScreen } from './screens/CashflowScreen';
import { More } from './screens/More';
import { EntrySheet } from './components/EntrySheet';
import { PendingSheet } from './components/PendingSheet';
import { LockScreen } from './components/LockScreen';
import { Icon, type IconName } from './components/Icons';

export type TabId = 'dashboard' | 'entries' | 'planning' | 'charts' | 'cashflow' | 'more';

const NAV_ITEMS: Array<{ id: TabId; labelKey: MessageKey; icon: IconName }> = [
  { id: 'dashboard', labelKey: 'nav.dashboard', icon: 'home' },
  { id: 'entries', labelKey: 'nav.entries', icon: 'list' },
  { id: 'planning', labelKey: 'nav.planning', icon: 'target' },
  { id: 'charts', labelKey: 'nav.charts', icon: 'chart' },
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
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [today, setToday] = useState(() => todayISO());
  const [pendingOpen, setPendingOpen] = useState(false);
  const seenDueIdsRef = useRef<Set<string>>(new Set());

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
    setEditingEntry(entry);
    setSheetOpen(true);
  };

  const retryRates = async () => {
    const result = await store.refreshRates();
    if (result.ok) notify(t('rates.refreshed'));
    else if (result.error) notify(result.error);
  };

  return (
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
      <main className="app-main" key={tab === 'entries' ? 'entries' : tab}>
        {tab === 'dashboard' && <Dashboard monthKey={monthKey} setMonthKey={setMonthKey} onNavigate={navigate} onEditEntry={openEditEntry} notify={notify} />}
        {tab === 'entries' && <Entries month={entriesMonth} setMonth={setEntriesMonth} onEditEntry={openEditEntry} notify={notify} />}
        {tab === 'planning' && <Planning monthKey={monthKey} setMonthKey={setMonthKey} notify={notify} />}
        {tab === 'charts' && <ChartsScreen monthKey={monthKey} setMonthKey={setMonthKey} />}
        {tab === 'cashflow' && <CashflowScreen onEditEntry={openEditEntry} notify={notify} />}
        {tab === 'more' && <More notify={notify} />}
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
            className={`nav-item ${tab === item.id || (item.id === 'charts' && tab === 'cashflow') ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
            aria-current={tab === item.id || (item.id === 'charts' && tab === 'cashflow') ? 'page' : undefined}
          >
            <Icon name={item.icon} size={22} />
            <span>{t(item.labelKey)}</span>
          </button>
        ))}
      </nav>

      <EntrySheet open={sheetOpen} onClose={() => setSheetOpen(false)} entry={editingEntry} notify={notify} />
      <PendingSheet open={pendingOpen} onClose={closePending} entries={duePending} notify={notify} />

      {toast && (
        <div className="toast" role="status" key={toast.id}>
          <Icon name="check" size={16} /> {toast.message}
        </div>
      )}
    </div>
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
    document.documentElement.lang = localeFor(state.settings.language);
  }, [state.settings.language]);

  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  if (!hydrated) return <Splash />;
  if (store.needsOnboarding) return <Onboarding />;
  if (store.loggedOut || store.locked) return <LockScreen />;
  return <MainApp key={store.users.find((user) => user.isActive)?.id ?? 'main'} />;
}

export default function App() {
  return (
    <StoreProvider>
      <AppRouter />
    </StoreProvider>
  );
}
