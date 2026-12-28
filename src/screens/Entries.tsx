import { useMemo, useState } from 'react';
import type { Entry, EntryType } from '../types';
import { useStore } from '../store';
import { buildLookup, EntryRow } from '../components/EntryList';
import { EntrySheet } from '../components/EntrySheet';
import { EntryCalendar } from '../components/EntryCalendar';
import { ValuesVisibilityButton } from '../components/ValuesVisibility';
import { Icon } from '../components/Icons';
import { currentMonthKey, formatDateShort, formatDayLabel, monthLabel, todayISO } from '../lib/date';
import { formatMoney } from '../lib/currencies';
import { entryMainAmount } from '../lib/budgets';
import { isRealizedEntry } from '../lib/entryStatus';
import { useT } from '../lib/i18n';

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

type TypeFilter = 'all' | EntryType;

export function Entries({
  month,
  setMonth,
  onEditEntry,
  notify,
}: {
  month: string | 'all';
  setMonth: (month: string | 'all') => void;
  onEditEntry: (entry: Entry) => void;
  notify: (message: string) => void;
}) {
  const { state } = useStore();
  const t = useT();
  const { accounts, categories, tags, entries, settings } = state;
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [calMonth, setCalMonth] = useState(() => (month !== 'all' ? month : currentMonthKey()));
  const [selectedDate, setSelectedDate] = useState(() => todayISO());
  const [addDate, setAddDate] = useState<string | null>(null);
  const lookup = useMemo(() => buildLookup(accounts, categories, tags), [accounts, categories, tags]);

  const months = useMemo(() => {
    const set = new Set<string>([currentMonthKey()]);
    for (const entry of entries) set.add(entry.date.slice(0, 7));
    if (month !== 'all') set.add(month);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [entries, month]);

  const matching = useMemo(() => {
    const q = normalize(query.trim());
    return entries
      .filter((entry) => {
        if (typeFilter !== 'all' && entry.type !== typeFilter) return false;
        if (!q) return true;
        const category = entry.categoryId ? lookup.categories.get(entry.categoryId) : undefined;
        const account = lookup.accounts.get(entry.accountId);
        const toAccount = entry.toAccountId ? lookup.accounts.get(entry.toAccountId) : undefined;
        const tagNames = entry.tags.map((id) => lookup.tags.get(id)?.name ?? '').join(' ');
        const haystack = normalize([entry.description, category?.name ?? '', account?.name ?? '', toAccount?.name ?? '', tagNames, entry.location ?? ''].join(' '));
        return haystack.includes(q);
      })
      .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)));
  }, [entries, typeFilter, query, lookup]);

  const filtered = useMemo(() => (month === 'all' ? matching : matching.filter((entry) => entry.date.slice(0, 7) === month)), [matching, month]);
  const calendarEntries = useMemo(() => matching.filter((entry) => entry.date.slice(0, 7) === calMonth), [matching, calMonth]);
  const selectedDayEntries = useMemo(() => matching.filter((entry) => entry.date === selectedDate), [matching, selectedDate]);

  const groups = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const entry of filtered) {
      const list = map.get(entry.date);
      if (list) list.push(entry);
      else map.set(entry.date, [entry]);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const totalsSource = view === 'calendar' ? calendarEntries : filtered;
  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const entry of totalsSource) {
      if (!isRealizedEntry(entry)) continue;
      if (entry.type === 'income') income += entryMainAmount(entry);
      else if (entry.type === 'expense') expense += entryMainAmount(entry);
    }
    return { income, expense };
  }, [totalsSource]);

  const selectedTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const entry of selectedDayEntries) {
      if (!isRealizedEntry(entry)) continue;
      if (entry.type === 'income') income += entryMainAmount(entry);
      else if (entry.type === 'expense') expense += entryMainAmount(entry);
    }
    return { income, expense };
  }, [selectedDayEntries]);

  const baseDate = month !== 'all' && month !== currentMonthKey() ? `${month}-01` : todayISO();
  const adding = addDate !== null;
  const count = view === 'calendar' ? calendarEntries.length : filtered.length;

  const selectView = (next: 'list' | 'calendar') => {
    setView(next);
    if (next === 'calendar' && month !== 'all') {
      setCalMonth(month);
      if (selectedDate.slice(0, 7) !== month) setSelectedDate(month === currentMonthKey() ? todayISO() : `${month}-01`);
    }
  };

  const changeCalMonth = (next: string) => {
    setCalMonth(next);
    if (selectedDate.slice(0, 7) !== next) setSelectedDate(next === currentMonthKey() ? todayISO() : `${next}-01`);
  };

  const openNew = () => setAddDate(view === 'calendar' ? selectedDate : baseDate);

  const monthOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> = [{ value: 'all', label: t('entries.allMonths') }];
    for (const key of months) {
      const label = monthLabel(key);
      options.push({ value: key, label: label.charAt(0).toUpperCase() + label.slice(1) });
    }
    return options;
  }, [months, t]);

  const filterOptions: Array<{ value: TypeFilter; label: string }> = [
    { value: 'all', label: t('filter.all') },
    { value: 'expense', label: t('filter.expenses') },
    { value: 'income', label: t('filter.incomes') },
    { value: 'transfer', label: t('filter.transfers') },
  ];

  return (
    <div className="screen">
      <header className="screen-header">
        <div>
          <small className="eyebrow">
            {count === 1 ? t('entries.countSingular', { count }) : t('entries.countPlural', { count })}
          </small>
          <h1>{t('entries.title')}</h1>
        </div>
        <div className="screen-header-actions">
          <ValuesVisibilityButton />
          <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
            <Icon name="plus" size={18} /> {t('common.newMasc')}
          </button>
        </div>
      </header>

      <div className="segmented small" role="tablist" aria-label={t('calendar.viewAria')}>
        <button type="button" role="tab" aria-selected={view === 'list'} className={view === 'list' ? 'active' : ''} onClick={() => selectView('list')}>
          <Icon name="list" size={17} /> {t('calendar.viewList')}
        </button>
        <button type="button" role="tab" aria-selected={view === 'calendar'} className={view === 'calendar' ? 'active' : ''} onClick={() => selectView('calendar')}>
          <Icon name="calendar" size={17} /> {t('calendar.viewCalendar')}
        </button>
      </div>

      <div className="filters-card">
        <div className="search-field">
          <Icon name="search" size={18} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('entries.searchPlaceholder')} aria-label={t('entries.searchAria')} />
          {query && (
            <button type="button" className="icon-btn small" onClick={() => setQuery('')} aria-label={t('entries.clearSearch')}>
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
        <div className="filter-row">
          <div className="chip-scroll">
            {filterOptions.map((option) => (
              <button key={option.value} type="button" className={`field-chip ${typeFilter === option.value ? 'accent' : ''}`} onClick={() => setTypeFilter(option.value)}>
                {option.label}
              </button>
            ))}
          </div>
          {view === 'list' && (
            <select className="text-input select-compact" value={month} onChange={(event) => setMonth(event.target.value)} aria-label={t('entries.filterMonthAria')}>
              {monthOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </div>
        {totalsSource.length > 0 && (
          <div className="filter-totals">
            <span className="income-text">{t('entries.incomeTotal', { amount: formatMoney(totals.income, settings.mainCurrency) })}</span>
            <span className="expense-text">{t('entries.expenseTotal', { amount: formatMoney(totals.expense, settings.mainCurrency) })}</span>
          </div>
        )}
      </div>

      {view === 'calendar' ? (
        <>
          <EntryCalendar monthKey={calMonth} onMonthChange={changeCalMonth} entries={calendarEntries} selectedDate={selectedDate} onSelectDate={setSelectedDate} />
          <section className="day-group">
            <header className="day-header">
              <span>{formatDayLabel(selectedDate)}</span>
              <span className="day-totals">
                {selectedTotals.income > 0 && <small className="income-text">+{formatMoney(selectedTotals.income, settings.mainCurrency)}</small>}
                {selectedTotals.expense > 0 && <small className="expense-text">−{formatMoney(selectedTotals.expense, settings.mainCurrency)}</small>}
              </span>
            </header>
            {selectedDayEntries.length === 0 ? (
              <div className="card calendar-empty">
                <p className="muted">{t('calendar.selectedEmpty', { date: formatDateShort(selectedDate) })}</p>
                <button type="button" className="btn btn-primary" onClick={() => setAddDate(selectedDate)}>
                  <Icon name="plus" size={18} /> {t('calendar.addOnDay', { date: formatDateShort(selectedDate) })}
                </button>
              </div>
            ) : (
              <>
                <div className="entry-list card-list">
                  {selectedDayEntries.map((entry) => (
                    <EntryRow key={entry.id} entry={entry} accounts={lookup.accounts} categories={lookup.categories} tags={lookup.tags} mainCurrency={settings.mainCurrency} onClick={() => onEditEntry(entry)} />
                  ))}
                </div>
                <button type="button" className="btn btn-ghost btn-sm calendar-add-day" onClick={() => setAddDate(selectedDate)}>
                  <Icon name="plus" size={16} /> {t('calendar.addOnDay', { date: formatDateShort(selectedDate) })}
                </button>
              </>
            )}
          </section>
        </>
      ) : groups.length === 0 ? (
        <div className="empty-state card">
          <span className="empty-emoji">🔍</span>
          <p>{query || typeFilter !== 'all' ? t('entries.noResultsFiltered') : t('entries.noResultsPeriod')}</p>
          <button type="button" className="btn btn-primary" onClick={openNew}>
            <Icon name="plus" size={18} /> {t('dashboard.addEntry')}
          </button>
        </div>
      ) : (
        <div className="day-groups">
          {groups.map(([date, dayEntries]) => {
            const dayExpense = dayEntries.filter((entry) => entry.type === 'expense' && isRealizedEntry(entry)).reduce((sum, entry) => sum + entryMainAmount(entry), 0);
            const dayIncome = dayEntries.filter((entry) => entry.type === 'income' && isRealizedEntry(entry)).reduce((sum, entry) => sum + entryMainAmount(entry), 0);
            return (
              <section key={date} className="day-group">
                <header className="day-header">
                  <span>{formatDayLabel(date)}</span>
                  <span className="day-totals">
                    {dayIncome > 0 && <small className="income-text">+{formatMoney(dayIncome, settings.mainCurrency)}</small>}
                    {dayExpense > 0 && <small className="expense-text">−{formatMoney(dayExpense, settings.mainCurrency)}</small>}
                  </span>
                </header>
                <div className="entry-list card-list">
                  {dayEntries.map((entry) => (
                    <EntryRow key={entry.id} entry={entry} accounts={lookup.accounts} categories={lookup.categories} tags={lookup.tags} mainCurrency={settings.mainCurrency} onClick={() => onEditEntry(entry)} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <EntrySheet open={adding} onClose={() => setAddDate(null)} initialDate={addDate ?? baseDate} notify={notify} />
    </div>
  );
}
