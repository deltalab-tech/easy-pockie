import { addSearchTerms, splitSearchInput } from '../lib/filters';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';

/** Search box where each comma (or Enter) turns the text into a removable term. */
export function SearchTerms({
  terms,
  text,
  onChange,
}: {
  terms: string[];
  text: string;
  onChange: (terms: string[], text: string) => void;
}) {
  const t = useT();
  return (
    <>
      <div className="search-field">
        <Icon name="search" size={18} />
        <input
          value={text}
          enterKeyHint="search"
          onChange={(event) => {
            const { finished, rest } = splitSearchInput(event.target.value);
            onChange(finished.length > 0 ? addSearchTerms(terms, finished) : terms, rest);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter' && text.trim()) {
              event.preventDefault();
              onChange(addSearchTerms(terms, [text]), '');
            } else if (event.key === 'Backspace' && !text && terms.length > 0) {
              onChange(terms.slice(0, -1), '');
            }
          }}
          placeholder={t('entries.searchPlaceholder')}
          aria-label={t('entries.searchAria')}
        />
        {(text || terms.length > 0) && (
          <button type="button" className="icon-btn small" onClick={() => onChange([], '')} aria-label={t('entries.clearSearch')}>
            <Icon name="close" size={16} />
          </button>
        )}
      </div>
      {terms.length > 0 && (
        <div className="chip-row">
          {terms.map((term) => (
            <button
              key={term}
              type="button"
              className="field-chip search-term"
              onClick={() => onChange(terms.filter((item) => item !== term), text)}
              aria-label={t('entries.removeTerm', { term })}
              title={t('entries.removeTerm', { term })}
            >
              <span>{term}</span> <Icon name="close" size={13} />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
