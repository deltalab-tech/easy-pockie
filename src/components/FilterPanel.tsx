import { useId, useState, type ReactNode } from 'react';
import type { Account, Category, EntryType, Tag } from '../types';
import { EMPTY_FILTERS, activeFilterCount, type RecordFilters } from '../lib/filters';
import { useT, type MessageKey } from '../lib/i18n';
import { Icon } from './Icons';

const TYPE_LABELS: Record<EntryType, MessageKey> = {
  expense: 'filter.expenses',
  income: 'filter.incomes',
  transfer: 'filter.transfers',
};

/** Collapsed by default; the header shows how many filters are on. */
export function FilterPanel<T extends EntryType>({
  value,
  onChange,
  types,
  accounts,
  categories,
  tags,
  aside,
  hint,
}: {
  value: RecordFilters<T>;
  onChange: (next: RecordFilters<T>) => void;
  types: T[];
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  /** Extra control shown beside the header, visible even when collapsed. */
  aside?: ReactNode;
  hint?: string;
}) {
  const t = useT();
  const bodyId = useId();
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(value);
  const set = (patch: Partial<RecordFilters<T>>) => onChange({ ...value, ...patch });
  const shownCategories = value.type === 'all' ? categories : categories.filter((category) => category.type === value.type);

  const selectType = (type: 'all' | T) => {
    const category = categories.find((item) => item.id === value.categoryId);
    set({ type, categoryId: category && type !== 'all' && category.type !== type ? '' : value.categoryId });
  };

  return (
    <div className="filter-panel">
      <div className="filter-panel-head">
        <button type="button" className="filter-toggle" onClick={() => setOpen((prev) => !prev)} aria-expanded={open} aria-controls={bodyId}>
          <Icon name="filter" size={16} />
          <span>{t('cashflow.filtersTitle')}</span>
          {count > 0 && <span className="count-badge">{count}</span>}
          <span className={`filter-chevron ${open ? 'open' : ''}`}>
            <Icon name="down" size={16} />
          </span>
        </button>
        {count > 0 && (
          <button type="button" className="link-btn" onClick={() => onChange({ ...EMPTY_FILTERS })}>
            {t('cashflow.clearFilters')}
          </button>
        )}
        {aside}
      </div>
      {open && (
        <div className="filter-panel-body" id={bodyId}>
          <div className="chip-row" role="group" aria-label={t('filters.type')}>
            {(['all', ...types] as Array<'all' | T>).map((type) => (
              <button
                key={type}
                type="button"
                className={`field-chip ${value.type === type ? 'accent' : ''}`}
                aria-pressed={value.type === type}
                onClick={() => selectType(type)}
              >
                {type === 'all' ? t('filter.all') : t(TYPE_LABELS[type as EntryType])}
              </button>
            ))}
          </div>
          <div className="form-row">
            <label className="labeled-input">
              <span>{t('cashflow.filterAccount')}</span>
              <select className="text-input" value={value.accountId} onChange={(event) => set({ accountId: event.target.value })}>
                <option value="">{t('cashflow.filterAll')}</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="labeled-input">
              <span>{t('cashflow.filterCategory')}</span>
              <select
                className="text-input"
                value={value.categoryId}
                onChange={(event) => set({ categoryId: event.target.value })}
                disabled={value.type === 'transfer'}
              >
                <option value="">{t('cashflow.filterAll')}</option>
                {shownCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.icon} {category.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="labeled-input">
            <span>{t('cashflow.filterTag')}</span>
            <select className="text-input" value={value.tagId} onChange={(event) => set({ tagId: event.target.value })}>
              <option value="">{t('cashflow.filterAll')}</option>
              {tags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.name}
                </option>
              ))}
            </select>
          </label>
          <div className="form-row">
            <label className="labeled-input">
              <span>{t('cashflow.filterFrom')}</span>
              <input
                type="date"
                className="text-input"
                value={value.fromDate}
                max={value.toDate || undefined}
                onChange={(event) => set({ fromDate: event.target.value })}
              />
            </label>
            <label className="labeled-input">
              <span>{t('cashflow.filterTo')}</span>
              <input
                type="date"
                className="text-input"
                value={value.toDate}
                min={value.fromDate || undefined}
                onChange={(event) => set({ toDate: event.target.value })}
              />
            </label>
          </div>
        </div>
      )}
      {hint && <p className="hint-line">{hint}</p>}
    </div>
  );
}
