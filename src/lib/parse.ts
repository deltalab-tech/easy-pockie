import { pad2 } from './date';

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function parseLocalizedNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'string') return null;
  let text = raw
    .replace(/\u00a0/g, ' ')
    .trim()
    .replace(/(?:R\$|US\$|EUR|\$|€|£|¥|₿|₮)\s?/gi, '')
    .replace(/\s/g, '');
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (text.endsWith('-')) {
    negative = !negative;
    text = text.slice(0, -1);
  }
  if (text.startsWith('-')) {
    negative = !negative;
    text = text.slice(1);
  } else if (text.startsWith('+')) {
    text = text.slice(1);
  }
  if (!/^[0-9.,]+$/.test(text)) return null;
  let dot = text.lastIndexOf('.');
  let comma = text.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) {
    if (comma > dot) text = text.replace(/\./g, '').replace(',', '.');
    else text = text.replace(/,/g, '');
  } else if (comma >= 0) {
    const parts = text.split(',');
    const frac = parts[parts.length - 1];
    if (parts.length > 2) {
      text = frac.length === 3 ? parts.join('') : `${parts.slice(0, -1).join('')}.${frac}`;
    } else if (frac.length === 3 && parts[0] !== '0') {
      text = parts.join('');
    } else {
      text = `${parts[0]}.${frac}`;
    }
  } else if (dot >= 0) {
    const parts = text.split('.');
    const frac = parts[parts.length - 1];
    if (parts.length > 2) {
      text = frac.length === 3 ? parts.join('') : `${parts.slice(0, -1).join('')}.${frac}`;
    } else if (frac.length === 3 && parts[0] !== '0') {
      text = parts.join('');
    }
  }
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

function validISO(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 100) year += year >= 70 ? 1900 : 2000;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function normalizeFlexibleDate(raw: unknown, fallbackYear?: number, order?: 'dmy' | 'mdy'): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const iso = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return validISO(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const ymd = text.match(/^(\d{4})(\d{2})(\d{2})/);
  if (ymd) return validISO(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  const dmy = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (order === 'mdy') return validISO(year, first, second) ?? validISO(year, second, first);
    if (first > 12 && second <= 12) return validISO(year, second, first);
    if (second > 12 && first <= 12) return validISO(year, first, second);
    return validISO(year, second, first);
  }
  const dm = text.match(/^(\d{1,2})[-/.](\d{1,2})$/);
  if (dm && fallbackYear) return validISO(fallbackYear, Number(dm[2]), Number(dm[1]));
  const brLong = normalizeText(text).match(/^(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:de\s+)?(\d{2,4})$/);
  if (brLong) {
    const months: Record<string, number> = { jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
    const month = months[brLong[2].slice(0, 3)];
    if (month) return validISO(Number(brLong[3]), month, Number(brLong[1]));
  }
  return null;
}
