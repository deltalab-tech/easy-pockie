import { useState } from 'react';
import { useStore } from '../store';
import { LANGUAGE_OPTIONS, loadLanguage, useT, type Language } from '../lib/i18n';

export function languageName(lang: Language): string {
  return LANGUAGE_OPTIONS.find((option) => option.value === lang)?.label ?? lang;
}

/** Downloads the chosen language before switching, and says so when that is not possible. */
export function LanguageSelect({ label }: { label: string }) {
  const store = useStore();
  const t = useT();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<Language | null>(null);

  const change = async (language: Language) => {
    setFailed(null);
    setLoading(true);
    const loaded = await loadLanguage(language);
    setLoading(false);
    if (loaded) store.updateSettings({ language });
    else setFailed(language);
  };

  return (
    <>
      <label className="labeled-input">
        <span>{label}</span>
        <select
          className="text-input"
          value={store.state.settings.language}
          disabled={loading}
          onChange={(event) => void change(event.target.value as Language)}
        >
          {LANGUAGE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {failed && (
        <p className="form-error" role="alert">
          {t('language.offline', { language: languageName(failed) })}
        </p>
      )}
    </>
  );
}
