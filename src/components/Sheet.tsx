import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';

/** Open sheets, the last one on top. The page behind stays still until the last one closes. */
const openSheets: symbol[] = [];

function syncPageScroll() {
  document.body.style.overflow = openSheets.length > 0 ? 'hidden' : '';
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  full,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  full?: boolean;
  footer?: ReactNode;
}) {
  const t = useT();
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const id = Symbol('sheet');
    openSheets.push(id);
    syncPageScroll();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && openSheets[openSheets.length - 1] === id) closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      openSheets.splice(openSheets.indexOf(id), 1);
      syncPageScroll();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="sheet-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`sheet ${full ? 'sheet-full' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet-header">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('common.close')}>
            <Icon name="close" size={22} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-footer">{footer}</footer>}
      </section>
    </div>
  );
}

export interface OptionItem {
  value: string;
  label: string;
  hint?: string;
  icon?: string;
  color?: string;
  /** Always listed, whatever the search. */
  pinned?: boolean;
  /** Listed only when a search finds it. */
  searchOnly?: boolean;
}

/** Currency symbols are text and may be long; emojis are not. */
export const isTextIcon = (icon?: string) => icon !== undefined && !/\p{Extended_Pictographic}/u.test(icon);

export function OptionSheet({
  open,
  title,
  onClose,
  options,
  value,
  onSelect,
  searchable = false,
  placeholder,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  options: OptionItem[];
  value?: string;
  onSelect: (value: string) => void;
  searchable?: boolean;
  placeholder?: string;
}) {
  const t = useT();
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (open) setQuery('');
  }, [open]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.filter((option) => !option.searchOnly);
    return options.filter((option) => option.pinned || `${option.label} ${option.hint ?? ''}`.toLowerCase().includes(q));
  }, [options, query]);
  const resolvedPlaceholder = placeholder ?? t('common.searchPlaceholder');

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {searchable && (
        <div className="search-field">
          <Icon name="search" size={18} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={resolvedPlaceholder} aria-label={resolvedPlaceholder} />
        </div>
      )}
      <div className="option-list">
        {filtered.length === 0 && <p className="muted center">{t('common.noOptions')}</p>}
        {filtered.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`option-row ${value === option.value ? 'selected' : ''}`}
            onClick={() => {
              onSelect(option.value);
              onClose();
            }}
          >
            {option.icon && (
              <span className={`avatar avatar-sm ${isTextIcon(option.icon) ? 'avatar-text' : ''}`} style={{ background: option.color ? `${option.color}22` : 'var(--surface-2)' }}>
                {option.icon}
              </span>
            )}
            <span className="option-text">
              <strong>{option.label}</strong>
              {option.hint && <small>{option.hint}</small>}
            </span>
            {value === option.value && <Icon name="check" size={20} />}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  if (!open) return null;
  return (
    <div className="sheet-backdrop center-dialog" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <section className="dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <p>{message}</p>
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {cancelLabel ?? t('common.cancel')}
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm}>
            {confirmLabel ?? t('common.confirm')}
          </button>
        </div>
      </section>
    </div>
  );
}

export function ConsentDialog({
  open,
  title,
  message,
  checkboxLabel,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  checkboxLabel: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: (dontShowAgain: boolean) => void;
  onCancel: (dontShowAgain?: boolean) => void;
}) {
  const t = useT();
  const [dontShow, setDontShow] = useState(false);
  useEffect(() => {
    if (open) setDontShow(false);
  }, [open]);
  if (!open) return null;
  return (
    <div
      className="sheet-backdrop center-dialog"
      onMouseDown={(event) => event.target === event.currentTarget && onCancel(dontShow)}
    >
      <section className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <p>{message}</p>
        <label className="dialog-check">
          <input type="checkbox" checked={dontShow} onChange={(event) => setDontShow(event.target.checked)} />
          <span>{checkboxLabel}</span>
        </label>
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={() => onCancel(dontShow)}>
            {cancelLabel ?? t('common.cancel')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onConfirm(dontShow)}>
            {confirmLabel ?? t('common.confirm')}
          </button>
        </div>
      </section>
    </div>
  );
}

export function AlertDialog({
  open,
  title,
  message,
  confirmLabel,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onClose: () => void;
}) {
  const t = useT();
  if (!open) return null;
  return (
    <div className="sheet-backdrop center-dialog" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        <p>{message}</p>
        <div className="dialog-actions">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {confirmLabel ?? t('common.ok')}
          </button>
        </div>
      </section>
    </div>
  );
}

export interface ChoiceOption {
  value: string;
  label: string;
  hint?: string;
  danger?: boolean;
}

export function ChoiceDialog({
  open,
  title,
  message,
  options,
  cancelLabel,
  onSelect,
  onCancel,
}: {
  open: boolean;
  title: string;
  message?: string;
  options: ChoiceOption[];
  cancelLabel?: string;
  onSelect: (value: string) => void;
  onCancel: () => void;
}) {
  const t = useT();
  if (!open) return null;
  return (
    <div className="sheet-backdrop center-dialog" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <section className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h3>{title}</h3>
        {message && <p>{message}</p>}
        <div className="choice-list">
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`btn ${option.danger ? 'btn-danger' : 'btn-ghost'} choice-option`}
              onClick={() => onSelect(option.value)}
            >
              <strong>{option.label}</strong>
              {option.hint && <small>{option.hint}</small>}
            </button>
          ))}
        </div>
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            {cancelLabel ?? t('common.cancel')}
          </button>
        </div>
      </section>
    </div>
  );
}
