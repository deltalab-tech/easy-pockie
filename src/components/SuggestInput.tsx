import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';

export interface Suggestion {
  value: string;
  label?: string;
  hint?: string;
}

/**
 * Text field with a list of suggestions. Opening it shows the whole list even when the field is filled,
 * so another value can be picked without erasing the current one; typing filters it. Any text is accepted.
 */
export function SuggestInput({
  label,
  value,
  onChange,
  onPick,
  suggestions,
  filter = true,
  placeholder,
  wide = false,
  status,
  children,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onPick?: (value: string) => void;
  suggestions: Suggestion[];
  /** Off when the suggestions already come from a search. */
  filter?: boolean;
  placeholder?: string;
  wide?: boolean;
  /** Shown inside the open list, such as "searching". */
  status?: string;
  children?: ReactNode;
  autoCapitalize?: string;
}) {
  const t = useT();
  const id = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(-1);

  const query = value.trim().toLowerCase();
  const shown = filter && typed && query ? suggestions.filter((item) => `${item.value} ${item.label ?? ''}`.toLowerCase().includes(query)) : suggestions;
  const visible = open && (shown.length > 0 || Boolean(status));

  const show = () => {
    setTyped(false);
    setActive(-1);
    setOpen(true);
  };
  const pick = (item: Suggestion) => {
    setOpen(false);
    if (onPick) onPick(item.value);
    else onChange(item.value);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return show();
      if (shown.length > 0) setActive((prev) => (event.key === 'ArrowDown' ? (prev + 1) % shown.length : prev <= 0 ? shown.length - 1 : prev - 1));
    } else if (event.key === 'Enter' && visible && shown[active]) {
      event.preventDefault();
      pick(shown[active]);
    } else if (event.key === 'Escape' && visible) {
      event.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div className={`labeled-input suggest-input ${wide ? 'wide' : ''}`} onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setOpen(false)}>
      <label htmlFor={id}>{label}</label>
      <span className="suggest-box">
        <input
          ref={inputRef}
          id={id}
          className="text-input"
          role="combobox"
          aria-expanded={visible}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={visible && active >= 0 ? `${id}-${active}` : undefined}
          autoComplete="off"
          autoCapitalize={autoCapitalize}
          spellCheck={false}
          value={value}
          placeholder={placeholder}
          onClick={() => !open && show()}
          onKeyDown={onKeyDown}
          onChange={(event) => {
            setTyped(true);
            setActive(-1);
            setOpen(true);
            onChange(event.target.value);
          }}
        />
        {filter && (
          <button
            type="button"
            className="suggest-toggle"
            tabIndex={-1}
            aria-label={t('common.showOptions', { field: label })}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (open) return setOpen(false);
              inputRef.current?.focus();
              show();
            }}
          >
            <Icon name="down" size={16} />
          </button>
        )}
        {visible && (
          <span className="suggest-list" id={`${id}-list`} role="listbox" aria-label={label}>
            {status && (
              <small className="suggest-status" role="status">
                {status}
              </small>
            )}
            {shown.map((item, index) => (
              <button
                key={item.value}
                id={`${id}-${index}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={item.value === value}
                className={index === active ? 'active' : ''}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(item)}
              >
                <strong>{item.label ?? item.value}</strong>
                {item.hint && <small>{item.hint}</small>}
              </button>
            ))}
          </span>
        )}
      </span>
      {children}
    </div>
  );
}
