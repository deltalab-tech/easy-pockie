import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Account, InvestmentAsset } from '../types';
import { useStore } from '../store';
import { formatMoney } from '../lib/currencies';
import { useT } from '../lib/i18n';
import { KIND_ICONS, ledgerState } from '../lib/investments';
import { accountBalances } from '../lib/stats';
import { Icon } from './Icons';
import { isTextIcon, OptionSheet, type OptionItem } from './Sheet';

/** Button that opens a list of options, the same one used to choose accounts and categories for entries. */
export function PickerField({ label, value, options, onSelect, emptyLabel, searchable, placeholder, disabled }: { label: string; value: string; options: OptionItem[]; onSelect: (value: string) => void; emptyLabel: string; searchable?: boolean; placeholder?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return (
    <>
      <button type="button" className="select-field" aria-haspopup="dialog" disabled={disabled} onClick={() => setOpen(true)}>
        <span className={`avatar avatar-sm ${isTextIcon(selected?.icon) ? 'avatar-text' : ''}`} style={{ background: selected?.color ? `${selected.color}22` : 'var(--surface-2)' }}>
          {selected?.icon ?? '🏦'}
        </span>
        <span className="select-field-text">
          <small>{label}</small>
          <strong>{selected?.label ?? emptyLabel}</strong>
          {selected?.hint && <small>{selected.hint}</small>}
        </span>
        <Icon name="down" size={18} />
      </button>
      {createPortal(
        <OptionSheet open={open} title={label} onClose={() => setOpen(false)} options={options} value={value} onSelect={onSelect} searchable={searchable} placeholder={placeholder} />,
        document.body,
      )}
    </>
  );
}

export function AccountPicker({ label, accounts, value, onSelect }: { label: string; accounts: Account[]; value: string; onSelect: (accountId: string) => void }) {
  const { state } = useStore();
  const t = useT();
  const balances = useMemo(() => accountBalances(accounts, ledgerState(state).entries), [accounts, state]);
  const options = accounts.map((account) => ({
    value: account.id,
    label: account.name,
    hint: t('entrySheet.accountHint', { code: account.currency, amount: formatMoney(balances[account.id] ?? 0, account.currency) }),
    icon: account.icon,
    color: account.color,
  }));
  return <PickerField label={label} value={value} options={options} onSelect={onSelect} emptyLabel={t('entrySheet.chooseAccount')} />;
}

export const NEW_ASSET = '';

/** Finished assets only show up when searched for. */
export function AssetPicker({
  assets,
  value,
  onSelect,
  label,
  allowNew = true,
}: {
  assets: InvestmentAsset[];
  value: string;
  onSelect: (assetId: string) => void;
  label?: string;
  allowNew?: boolean;
}) {
  const { state } = useStore();
  const t = useT();
  const options = useMemo<OptionItem[]>(() => {
    const accountNames = new Map(state.accounts.map((account) => [account.id, account.name]));
    return [
      ...(allowNew ? [{ value: NEW_ASSET, label: t('invest.newAsset'), icon: '＋', pinned: true }] : []),
      ...[...assets]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((asset) => ({
          value: asset.id,
          label: asset.symbol ? `${asset.name} · ${asset.symbol}` : asset.name,
          hint: [accountNames.get(asset.accountId), asset.currency, t(`invest.kind.${asset.kind}`), asset.closing ? t('invest.closed') : ''].filter(Boolean).join(' · '),
          icon: KIND_ICONS[asset.kind],
          searchOnly: Boolean(asset.closing),
        })),
    ];
  }, [assets, state.accounts, allowNew, t]);
  return <PickerField label={label ?? t('invest.asset')} value={value} options={options} onSelect={onSelect} emptyLabel={t(allowNew ? 'invest.newAsset' : 'invest.pickAsset')} searchable={assets.length > 0} placeholder={t('invest.searchAsset')} />;
}
