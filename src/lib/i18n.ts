import { useCallback, useSyncExternalStore } from 'react';
import { de } from './messages.de';
import { en } from './messages.en';
import { es } from './messages.es';
import { fr } from './messages.fr';
import { it } from './messages.it';
import { pt, type MessageKey } from './messages.pt';

export type { MessageKey } from './messages.pt';

export const LANGUAGES = ['de', 'en', 'es', 'fr', 'it', 'pt'] as const;
export type Language = (typeof LANGUAGES)[number];

const LOCALES: Record<Language, string> = { de: 'de-DE', en: 'en-US', es: 'es-ES', fr: 'fr-FR', it: 'it-IT', pt: 'pt-BR' };

const MESSAGES: Record<Language, Record<MessageKey, string>> = { de, en, es, fr, it, pt };

export const LANGUAGE_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'de', label: 'Deutsch' },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
  { value: 'it', label: 'Italiano' },
  { value: 'pt', label: 'Português' },
];

let currentLanguage: Language = 'en';
const listeners = new Set<() => void>();

export function normalizeLanguage(value: unknown): Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value) ? (value as Language) : 'en';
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

function languageFromTag(tag: string): Language | null {
  const lower = tag.toLowerCase();
  if (lower.startsWith('de')) return 'de';
  if (lower.startsWith('en')) return 'en';
  if (lower.startsWith('es')) return 'es';
  if (lower.startsWith('fr')) return 'fr';
  if (lower.startsWith('it')) return 'it';
  if (lower.startsWith('pt')) return 'pt';
  return null;
}

export function detectSupportedBrowserLanguage(): Language | null {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    const candidates: string[] = [];
    if (nav && Array.isArray(nav.languages)) candidates.push(...nav.languages.filter((item): item is string => typeof item === 'string'));
    if (nav && typeof nav.language === 'string' && nav.language) candidates.push(nav.language);
    for (const tag of candidates) {
      const matched = languageFromTag(tag);
      if (matched) return matched;
    }
    return null;
  } catch {
    return null;
  }
}

export function detectBrowserLanguage(): Language {
  return detectSupportedBrowserLanguage() ?? 'en';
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
