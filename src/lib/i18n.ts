import { useCallback, useSyncExternalStore } from 'react';
import { pt, type MessageKey } from './messages.pt';
import { en } from './messages.en';
import { es } from './messages.es';

export type { MessageKey } from './messages.pt';

export type Language = 'pt' | 'en' | 'es';

const LOCALES: Record<Language, string> = { pt: 'pt-BR', en: 'en-US', es: 'es-ES' };

const MESSAGES: Record<Language, Record<MessageKey, string>> = { pt, en, es };

export const LANGUAGE_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'pt', label: 'Português' },
  { value: 'es', label: 'Español' },
];

let currentLanguage: Language = 'en';
const listeners = new Set<() => void>();

export function normalizeLanguage(value: unknown): Language {
  return value === 'en' || value === 'es' || value === 'pt' ? value : 'en';
}

export function getLanguage(): Language {
  return currentLanguage;
}

export function setLanguage(lang: Language): void {
  const next = normalizeLanguage(lang);
  if (next === currentLanguage) return;
  currentLanguage = next;
  if (typeof document !== 'undefined') document.documentElement.lang = LOCALES[next];
  for (const listener of listeners) listener();
}

export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function localeFor(lang: Language): string {
  return LOCALES[normalizeLanguage(lang)];
}

export function getLocale(): string {
  return LOCALES[currentLanguage];
}

export function detectBrowserLanguage(): Language {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator.language || '' : '';
    const lower = nav.toLowerCase();
    if (lower.startsWith('pt')) return 'pt';
    if (lower.startsWith('es')) return 'es';
    return 'en';
  } catch {
    return 'en';
  }
}

export function translate(lang: Language, key: MessageKey, vars?: Record<string, string | number>): string {
  const table = MESSAGES[normalizeLanguage(lang)];
  const template = table[key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

export function tr(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(currentLanguage, key, vars);
}

export function useT(): (key: MessageKey, vars?: Record<string, string | number>) => string {
  const lang = useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
  return useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
}
