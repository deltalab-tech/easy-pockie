import type { AssetKind, InvestmentAsset } from '../types';
import { parseAmountInput } from './math';

/** Asset fields as typed in the form. */
export interface AssetDraft {
  kind: AssetKind;
  name: string;
  accountId: string;
  currency: string;
  symbol: string;
  autoPrice: boolean;
  exchange: string;
  identifier: string;
  manager: string;
  benchmark: string;
  expenseRatio: string;
  issuer: string;
  index: string;
  interestRate: string;
  maturity: string;
  underlying: string;
  strike: string;
  right: 'call' | 'put';
  position: 'long' | 'short';
  contractSize: string;
  strategy: string;
  notes: string;
}

export type AssetField = Exclude<keyof AssetDraft, 'kind' | 'name' | 'accountId' | 'currency' | 'autoPrice' | 'notes'>;

/** Fields that make sense for each kind; the others are neither shown nor saved. */
export const KIND_FIELDS: Record<AssetKind, AssetField[]> = {
  stock: ['symbol', 'exchange', 'identifier'],
  etf: ['symbol', 'exchange', 'manager', 'benchmark', 'expenseRatio', 'identifier'],
  fund: ['symbol', 'manager', 'benchmark', 'expenseRatio', 'identifier'],
  reit: ['symbol', 'exchange', 'manager', 'identifier'],
  bond: ['issuer', 'index', 'interestRate', 'maturity', 'identifier'],
  deposit: ['issuer', 'index', 'interestRate', 'maturity'],
  option: ['underlying', 'right', 'position', 'strike', 'maturity', 'contractSize', 'strategy', 'exchange', 'symbol'],
  certificate: ['issuer', 'underlying', 'maturity', 'symbol', 'exchange', 'identifier'],
  commodity: ['symbol', 'exchange'],
  pension: ['manager', 'benchmark', 'expenseRatio', 'identifier'],
  crypto: ['symbol', 'exchange'],
  other: ['symbol', 'issuer', 'maturity', 'identifier'],
};

/** Plain decimal text, never in scientific notation, as the amount fields expect. */
export function numberText(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return value.toFixed(8).replace(/\.?0+$/, '');
}

/** Null when empty or not a number. */
export function parseField(text: string): number | null {
  const value = parseAmountInput(text);
  return Number.isFinite(value) ? value : null;
}

export function assetToDraft(asset: InvestmentAsset): AssetDraft {
  return {
    kind: asset.kind,
    name: asset.name,
    accountId: asset.accountId,
    currency: asset.currency,
    symbol: asset.symbol ?? '',
    autoPrice: asset.autoPrice || !asset.symbol,
    exchange: asset.exchange ?? '',
    identifier: asset.identifier ?? '',
    manager: asset.manager ?? '',
    benchmark: asset.benchmark ?? '',
    expenseRatio: numberText(asset.expenseRatio),
    issuer: asset.issuer ?? '',
    index: asset.index ?? '',
    interestRate: numberText(asset.interestRate),
    maturity: asset.maturity ?? '',
    underlying: asset.underlying ?? '',
    strike: numberText(asset.strike),
    right: asset.right ?? 'call',
    position: asset.position ?? 'long',
    contractSize: numberText(asset.contractSize) || '1',
    strategy: asset.strategy ?? '',
    notes: asset.notes ?? '',
  };
}

export function emptyDraft(accountId: string, currency: string): AssetDraft {
  return {
    ...assetToDraft({ id: '', kind: 'stock', name: '', accountId, currency, autoPrice: true, prices: [], createdAt: 0, updatedAt: 0 }),
    contractSize: '100',
  };
}

/** Name used when an option is saved without one, such as "PETR4 PUT 38 2026-12-18". */
export function suggestedName(draft: AssetDraft): string {
  if (draft.kind !== 'option' || !draft.underlying.trim()) return '';
  return [draft.underlying.trim(), draft.right.toUpperCase(), draft.strike, draft.maturity].filter(Boolean).join(' ');
}

export function draftToAsset(draft: AssetDraft, id: string, now: number, base?: InvestmentAsset): InvestmentAsset {
  const has = (field: AssetField) => KIND_FIELDS[draft.kind].includes(field);
  const next: InvestmentAsset = {
    id,
    kind: draft.kind,
    name: draft.name.trim() || suggestedName(draft),
    currency: draft.currency,
    accountId: draft.accountId,
    autoPrice: false,
    prices: base?.prices ?? [],
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
  };
  for (const field of ['symbol', 'exchange', 'identifier', 'manager', 'benchmark', 'issuer', 'index', 'maturity', 'underlying', 'strategy'] as const) {
    const value = draft[field].trim();
    if (has(field) && value) next[field] = value;
  }
  for (const field of ['expenseRatio', 'interestRate', 'strike', 'contractSize'] as const) {
    const value = parseField(draft[field]);
    if (has(field) && value !== null && value > 0) next[field] = value;
  }
  if (next.symbol) {
    next.symbol = next.symbol.toUpperCase();
    next.autoPrice = draft.autoPrice;
  }
  if (draft.kind === 'option') {
    next.right = draft.right;
    next.position = draft.position;
  }
  if (draft.notes.trim()) next.notes = draft.notes.trim();
  if (base?.rolledFromId) next.rolledFromId = base.rolledFromId;
  if (base?.closing) next.closing = base.closing;
  // Prices of another symbol or currency no longer apply.
  if (base && base.symbol === next.symbol && base.currency === next.currency && next.autoPrice) {
    if (base.priceCheckedAt) next.priceCheckedAt = base.priceCheckedAt;
  } else if (base && (base.symbol !== next.symbol || base.currency !== next.currency)) {
    next.prices = base.prices.filter((point) => point.manual);
  }
  return next;
}
