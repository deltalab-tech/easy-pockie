import { useEffect, useMemo, useRef, type ChangeEvent } from 'react';
import { currencyInfo, numberSeparators } from '../lib/currencies';
import {
  displayCaretForRaw,
  formatAmountExpression,
  normalizeAmountNumberInput,
  rawCaretFromDisplay,
  type AmountInputFormat,
} from '../lib/math';

export function MoneyInput({
  value,
  onChange,
  currency,
  placeholder,
  ariaLabel,
  className,
  prefix,
  sign,
  maxDecimals,
  onFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  currency: string;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  prefix?: string;
  sign?: '+' | '-' | null;
  /** Overrides the decimal places of the currency. */
  maxDecimals?: number;
  onFocus?: () => void;
}) {
  const options = useMemo<AmountInputFormat>(() => {
    const separators = numberSeparators();
    return {
      maxDecimals: maxDecimals ?? currencyInfo(currency).decimals,
      group: separators.group,
      decimal: separators.decimal,
    };
  }, [currency, maxDecimals]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingCaretRef = useRef<number | null>(null);
  const display = formatAmountExpression(value, options);

  useEffect(() => {
    const pending = pendingCaretRef.current;
    if (pending === null) return;
    pendingCaretRef.current = null;
    const input = inputRef.current;
    if (!input || document.activeElement !== input) return;
    const caret = displayCaretForRaw(value, pending, options);
    try {
      input.setSelectionRange(caret, caret);
    } catch {
      return;
    }
  }, [value, options]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const raw = input.value;
    const rawCaret = input.selectionStart ?? raw.length;
    const previousDisplay = display;
    const normalized = normalizeAmountNumberInput(raw, options, previousDisplay);
    const mappedCaret = normalizeAmountNumberInput(raw.slice(0, rawCaret), options, previousDisplay).length;
    pendingCaretRef.current = mappedCaret;
    onChange(normalized);
    const nextDisplay = formatAmountExpression(normalized, options);
    input.value = nextDisplay;
    const caret = displayCaretForRaw(normalized, mappedCaret, options);
    try {
      input.setSelectionRange(caret, caret);
    } catch {
      return;
    }
  };

  if (prefix !== undefined) {
    return (
      <div className={`money-field ${className ?? ''}`}>
        <span className="money-field-prefix" aria-hidden="true">
          {prefix}
        </span>
        {sign && (
          <span className="money-field-sign" aria-hidden="true">
            {sign}
          </span>
        )}
        <input
          ref={inputRef}
          className="money-field-input"
          type="text"
          inputMode="decimal"
          value={display}
          placeholder={placeholder}
          aria-label={ariaLabel}
          onChange={handleChange}
          onFocus={onFocus}
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
        />
      </div>
    );
  }

  return (
    <input
      ref={inputRef}
      className={`text-input amount-input ${className ?? ''}`}
      type="text"
      inputMode="decimal"
      value={display}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={handleChange}
          onFocus={onFocus}
      autoComplete="off"
      spellCheck={false}
      dir="ltr"
    />
  );
}
