import { useMemo } from 'react';
import type { Entry } from '../types';
import { entryStatus } from '../lib/entryStatus';
import { daysInMonth, formatDateShort, pad2, todayISO } from '../lib/date';
import { getLocale, useT } from '../lib/i18n';
import { MonthNav } from './MonthNav';

function weekStartFor(locale: string): number {
  return locale === 'es-ES' ? 1 : 0;
}

function weekdayLabels(locale: string, weekStart: number): string[] {
  try {
    const formatter = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
    return Array.from({ length: 7 }, (_, index) => formatter.format(new Date(2024, 0, 7 + ((weekStart + index) % 7))));
  } catch {
    return ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  }
}

export function EntryCalendar({
  monthKey,
  onMonthChange,
  entries,
  selectedDate,
  onSelectDate,
}: {
  monthKey: string;
  onMonthChange: (month: string) => void;
  entries: Entry[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
}) {
  const t = useT();
  const today = todayISO();
  const locale = getLocale();
  const weekStart = weekStartFor(locale);
  const weekdays = useMemo(() => weekdayLabels(locale, weekStart), [locale, weekStart]);

  const byDate = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const entry of entries) {
      const list = map.get(entry.date);
      if (list) list.push(entry);
      else map.set(entry.date, [entry]);
    }
    return map;
  }, [entries]);

  const [year, monthNumber] = monthKey.split('-').map(Number);
  const totalDays = daysInMonth(year, monthNumber - 1);
  const firstWeekday = new Date(year, monthNumber - 1, 1).getDay();
  const offset = (firstWeekday - weekStart + 7) % 7;
  const cells: Array<string | null> = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: totalDays }, (_, index) => `${monthKey}-${pad2(index + 1)}`),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <section className="card calendar-card">
      <MonthNav monthKey={monthKey} onChange={onMonthChange} compact />
      <div className="calendar-weekdays" aria-hidden="true">
        {weekdays.map((label, index) => (
          <span key={`${label}-${index}`}>{label}</span>
        ))}
      </div>
      <div className="calendar-grid" role="grid" aria-label={t('calendar.viewCalendar')}>
        {cells.map((iso, index) => {
          if (!iso) return <span key={`blank-${index}`} className="calendar-day blank" aria-hidden="true" />;
          const dayEntries = byDate.get(iso) ?? [];
          const futureCount = dayEntries.filter((entry) => entry.date > today && entryStatus(entry) !== 'not_done').length;
          const classes = ['calendar-day'];
          if (iso === today) classes.push('today');
          if (iso === selectedDate) classes.push('selected');
          if (iso > today) classes.push('future');
          if (dayEntries.length > 0) classes.push('has-entries');
          return (
            <button
              key={iso}
              type="button"
              className={classes.join(' ')}
              onClick={() => onSelectDate(iso)}
              aria-pressed={iso === selectedDate}
              aria-label={t('calendar.dayAria', { date: formatDateShort(iso), count: dayEntries.length, future: futureCount })}
            >
              <span className="calendar-day-number">{Number(iso.slice(8, 10))}</span>
              <span className="calendar-dots" aria-hidden="true">
                {dayEntries.slice(0, 4).map((entry) => {
                  const status = entryStatus(entry);
                  const dotClasses = ['cal-dot', entry.type];
                  if (status === 'not_done') dotClasses.push('not-done');
                  else if (status === 'pending') dotClasses.push(entry.date > today ? 'future' : 'due');
                  return <i key={entry.id} className={dotClasses.join(' ')} />;
                })}
              </span>
            </button>
          );
        })}
      </div>
      <div className="cal-legend">
        <span>
          <i className="cal-dot income" /> {t('calendar.legendIncome')}
        </span>
        <span>
          <i className="cal-dot expense" /> {t('calendar.legendExpense')}
        </span>
        <span>
          <i className="cal-dot transfer" /> {t('calendar.legendTransfer')}
        </span>
        <span>
          <i className="cal-dot future" /> {t('calendar.legendFuture')}
        </span>
      </div>
      <p className="hint-line">{t('calendar.tapHint')}</p>
    </section>
  );
}
