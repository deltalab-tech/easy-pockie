import { useEffect, useMemo, useState } from 'react';
import type { Account, AccountType, Category, Tag } from '../types';
import { useStore } from '../store';
import { ACCOUNT_TYPES, ACCOUNT_TYPE_KEYS, COLORS } from '../data/defaults';
import { currencyInfo, roundAmount } from '../lib/currencies';
import { parseAmountInput } from '../lib/math';
import { uid } from '../lib/stats';
import { useT } from '../lib/i18n';
import { Icon } from './Icons';
import { ConfirmDialog, Sheet } from './Sheet';
import { CurrencyOptions } from './CurrencyOptions';
import { MoneyInput } from './MoneyInput';

const ACCOUNT_ICONS = ['💵', '🏦', '🐷', '💳', '📈', '📁', '💰', '🪙', '🏠', '🚗', '✈️', '🎁', '📱', '🛒', '☕', '🎓', '🏋️', '🐶'];

const CATEGORY_ICONS = [
  '🍽️', '🛒', '🍔', '🚌', '🏠', '💡', '👕', '🩺', '🎬', '📚', '🎁', '✈️', '🐾', '⚽', '🎮', '🛍️', '🧾', '🛡️', '📦',
  '💼', '💻', '📈', '🏆', '🤝', '↩️', '✨', '☕', '🍺', '⛽', '🚕', '🏥', '💊', '🎵', '📺', '💄', '🔧', '👶', '🎉', '💧',
];

function EmojiPicker({ icons, value, onChange }: { icons: string[]; value: string; onChange: (icon: string) => void }) {
  const t = useT();
  return (
    <div className="emoji-grid" role="group" aria-label={t('common.chooseIcon')}>
      {icons.map((icon) => (
        <button key={icon} type="button" className={`emoji-btn ${value === icon ? 'selected' : ''}`} onClick={() => onChange(icon)} aria-label={t('common.iconAria', { icon })} aria-pressed={value === icon}>
          {icon}
        </button>
      ))}
    </div>
  );
}

function ColorPicker({ value, onChange, colors = COLORS }: { value: string; onChange: (color: string) => void; colors?: string[] }) {
  const t = useT();
  return (
    <div className="color-grid" role="group" aria-label={t('common.chooseColor')}>
      {colors.map((color) => (
        <button
          key={color}
          type="button"
          className={`color-swatch ${value === color ? 'selected' : ''}`}
          style={{ background: color }}
          onClick={() => onChange(color)}
          aria-label={t('common.colorAria', { color })}
          aria-pressed={value === color}
        />
      ))}
    </div>
  );
}

export function AccountSheet({
  open,
  onClose,
  account,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  account?: Account | null;
  notify: (message: string) => void;
}) {
  const { state, saveAccount, deleteAccount } = useStore();
  const t = useT();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [currency, setCurrency] = useState(state.settings.mainCurrency);
  const [balanceText, setBalanceText] = useState('0');
  const [creditPositive, setCreditPositive] = useState(false);
  const [icon, setIcon] = useState('🏦');
  const [color, setColor] = useState(COLORS[1]);
  const [closingDayText, setClosingDayText] = useState('');
  const [dueDayText, setDueDayText] = useState('');
  const [linkedAccountId, setLinkedAccountId] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDelete(false);
    if (account) {
      setName(account.name);
      setType(account.type);
      setCurrency(account.currency);
      const isCredit = account.type === 'credit';
      setCreditPositive(isCredit && account.initialBalance > 0);
      setBalanceText(String(isCredit ? Math.abs(account.initialBalance) : account.initialBalance));
      setIcon(account.icon);
      setColor(account.color);
      setClosingDayText(account.statementClosingDay ? String(account.statementClosingDay) : '');
      setDueDayText(account.paymentDueDay ? String(account.paymentDueDay) : '');
      setLinkedAccountId(account.linkedAccountId ?? '');
    } else {
      setName('');
      setType('checking');
      setCurrency(state.settings.mainCurrency);
      setBalanceText('0');
      setCreditPositive(false);
      setIcon('🏦');
      setColor(COLORS[Math.floor(Math.random() * COLORS.length)]);
      setClosingDayText('');
      setDueDayText('');
      setLinkedAccountId('');
    }
  }, [open, account, state.settings.mainCurrency]);

  const hasEntries = useMemo(() => {
    if (!account) return false;
    return (
      state.entries.some((entry) => entry.accountId === account.id || entry.toAccountId === account.id) ||
      state.operations.some((operation) => operation.accountId === account.id)
    );
  }, [account, state.entries, state.operations]);

  const pickType = (next: AccountType) => {
    setType(next);
    setIcon(ACCOUNT_TYPES[next].icon);
    if (next !== 'credit') setCreditPositive(false);
  };

  const balanceNumber = Number(balanceText);
  const creditSign: '+' | '-' | null =
    type === 'credit' && balanceText.trim() !== '' && Number.isFinite(balanceNumber) && balanceNumber > 0
      ? creditPositive
        ? '+'
        : '-'
      : null;

  const handleSave = () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError(t('account.errorName'));
      return;
    }
    const parsed = balanceText.trim() === '' ? 0 : parseAmountInput(balanceText);
    if (!Number.isFinite(parsed)) {
      setError(t('account.errorBalance'));
      return;
    }
    const accountId = account?.id ?? uid('acc');
    const parseDay = (value: string): number | null | undefined => {
      const trimmed = value.trim();
      if (!trimmed) return undefined;
      const day = Number(trimmed);
      if (!Number.isInteger(day) || day < 1 || day > 31) return null;
      return day;
    };
    const absolute = Math.abs(parsed);
    const signedBalance = type === 'credit' ? (creditPositive ? absolute : absolute === 0 ? 0 : -absolute) : parsed;
    const payload: Account = {
      id: accountId,
      name: cleanName,
      type,
      currency,
      initialBalance: roundAmount(signedBalance, currency),
      color,
      icon,
      archived: account?.archived,
    };
    if (type === 'credit') {
      const closingDay = parseDay(closingDayText);
      if (closingDay === null) {
        setError(t('account.errorClosingDay'));
        return;
      }
      const dueDay = parseDay(dueDayText);
      if (dueDay === null) {
        setError(t('account.errorDueDay'));
        return;
      }
      if (closingDay !== undefined) payload.statementClosingDay = closingDay;
      if (dueDay !== undefined) payload.paymentDueDay = dueDay;
      if (linkedAccountId) {
        if (linkedAccountId === accountId) {
          setError(t('account.errorLinkedSelf'));
          return;
        }
        if (state.accounts.some((item) => item.id === linkedAccountId)) payload.linkedAccountId = linkedAccountId;
      }
      if (account?.lastScheduledInvoice) payload.lastScheduledInvoice = account.lastScheduledInvoice;
    }
    saveAccount(payload);
    notify(account ? t('account.updated') : t('account.created'));
    onClose();
  };

  const handleDelete = () => {
    if (!account) return;
    const result = deleteAccount(account.id);
    if (!result.ok) {
      setConfirmDelete(false);
      setError(result.error ?? t('account.deleteFail'));
      return;
    }
    setConfirmDelete(false);
    notify(t('account.deleted'));
    onClose();
  };

  return (
    <>
      <Sheet open={open} onClose={onClose} title={account ? t('account.editTitle') : t('account.newTitle')}>
        <div className="form-stack">
          <div className="account-preview">
            <span className="avatar avatar-lg" style={{ background: `${color}22` }}>
              {icon}
            </span>
            <div>
              <strong>{name.trim() || t('account.nameDefault')}</strong>
              <small>
                {t(ACCOUNT_TYPE_KEYS[type])} · {currencyInfo(currency).code}
              </small>
            </div>
          </div>

          <label className="labeled-input">
            <span>{t('account.nameLabel')}</span>
            <input className="text-input" value={name} onChange={(event) => setName(event.target.value)} placeholder={t('account.namePlaceholder')} maxLength={40} />
          </label>

          <div className="form-row">
            <label className="labeled-input">
              <span>{t('account.type')}</span>
              <select className="text-input" value={type} onChange={(event) => pickType(event.target.value as AccountType)}>
                {(Object.keys(ACCOUNT_TYPES) as AccountType[]).map((key) => (
                  <option key={key} value={key}>
                    {t(ACCOUNT_TYPE_KEYS[key])}
                  </option>
                ))}
              </select>
            </label>
            <label className="labeled-input">
              <span>{t('account.currency')}</span>
              <select className="text-input" value={currency} onChange={(event) => setCurrency(event.target.value)}>
                <CurrencyOptions />
              </select>
            </label>
          </div>
          {account && hasEntries && currency !== account.currency && (
            <p className="hint-banner warning">
              <Icon name="warning" size={16} /> {t('account.currencyChangeWarning', { currency: account.currency })}
            </p>
          )}

          <label className="labeled-input">
            <span>{t('account.initialBalance', { currency: currencyInfo(currency).code })}</span>
            <MoneyInput
              value={balanceText}
              onChange={setBalanceText}
              currency={currency}
              placeholder={t('common.amountPlaceholder')}
              prefix={currencyInfo(currency).symbol}
              sign={creditSign}
            />
          </label>

          {type === 'credit' && (
            <label className="toggle-row">
              <span>
                <strong>{t('account.creditPositive')}</strong>
                <small>{t('account.creditPositiveHint')}</small>
              </span>
              <input
                type="checkbox"
                checked={creditPositive}
                onChange={(event) => setCreditPositive(event.target.checked)}
              />
            </label>
          )}

          {type === 'credit' && (
            <div className="credit-card-settings">
              <div className="section-mini-title">{t('account.creditTitle')}</div>
              <p className="field-hint">{t('account.creditHint')}</p>
              <div className="form-row">
                <label className="labeled-input">
                  <span>{t('account.closingDay')}</span>
                  <input
                    className="text-input"
                    inputMode="numeric"
                    value={closingDayText}
                    onChange={(event) => setClosingDayText(event.target.value)}
                    placeholder={t('account.closingDayPlaceholder')}
                    maxLength={2}
                  />
                </label>
                <label className="labeled-input">
                  <span>{t('account.dueDay')}</span>
                  <input
                    className="text-input"
                    inputMode="numeric"
                    value={dueDayText}
                    onChange={(event) => setDueDayText(event.target.value)}
                    placeholder={t('account.dueDayPlaceholder')}
                    maxLength={2}
                  />
                </label>
              </div>
              <p className="hint-line">{t('account.dueDayHint')}</p>
              <label className="labeled-input">
                <span>{t('account.linkedAccount')}</span>
                <select className="text-input" value={linkedAccountId} onChange={(event) => setLinkedAccountId(event.target.value)}>
                  <option value="">{t('account.linkedAccountNone')}</option>
                  {state.accounts
                    .filter((item) => item.id !== account?.id)
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>
              <p className="field-hint">{t('account.linkedAccountHint')}</p>
            </div>
          )}

          <div className="labeled-input">
            <span>{t('account.icon')}</span>
            <EmojiPicker icons={ACCOUNT_ICONS} value={icon} onChange={setIcon} />
          </div>

          <div className="labeled-input">
            <span>{t('account.color')}</span>
            <ColorPicker value={color} onChange={setColor} />
          </div>

          {error && (
            <p className="form-error" role="alert">
              <Icon name="warning" size={16} /> {error}
            </p>
          )}

          <div className="form-actions">
            {account && (
              <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" size={18} /> {t('common.delete')}
              </button>
            )}
            <button type="button" className="btn btn-primary btn-grow" onClick={handleSave}>
              <Icon name="check" size={18} /> {t('account.save')}
            </button>
          </div>
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmDelete}
        title={t('account.deleteTitle')}
        message={t('account.deleteMessage', { name: account?.name ?? '' })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}

export function CategorySheet({
  open,
  onClose,
  category,
  defaultType = 'expense',
  notify,
}: {
  open: boolean;
  onClose: () => void;
  category?: Category | null;
  defaultType?: 'expense' | 'income';
  notify: (message: string) => void;
}) {
  const { state, saveCategory, deleteCategory } = useStore();
  const t = useT();
  const [name, setName] = useState('');
  const [type, setType] = useState<'expense' | 'income'>(defaultType);
  const [icon, setIcon] = useState('🏷️');
  const [color, setColor] = useState(COLORS[0]);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDelete(false);
    if (category) {
      setName(category.name);
      setType(category.type);
      setIcon(category.icon);
      setColor(category.color);
    } else {
      setName('');
      setType(defaultType);
      setIcon('🏷️');
      setColor(COLORS[Math.floor(Math.random() * COLORS.length)]);
    }
  }, [open, category, defaultType]);

  const inUse = useMemo(() => {
    if (!category) return false;
    return (
      state.entries.some((entry) => entry.categoryId === category.id) ||
      state.budgets.some((budget) => budget.categoryId === category.id) ||
      state.recurring.some((rec) => rec.categoryId === category.id)
    );
  }, [category, state.entries, state.budgets, state.recurring]);

  const handleSave = () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError(t('category.errorName'));
      return;
    }
    const duplicate = state.categories.some((item) => item.id !== category?.id && item.type === type && item.name.toLowerCase() === cleanName.toLowerCase());
    if (duplicate) {
      setError(t('category.duplicate'));
      return;
    }
    saveCategory({
      id: category?.id ?? uid('cat'),
      name: cleanName,
      type,
      icon,
      color,
    });
    notify(category ? t('category.updated') : t('category.created'));
    onClose();
  };

  const handleDelete = () => {
    if (!category) return;
    const result = deleteCategory(category.id);
    if (!result.ok) {
      setConfirmDelete(false);
      setError(result.error ?? t('category.deleteFail'));
      return;
    }
    setConfirmDelete(false);
    notify(t('category.deleted'));
    onClose();
  };

  return (
    <>
      <Sheet open={open} onClose={onClose} title={category ? t('category.editTitle') : t('category.newTitle')}>
        <div className="form-stack">
          <div className="segmented small" role="tablist" aria-label={t('category.typeAria')}>
            <button type="button" className={type === 'expense' ? 'active' : ''} disabled={Boolean(category && inUse)} onClick={() => setType('expense')}>
              {t('type.expense')}
            </button>
            <button type="button" className={type === 'income' ? 'active' : ''} disabled={Boolean(category && inUse)} onClick={() => setType('income')}>
              {t('type.income')}
            </button>
          </div>
          {category && inUse && <p className="hint-line"><Icon name="info" size={14} /> {t('category.typeLocked')}</p>}

          <label className="labeled-input">
            <span>{t('common.name')}</span>
            <input className="text-input" value={name} onChange={(event) => setName(event.target.value)} placeholder={t('category.namePlaceholder')} maxLength={32} />
          </label>

          <div className="labeled-input">
            <span>{t('common.icon')}</span>
            <EmojiPicker icons={CATEGORY_ICONS} value={icon} onChange={setIcon} />
          </div>

          <div className="labeled-input">
            <span>{t('common.color')}</span>
            <ColorPicker value={color} onChange={setColor} />
          </div>

          {error && (
            <p className="form-error" role="alert">
              <Icon name="warning" size={16} /> {error}
            </p>
          )}

          <div className="form-actions">
            {category && (
              <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" size={18} /> {t('common.delete')}
              </button>
            )}
            <button type="button" className="btn btn-primary btn-grow" onClick={handleSave}>
              <Icon name="check" size={18} /> {t('category.save')}
            </button>
          </div>
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmDelete}
        title={t('category.deleteTitle')}
        message={t('category.deleteMessage', { name: category?.name ?? '' })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}

export function TagSheet({
  open,
  onClose,
  tag,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  tag?: Tag | null;
  notify: (message: string) => void;
}) {
  const { state, saveTag, deleteTag } = useStore();
  const t = useT();
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[0]);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDelete(false);
    if (tag) {
      setName(tag.name);
      setColor(tag.color);
    } else {
      setName('');
      setColor(COLORS[Math.floor(Math.random() * COLORS.length)]);
    }
  }, [open, tag]);

  const handleSave = () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError(t('tag.errorName'));
      return;
    }
    const duplicate = state.tags.some((item) => item.id !== tag?.id && item.name.toLowerCase() === cleanName.toLowerCase());
    if (duplicate) {
      setError(t('tag.duplicate'));
      return;
    }
    saveTag({ id: tag?.id ?? uid('tag'), name: cleanName, color });
    notify(tag ? t('tag.updated') : t('tag.created'));
    onClose();
  };

  const handleDelete = () => {
    if (!tag) return;
    deleteTag(tag.id);
    setConfirmDelete(false);
    notify(t('tag.deleted'));
    onClose();
  };

  return (
    <>
      <Sheet open={open} onClose={onClose} title={tag ? t('tag.editTitle') : t('tag.newTitle')}>
        <div className="form-stack">
          <label className="labeled-input">
            <span>{t('common.name')}</span>
            <input className="text-input" value={name} onChange={(event) => setName(event.target.value)} placeholder={t('tag.namePlaceholder')} maxLength={24} />
          </label>
          <div className="labeled-input">
            <span>{t('common.color')}</span>
            <ColorPicker value={color} onChange={setColor} />
          </div>
          {error && (
            <p className="form-error" role="alert">
              <Icon name="warning" size={16} /> {error}
            </p>
          )}
          <div className="form-actions">
            {tag && (
              <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" size={18} /> {t('common.delete')}
              </button>
            )}
            <button type="button" className="btn btn-primary btn-grow" onClick={handleSave}>
              <Icon name="check" size={18} /> {t('tag.save')}
            </button>
          </div>
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmDelete}
        title={t('tag.deleteTitle')}
        message={t('tag.deleteMessage', { name: tag?.name ?? '' })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
