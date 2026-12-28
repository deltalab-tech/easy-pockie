import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Account, Category, Tag, ThemeMode } from '../types';
import { useStore } from '../store';
import { ACCOUNT_TYPE_KEYS } from '../data/defaults';
import { CRYPTO_CURRENCIES, CURRENCIES, FIAT_CURRENCIES, currencyInfo, currencyName, formatMoney, formatNumber } from '../lib/currencies';
import { accountBalances, entriesToCsv, totalBalanceMain } from '../lib/stats';
import { buildBackupSnapshot } from '../lib/backup';
import { profileInitials } from '../lib/profiles';
import { parseAmountInput } from '../lib/math';
import { todayISO } from '../lib/date';
import { LANGUAGE_OPTIONS, getLocale, useT, type Language } from '../lib/i18n';
import { Icon } from '../components/Icons';
import { ConfirmDialog } from '../components/Sheet';
import { AccountSheet, CategorySheet, TagSheet } from '../components/ManageSheets';
import { CurrencyOptions } from '../components/CurrencyOptions';
import { ImportsPanel } from '../components/ImportsPanel';
import { AiPanel } from '../components/AiPanel';
import { AppLockCard } from '../components/AppLockCard';
import { BtcDisplayToggle } from '../components/BtcDisplayToggle';
import { ValuesVisibilityButton } from '../components/ValuesVisibility';

type Section = 'accounts' | 'categories' | 'imports' | 'ai' | 'profile' | 'settings';
type CategoryTab = 'expense' | 'income' | 'tags';

function downloadText(filename: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function formatRateText(rate: number): string {
  const fixed = String(Number(rate.toFixed(6)));
  return getLocale() === 'en-US' ? fixed : fixed.replace('.', ',');
}

function RateInput({ code, mainCurrency, rate, onCommit }: { code: string; mainCurrency: string; rate: number; onCommit: (value: number) => void }) {
  const t = useT();
  const [text, setText] = useState(() => formatRateText(rate));
  useEffect(() => {
    setText(formatRateText(rate));
  }, [rate]);
  const commit = () => {
    const parsed = parseAmountInput(text);
    if (Number.isFinite(parsed) && parsed > 0) onCommit(parsed);
    else setText(formatRateText(rate));
  };
  return (
    <label className="rate-row">
      <span className="rate-pair">
        <strong>1 {code}</strong> = <em>{currencyName(code)}</em>
      </span>
      <span className="rate-input">
        <input
          value={text}
          inputMode="decimal"
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
          }}
          aria-label={t('more.rateAria', { code, main: mainCurrency })}
        />
        <span>{mainCurrency}</span>
      </span>
    </label>
  );
}

export function More({ notify }: { notify: (message: string) => void }) {
  const store = useStore();
  const t = useT();
  const { state } = store;
  const { accounts, categories, tags, entries, settings, recurring, budgets } = state;

  const [section, setSection] = useState<Section>('accounts');
  const [categoryTab, setCategoryTab] = useState<CategoryTab>('expense');

  const [accountSheetOpen, setAccountSheetOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [categorySheetOpen, setCategorySheetOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [tagSheetOpen, setTagSheetOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<Tag | null>(null);

  const [confirmMainCurrency, setConfirmMainCurrency] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<'sample' | null>(null);
  const [confirmPullDrive, setConfirmPullDrive] = useState(false);
  const [confirmDeleteDrive, setConfirmDeleteDrive] = useState(false);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const [tabScroll, setTabScroll] = useState({ overflow: false, left: false, right: false });

  const updateTabScroll = useCallback(() => {
    const el = tabsRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const overflow = max > 2;
    const left = overflow && el.scrollLeft > 2;
    const right = overflow && el.scrollLeft < max - 2;
    setTabScroll((prev) => (prev.overflow === overflow && prev.left === left && prev.right === right ? prev : { overflow, left, right }));
  }, []);

  useEffect(() => {
    updateTabScroll();
    const el = tabsRef.current;
    if (!el) return;
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateTabScroll) : null;
    observer?.observe(el);
    window.addEventListener('resize', updateTabScroll);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateTabScroll);
    };
  }, [updateTabScroll, settings.language]);

  const scrollTabs = (direction: -1 | 1) => {
    const el = tabsRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(120, el.clientWidth * 0.6), behavior: 'smooth' });
  };

  const displayName = settings.userName.trim() || t('users.unnamed');

  const activeAccounts = useMemo(() => accounts.filter((account) => !account.archived), [accounts]);
  const balances = useMemo(() => accountBalances(accounts, entries), [accounts, entries]);
  const totalBalance = useMemo(() => totalBalanceMain(accounts, entries, settings), [accounts, entries, settings]);
  const enabledCurrencies = useMemo(() => CURRENCIES.filter((currency) => settings.enabledCurrencies.includes(currency.code) || currency.code === settings.mainCurrency), [settings.enabledCurrencies, settings.mainCurrency]);

  const usageCount = (categoryId: string) =>
    entries.filter((entry) => entry.categoryId === categoryId).length +
    recurring.filter((rec) => rec.categoryId === categoryId).length +
    budgets.filter((budget) => budget.categoryId === categoryId ? 1 : 0).length;

  const tagUsage = (tagId: string) => entries.filter((entry) => entry.tags.includes(tagId)).length;

  const handleExportJson = () => {
    downloadText(`financas-backup-${todayISO()}.json`, JSON.stringify(buildBackupSnapshot(state), null, 2), 'application/json');
    notify(t('notify.backupExported'));
  };

  const handleExportCsv = () => {
    downloadText(`financas-lancamentos-${todayISO()}.csv`, entriesToCsv(state), 'text/csv;charset=utf-8');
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

  const handleToggleCurrency = (code: string) => {
    if (code === settings.mainCurrency) return;
    const next = settings.enabledCurrencies.includes(code) ? settings.enabledCurrencies.filter((item) => item !== code) : [...settings.enabledCurrencies, code];
    store.setEnabledCurrencies(next);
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
    <div className="screen">
      <header className="screen-header">
        <div>
          <small className="eyebrow">{t('more.eyebrow')}</small>
          <h1>{t('more.title')}</h1>
        </div>
        {section === 'accounts' && (
          <div className="screen-header-actions">
            <ValuesVisibilityButton />
          </div>
        )}
      </header>

      <div className="section-tabs-wrap">
        {tabScroll.overflow && (
          <button
            type="button"
            className="section-tabs-arrow"
            onClick={() => scrollTabs(-1)}
            disabled={!tabScroll.left}
            aria-label={t('more.scrollTabsLeft')}
            title={t('more.scrollTabsLeft')}
          >
            <Icon name="left" size={16} />
          </button>
        )}
        <div ref={tabsRef} className="segmented section-tabs" role="tablist" aria-label={t('more.sectionsAria')} onScroll={updateTabScroll}>
          <button type="button" role="tab" aria-selected={section === 'accounts'} className={section === 'accounts' ? 'active' : ''} onClick={() => setSection('accounts')}>
            <Icon name="wallet" size={18} /> {t('more.accounts')}
          </button>
          <button type="button" role="tab" aria-selected={section === 'categories'} className={section === 'categories' ? 'active' : ''} onClick={() => setSection('categories')}>
            <Icon name="tag" size={18} /> {t('more.categories')}
          </button>
          <button type="button" role="tab" aria-selected={section === 'imports'} className={section === 'imports' ? 'active' : ''} onClick={() => setSection('imports')}>
            <Icon name="bank" size={18} /> {t('more.imports')}
          </button>
          <button type="button" role="tab" aria-selected={section === 'ai'} className={section === 'ai' ? 'active' : ''} onClick={() => setSection('ai')}>
            <Icon name="sparkles" size={18} /> {t('more.ai')}
          </button>
          <button type="button" role="tab" aria-selected={section === 'profile'} className={section === 'profile' ? 'active' : ''} onClick={() => setSection('profile')}>
            <Icon name="user" size={18} /> {t('more.profile')}
          </button>
          <button type="button" role="tab" aria-selected={section === 'settings'} className={section === 'settings' ? 'active' : ''} onClick={() => setSection('settings')}>
            <Icon name="settings" size={18} /> {t('more.settings')}
          </button>
        </div>
        {tabScroll.overflow && (
          <button
            type="button"
            className="section-tabs-arrow"
            onClick={() => scrollTabs(1)}
            disabled={!tabScroll.right}
            aria-label={t('more.scrollTabsRight')}
            title={t('more.scrollTabsRight')}
          >
            <Icon name="right" size={16} />
          </button>
        )}
      </div>

      {section === 'accounts' && (
        <>
          <section className="hero-card subtle">
            <div className="hero-card-head">
              <small>{t('more.totalBalance', { currency: settings.mainCurrency })}</small>
              <BtcDisplayToggle />
            </div>
            <strong className={`hero-balance ${totalBalance < 0 ? 'negative' : ''}`}>{formatMoney(totalBalance, settings.mainCurrency)}</strong>
            <small>
              {activeAccounts.length === 1 ? t('more.activeAccountsSingular', { count: activeAccounts.length }) : t('more.activeAccountsPlural', { count: activeAccounts.length })} · {t('more.entriesCount', { count: entries.length })}
            </small>
          </section>

          <div className="section-title-row">
            <h2>{t('more.yourAccounts')}</h2>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditingAccount(null);
                setAccountSheetOpen(true);
              }}
            >
              <Icon name="plus" size={18} /> {t('common.newFem')}
            </button>
          </div>

          <div className="account-list">
            {accounts.map((account, index) => {
              const balance = balances[account.id] ?? 0;
              const converted = account.currency !== settings.mainCurrency ? balance * (settings.rates[account.currency] ?? 1) : null;
              return (
                <div key={account.id} className={`card account-card ${account.archived ? 'archived' : ''}`}>
                  <button
                    type="button"
                    className="account-card-open"
                    onClick={() => {
                      setEditingAccount(account);
                      setAccountSheetOpen(true);
                    }}
                  >
                    <span className="avatar" style={{ background: `${account.color}22` }}>
                      {account.icon}
                    </span>
                    <span className="account-card-main">
                      <strong>{account.name}</strong>
                      <small>
                        {t(ACCOUNT_TYPE_KEYS[account.type])} · {currencyInfo(account.currency).code}
                        {account.archived ? ` · ${t('more.archived')}` : ''}
                      </small>
                    </span>
                    <span className="account-card-balance">
                      <strong className={balance < 0 ? 'negative' : ''}>{formatMoney(balance, account.currency)}</strong>
                      {converted !== null && <small>≈ {formatMoney(converted, settings.mainCurrency)}</small>}
                    </span>
                  </button>
                  <span className="account-order-actions">
                    <button
                      type="button"
                      className="icon-btn small"
                      disabled={index === 0}
                      onClick={() => store.moveAccount(account.id, -1)}
                      aria-label={t('more.moveAccountUp')}
                      title={t('more.moveAccountUp')}
                    >
                      <Icon name="arrowUp" size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn small"
                      disabled={index === accounts.length - 1}
                      onClick={() => store.moveAccount(account.id, 1)}
                      aria-label={t('more.moveAccountDown')}
                      title={t('more.moveAccountDown')}
                    >
                      <Icon name="arrowDown" size={14} />
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
          <p className="hint-line">
            <Icon name="info" size={14} /> {t('more.accountHint')}
          </p>
          <p className="hint-line">
            <Icon name="info" size={14} /> {t('more.reorderHint')}
          </p>
        </>
      )}

      {section === 'categories' && (
        <>
          <div className="segmented small" role="tablist" aria-label={t('more.categoriesOrTagsAria')}>
            <button type="button" className={categoryTab === 'expense' ? 'active' : ''} onClick={() => setCategoryTab('expense')}>
              {t('filter.expenses')}
            </button>
            <button type="button" className={categoryTab === 'income' ? 'active' : ''} onClick={() => setCategoryTab('income')}>
              {t('filter.incomes')}
            </button>
            <button type="button" className={categoryTab === 'tags' ? 'active' : ''} onClick={() => setCategoryTab('tags')}>
              {t('more.tags')}
            </button>
          </div>

          {categoryTab !== 'tags' && (
            <>
              <div className="section-title-row">
                <h2>{categoryTab === 'expense' ? t('more.expenseCategories') : t('more.incomeCategories')}</h2>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setEditingCategory(null);
                    setCategorySheetOpen(true);
                  }}
                >
                  <Icon name="plus" size={18} /> {t('common.newFem')}
                </button>
              </div>
              <div className="category-list card-list">
                {categories
                  .filter((category) => category.type === categoryTab)
                  .map((category) => {
                    const usage = usageCount(category.id);
                    return (
                      <button
                        key={category.id}
                        type="button"
                        className="manage-row"
                        onClick={() => {
                          setEditingCategory(category);
                          setCategorySheetOpen(true);
                        }}
                      >
                        <span className="avatar avatar-sm" style={{ background: `${category.color}22` }}>
                          {category.icon}
                        </span>
                        <span className="option-text">
                          <strong>{category.name}</strong>
                          <small>{usage === 0 ? t('more.noUsage') : usage === 1 ? t('more.usageCountSingular', { count: usage }) : t('more.usageCountPlural', { count: usage })}</small>
                        </span>
                        <Icon name="edit" size={18} />
                      </button>
                    );
                  })}
              </div>
            </>
          )}

          {categoryTab === 'tags' && (
            <>
              <div className="section-title-row">
                <h2>{t('more.tags')}</h2>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setEditingTag(null);
                    setTagSheetOpen(true);
                  }}
                >
                  <Icon name="plus" size={18} /> {t('common.newFem')}
                </button>
              </div>
              {tags.length === 0 ? (
                <div className="empty-state card">
                  <span className="empty-emoji">🏷️</span>
                  <p>{t('more.noTags')}</p>
                </div>
              ) : (
                <div className="category-list card-list">
                  {tags.map((tag) => {
                    const usage = tagUsage(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        className="manage-row"
                        onClick={() => {
                          setEditingTag(tag);
                          setTagSheetOpen(true);
                        }}
                      >
                        <span className="tag-dot" style={{ background: tag.color }} />
                        <span className="option-text">
                          <strong>{tag.name}</strong>
                          <small>{usage === 0 ? t('more.noUsage') : usage === 1 ? t('more.tagUsageSingular', { count: usage }) : t('more.tagUsagePlural', { count: usage })}</small>
                        </span>
                        <Icon name="edit" size={18} />
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      {section === 'imports' && <ImportsPanel notify={notify} />}

      {section === 'ai' && <AiPanel notify={notify} />}

      {section === 'profile' && (
        <>
          <section className="card">
            <div className="card-head">
              <h2>{t('more.profile')}</h2>
              <span className="user-current-badge">{t('users.current')}</span>
            </div>
            <div className="current-user-row">
              <span className="user-avatar user-avatar-lg" aria-hidden="true">
                {profileInitials(displayName)}
              </span>
              <div className="current-user-text">
                <strong>{displayName}</strong>
                <small>{t('users.profileHint')}</small>
              </div>
            </div>
            <label className="labeled-input">
              <span>{t('more.yourName')}</span>
              <input
                className="text-input"
                value={settings.userName}
                onChange={(event) => store.updateSettings({ userName: event.target.value })}
                placeholder={t('more.namePlaceholder')}
                maxLength={40}
              />
            </label>
            <div className="data-actions">
              <button type="button" className="btn btn-ghost" onClick={() => store.logout()}>
                <Icon name="lock" size={18} /> {t('users.logout')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => store.startNewUser()}>
                <Icon name="plus" size={18} /> {t('users.create')}
              </button>
            </div>
            <p className="hint-line">
              <Icon name="info" size={14} /> {t('users.logoutHint')}
            </p>
          </section>

          <AppLockCard notify={notify} />

          <section className="card danger-card">
            <div className="card-head">
              <h2>{t('users.dangerTitle')}</h2>
            </div>
            <p className="hint-line">{t('users.deleteHint')}</p>
            <button type="button" className="btn btn-danger-ghost btn-block" onClick={() => setConfirmDeleteUser(true)}>
              <Icon name="trash" size={18} /> {t('users.deleteAll')}
            </button>
          </section>
        </>
      )}

      {section === 'settings' && (
        <>
          <section className="card">
            <div className="card-head">
              <h2>{t('more.appearance')}</h2>
            </div>
            <div className="theme-options" role="radiogroup" aria-label={t('more.themeAria')}>
              {(
                [
                  { value: 'light', label: t('more.themeLight'), icon: 'sun' },
                  { value: 'dark', label: t('more.themeDark'), icon: 'moon' },
                  { value: 'system', label: t('more.themeSystem'), icon: 'monitor' },
                ] as Array<{ value: ThemeMode; label: string; icon: 'sun' | 'moon' | 'monitor' }>
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={settings.theme === option.value}
                  className={`theme-option ${settings.theme === option.value ? 'active' : ''}`}
                  onClick={() => store.updateSettings({ theme: option.value })}
                >
                  <Icon name={option.icon} size={20} />
                  {option.label}
                </button>
              ))}
            </div>
            <label className="labeled-input">
              <span>{t('more.language')}</span>
              <select
                className="text-input"
                value={settings.language}
                onChange={(event) => store.updateSettings({ language: event.target.value as Language })}
              >
                {LANGUAGE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="hint-line">{t('more.languageHint')}</p>
            <label className="toggle-row">
              <span>
                <strong>{t('more.virtualKeypad')}</strong>
                <small>{t('more.virtualKeypadHint')}</small>
              </span>
              <input
                type="checkbox"
                checked={settings.virtualKeypad}
                onChange={(event) => store.updateSettings({ virtualKeypad: event.target.checked })}
              />
            </label>
            <label className="toggle-row">
              <span>
                <strong>{t('more.hideValuesByDefault')}</strong>
                <small>{t('more.hideValuesByDefaultHint')}</small>
              </span>
              <input
                type="checkbox"
                checked={settings.hideValuesByDefault}
                onChange={(event) => store.updateSettings({ hideValuesByDefault: event.target.checked })}
              />
            </label>
          </section>

          <section className="card">
            <div className="card-head">
              <h2>{t('more.currencies')}</h2>
            </div>
            <label className="labeled-input">
              <span>{t('more.mainCurrency')}</span>
              <select
                className="text-input"
                value={settings.mainCurrency}
                onChange={(event) => {
                  if (event.target.value !== settings.mainCurrency) setConfirmMainCurrency(event.target.value);
                }}
              >
                <CurrencyOptions />
              </select>
            </label>
            <p className="hint-line">{t('more.mainCurrencyHint')}</p>

            <div className="subsection">
              <span className="subsection-title">{t('more.activeFiat')}</span>
              <div className="currency-chip-grid">
                {FIAT_CURRENCIES.map((currency) => {
                  const active = currency.code === settings.mainCurrency || settings.enabledCurrencies.includes(currency.code);
                  const locked = currency.code === settings.mainCurrency;
                  return (
                    <button
                      key={currency.code}
                      type="button"
                      className={`currency-chip ${active ? 'active' : ''}`}
                      disabled={locked}
                      onClick={() => handleToggleCurrency(currency.code)}
                      title={locked ? `${t('more.mainCurrencyTitle')} — ${currencyName(currency.code)}` : `${active ? t('more.disableCurrency') : t('more.enableCurrency')} — ${currencyName(currency.code)}`}
                    >
                      {currency.code}
                      {locked && ' ★'}
                    </button>
                  );
                })}
              </div>
              <span className="subsection-title">{t('more.activeCrypto')}</span>
              <div className="currency-chip-grid">
                {CRYPTO_CURRENCIES.map((currency) => {
                  const active = currency.code === settings.mainCurrency || settings.enabledCurrencies.includes(currency.code);
                  const locked = currency.code === settings.mainCurrency;
                  return (
                    <button
                      key={currency.code}
                      type="button"
                      className={`currency-chip ${active ? 'active' : ''}`}
                      disabled={locked}
                      onClick={() => handleToggleCurrency(currency.code)}
                      title={locked ? `${t('more.mainCurrencyTitle')} — ${currencyName(currency.code)}` : `${active ? t('more.disableCurrency') : t('more.enableCurrency')} — ${currencyName(currency.code)}`}
                    >
                      {currency.code}
                      {locked && ' ★'}
                    </button>
                  );
                })}
              </div>
              <p className="hint-line">{t('more.activeCurrenciesHint')}</p>
            </div>

            <div className="subsection">
              <span className="subsection-title">{t('more.ratesTitle', { currency: settings.mainCurrency })}</span>
              <div className={`hint-banner ${store.rates.error ? 'warning' : ''}`}>
                <Icon name={store.rates.error ? 'warning' : store.rates.loading ? 'repeat' : 'check'} size={16} />
                <span>
                  {store.rates.loading
                    ? t('rates.loading')
                    : store.rates.error
                      ? store.rates.error
                      : store.rates.updatedAt
                        ? t('rates.updatedAt', {
                            date: new Date(store.rates.updatedAt).toLocaleString(getLocale()),
                            source: store.rates.source || 'Yahoo Finance',
                          })
                        : t('rates.never')}
                </span>
              </div>
              <div className="data-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={store.rates.loading}
                  onClick={async () => {
                    const result = await store.refreshRates();
                    if (result.ok) notify(t('rates.refreshed'));
                    else if (result.error) notify(result.error);
                  }}
                >
                  <Icon name="repeat" size={18} /> {store.rates.loading ? t('rates.loadingButton') : t('rates.refresh')}
                </button>
              </div>
              <p className="hint-line">
                <Icon name="info" size={14} /> {t('rates.autoHint')}
              </p>
              <p className="hint-line">{t('more.ratesHint', { rate: formatNumber(settings.rates.USD ?? 1, 2), currency: settings.mainCurrency })}</p>
              <div className="rate-list">
                {enabledCurrencies
                  .filter((currency) => currency.code !== settings.mainCurrency)
                  .map((currency) => (
                    <RateInput
                      key={currency.code}
                      code={currency.code}
                      mainCurrency={settings.mainCurrency}
                      rate={settings.rates[currency.code] ?? 1}
                      onCommit={(value) => store.setRate(currency.code, value)}
                    />
                  ))}
                {enabledCurrencies.length <= 1 && <p className="muted small">{t('more.activateAnother')}</p>}
              </div>
            </div>
          </section>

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
                onChange={(event) => store.updateSettings({ driveAutoSync: event.target.checked })}
              />
            </label>
          </section>

          <section className="card about-card">
            <div className="card-head">
              <h2>{t('more.about')}</h2>
            </div>
            <p>{t('more.aboutText', { brand: 'Easy Pockie' })}</p>
            <p>{t('more.aboutFree')}</p>
            <p>
              {t('more.aboutRepo')}{' '}
              <a className="repo-link" href="https://github.com/deltalab-tech/easy-pockie" target="_blank" rel="noreferrer">
                https://github.com/deltalab-tech/easy-pockie
              </a>
            </p>
            <p className="muted small">{t('more.aboutPwa')}</p>
          </section>
        </>
      )}

      <AccountSheet open={accountSheetOpen} onClose={() => setAccountSheetOpen(false)} account={editingAccount} notify={notify} />
      <CategorySheet
        open={categorySheetOpen}
        onClose={() => setCategorySheetOpen(false)}
        category={editingCategory}
        defaultType={categoryTab === 'income' ? 'income' : 'expense'}
        notify={notify}
      />
      <TagSheet open={tagSheetOpen} onClose={() => setTagSheetOpen(false)} tag={editingTag} notify={notify} />

      <ConfirmDialog
        open={confirmMainCurrency !== null}
        title={t('more.changeMainTitle')}
        message={t('more.changeMainMessage', {
          from: settings.mainCurrency,
          to: confirmMainCurrency ?? '',
          rate: formatNumber(settings.rates[confirmMainCurrency ?? ''] ?? 1, 4),
        })}
        confirmLabel={t('more.changeMainConfirm')}
        onConfirm={() => {
          if (confirmMainCurrency) {
            store.changeMainCurrency(confirmMainCurrency);
            notify(t('more.mainCurrencyChanged', { code: confirmMainCurrency }));
          }
          setConfirmMainCurrency(null);
        }}
        onCancel={() => setConfirmMainCurrency(null)}
      />

      <ConfirmDialog
        open={pendingImport !== null}
        title={t('more.importTitle')}
        message={t('more.importMessage')}
        confirmLabel={t('more.importConfirm')}
        danger
        onConfirm={() => {
          if (pendingImport !== null) {
            const result = store.importState(pendingImport);
            notify(result.ok ? t('notify.backupImported') : result.error ?? t('notify.backupImportFailed'));
          }
          setPendingImport(null);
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

      <ConfirmDialog
        open={confirmDeleteUser}
        title={t('users.deleteTitle', { name: displayName })}
        message={t('users.deleteMessage', { name: displayName })}
        confirmLabel={t('users.deleteConfirm')}
        danger
        onConfirm={() => {
          setConfirmDeleteUser(false);
          store.deleteActiveUser();
        }}
        onCancel={() => setConfirmDeleteUser(false)}
      />
    </div>
  );
}
