import type { DateFormat } from '../types';
import { getLocale, tr } from './i18n';

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toISO(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayISO(): string {
  return toISO(new Date());
}

export function parseISO(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function currentMonthKey(): string {
  return todayISO().slice(0, 7);
}

export function addMonthsToKey(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1 + delta, 1);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function monthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  try {
    return new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1));
  } catch {
    return monthKey;
  }
}

export function monthShortLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  try {
    const label = new Intl.DateTimeFormat(getLocale(), { month: 'short' }).format(new Date(year, month - 1, 1));
    return `${label.replace('.', '')}/${String(year).slice(2)}`;
  } catch {
    return monthKey;
  }
}

export function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

export function addDays(iso: string, days: number): string {
  const date = parseISO(iso);
  date.setDate(date.getDate() + days);
  return toISO(date);
}

export function addMonthsClamped(iso: string, months: number, anchorDay?: number): string {
  const date = parseISO(iso);
  const day = anchorDay ?? date.getDate();
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const maxDay = daysInMonth(target.getFullYear(), target.getMonth());
  return `${target.getFullYear()}-${pad2(target.getMonth() + 1)}-${pad2(Math.min(day, maxDay))}`;
}

export function formatDayLabel(iso: string, today: string = todayISO()): string {
  if (iso === today) return tr('date.today');
  const yesterday = addDays(today, -1);
  if (iso === yesterday) return tr('date.yesterday');
  const date = parseISO(iso);
  if (dateFormat !== 'auto') return `${new Intl.DateTimeFormat(getLocale(), { weekday: 'short' }).format(date).replace('.', '')}, ${formatDateShort(iso)}`;
  if (date.getFullYear() === parseISO(today).getFullYear()) {
    try {
      return new Intl.DateTimeFormat(getLocale(), { weekday: 'short', day: 'numeric', month: 'short' }).format(date).replace(/\./g, '');
    } catch {
      return iso;
    }
  }
  try {
    return new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'short', year: 'numeric' }).format(date).replace(/\./g, '');
  } catch {
    return iso;
  }
}

let dateFormat: DateFormat = 'auto';

export function setDateFormat(value: DateFormat | undefined): void {
  dateFormat = value ?? 'auto';
}

export function getDateFormat(): DateFormat {
  return dateFormat;
}

export function dateFormatPattern(format: Exclude<DateFormat, 'auto'>): string {
  return { dmy: 'DD-MM-YYYY', mdy: 'MM-DD-YYYY', ymd: 'YYYY-MM-DD' }[format];
}

/** Adds the hyphens while the digits are typed. */
export function maskDate(text: string, format: Exclude<DateFormat, 'auto'>): string {
  // Complete groups typed with other separators, or with a single digit, are kept as they are.
  if (/\d[^\d-]|(^|-)\d-/.test(text)) return text;
  const digits = text.replace(/\D/g, '').slice(0, 8);
  const sizes = format === 'ymd' ? [4, 2, 2] : [2, 2, 4];
  const groups: string[] = [];
  let start = 0;
  for (const size of sizes) {
    if (start < digits.length) groups.push(digits.slice(start, start + size));
    start += size;
  }
  return groups.join('-') + (text.endsWith('-') && groups.length < 3 && digits.length === sizes.slice(0, groups.length).reduce((sum, size) => sum + size, 0) ? '-' : '');
}

/** ISO date typed in the chosen order; null while it is incomplete or does not exist. */
export function parseDateInput(text: string, format: Exclude<DateFormat, 'auto'>): string | null {
  const parts = text.split(/\D+/).filter(Boolean);
  if (parts.length !== 3) return null;
  const [year, month, day] = format === 'ymd' ? parts : format === 'mdy' ? [parts[2], parts[0], parts[1]] : [parts[2], parts[1], parts[0]];
  if (year.length !== 4 || month.length > 2 || day.length > 2) return null;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return toISO(parseISO(iso)) === iso ? iso : null;
}

export function formatDateTime(timestamp: number): string {
  const date = new Date(timestamp);
  if (dateFormat === 'auto') return date.toLocaleString(getLocale());
  return `${formatDateShort(toISO(date))} ${date.toLocaleTimeString(getLocale())}`;
}

export function formatDateShort(iso: string): string {
  const [year, month, day] = iso.split('-');
  if (dateFormat === 'ymd') return iso;
  if (dateFormat === 'mdy') return `${month}-${day}-${year}`;
  if (dateFormat === 'dmy') return `${day}-${month}-${year}`;
  if (getLocale() === 'en-US') return `${month}/${day}/${year}`;
  return `${day}/${month}/${year}`;
}

export function daysBetween(fromISO: string, toISOStr: string): number {
  const a = parseISO(fromISO).getTime();
  const b = parseISO(toISOStr).getTime();
  return Math.round((b - a) / 86400000);
}

export function dateRange(startISO: string, endISO: string): string[] {
  const dates: string[] = [];
  let current = startISO;
  let guard = 0;
  while (current <= endISO && guard < 5000) {
    dates.push(current);
    current = addDays(current, 1);
    guard++;
  }
  return dates;
}
