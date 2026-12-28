import type { ReceiptItem } from '../types';
import { todayISO } from './date';
import { getLanguage, translate } from './i18n';
import { parseJsonFromText, type AiMessage } from './ai';
import { normalizeFlexibleDate, parseLocalizedNumber } from './parse';

export interface ReceiptDraft {
  merchant: string;
  date: string;
  total: number | null;
  currency: string;
  items: ReceiptItem[];
  notes?: string;
  location?: string;
  installments?: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function firstString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function firstNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = parseLocalizedNumber(value);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

function normalizeItems(raw: unknown): ReceiptItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ReceiptItem[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string') {
      const description = entry.trim().slice(0, 120);
      if (description) items.push({ description });
      continue;
    }
    if (!isRecord(entry)) continue;
    const description = firstString(entry, ['description', 'descricao', 'descripción', 'name', 'nome', 'item', 'product']).slice(0, 120);
    if (!description) continue;
    const total = firstNumber(entry, ['total', 'price', 'preco', 'preço', 'precio', 'value', 'valor', 'amount']);
    const item: ReceiptItem = { description };
    if (total !== null && total > 0) item.total = total;
    items.push(item);
  }
  return items.slice(0, 60);
}

const LANGUAGE_NAMES: Record<string, string> = {
  de: 'German',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian',
  pt: 'Portuguese',
};

export function buildReceiptMessages(imageDataUrl: string, defaultCurrency: string): AiMessage[] {
  const lang = getLanguage();
  const languageName = LANGUAGE_NAMES[lang] ?? 'English';
  const system = translate(
    lang,
    'ai.receiptSystem',
    { currency: defaultCurrency, today: todayISO() },
  );
  return [
    { role: 'system', text: `${system} Respond in ${languageName} for text values, but keep the JSON keys exactly as specified.` },
    {
      role: 'user',
      text: translate(lang, 'ai.receiptUser'),
      images: [imageDataUrl],
    },
  ];
}

export function parseReceiptDraft(text: string, defaultCurrency: string): ReceiptDraft | null {
  const parsed = parseJsonFromText(text);
  if (!isRecord(parsed)) return null;
  const merchant = firstString(parsed, ['merchant', 'estabelecimento', 'store', 'loja', 'name', 'nome', 'comercio', 'comércio']).slice(0, 120);
  const rawDate = firstString(parsed, ['date', 'data', 'fecha', 'purchaseDate']);
  const date = normalizeFlexibleDate(rawDate, Number(todayISO().slice(0, 4))) ?? todayISO();
  const rawTotal = firstNumber(parsed, ['total', 'amount', 'valor', 'importe', 'value']);
  const total = rawTotal !== null && rawTotal > 0 ? rawTotal : null;
  const rawCurrency = firstString(parsed, ['currency', 'moeda', 'moneda']).toUpperCase();
  const currency = /^[A-Z]{3}$/.test(rawCurrency) ? rawCurrency : defaultCurrency;
  const items = normalizeItems(parsed.items ?? parsed.itens ?? parsed.items_list ?? parsed.products ?? parsed.produtos);
  const notes = firstString(parsed, ['notes', 'observacoes', 'observações', 'observaciones', 'note']).slice(0, 400);
  const location = firstString(parsed, ['location', 'local', 'localidade', 'lugar', 'endereco', 'endereço', 'address', 'place']).slice(0, 120);
  const rawInstallments = firstNumber(parsed, ['installments', 'installmentCount', 'installment_count', 'parcelas', 'cuotas', 'numberOfInstallments']);
  const installments = rawInstallments !== null && rawInstallments > 1 ? Math.min(60, Math.floor(rawInstallments)) : undefined;
  const draft: ReceiptDraft = { merchant, date, total, currency, items };
  if (notes) draft.notes = notes;
  if (location) draft.location = location;
  if (installments) draft.installments = installments;
  return draft;
}
