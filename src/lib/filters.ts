import type { Entry, EntryType } from '../types';

export interface RecordFilters<T extends EntryType = EntryType> {
  type: 'all' | T;
  accountId: string;
  categoryId: string;
  tagId: string;
  fromDate: string;
  toDate: string;
}

export const EMPTY_FILTERS: RecordFilters<never> = { type: 'all', accountId: '', categoryId: '', tagId: '', fromDate: '', toDate: '' };

export function activeFilterCount(filters: RecordFilters): number {
  return [filters.type !== 'all', filters.accountId, filters.categoryId, filters.tagId, filters.fromDate, filters.toDate].filter(Boolean).length;
}

export function matchesFilters(entry: Entry, filters: RecordFilters): boolean {
  return (
    (filters.type === 'all' || entry.type === filters.type) &&
    (!filters.accountId || entry.accountId === filters.accountId || entry.toAccountId === filters.accountId) &&
    (!filters.categoryId || entry.categoryId === filters.categoryId) &&
    (!filters.tagId || entry.tags.includes(filters.tagId)) &&
    (!filters.fromDate || entry.date >= filters.fromDate) &&
    (!filters.toDate || entry.date <= filters.toDate)
  );
}

export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function cleanTerm(text: string): string {
  return text.replace(/["“”„«»]/g, '').replace(/\s+/g, ' ').trim();
}

/** Adds the new terms to the list, ignoring blanks and repeated ones. */
export function addSearchTerms(terms: string[], added: string[]): string[] {
  const next = [...terms];
  for (const raw of added) {
    const term = cleanTerm(raw);
    if (term && !next.some((item) => normalizeSearch(item) === normalizeSearch(term))) next.push(term);
  }
  return next;
}

/** Text before the last comma becomes finished terms; the rest is still being typed. */
export function splitSearchInput(text: string): { finished: string[]; rest: string } {
  const parts = text.split(',');
  const rest = (parts.pop() ?? '').replace(/^\s+/, '');
  return { finished: parts, rest };
}

/** An entry matches when every term is found in at least one of its fields. */
export function matchesSearch(fields: string[], terms: string[]): boolean {
  const normalized = fields.map(normalizeSearch);
  return terms.every((raw) => {
    const term = normalizeSearch(cleanTerm(raw));
    return !term || normalized.some((field) => field.includes(term));
  });
}
