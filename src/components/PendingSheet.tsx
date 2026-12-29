import { useMemo } from 'react';
import type { Entry } from '../types';
import { useStore } from '../store';
import { formatMoney } from '../lib/currencies';
import { formatDateShort } from '../lib/date';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';
import { Sheet } from './Sheet';

export function PendingSheet({
  open,
  onClose,
  entries,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  entries: Entry[];
  notify: (message: string) => void;
}) {
  const store = useStore();
  const t = useT();
  const { accounts, categories } = store.state;
  const accountMap = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories]);
  const sorted = useMemo(
    () => [...entries].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date.localeCompare(b.date))),
    [entries],
  );

  const resolve = async (entry: Entry, status: 'confirmed' | 'not_done') => {
    if (!(await store.setEntryStatus(entry.id, status))) return;
    notify(t(status === 'confirmed' ? 'pending.confirmedToast' : 'pending.notDoneToast'));
  };

  const confirmAll = () => {
    for (const entry of sorted) void store.setEntryStatus(entry.id, 'confirmed');
    notify(t('pending.confirmAllToast'));
  };

  return (
    <Sheet
      open={open && sorted.length > 0}
      onClose={onClose}
      title={t('pending.title')}
      footer={
        sorted.length > 1 ? (
          <button type="button" className="btn btn-primary" onClick={confirmAll}>
            <Icon name="check" size={18} /> {t('pending.confirmAll')}
          </button>
        ) : undefined
      }
    >
      <p className="muted pending-intro">{t('pending.intro')}</p>
      <div className="pending-list">
        {sorted.map((entry) => {
          const account = accountMap.get(entry.accountId);
          const category = entry.categoryId ? categoryMap.get(entry.categoryId) : undefined;
          const sign = entry.type === 'income' ? '+' : entry.type === 'expense' ? '−' : '';
          const title = entry.description || category?.name || account?.name || t('entry.transferTitle');
          const metaParts = [formatDateShort(entry.date)];
          if (account) metaParts.push(account.name);
          if (category) metaParts.push(category.name);
          const icon = entry.type === 'transfer' ? '🔁' : category?.icon ?? (entry.type === 'income' ? '💰' : '🧾');
          const color = entry.type === 'transfer' ? '#2F6FED' : category?.color ?? (entry.type === 'income' ? '#1E9E6A' : '#64748B');
          return (
            <div key={entry.id} className="pending-item">
              <div className="pending-item-head">
                <span className="avatar avatar-sm" style={{ background: `${color}22` }}>
                  {icon}
                </span>
                <span className="pending-item-text">
                  <strong>{title}</strong>
                  <small>{metaParts.join(' · ')}</small>
                </span>
                <strong className={`pending-item-amount amount-${entry.type}`}>
                  {sign}
                  {formatMoney(entry.amount, entry.currency)}
                </strong>
              </div>
              <div className="pending-item-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => resolve(entry, 'confirmed')}>
                  <Icon name="check" size={16} /> {t('pending.confirmed')}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => resolve(entry, 'not_done')}>
                  <Icon name="close" size={16} /> {t('pending.notDone')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
