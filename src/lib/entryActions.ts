import type { AppState, Entry, EntryStatus, ImportRecord, Recurring } from '../types';
import { applyDueCardInvoices } from './creditCard';
import { isRealizedEntry } from './entryStatus';
import {
  advanceOccurrence,
  anchorDayOf,
  applyDueRecurring,
  createEntryFromRecurring,
  nextOccurrenceAfter,
  recurringEntriesForRange,
  recurringMaterializationWindow,
  recurringOccurrenceDates,
  skipOccurrences,
} from './recurring';

/** Pure state changes for entries and recurrences, kept apart from React so they can be tested. */

export function applyAutomations(state: AppState, today: string, now: number = Date.now()): { state: AppState; created: number } {
  const recurring = applyDueRecurring(state, today, now);
  const invoices = applyDueCardInvoices(recurring.state, today, now);
  return { state: invoices.state, created: recurring.created + invoices.created };
}

function pruneRemovedReceipts(prev: AppState, remainingEntries: Entry[], removedEntries: Entry[]): AppState['receipts'] {
  const removedReceiptIds = new Set(
    removedEntries.map((entry) => entry.receiptId).filter((receiptId): receiptId is string => Boolean(receiptId)),
  );
  if (removedReceiptIds.size === 0) return prev.receipts;
  const stillUsed = new Set(
    remainingEntries.map((entry) => entry.receiptId).filter((receiptId): receiptId is string => Boolean(receiptId)),
  );
  return prev.receipts.filter((receipt) => !removedReceiptIds.has(receipt.id) || stillUsed.has(receipt.id));
}

export function createRecurringSeriesState(prev: AppState, rec: Recurring, firstEntry: Entry, today: string, now: number): AppState {
  const futureEntries = recurringEntriesForRange(rec, prev, firstEntry.date, today, now).map((entry) => {
    if (firstEntry.location && !entry.location) return { ...entry, location: firstEntry.location };
    return entry;
  });
  const first: Entry = { ...firstEntry, recurringId: rec.id };
  if (first.date > today) first.status = 'pending';
  const nextDate = first.date > today ? first.date : nextOccurrenceAfter(rec, first.date);
  const storedRec: Recurring = { ...rec, nextDate };
  return {
    ...prev,
    recurring: [...prev.recurring, storedRec],
    entries: [...prev.entries, first, ...futureEntries],
  };
}

/** Future entries the series may remove or rebuild. Confirmed ones always stay. */
function isReplaceable(entry: Entry, recurringId: string, today: string): boolean {
  return entry.recurringId === recurringId && entry.date > today && !isRealizedEntry(entry);
}

export interface PausePreview {
  count: number;
  from: string;
}

/** What pausing would remove, or null when there is nothing to remove. */
export function previewRecurringPause(entries: Entry[], recurringId: string, today: string): PausePreview | null {
  const dates = entries.filter((entry) => isReplaceable(entry, recurringId, today)).map((entry) => entry.date).sort();
  return dates.length > 0 ? { count: dates.length, from: dates[0] } : null;
}

export function rescheduleRecurringState(
  prev: AppState,
  rec: Recurring,
  today: string,
  now: number,
  keepEntryId?: string,
): AppState {
  const existing = prev.recurring.find((item) => item.id === rec.id);
  if (!existing) return prev;
  const keepEntry = keepEntryId
    ? prev.entries.find((entry) => entry.id === keepEntryId && entry.recurringId === rec.id)
    : undefined;
  const occurrenceDate = (entry: Entry) => entry.recurrenceDate ?? entry.date;
  const scheduledDates =
    keepEntry && keepEntry.date > today && rec.active
      ? new Set(recurringOccurrenceDates(rec, today, recurringMaterializationWindow(rec, today)))
      : new Set<string>();
  const keepId = keepEntry && (keepEntry.date <= today || scheduledDates.has(occurrenceDate(keepEntry))) ? keepEntry.id : null;
  const removedFuture = prev.entries.filter(
    (entry) => isReplaceable(entry, rec.id, today) && entry.id !== keepId,
  );
  const removeIds = new Set(removedFuture.map((entry) => entry.id));
  const remainingEntries = prev.entries.filter((entry) => !removeIds.has(entry.id));
  const base: AppState = {
    ...prev,
    entries: remainingEntries,
    receipts: pruneRemovedReceipts(prev, remainingEntries, removedFuture),
  };
  const existingFutureDates = new Set(
    remainingEntries
      .filter((entry) => entry.recurringId === rec.id && occurrenceDate(entry) > today)
      .map(occurrenceDate),
  );
  const generatedFuture = rec.active
    ? recurringEntriesForRange(rec, base, today, today, now).filter((entry) => !existingFutureDates.has(entry.date))
    : [];
  // A confirmed entry kept from an earlier schedule must not become the next date of the new one.
  const onSchedule = new Set(rec.active ? recurringOccurrenceDates(rec, today, recurringMaterializationWindow(rec, today)) : []);
  const futureDates = [
    ...[...existingFutureDates].filter((date) => onSchedule.has(date)),
    ...generatedFuture.map((entry) => entry.date),
  ].sort();
  const nextDate = rec.active
    ? (futureDates[0] ?? nextOccurrenceAfter(rec, today))
    : nextOccurrenceAfter(rec, today);
  const storedRec: Recurring = { ...rec, nextDate };
  return {
    ...base,
    recurring: prev.recurring.map((item) => (item.id === rec.id ? storedRec : item)),
    entries: [...base.entries, ...generatedFuture],
  };
}

function advanceRecurring(rec: Recurring, fromDate: string): string {
  const anchor = anchorDayOf(rec.startDate);
  let cursor = fromDate;
  let guard = 0;
  do {
    cursor = advanceOccurrence(cursor, rec.frequency, rec.interval, anchor);
    guard++;
  } while (cursor <= fromDate && guard < 5);
  return cursor;
}

export function upsertEntries(prev: AppState, items: Entry[]): AppState {
  const updates = new Map(items.map((entry) => [entry.id, entry]));
  const entries = prev.entries.map((entry) => {
    const update = updates.get(entry.id);
    updates.delete(entry.id);
    return update ?? entry;
  });
  return { ...prev, entries: [...entries, ...updates.values()] };
}

export function withEntryStatus(prev: AppState, id: string, status: EntryStatus, now: number): AppState {
  return { ...prev, entries: prev.entries.map((entry) => (entry.id === id ? { ...entry, status, updatedAt: now } : entry)) };
}

function withoutEntries(prev: AppState, removed: Entry[]): AppState {
  if (removed.length === 0) return prev;
  const removedIds = new Set(removed.map((entry) => entry.id));
  const entries = prev.entries.filter((entry) => !removedIds.has(entry.id));
  return { ...prev, entries, receipts: pruneRemovedReceipts(prev, entries, removed) };
}

export type DeleteScope = 'single' | 'following' | 'all';

export function deleteEntries(prev: AppState, id: string, scope: DeleteScope): AppState {
  const target = prev.entries.find((entry) => entry.id === id);
  if (!target) return prev;
  const { installmentGroupId, installmentNumber, recurringId } = target;
  const inScope = (entry: Entry): boolean => {
    if (entry.id === id) return true;
    if (scope === 'single') return false;
    if (installmentGroupId) {
      if (entry.installmentGroupId !== installmentGroupId) return false;
      return scope === 'all' || Boolean(installmentNumber && (entry.installmentNumber ?? 0) >= installmentNumber);
    }
    return Boolean(recurringId && entry.recurringId === recurringId && (scope === 'all' || entry.date >= target.date));
  };
  const removed = prev.entries.filter(inScope);
  const endsSeries = scope !== 'single' && !installmentGroupId && Boolean(recurringId);
  return {
    ...withoutEntries(prev, removed),
    recurring: endsSeries ? prev.recurring.filter((rec) => rec.id !== recurringId) : skipOccurrences(prev.recurring, removed),
  };
}

export function deleteRecurrence(prev: AppState, id: string, includeFutureEntries: boolean, today: string): AppState {
  const removed = includeFutureEntries ? prev.entries.filter((entry) => entry.recurringId === id && entry.date >= today) : [];
  return { ...withoutEntries(prev, removed), recurring: prev.recurring.filter((rec) => rec.id !== id) };
}

export function deleteImport(prev: AppState, importId: string, deleteEntryIds: string[]): AppState {
  const removeIds = new Set(deleteEntryIds);
  const next = withoutEntries(prev, prev.entries.filter((entry) => entry.importId === importId && removeIds.has(entry.id)));
  return {
    ...next,
    entries: next.entries.map((entry) => {
      if (entry.importId !== importId) return entry;
      const kept = { ...entry };
      delete kept.importId;
      return kept;
    }),
    imports: next.imports.filter((record: ImportRecord) => record.id !== importId),
  };
}

export function postRecurringNow(prev: AppState, id: string, today: string, now: number): AppState {
  const rec = prev.recurring.find((item) => item.id === id);
  if (!rec || !rec.active) return prev;
  if (rec.nextDate <= today) return applyAutomations(prev, today).state;
  const target = prev.entries
    .filter((entry) => entry.recurringId === id && entry.date > today && (entry.status === 'pending' || !entry.status))
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (!target) {
    const entry = createEntryFromRecurring(rec, today, prev, now);
    entry.status = 'confirmed';
    return { ...prev, entries: [...prev.entries, entry] };
  }
  const occurrence = target.recurrenceDate ?? target.date;
  const nextDate = rec.nextDate === occurrence ? advanceRecurring(rec, rec.nextDate) : rec.nextDate;
  return {
    ...prev,
    entries: prev.entries.map((entry) =>
      entry.id === target.id ? { ...entry, date: today, recurrenceDate: occurrence, status: 'confirmed', updatedAt: now } : entry,
    ),
    recurring: prev.recurring.map((item) => (item.id === id ? { ...item, nextDate } : item)),
  };
}
