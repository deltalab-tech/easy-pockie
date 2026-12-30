import { useEffect, useRef, useState } from 'react';
import { dateFormatPattern, formatDateShort, getDateFormat, maskDate, parseDateInput } from '../lib/date';
import { Icon } from './Icons';

/**
 * The browser's own date field always follows the system, so with a chosen format the date is typed in a text
 * field and the browser's calendar opens from the icon.
 */
export function DateInput({
  value,
  onChange,
  min,
  max,
  className,
  ariaLabel,
}: {
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const format = getDateFormat();
  const shown = value ? formatDateShort(value) : '';
  const [text, setText] = useState(shown);
  const pickerRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => setText(shown), [shown]);

  if (format === 'auto') {
    return <input type="date" className={className} value={value} min={min} max={max} aria-label={ariaLabel} onChange={(event) => onChange(event.target.value)} />;
  }

  const allowed = (iso: string) => (!min || iso >= min) && (!max || iso <= max);

  return (
    <span className="date-field">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className={className}
        value={text}
        placeholder={dateFormatPattern(format)}
        aria-label={ariaLabel}
        onChange={(event) => {
          const input = event.target;
          const typed = input.selectionStart === input.value.length ? maskDate(input.value, format) : input.value;
          setText(typed);
          const iso = parseDateInput(typed, format);
          // With the day last, one digit may be only its beginning: it is accepted when leaving the field.
          const unfinished = format === 'ymd' && /\D\d$/.test(typed);
          if (!typed) onChange('');
          else if (iso && allowed(iso) && !unfinished) onChange(iso);
        }}
        onBlur={() => {
          const iso = parseDateInput(text, format);
          if (iso && iso !== value && allowed(iso)) onChange(iso);
          else setText(shown);
        }}
      />
      <Icon name="calendar" size={16} />
      <input
        ref={pickerRef}
        type="date"
        className="date-field-picker"
        value={value}
        min={min}
        max={max}
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => onChange(event.target.value)}
        onClick={() => {
          try {
            pickerRef.current?.showPicker?.();
          } catch {
            // The browser opens its own calendar on tap.
          }
        }}
      />
    </span>
  );
}
