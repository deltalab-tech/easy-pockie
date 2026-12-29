import { useMemo, useState } from 'react';
import type { Entry } from '../types';
import { useStore } from '../store';
import { ledgerState } from '../lib/investments';
import { buildLookup, EntryRow } from '../components/EntryList';
import { EntrySheet } from '../components/EntrySheet';
import { FilterPanel } from '../components/FilterPanel';
import { SearchTerms } from '../components/SearchTerms';
import { EntryCalendar } from '../components/EntryCalendar';
import { ValuesVisibilityButton } from '../components/ValuesVisibility';
import { Icon } from '../components/Icons';
import { currentMonthKey, formatDateShort, formatDayLabel, monthLabel, todayISO } from '../lib/date';
import { formatMoney } from '../lib/currencies';
import { entryMainAmount } from '../lib/budgets';
import { isRealizedEntry } from '../lib/entryStatus';
import { EMPTY_FILTERS, activeFilterCount, matchesFilters, matchesSearch, type RecordFilters } from '../lib/filters';
import { useT } from '../lib/i18n';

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
  const { accounts, categories, tags, settings } = state;
  const { entries } = ledgerState(state);
  const [query, setQuery] = useState('');
  const [terms, setTerms] = useState<string[]>([]);
  const [filters, setFilters] = useState<RecordFilters>(EMPTY_FILTERS);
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
    const searched = [...terms, query];
    return entries
      .filter((entry) => {
        if (!matchesFilters(entry, filters)) return false;
        const accountName = (id?: string) => (id ? (lookup.accounts.get(id)?.name ?? '') : '');
        return matchesSearch(
          [
            entry.description,
            entry.categoryId ? (lookup.categories.get(entry.categoryId)?.name ?? '') : '',
            accountName(entry.accountId),
            accountName(entry.toAccountId),
            entry.location ?? '',
            ...entry.tags.map((id) => lookup.tags.get(id)?.name ?? ''),
          ],
          searched,
        );
      })
      .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : b.date.localeCompare(a.date)));
  }, [entries, filters, terms, query, lookup]);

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

  const hasFilters = Boolean(query.trim()) || terms.length > 0 || activeFilterCount(filters) > 0;

  // A date range and the month selector would narrow each other down to nothing, so only one is used at a time.
  const changeFilters = (next: RecordFilters) => {
    setFilters(next);
    const hadRange = Boolean(filters.fromDate || filters.toDate);
    const hasRange = Boolean(next.fromDate || next.toDate);
    if (hasRange && !hadRange) setMonth('all');
    else if (hadRange && !hasRange) setMonth(currentMonthKey());
  };

  const changeMonth = (next: string) => {
    setMonth(next);
    if (next !== 'all') setFilters((prev) => ({ ...prev, fromDate: '', toDate: '' }));
  };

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
        <SearchTerms
          terms={terms}
          text={query}
          onChange={(nextTerms, nextText) => {
            setTerms(nextTerms);
            setQuery(nextText);
          }}
        />
        <FilterPanel
          value={filters}
          onChange={changeFilters}
          types={['expense', 'income', 'transfer']}
          accounts={accounts}
          categories={categories}
          tags={tags}
          aside={
            view === 'list' && (
              <select className="text-input select-compact" value={month} onChange={(event) => changeMonth(event.target.value)} aria-label={t('entries.filterMonthAria')}>
                {monthOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            )
          }
        />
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
          <p>{hasFilters ? t('entries.noResultsFiltered') : t('entries.noResultsPeriod')}</p>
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
