import type { Account, Category, Entry, Tag } from '../types';
import { formatMoney } from '../lib/currencies';
import { feeCurrencyOf, feeModeOf } from '../lib/exchange';
import { entryMainAmount } from '../lib/budgets';
import { entryStatus } from '../lib/entryStatus';
import { todayISO } from '../lib/date';
import { useT } from '../lib/i18n';

export function EntryRow({
  entry,
  accounts,
  categories,
  tags,
  mainCurrency,
  onClick,
}: {
  entry: Entry;
  accounts: Map<string, Account>;
  categories: Map<string, Category>;
  tags: Map<string, Tag>;
  mainCurrency: string;
  onClick?: () => void;
}) {
  const t = useT();
  // Investment trades have a single side: the account that pays or receives.
  const account = accounts.get(entry.accountId || (entry.toAccountId ?? ''));
  const toAccount = entry.toAccountId ? accounts.get(entry.toAccountId) : undefined;
  const category = entry.categoryId ? categories.get(entry.categoryId) : undefined;
  const icon = entry.investment ? '📈' : entry.type === 'transfer' ? '🔁' : category?.icon ?? (entry.type === 'income' ? '💰' : '🧾');
  const color = entry.type === 'transfer' ? '#2F6FED' : category?.color ?? (entry.type === 'income' ? '#1E9E6A' : '#64748B');
  const title =
    entry.description ||
    category?.name ||
    (entry.type === 'income' ? t('type.income') : entry.type === 'transfer' ? t('entry.transferTitle') : t('type.expense'));
  const tagNames = entry.tags.map((id) => tags.get(id)?.name).filter(Boolean);
  const metaParts = [account?.name ?? t('entry.removedAccount')];
  if (tagNames.length > 0) metaParts.push(tagNames.join(', '));
  if (entry.location) metaParts.push(entry.location);
  const sign = entry.type === 'expense' ? '−' : entry.type === 'income' ? '+' : entry.investment ? (entry.accountId ? '−' : '+') : '';
  const converted = entry.type !== 'transfer' && entry.currency !== mainCurrency ? entryMainAmount(entry) : null;
  const fee = typeof entry.fee === 'number' && Number.isFinite(entry.fee) && entry.fee > 0 ? entry.fee : 0;
  const rawOpCurrency = entry.opCurrency || entry.currency;
  const rawOpAmount = typeof entry.opAmount === 'number' && Number.isFinite(entry.opAmount) ? entry.opAmount : null;
  const showOperation = rawOpAmount !== null && (entry.type === 'transfer' || entry.opCurrency !== entry.currency || fee > 0);
  const opCurrency = showOperation ? rawOpCurrency : null;
  const opAmount = showOperation ? rawOpAmount : null;
  const hasOp = opCurrency !== null && opAmount !== null;
  const displayAmount = entry.type !== 'transfer' && hasOp && opAmount !== null && opCurrency !== null ? formatMoney(opAmount, opCurrency) : formatMoney(entry.amount, entry.currency);
  const today = todayISO();
  const status = entryStatus(entry);
  const pending = status === 'pending';
  const notDone = status === 'not_done';
  const future = entry.date > today;
  const due = pending && !future;
  const rowClass = `entry-row${pending ? ' pending' : ''}${notDone ? ' not-done' : ''}`;

  return (
    <button type="button" className={rowClass} onClick={onClick}>
      <span className="avatar" style={{ background: `${color}22` }}>
        {icon}
      </span>
      <span className="entry-row-main">
        <strong className="entry-row-title">{title}</strong>
        <small className="entry-row-meta">
          {category && entry.type !== 'transfer' ? `${category.name} · ` : ''}
          {entry.type === 'transfer' && toAccount && !entry.investment ? `${account?.name ?? ''} → ${toAccount.name}` : metaParts.join(' · ')}
        </small>
        {(entry.recurringId || pending || notDone) && (
          <span className="entry-row-badges">
            {entry.recurringId && (
              <small className="entry-row-badge">
                <span>↻ {t('entry.recurringBadge')}</span>
              </small>
            )}
            {pending && future && (
              <small className="entry-row-badge future">
                <span>🗓 {t('entry.futureBadge')}</span>
              </small>
            )}
            {due && (
              <small className="entry-row-badge due">
                <span>⏳ {t('entry.dueBadge')}</span>
              </small>
            )}
            {notDone && (
              <small className="entry-row-badge not-done">
                <span>✕ {t('entry.notDoneBadge')}</span>
              </small>
            )}
          </span>
        )}
      </span>
      <span className="entry-row-amount">
        <strong className={`amount-${entry.type}`}>
          {sign}
          {displayAmount}
        </strong>
        {entry.type !== 'transfer' &&
          hasOp &&
          (entry.opCurrency !== entry.currency || Math.abs(entry.amount - (rawOpAmount ?? entry.amount)) > 0.005) && (
            <small>= {formatMoney(entry.amount, entry.currency)}</small>
          )}
        {converted !== null && <small>≈ {formatMoney(converted, mainCurrency)}</small>}
        {entry.type === 'transfer' && (hasOp || fee > 0) && (
          <small>
            {formatMoney(opAmount ?? entry.amount, opCurrency ?? entry.currency)}
            {fee > 0 ? ` ${feeModeOf(entry) === 'deduct' ? '−' : '+'} ${formatMoney(fee, feeCurrencyOf(entry))} ${t('entry.feeWord')}` : ''}
          </small>
        )}
        {entry.type !== 'transfer' && fee > 0 && (
          <small>
            {formatMoney(fee, feeCurrencyOf(entry))} {t('entry.feeWord')}
          </small>
        )}
        {entry.type === 'transfer' && toAccount && entry.toAmount !== undefined && toAccount.currency !== entry.currency && (
          <small>→ {formatMoney(entry.toAmount, toAccount.currency)}</small>
        )}
      </span>
    </button>
  );
}

export function buildLookup(accounts: Account[], categories: Category[], tags: Tag[]) {
  return {
    accounts: new Map(accounts.map((item) => [item.id, item])),
    categories: new Map(categories.map((item) => [item.id, item])),
    tags: new Map(tags.map((item) => [item.id, item])),
  };
}
