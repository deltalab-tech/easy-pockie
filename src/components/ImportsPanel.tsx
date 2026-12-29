import { useMemo, useRef, useState } from 'react';
import type { Entry, ImportRecord, StatementKind } from '../types';
import { useStore } from '../store';
import { getLocale, useT } from '../lib/i18n';
import { CURRENCIES, formatMoney } from '../lib/currencies';
import { formatDateShort } from '../lib/date';
import { guessCategoryId } from '../lib/categorize';
import {
  assignImportRefs,
  buildImportedEntry,
  decodeStatementBytes,
  guessStatementKind,
  parseStatement,
  isAlreadyImported,
  type DateOrder,
  type ParsedStatement,
} from '../lib/importers';
import { Icon } from './Icons';
import { CurrencyOptions } from './CurrencyOptions';
import { Sheet } from './Sheet';

interface PreviewRow {
  id: string;
  tx: ParsedStatement['transactions'][number];
  importRef: string;
  duplicate: boolean;
  selected: boolean;
  description: string;
  categoryId: string;
}

interface PreviewState {
  fileName: string;
  format: ParsedStatement['format'];
  kind: StatementKind;
  accountId: string;
  currency: string;
  rows: PreviewRow[];
  currencyWarning: string | null;
  text: string;
  dateOrder?: DateOrder;
  inverted: boolean;
}

function isSupportedCurrency(code: string | undefined): code is string {
  return Boolean(code) && CURRENCIES.some((currency) => currency.code === code);
}

function timestamp(): string {
  return Math.random().toString(36).slice(2, 8);
}

export function ImportsPanel({ notify }: { notify: (message: string) => void }) {
  const store = useStore();
  const t = useT();
  const { state } = store;
  const { settings, accounts, categories, entries, imports } = state;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deletingImport, setDeletingImport] = useState<ImportRecord | null>(null);
  const [deleteEntryIds, setDeleteEntryIds] = useState<string[]>([]);

  const activeAccounts = useMemo(() => accounts.filter((account) => !account.archived), [accounts]);
  const account = preview ? activeAccounts.find((item) => item.id === preview.accountId) : undefined;
  const deletingEntries = useMemo(
    () => (deletingImport ? entries.filter((entry) => entry.importId === deletingImport.id) : []),
    [deletingImport, entries],
  );

  const openDeleteImport = (record: ImportRecord) => {
    setDeletingImport(record);
    setDeleteEntryIds(entries.filter((entry) => entry.importId === record.id).map((entry) => entry.id));
  };

  const closeDeleteImport = () => {
    setDeletingImport(null);
    setDeleteEntryIds([]);
  };

  const toggleDeleteEntry = (id: string, checked: boolean) => {
    setDeleteEntryIds((prev) => (checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((item) => item !== id)));
  };

  const confirmDeleteImport = async () => {
    if (!deletingImport) return;
    const ids = deleteEntryIds.filter((id) => deletingEntries.some((entry) => entry.id === id));
    if (!(await store.deleteImportRecord(deletingImport.id, ids))) return;
    notify(ids.length > 0 ? t('import.deleted', { count: ids.length }) : t('import.deletedOnly'));
    closeDeleteImport();
  };

  const selectedRows = preview ? preview.rows.filter((row) => row.selected && !row.duplicate) : [];
  const duplicateCount = preview ? preview.rows.filter((row) => row.duplicate).length : 0;

  const defaultAccountFor = (kind: StatementKind) => {
    const preferred = activeAccounts.find((item) => (kind === 'credit' ? item.type === 'credit' : item.type === 'checking'));
    return preferred ?? activeAccounts.find((item) => item.type !== 'credit') ?? activeAccounts[0];
  };

  const resetPreview = () => {
    setPreview(null);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const buildRows = (parsed: ParsedStatement, inverted: boolean): PreviewRow[] => {
    // References use the amounts as they are in the file, so flipping signs does not hide duplicates.
    const refs = assignImportRefs(parsed.transactions);
    return parsed.transactions.map((original, index) => {
      const tx = inverted ? { ...original, amount: -original.amount } : original;
      const duplicate = isAlreadyImported(original, refs[index], entries);
      return {
        id: `${index}-${timestamp()}`,
        tx,
        importRef: refs[index],
        duplicate,
        selected: !duplicate,
        description: tx.description,
        categoryId: guessCategoryId(`${tx.categoryHint ?? ''} ${tx.description}`, tx.amount < 0 ? 'expense' : 'income', categories) ?? '',
      };
    });
  };

  const parseOptions = (dateOrder?: DateOrder) => ({
    dateOrder,
    defaultDateOrder: getLocale() === 'en-US' ? ('mdy' as const) : ('dmy' as const),
  });

  const handleInvert = (inverted: boolean) => {
    setPreview((prev) => {
      if (!prev || prev.inverted === inverted) return prev;
      const rows = prev.rows.map((row) => {
        const tx = { ...row.tx, amount: -row.tx.amount };
        return { ...row, tx, categoryId: guessCategoryId(`${tx.categoryHint ?? ''} ${tx.description}`, tx.amount < 0 ? 'expense' : 'income', categories) ?? '' };
      });
      return { ...prev, inverted, rows };
    });
  };

  const handleDateOrder = (dateOrder: DateOrder) => {
    if (!preview) return;
    const parsed = parseStatement(preview.text, preview.fileName, parseOptions(dateOrder));
    setPreview({ ...preview, dateOrder, rows: buildRows(parsed, preview.inverted) });
  };

  const handleFile = async (file: File) => {
    setError('');
    if (file.size > 5 * 1024 * 1024) {
      setError(t('import.tooLarge'));
      return;
    }
    setBusy(true);
    try {
      const lower = file.name.toLowerCase();
      if (!/\.(ofx|qfx|csv|txt)$/.test(lower)) {
        setError(t('import.unsupportedFile'));
        setBusy(false);
        return;
      }
      const text = decodeStatementBytes(await file.arrayBuffer());
      const parsed = parseStatement(text, file.name, parseOptions());
      if (parsed.transactions.length === 0) {
        setError(t('import.noTransactions'));
        setBusy(false);
        return;
      }
      const guessedKind = parsed.guessedKind || guessStatementKind(file.name);
      const targetAccount = defaultAccountFor(guessedKind);
      if (!targetAccount) {
        setError(t('import.needAccount'));
        setBusy(false);
        return;
      }
      const supported = Boolean(parsed.currency) && isSupportedCurrency(parsed.currency);
      const currency = parsed.currency && isSupportedCurrency(parsed.currency) ? parsed.currency : targetAccount.currency;
      const inverted = guessedKind === 'credit' && Boolean(parsed.invertSuggested);
      const rows = buildRows(parsed, inverted);
      setPreview({
        fileName: file.name,
        format: parsed.format,
        kind: guessedKind,
        accountId: targetAccount.id,
        currency,
        rows,
        text,
        dateOrder: parsed.dateOrder,
        inverted,
        currencyWarning: parsed.currency && !supported ? t('import.currencyUnsupported', { code: parsed.currency }) : null,
      });
    } catch {
      setError(t('import.readError'));
    } finally {
      setBusy(false);
    }
  };

  const updateRow = (id: string, patch: Partial<PreviewRow>) => {
    setPreview((prev) => {
      if (!prev) return prev;
      return { ...prev, rows: prev.rows.map((row) => (row.id === id ? { ...row, ...patch } : row)) };
    });
  };

  const setAllSelected = (selected: boolean) => {
    setPreview((prev) => {
      if (!prev) return prev;
      return { ...prev, rows: prev.rows.map((row) => (row.duplicate ? row : { ...row, selected })) };
    });
  };

  const handleAccountChange = (accountId: string) => {
    setPreview((prev) => {
      if (!prev) return prev;
      const oldAccount = activeAccounts.find((item) => item.id === prev.accountId);
      const nextAccount = activeAccounts.find((item) => item.id === accountId);
      if (!nextAccount) return prev;
      const currency = !oldAccount || prev.currency === oldAccount.currency ? nextAccount.currency : prev.currency;
      return { ...prev, accountId, currency };
    });
  };

  const handleCurrencyChange = (currency: string) => {
    setPreview((prev) => (prev ? { ...prev, currency, currencyWarning: null } : prev));
  };

  const handleKindChange = (kind: StatementKind) => {
    if (!preview) return;
    const target = defaultAccountFor(kind);
    setPreview((prev) => {
      if (!prev) return prev;
      if (!target) return { ...prev, kind };
      const currency = prev.currency === account?.currency || !account ? target.currency : prev.currency;
      return { ...prev, kind, accountId: target.id, currency };
    });
  };

  const handleCommit = async () => {
    if (!preview || !account) return;
    const rows = preview.rows.filter((row) => row.selected && !row.duplicate);
    if (rows.length === 0) {
      setError(t('import.selectAtLeastOne'));
      return;
    }
    const now = Date.now();
    const importedEntries: Entry[] = rows.map((row) => {
      const entry = buildImportedEntry(row.tx, {
        account,
        categories,
        rates: settings.rates,
        statementCurrency: preview.currency,
        categoryId: row.categoryId || undefined,
        importRef: row.importRef,
        now,
      });
      const description = row.description.trim();
      return description ? { ...entry, description: description.slice(0, 200) } : entry;
    });
    const record: Omit<ImportRecord, 'id' | 'importedAt' | 'count'> = {
      fileName: preview.fileName,
      accountId: account.id,
      kind: preview.kind,
      format: preview.format,
    };
    const result = await store.commitImport(importedEntries, record);
    if (!result.ok && result.error === undefined) return;
    if (!result.ok) {
      setError(result.error ?? t('import.failed'));
      notify(result.error ?? t('import.failed'));
      return;
    }
    notify(t('import.done', { imported: result.imported ?? 0, skipped: result.skipped ?? 0 }));
    resetPreview();
  };

  const conversionNote = (() => {
    if (!preview || !account) return '';
    if (preview.currency === account.currency) return '';
    const from = settings.rates[preview.currency] ?? 1;
    const to = settings.rates[account.currency] ?? 1;
    return t('import.conversionNote', {
      from: preview.currency,
      to: account.currency,
      rate: (from / to).toLocaleString(undefined, { maximumFractionDigits: 6 }),
    });
  })();

  return (
    <>
      <section className="card">
        <div className="card-head">
          <h2>{t('import.title')}</h2>
        </div>
        <p className="hint-line">{t('import.intro')}</p>
        <div className="hint-banner">
          <Icon name="info" size={16} />
          <span>{t('import.privacy')}</span>
        </div>
        {activeAccounts.length === 0 ? (
          <div className="hint-banner warning">
            <Icon name="warning" size={16} />
            <span>{t('import.needAccount')}</span>
          </div>
        ) : (
          <div className="data-actions">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => fileInputRef.current?.click()}>
              <Icon name="upload" size={18} /> {busy ? t('import.reading') : t('import.chooseFile')}
            </button>
            {preview && (
              <button type="button" className="btn btn-ghost" onClick={resetPreview}>
                <Icon name="close" size={18} /> {t('import.cancel')}
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".ofx,.qfx,.csv,.txt,text/csv,application/x-ofx,application/vnd.intu.qfx"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleFile(file);
                event.target.value = '';
              }}
            />
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            <Icon name="warning" size={16} /> {error}
          </p>
        )}
        <p className="hint-line">
          <Icon name="check" size={14} /> {t('import.formatsHint')}
        </p>
      </section>

      {preview && account && (
        <section className="card import-preview">
          <div className="card-head">
            <h2>{t('import.previewTitle')}</h2>
            <span className="badge">{preview.format.toUpperCase()}</span>
          </div>
          <p className="hint-line">
            {preview.fileName} · {preview.format === 'ofx' ? 'OFX/QFX' : 'CSV'} ·{' '}
            {t('import.summary', { total: preview.rows.length, selected: selectedRows.length, duplicates: duplicateCount })}
          </p>

          <div className="segmented small" role="group" aria-label={t('import.kindAria')}>
            <button type="button" className={preview.kind === 'bank' ? 'active' : ''} onClick={() => handleKindChange('bank')}>
              <Icon name="bank" size={16} /> {t('import.kindBank')}
            </button>
            <button type="button" className={preview.kind === 'credit' ? 'active' : ''} onClick={() => handleKindChange('credit')}>
              <Icon name="receipt" size={16} /> {t('import.kindCredit')}
            </button>
          </div>

          <div className="form-row">
            <label className="labeled-input">
              <span>{t('import.account')}</span>
              <select className="text-input" value={preview.accountId} onChange={(event) => handleAccountChange(event.target.value)}>
                {activeAccounts.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.currency})
                  </option>
                ))}
              </select>
            </label>
            <label className="labeled-input">
              <span>{t('import.statementCurrency')}</span>
              <select className="text-input" value={preview.currency} onChange={(event) => handleCurrencyChange(event.target.value)}>
                {!CURRENCIES.some((currency) => currency.code === preview.currency) && (
                  <option value={preview.currency}>{preview.currency}</option>
                )}
                <CurrencyOptions />
              </select>
            </label>
          </div>
          {preview.currencyWarning && (
            <div className="hint-banner warning">
              <Icon name="warning" size={16} />
              <span>{preview.currencyWarning}</span>
            </div>
          )}
          {conversionNote && <p className="hint-line">{conversionNote}</p>}
          {preview.kind === 'credit' && <p className="hint-line">{t('import.creditHint')}</p>}

          {preview.dateOrder && (
            <label className="labeled-input">
              <span>{t('import.dateOrder')}</span>
              <select className="text-input" value={preview.dateOrder} onChange={(event) => handleDateOrder(event.target.value as DateOrder)}>
                <option value="dmy">{t('import.dateDmy')}</option>
                <option value="mdy">{t('import.dateMdy')}</option>
              </select>
            </label>
          )}
          <label className="dialog-check">
            <input type="checkbox" checked={preview.inverted} onChange={(event) => handleInvert(event.target.checked)} />
            <span>{t('import.invertSigns')}</span>
          </label>

          <div className="import-toolbar">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAllSelected(true)}>
              {t('import.selectAll')}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAllSelected(false)}>
              {t('import.selectNone')}
            </button>
          </div>

          <div className="import-rows">
            {preview.rows.map((row) => {
              const type = row.tx.amount < 0 ? 'expense' : 'income';
              const rowCategories = categories.filter((category) => category.type === type);
              return (
                <div key={row.id} className={`import-row ${row.duplicate ? 'duplicate' : ''} ${row.selected ? 'selected' : ''}`}>
                  <label className="import-check">
                    <input
                      type="checkbox"
                      checked={row.selected && !row.duplicate}
                      disabled={row.duplicate}
                      onChange={(event) => updateRow(row.id, { selected: event.target.checked })}
                      aria-label={t('import.selectRowAria', { description: row.description || row.tx.date })}
                    />
                  </label>
                  <div className="import-row-main">
                    <div className="import-row-top">
                      <span className="import-date">{formatDateShort(row.tx.date)}</span>
                      <strong className={row.tx.amount < 0 ? 'negative' : 'positive'}>
                        {formatMoney(row.tx.amount, preview.currency)}
                      </strong>
                      {row.duplicate && <span className="badge badge-warning">{t('import.duplicate')}</span>}
                    </div>
                    <input
                      className="text-input import-description"
                      value={row.description}
                      onChange={(event) => updateRow(row.id, { description: event.target.value })}
                      aria-label={t('import.descriptionAria')}
                      maxLength={200}
                      disabled={row.duplicate}
                    />
                    <select
                      className="text-input import-category"
                      value={row.categoryId}
                      onChange={(event) => updateRow(row.id, { categoryId: event.target.value })}
                      aria-label={t('import.categoryAria')}
                      disabled={row.duplicate}
                    >
                      <option value="">{t('import.autoCategory')}</option>
                      {rowCategories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.icon} {category.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="form-actions">
            <button type="button" className="btn btn-primary btn-grow" disabled={selectedRows.length === 0 || !account} onClick={handleCommit}>
              <Icon name="check" size={18} /> {t('import.commit', { count: selectedRows.length })}
            </button>
            <button type="button" className="btn btn-ghost" onClick={resetPreview}>
              {t('import.cancel')}
            </button>
          </div>
        </section>
      )}

      {imports.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h2>{t('import.historyTitle')}</h2>
          </div>
          <div className="card-list import-history">
            {[...imports]
              .sort((a, b) => b.importedAt - a.importedAt)
              .slice(0, 12)
              .map((record) => {
                const recordAccount = accounts.find((item) => item.id === record.accountId);
                return (
                  <div key={record.id} className="manage-row static">
                    <span className="avatar avatar-sm">{record.kind === 'credit' ? '💳' : '🏦'}</span>
                    <span className="option-text">
                      <strong>{record.fileName}</strong>
                      <small>
                        {recordAccount?.name ?? t('import.account')} · {record.kind === 'credit' ? t('import.kindCredit') : t('import.kindBank')} ·{' '}
                        {record.format.toUpperCase()} · {t('import.entryCount', { count: record.count })} · {formatDateShort(new Date(record.importedAt).toISOString().slice(0, 10))}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="icon-btn small"
                      onClick={() => openDeleteImport(record)}
                      aria-label={t('import.deleteAria', { name: record.fileName })}
                      title={t('import.deleteAria', { name: record.fileName })}
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      <Sheet
        open={deletingImport !== null}
        onClose={closeDeleteImport}
        title={t('import.deleteTitle', { name: deletingImport?.fileName ?? '' })}
      >
        <div className="form-stack">
          <p className="hint-line">{t('import.deleteMessage')}</p>
          {deletingEntries.length === 0 ? (
            <p className="muted">{t('import.deleteNoEntries')}</p>
          ) : (
            <>
              <div className="import-toolbar">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setDeleteEntryIds(deletingEntries.map((entry) => entry.id))}
                >
                  {t('import.selectAll')}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeleteEntryIds([])}>
                  {t('import.selectNone')}
                </button>
              </div>
              <div className="import-rows">
                {deletingEntries.map((entry) => (
                  <label key={entry.id} className={`import-row ${deleteEntryIds.includes(entry.id) ? 'selected' : ''}`}>
                    <span className="import-check">
                      <input
                        type="checkbox"
                        checked={deleteEntryIds.includes(entry.id)}
                        onChange={(event) => toggleDeleteEntry(entry.id, event.target.checked)}
                        aria-label={t('import.deleteEntryAria', { description: entry.description || entry.date })}
                      />
                    </span>
                    <span className="import-row-main">
                      <span className="import-row-top">
                        <span className="import-date">{formatDateShort(entry.date)}</span>
                        <strong className={entry.type === 'expense' ? 'negative' : 'positive'}>
                          {formatMoney(entry.amount, entry.currency)}
                        </strong>
                      </span>
                      <strong className="import-delete-description">{entry.description || entry.date}</strong>
                    </span>
                  </label>
                ))}
              </div>
            </>
          )}
          <div className="form-actions">
            <button type="button" className="btn btn-danger" onClick={confirmDeleteImport}>
              <Icon name="trash" size={18} />{' '}
              {deleteEntryIds.length > 0
                ? t('import.deleteConfirm', { count: deleteEntryIds.length })
                : t('import.deleteConfirmOnly')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={closeDeleteImport}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
