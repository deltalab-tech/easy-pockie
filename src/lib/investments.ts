import type { AppState, AssetKind, Entry, InvestmentAsset, InvestmentClosing, InvestmentOperation, OperationKind } from '../types';
import { currencyInfo, roundAmount } from './currencies';
import { addDays, addMonthsToKey, daysInMonth, todayISO } from './date';
import { translate, type MessageKey } from './i18n';

export const ASSET_KINDS: AssetKind[] = ['stock', 'etf', 'fund', 'reit', 'bond', 'deposit', 'option', 'certificate', 'commodity', 'pension', 'crypto', 'other'];
export const OPERATION_KINDS: OperationKind[] = ['opening', 'buy', 'proceeds', 'redeem'];

/** Kinds usually followed by amount; their quantity may be left out. */
const AMOUNT_KINDS: AssetKind[] = ['fund', 'bond', 'deposit', 'pension', 'other'];
export const canUseAmountOnly = (kind: AssetKind) => AMOUNT_KINDS.includes(kind);

export const KIND_ICONS: Record<AssetKind, string> = {
  stock: '📈',
  etf: '🧺',
  fund: '🏛️',
  reit: '🏢',
  bond: '📜',
  deposit: '🏦',
  option: '⚖️',
  certificate: '🎫',
  commodity: '🥇',
  pension: '🌅',
  crypto: '🪙',
  other: '💼',
};

const QUANTITY_TOLERANCE = 1e-7;
const round8 = (value: number) => Math.round((value + Number.EPSILON) * 1e8) / 1e8;

export function contractSizeOf(asset: Pick<InvestmentAsset, 'kind' | 'contractSize'>): number {
  return asset.kind === 'option' && asset.contractSize ? asset.contractSize : 1;
}

/** -1 for sold (short) options, whose value is an obligation. */
export function positionSign(asset: Pick<InvestmentAsset, 'kind' | 'position'>): 1 | -1 {
  return asset.kind === 'option' && asset.position === 'short' ? -1 : 1;
}

/** 1 when the trade brings money in, -1 when it takes money out. */
function tradeDirection(asset: InvestmentAsset, kind: OperationKind): 1 | -1 {
  if (kind === 'proceeds') return 1;
  const sign = positionSign(asset);
  return kind === 'redeem' ? sign : sign === 1 ? -1 : 1;
}

/** Change in the account balance, in the asset currency, already with fees. */
export function cashEffect(asset: InvestmentAsset, kind: OperationKind, total: number, fees: number): number {
  if (kind === 'opening') return 0;
  return roundAmount(tradeDirection(asset, kind) * total - fees, asset.currency);
}

// ---------------------------------------------------------------- quantity, unit value and total

export type AmountField = 'quantity' | 'unit' | 'total';
export type AmountValues = Record<AmountField, number | null>;

/** Value of one field from the other two, or null when they are not enough. */
export function deriveAmount(field: AmountField, values: AmountValues, size: number, currency: string): number | null {
  const { quantity, unit, total } = values;
  if (field === 'total') return quantity === null || unit === null ? null : roundAmount(quantity * unit * size, currency);
  if (total === null) return null;
  if (field === 'unit') return quantity ? round8(total / (quantity * size)) : null;
  return unit ? round8(total / (unit * size)) : null;
}

/** Whether the three values agree, apart from rounding. */
export function amountsAgree(values: AmountValues, size: number, currency: string): boolean {
  const { quantity, unit, total } = values;
  if (quantity === null || unit === null || total === null) return true;
  const step = 10 ** -Math.min(8, currencyInfo(currency).decimals);
  return Math.abs(quantity * unit * size - total) <= Math.max(step, Math.abs(total) * 1e-6);
}

// ---------------------------------------------------------------- positions and results

export function sortOperations(operations: InvestmentOperation[]): InvestmentOperation[] {
  return [...operations].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
}

export function assetOperations(operations: InvestmentOperation[], assetId: string): InvestmentOperation[] {
  return sortOperations(operations.filter((operation) => operation.assetId === assetId));
}

/** Quantity held at the end of `date`. `operations` must belong to a single asset. */
export function quantityAt(operations: InvestmentOperation[], date = '9999-12-31'): number {
  let quantity = 0;
  for (const operation of operations) {
    if (operation.date > date) continue;
    if (operation.kind === 'redeem') quantity -= operation.quantity;
    else if (operation.kind !== 'proceeds') quantity += operation.quantity;
  }
  return Math.abs(quantity) < QUANTITY_TOLERANCE ? 0 : quantity;
}

/** False when some redemption takes out more than was held on its date. */
export function operationsFit(operations: InvestmentOperation[]): boolean {
  const dates = new Set(operations.map((operation) => operation.date));
  return [...dates].every((date) => quantityAt(operations, date) >= 0);
}

export interface PriceInfo {
  price: number;
  date: string;
}

/** Last known unit value up to `date`, from valuations and from the trades themselves. */
export function priceAt(asset: InvestmentAsset, operations: InvestmentOperation[], date: string): PriceInfo | null {
  let best: (PriceInfo & { priority: number }) | null = null;
  const consider = (price: number, on: string, priority: number) => {
    if (on > date) return;
    if (!best || on > best.date || (on === best.date && priority >= best.priority)) best = { price, date: on, priority };
  };
  for (const operation of operations) if (operation.kind !== 'proceeds' && operation.unitPrice > 0) consider(operation.unitPrice, operation.date, 0);
  for (const point of asset.prices) consider(point.price, point.date, point.manual ? 2 : 1);
  return best;
}

/** Signed market value at the end of `date`, in the asset currency. */
export function valueAt(asset: InvestmentAsset, operations: InvestmentOperation[], date: string): number {
  const quantity = quantityAt(operations, date);
  if (quantity === 0) return 0;
  return positionSign(asset) * quantity * (priceAt(asset, operations, date)?.price ?? 0) * contractSizeOf(asset);
}

export interface AssetSummary {
  quantity: number;
  averagePrice: number;
  price: PriceInfo | null;
  value: number;
  invested: number;
  redeemed: number;
  proceeds: number;
  fees: number;
  grossProfit: number;
  grossReturn: number | null;
  netProfit: number;
  netReturn: number | null;
}

/** Accumulated result of one asset up to `date`, in its own currency. `operations` must belong to it. */
export function summarizeAsset(asset: InvestmentAsset, operations: InvestmentOperation[], date = todayISO()): AssetSummary {
  let quantity = 0;
  let cost = 0;
  let cash = 0;
  let entryFees = 0;
  const totals = { invested: 0, redeemed: 0, proceeds: 0, fees: 0 };
  for (const operation of sortOperations(operations)) {
    if (operation.date > date) continue;
    totals.fees += operation.fees;
    cash += tradeDirection(asset, operation.kind) * operation.total;
    if (operation.kind === 'proceeds') totals.proceeds += operation.total;
    else if (operation.kind === 'redeem') {
      totals.redeemed += operation.total;
      cost -= quantity > 0 ? cost * Math.min(1, operation.quantity / quantity) : 0;
      quantity -= operation.quantity;
    } else {
      totals.invested += operation.total;
      entryFees += operation.fees;
      cost += operation.total;
      quantity += operation.quantity;
    }
  }
  if (Math.abs(quantity) < QUANTITY_TOLERANCE) quantity = 0;
  const round = (value: number) => roundAmount(value, asset.currency);
  const value = round(valueAt(asset, operations, date));
  const grossProfit = round(cash + value);
  const netProfit = round(cash + value - totals.fees);
  const netBase = totals.invested + entryFees;
  return {
    quantity,
    averagePrice: quantity > 0 ? round8(cost / (quantity * contractSizeOf(asset))) : 0,
    price: priceAt(asset, operations, date),
    value,
    invested: round(totals.invested),
    redeemed: round(totals.redeemed),
    proceeds: round(totals.proceeds),
    fees: round(totals.fees),
    grossProfit,
    grossReturn: totals.invested > 0 ? grossProfit / totals.invested : null,
    netProfit,
    netReturn: netBase > 0 ? netProfit / netBase : null,
  };
}

/** Still held on or after its maturity: only the user knows how it was settled. */
export function isMatured(asset: InvestmentAsset, quantity: number, today = todayISO()): boolean {
  return quantity > 0 && asset.maturity !== undefined && asset.maturity <= today;
}

// ---------------------------------------------------------------- exercise of options

/** What the exercise does with the underlying asset: a bought call or a sold put receives it. */
export function exerciseKind(option: InvestmentAsset): 'buy' | 'redeem' {
  return (option.right === 'put') === (option.position === 'short') ? 'buy' : 'redeem';
}

/** Registered asset the option refers to, by symbol (with or without the exchange suffix) or name. */
export function underlyingOf(option: InvestmentAsset, assets: InvestmentAsset[]): InvestmentAsset | undefined {
  const wanted = option.underlying?.trim().toUpperCase();
  if (!wanted) return undefined;
  const matches = assets.filter((asset) => {
    if (asset.kind === 'option' || asset.currency !== option.currency) return false;
    const symbol = asset.symbol?.toUpperCase();
    return symbol === wanted || symbol?.split('.')[0] === wanted || asset.name.trim().toUpperCase() === wanted;
  });
  const score = (asset: InvestmentAsset) => (asset.closing ? 0 : 2) + (asset.accountId === option.accountId ? 1 : 0);
  return matches.sort((a, b) => score(b) - score(a))[0];
}

export interface ExerciseOutlook {
  outcome: 'exercise' | 'worthless';
  price: number;
  date: string;
}

/** Likely end of a matured option, from the last price of its underlying asset or from `close`, when given. Only a suggestion. */
export function exerciseOutlook(option: InvestmentAsset, assets: InvestmentAsset[], operations: InvestmentOperation[], close?: PriceInfo | null): ExerciseOutlook | null {
  const underlying = underlyingOf(option, assets);
  if (!underlying || !option.strike || !option.maturity) return null;
  const known = close ?? priceAt(underlying, assetOperations(operations, underlying.id), option.maturity);
  // An old price says nothing about the maturity date.
  if (!known || known.date < addDays(option.maturity, -5)) return null;
  const inTheMoney = option.right === 'put' ? known.price < option.strike : known.price > option.strike;
  return { outcome: inTheMoney ? 'exercise' : 'worthless', price: known.price, date: known.date };
}

/** Where the premium counts: in the result of the option, or in the price of the underlying asset. */
export type PremiumMode = 'result' | 'cost';

/** The choice made in the last exercise. */
export function lastPremiumMode(operations: InvestmentOperation[], assets: InvestmentAsset[]): PremiumMode {
  const options = new Set(assets.filter((asset) => asset.kind === 'option').map((asset) => asset.id));
  const last = sortOperations(operations.filter((operation) => operation.exerciseId && options.has(operation.assetId))).pop();
  return last && last.total > 0 ? 'cost' : 'result';
}

/**
 * Closes the option and trades its underlying asset, as a linked pair. The option closes at zero, or at
 * its average premium when that moves to the price of the underlying asset; the cash is the same.
 */
export function exerciseOperations(input: {
  ids: [string, string, string];
  option: InvestmentAsset;
  underlying: InvestmentAsset;
  contracts: number;
  strike: number;
  /** Average premium per unit to move to the underlying asset; 0 keeps it in the option. */
  premium?: number;
  accountId: string;
  cashCurrency: string;
  date: string;
  fees: number;
  rates: Record<string, number>;
  now: number;
}): [InvestmentOperation, InvestmentOperation] {
  const { option, underlying, contracts, strike, now } = input;
  const shared = { accountId: input.accountId, cashCurrency: input.cashCurrency, date: input.date, rates: input.rates, extra: { exerciseId: input.ids[2] } };
  const quantity = round8(contracts * contractSizeOf(option));
  const unitPrice = input.premium ?? 0;
  const premium = roundAmount(quantity * unitPrice, option.currency);
  // A premium paid makes the purchase dearer or the sale worth less; one received does the opposite.
  const total = roundAmount(quantity * strike + (option.right === 'put' ? -premium : premium), option.currency);
  return [
    buildOperation({ ...shared, id: input.ids[0], asset: option, kind: 'redeem', trade: { quantity: contracts, unitPrice, total: premium }, fees: 0, now }),
    buildOperation({
      ...shared,
      id: input.ids[1],
      asset: underlying,
      kind: exerciseKind(option),
      trade: { quantity, unitPrice: premium ? round8(total / quantity) : strike, total },
      fees: input.fees,
      now: now + 1,
    }),
  ];
}

/** Result stored with the asset once nothing is held anymore. */
export function closingOf(asset: InvestmentAsset, operations: InvestmentOperation[]): InvestmentClosing | undefined {
  const redemptions = operations.filter((operation) => operation.kind === 'redeem');
  if (redemptions.length === 0 || quantityAt(operations) !== 0) return undefined;
  const { invested, redeemed, proceeds, fees, grossProfit, grossReturn, netProfit, netReturn } = summarizeAsset(asset, operations, '9999-12-31');
  const date = redemptions.reduce((latest, operation) => (operation.date > latest ? operation.date : latest), '');
  return { date, invested, redeemed, proceeds, fees, grossProfit, grossReturn, netProfit, netReturn };
}

/** Assets with their closing result brought up to date with the operations. */
export function withClosings(assets: InvestmentAsset[], operations: InvestmentOperation[]): InvestmentAsset[] {
  return assets.map((asset) => {
    const closing = closingOf(asset, assetOperations(operations, asset.id));
    if (JSON.stringify(closing) === JSON.stringify(asset.closing)) return asset;
    const next = { ...asset };
    if (closing) next.closing = closing;
    else delete next.closing;
    return next;
  });
}

// ---------------------------------------------------------------- portfolio, in the main currency

interface Holding {
  asset: InvestmentAsset;
  operations: InvestmentOperation[];
}

function holdingsOf(state: AppState): Holding[] {
  return state.assets.map((asset) => ({ asset, operations: assetOperations(state.operations, asset.id) }));
}

/** Current rate for today; for the past, the last rate saved with an operation or a valuation. */
function rateAt({ asset, operations }: Holding, date: string, state: AppState, today: string): number {
  const { mainCurrency, rates } = state.settings;
  if (asset.currency === mainCurrency) return 1;
  const current = rates[asset.currency] ?? 1;
  if (date >= today) return current;
  let best: { date: string; rate: number } | null = null;
  for (const item of [...operations, ...asset.prices]) {
    if (item.rate && item.date <= date && (!best || item.date >= best.date)) best = { date: item.date, rate: item.rate };
  }
  return best?.rate ?? current;
}

export function monthEnd(monthKey: string, today = todayISO()): string {
  if (monthKey === today.slice(0, 7)) return today;
  const [year, month] = monthKey.split('-').map(Number);
  return `${monthKey}-${String(daysInMonth(year, month - 1)).padStart(2, '0')}`;
}

export function portfolioValue(state: AppState, date = todayISO(), today = todayISO()): number {
  const total = holdingsOf(state).reduce((sum, holding) => sum + valueAt(holding.asset, holding.operations, date) * rateAt(holding, date, state, today), 0);
  return roundAmount(total, state.settings.mainCurrency);
}

export interface PortfolioRow {
  asset: InvestmentAsset;
  summary: AssetSummary;
  valueMain: number;
  /** Part of the portfolio, or null for closed and short positions. */
  weight: number | null;
  /** The last known value is older than the month shown. */
  stale: boolean;
}

export function portfolioRows(state: AppState, monthKey: string, today = todayISO()): PortfolioRow[] {
  const date = monthEnd(monthKey, today);
  const rows = holdingsOf(state)
    .filter(({ operations }) => operations.length === 0 || operations[0].date <= date)
    .map((holding) => {
      const summary = summarizeAsset(holding.asset, holding.operations, date);
      return {
        asset: holding.asset,
        summary,
        valueMain: roundAmount(summary.value * rateAt(holding, date, state, today), state.settings.mainCurrency),
        stale: summary.quantity > 0 && (!summary.price || summary.price.date.slice(0, 7) < monthKey),
      };
    });
  const total = rows.reduce((sum, row) => sum + Math.max(0, row.valueMain), 0);
  return rows
    .map((row) => ({ ...row, weight: total > 0 && row.valueMain > 0 ? row.valueMain / total : null }))
    .sort((a, b) => b.valueMain - a.valueMain || a.asset.name.localeCompare(b.asset.name));
}

export interface WeightItem {
  key: string;
  value: number;
  weight: number;
}

export function weightsBy(rows: PortfolioRow[], keyOf: (row: PortfolioRow) => string): WeightItem[] {
  const totals = new Map<string, number>();
  for (const row of rows) if (row.weight !== null) totals.set(keyOf(row), (totals.get(keyOf(row)) ?? 0) + row.valueMain);
  const total = [...totals.values()].reduce((sum, value) => sum + value, 0);
  return [...totals].map(([key, value]) => ({ key, value, weight: value / total })).sort((a, b) => b.value - a.value);
}

export interface PortfolioMonth {
  month: string;
  /** Money put into assets, including opening positions. */
  invested: number;
  redeemed: number;
  proceeds: number;
  fees: number;
  value: number;
  /** Net gain of the month: market change plus proceeds, minus fees. */
  profit: number;
  /** Time-weighted net return of the month, unaffected by contributions and redemptions. */
  monthReturn: number | null;
  /** Compounded return since the first month listed. */
  accumulated: number;
}

/**
 * Months from the first operation to `lastMonth`. The return of each period between operations is
 * chained, so putting money in or taking it out never looks like a gain or a loss.
 */
export function portfolioMonths(state: AppState, lastMonth: string, today = todayISO()): PortfolioMonth[] {
  const holdings = holdingsOf(state);
  const first = sortOperations(state.operations)[0]?.date.slice(0, 7);
  if (!first || first > lastMonth) return [];
  const round = (value: number) => roundAmount(value, state.settings.mainCurrency);
  const total = (date: string) => holdings.reduce((sum, holding) => sum + valueAt(holding.asset, holding.operations, date) * rateAt(holding, date, state, today), 0);
  const assets = new Map(state.assets.map((asset) => [asset.id, asset]));
  const byDate = new Map<string, InvestmentOperation[]>();
  for (const operation of state.operations) byDate.set(operation.date, [...(byDate.get(operation.date) ?? []), operation]);

  const months: PortfolioMonth[] = [];
  let value = 0;
  let accumulated = 1;
  for (let month = first; month <= lastMonth && months.length < 1200; month = addMonthsToKey(month, 1)) {
    const end = monthEnd(month, today);
    const opening = value;
    const sums = { invested: 0, redeemed: 0, proceeds: 0, fees: 0 };
    let factor = 1;
    let measured = false;
    const dates = new Set([...byDate.keys()].filter((date) => date.startsWith(month) && date <= end));
    dates.add(end);
    for (const date of [...dates].sort()) {
      const day = { invested: 0, redeemed: 0, proceeds: 0, fees: 0 };
      for (const operation of byDate.get(date) ?? []) {
        const asset = assets.get(operation.assetId);
        if (!asset) continue;
        const amount = operation.total * operation.rate;
        if (operation.kind === 'proceeds') day.proceeds += amount;
        else if (tradeDirection(asset, operation.kind) === -1) day.invested += amount;
        else day.redeemed += amount;
        day.fees += operation.fees * operation.rate;
      }
      const base = value + day.invested;
      const after = total(date);
      if (base > 0) {
        factor *= Math.max(0, (after + day.redeemed + day.proceeds - day.fees) / base);
        measured = true;
      }
      value = after;
      for (const key of ['invested', 'redeemed', 'proceeds', 'fees'] as const) sums[key] += day[key];
    }
    accumulated *= factor;
    months.push({
      month,
      invested: round(sums.invested),
      redeemed: round(sums.redeemed),
      proceeds: round(sums.proceeds),
      fees: round(sums.fees),
      value: round(value),
      profit: round(value - opening - sums.invested + sums.redeemed + sums.proceeds - sums.fees),
      monthReturn: measured ? factor - 1 : null,
      accumulated: accumulated - 1,
    });
  }
  return months;
}

// ---------------------------------------------------------------- effect on the accounts

const PROCEEDS_CATEGORY = 'i-investments';

export function operationLabelKey(kind: OperationKind): MessageKey {
  return `invest.op.${kind}`;
}

/** Account movements of the investment operations, in the shape of entries. */
export function investmentEntries(state: AppState): Entry[] {
  const assets = new Map(state.assets.map((asset) => [asset.id, asset]));
  const hasCategory = state.categories.some((category) => category.id === PROCEEDS_CATEGORY && category.type === 'income');
  const entries: Entry[] = [];
  for (const operation of state.operations) {
    const asset = assets.get(operation.assetId);
    if (!asset || operation.cashAmount === 0) continue;
    const amount = Math.abs(operation.cashAmount);
    const incoming = operation.cashAmount > 0;
    const entry: Entry = {
      id: `investment-${operation.id}`,
      type: 'transfer',
      amount,
      currency: operation.cashCurrency,
      accountId: incoming ? '' : operation.accountId,
      date: operation.date,
      description: `${asset.name} · ${translate(state.settings.language, operationLabelKey(operation.kind))}`,
      tags: [],
      rate: operation.cashRate,
      investment: { assetId: asset.id, operationId: operation.id },
      createdAt: operation.createdAt,
      updatedAt: operation.updatedAt,
    };
    if (operation.kind === 'proceeds' && incoming) {
      entry.type = 'income';
      entry.accountId = operation.accountId;
      if (hasCategory) entry.categoryId = PROCEEDS_CATEGORY;
    } else if (incoming) {
      entry.toAccountId = operation.accountId;
      entry.toAmount = amount;
    }
    entries.push(entry);
  }
  return entries;
}

const ledgers = new WeakMap<AppState, AppState>();

/** The state with investment movements among its entries, for balances and reports. Never save it. */
export function ledgerState(state: AppState): AppState {
  if (state.operations.length === 0) return state;
  let ledger = ledgers.get(state);
  if (!ledger) {
    ledger = { ...state, entries: [...state.entries, ...investmentEntries(state)] };
    ledgers.set(state, ledger);
  }
  return ledger;
}

/** Main-currency change that an investment trade makes in the balance of all accounts; 0 for other entries. */
export function investmentTransfer(entry: Entry): number {
  if (!entry.investment || entry.type !== 'transfer') return 0;
  const value = entry.amount * (entry.rate > 0 ? entry.rate : 1);
  return entry.accountId ? -value : value;
}


export interface TradeValues {
  quantity: number;
  unitPrice: number;
  total: number;
}

/**
 * Reads the three amount fields of a contribution or redemption. Kinds followed by amount may give only
 * the total: it buys or takes out units at `lastPrice`, so the value of the units held does not change.
 */
export function resolveTrade(kind: AssetKind, values: AmountValues, size: number, currency: string, lastPrice: number | null): TradeValues | null {
  const { quantity, unit, total } = values;
  if (quantity === null && unit === null) {
    if (!canUseAmountOnly(kind) || !total) return null;
    const unitPrice = lastPrice || 1;
    return { quantity: total / unitPrice, unitPrice, total };
  }
  if (!quantity || unit === null || total === null) return null;
  return { quantity, unitPrice: unit, total };
}

export function buildOperation(input: {
  id: string;
  asset: InvestmentAsset;
  kind: OperationKind;
  accountId: string;
  cashCurrency: string;
  date: string;
  trade: TradeValues;
  fees: number;
  rates: Record<string, number>;
  /** Amount in the account currency typed by the user, without sign. */
  cash?: number | null;
  extra?: Pick<InvestmentOperation, 'proceedsKind' | 'rollId' | 'exerciseId' | 'notes'>;
  base?: InvestmentOperation;
  now: number;
}): InvestmentOperation {
  const { asset, kind, trade, fees, rates, cashCurrency } = input;
  const rate = rates[asset.currency] || 1;
  const cashRate = rates[cashCurrency] || 1;
  const effect = cashEffect(asset, kind, trade.total, fees);
  const converted = cashCurrency === asset.currency ? effect : roundAmount((effect * rate) / cashRate, cashCurrency);
  const next: InvestmentOperation = {
    id: input.id,
    assetId: asset.id,
    kind,
    accountId: input.accountId,
    date: input.date,
    quantity: trade.quantity,
    unitPrice: trade.unitPrice,
    total: trade.total,
    fees,
    rate,
    cashAmount: input.cash && converted !== 0 ? Math.sign(converted) * input.cash : converted,
    cashCurrency,
    cashRate,
    createdAt: input.base?.createdAt ?? input.now,
    updatedAt: input.now,
  };
  const { proceedsKind, rollId, exerciseId, notes } = input.extra ?? {};
  if (kind === 'proceeds') next.proceedsKind = proceedsKind ?? 'other';
  if (rollId) next.rollId = rollId;
  if (exerciseId) next.exerciseId = exerciseId;
  if (notes) next.notes = notes;
  return next;
}
