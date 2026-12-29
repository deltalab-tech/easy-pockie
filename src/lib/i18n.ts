import { useCallback, useSyncExternalStore } from 'react';
import { DATA_MESSAGES, type DataMessageKey } from './messages.data';
import { en } from './messages.en';
import type { MessageKey as PackKey } from './messages.pt';

export type MessageKey = PackKey | DataMessageKey;
type Pack = Record<PackKey, string>;

export const LANGUAGES = ['de', 'en', 'es', 'fr', 'it', 'pt'] as const;
export type Language = (typeof LANGUAGES)[number];

const LOCALES: Record<Language, string> = { de: 'de-DE', en: 'en-US', es: 'es-ES', fr: 'fr-FR', it: 'it-IT', pt: 'pt-BR' };

/** English ships with the app as the safety net; the other languages are downloaded when chosen. */
const packs: Partial<Record<Language, Pack>> = { en };
const PACK_LOADERS: Record<Exclude<Language, 'en'>, () => Promise<Pack>> = {
  de: () => import('./messages.de').then((module) => module.de),
  es: () => import('./messages.es').then((module) => module.es),
  fr: () => import('./messages.fr').then((module) => module.fr),
  it: () => import('./messages.it').then((module) => module.it),
  pt: () => import('./messages.pt').then((module) => module.pt),
};
const packRequests = new Map<Language, Promise<boolean>>();

/** Resolves to `false` when the language is not on this device and could not be downloaded. */
export function loadLanguage(lang: Language): Promise<boolean> {
  if (lang === 'en' || packs[lang]) return Promise.resolve(true);
  let request = packRequests.get(lang);
  if (!request) {
    request = PACK_LOADERS[lang]().then(
      (pack) => {
        packs[lang] = pack;
        return true;
      },
      () => false,
    );
    packRequests.set(lang, request);
    void request.then(() => packRequests.delete(lang));
  }
  return request;
}

export const LANGUAGE_OPTIONS: Array<{ value: Language; label: string }> = [
  { value: 'de', label: 'Deutsch' },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
  { value: 'it', label: 'Italiano' },
  { value: 'pt', label: 'Português' },
];

let currentLanguage: Language = 'en';
let requestedLanguage: Language = 'en';
let missingLanguage: Language | null = null;
const listeners = new Set<() => void>();

export function normalizeLanguage(value: unknown): Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value) ? (value as Language) : 'en';
}

export function getLanguage(): Language {
  return currentLanguage;
}

function showLanguage(lang: Language, missing: Language | null): void {
  if (lang === currentLanguage && missing === missingLanguage) return;
  currentLanguage = lang;
  missingLanguage = missing;
  if (typeof document !== 'undefined') document.documentElement.lang = LOCALES[lang];
  for (const listener of listeners) listener();
}

/** Switches at once when the language is on the device; otherwise as soon as it is downloaded. */
export function setLanguage(lang: Language): void {
  const next = normalizeLanguage(lang);
  requestedLanguage = next;
  if (packs[next]) {
    showLanguage(next, null);
    return;
  }
  void loadLanguage(next).then((loaded) => {
    if (requestedLanguage === next) showLanguage(loaded ? next : currentLanguage, loaded ? null : next);
  });
}

/** Language the user chose but that could not be downloaded yet. */
export function getMissingLanguage(): Language | null {
  return missingLanguage;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    if (missingLanguage) setLanguage(missingLanguage);
  });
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
  const code = normalizeLanguage(lang);
  const template = key in DATA_MESSAGES ? DATA_MESSAGES[key as DataMessageKey][code] : ((packs[code] ?? en)[key as PackKey] ?? en[key as PackKey] ?? key);
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

export function tr(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(currentLanguage, key, vars);
}

export function useMissingLanguage(): Language | null {
  return useSyncExternalStore(subscribeLanguage, getMissingLanguage, getMissingLanguage);
}

export function useT(): (key: MessageKey, vars?: Record<string, string | number>) => string {
  const lang = useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
  return useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
}
