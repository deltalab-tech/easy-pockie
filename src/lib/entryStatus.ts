import type { Entry, EntryStatus } from '../types';
import { todayISO } from './date';

export function entryStatus(entry: Pick<Entry, 'status'>): EntryStatus {
  return entry.status === 'pending' || entry.status === 'not_done' ? entry.status : 'confirmed';
}

export function isPendingEntry(entry: Pick<Entry, 'status'>): boolean {
  return entryStatus(entry) === 'pending';
}

export function isNotDoneEntry(entry: Pick<Entry, 'status'>): boolean {
  return entryStatus(entry) === 'not_done';
}

export function isRealizedEntry(entry: Pick<Entry, 'status'>): boolean {
  return entryStatus(entry) === 'confirmed';
}

export function isDuePendingEntry(entry: Pick<Entry, 'status' | 'date'>, today = todayISO()): boolean {
  return entryStatus(entry) === 'pending' && entry.date <= today;
}

export function isFuturePendingEntry(entry: Pick<Entry, 'status' | 'date'>, today = todayISO()): boolean {
  return entryStatus(entry) === 'pending' && entry.date > today;
}

export function normalizeEntryStatus(entry: Entry, today = todayISO()): Entry {
  if (entry.status === 'pending' || entry.status === 'confirmed' || entry.status === 'not_done') return entry;
  if (entry.date > today) return { ...entry, status: 'pending' };
  if (entry.status === undefined) return entry;
  const next = { ...entry };
  delete next.status;
  return next;
}
