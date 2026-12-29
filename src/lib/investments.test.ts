import { describe, expect, it } from 'vitest';
import type { AppState, InvestmentAsset, InvestmentOperation, OperationKind } from '../types';
import { createInitialState, defaultAccounts } from '../data/defaults';
import { accountBalance, totalBalanceMain } from './stats';
import { buildAccountAnalysis } from './accountAnalysis';
import { draftToAsset, emptyDraft } from './assetDraft';
import { fetchAssetPrices, currencyQuotes, mergeAssetPrices, parseMonthlyQuotes } from './assetPrices';
import { monthTotals } from './budgets';
import { buildCashflow } from './cashflow';
import { sanitizeState, stateLastModifiedAt } from './state';
import { EMPTY_AMOUNTS, focusAmount, typeAmount } from '../components/AmountFields';
import {
  assetOperations,
  buildOperation,
  deriveAmount,
  investmentEntries,
  ledgerState,
  operationsFit,
  portfolioMonths,
  portfolioRows,
  portfolioValue,
  resolveTrade,
  summarizeAsset,
  weightsBy,
  withClosings,
} from './investments';

const TODAY = '2026-06-15';

function makeAsset(patch: Partial<InvestmentAsset> = {}): InvestmentAsset {
  return { id: 'a', kind: 'stock', name: 'Asset', currency: 'BRL', accountId: 'acc-bank', autoPrice: false, prices: [], createdAt: 1, updatedAt: 1, ...patch };
}

let sequence = 0;
function op(asset: InvestmentAsset, kind: OperationKind, date: string, quantity: number, unitPrice: number, fees = 0, rates: Record<string, number> = { BRL: 1 }, cashCurrency = 'BRL'): InvestmentOperation {
  sequence++;
  const size = asset.kind === 'option' ? asset.contractSize ?? 1 : 1;
  const trade = kind === 'proceeds' ? { quantity: 0, unitPrice: 0, total: quantity * unitPrice } : { quantity, unitPrice, total: quantity * unitPrice * size };
  return buildOperation({ id: `op-${sequence}`, asset, kind, accountId: 'acc-bank', cashCurrency, date, trade, fees, rates, now: sequence });
}

function makeState(assets: InvestmentAsset[], operations: InvestmentOperation[], rates: Record<string, number> = {}): AppState {
  const state = createInitialState('BRL', 'en');
  state.accounts = defaultAccounts('BRL', 'en').map((account) => ({ ...account, initialBalance: 1000 }));
  state.settings.rates = { ...state.settings.rates, ...rates };
  return { ...state, assets: withClosings(assets, operations), operations };
}

describe('quantity, unit value and total', () => {
  const type = (value: typeof EMPTY_AMOUNTS, field: 'quantity' | 'unit' | 'total', text: string) => typeAmount(value, field, text, 1, 'BRL');

  it('fills in the third field from the first two', () => {
    expect(type(type(EMPTY_AMOUNTS, 'quantity', '10'), 'unit', '5.5').total).toBe('55');
    expect(type(type(EMPTY_AMOUNTS, 'quantity', '10'), 'total', '55').unit).toBe('5.5');
    expect(type(type(EMPTY_AMOUNTS, 'unit', '5.5'), 'total', '55').quantity).toBe('10');
  });

  it('recalculates a field when it is entered, even when already filled in', () => {
    let value = type(type(EMPTY_AMOUNTS, 'quantity', '10'), 'unit', '5');
    value = type(value, 'total', '100');
    expect(value).toMatchObject({ quantity: '10', unit: '5', total: '100' });
    expect(focusAmount(value, 'unit', 1, 'BRL')).toMatchObject({ quantity: '10', unit: '10', total: '100' });
    expect(focusAmount(value, 'quantity', 1, 'BRL')).toMatchObject({ quantity: '20', unit: '5', total: '100' });
    expect(focusAmount(value, 'total', 1, 'BRL')).toMatchObject({ quantity: '10', unit: '5', total: '50' });
  });

  it('considers the contract size and never divides by zero', () => {
    expect(deriveAmount('total', { quantity: 2, unit: 1.5, total: null }, 100, 'BRL')).toBe(300);
    expect(deriveAmount('unit', { quantity: 0, unit: null, total: 10 }, 1, 'BRL')).toBeNull();
    expect(deriveAmount('quantity', { quantity: null, unit: 0, total: 10 }, 1, 'BRL')).toBeNull();
  });

  it('accepts only the total for kinds followed by amount, at the last known value', () => {
    const values = { quantity: null, unit: null, total: 550 };
    expect(resolveTrade('deposit', values, 1, 'BRL', null)).toEqual({ quantity: 550, unitPrice: 1, total: 550 });
    expect(resolveTrade('deposit', values, 1, 'BRL', 1.1)?.quantity).toBeCloseTo(500);
    expect(resolveTrade('stock', values, 1, 'BRL', 1)).toBeNull();
  });
});

describe('asset results', () => {
  it('keeps the average cost and separates gross from net', () => {
    const asset = makeAsset({ prices: [{ date: '2026-06-10', price: 15, manual: true }] });
    const operations = [op(asset, 'buy', '2026-01-05', 10, 10, 2), op(asset, 'buy', '2026-02-05', 10, 14, 3), op(asset, 'redeem', '2026-03-05', 5, 16, 1), op(asset, 'proceeds', '2026-04-05', 1, 30, 4)];
    const summary = summarizeAsset(asset, operations, TODAY);
    expect(summary).toMatchObject({ quantity: 15, averagePrice: 12, value: 225, invested: 240, redeemed: 80, proceeds: 30, fees: 10, grossProfit: 95, netProfit: 85 });
    expect(summary.grossReturn).toBeCloseTo(95 / 240);
    expect(summary.netReturn).toBeCloseTo(85 / 245);
  });

  it('stores the closing result and removes it when the asset is open again', () => {
    const asset = makeAsset();
    const operations = [op(asset, 'buy', '2026-01-05', 10, 10, 5), op(asset, 'redeem', '2026-03-05', 10, 12, 5)];
    const [closed] = withClosings([asset], operations);
    expect(closed.closing).toMatchObject({ date: '2026-03-05', grossProfit: 20, grossReturn: 0.2, netProfit: 10 });
    expect(closed.closing?.netReturn).toBeCloseTo(10 / 105);
    expect(withClosings([closed], [...operations, op(asset, 'buy', '2026-04-01', 1, 10)])[0].closing).toBeUndefined();
  });

  it('records a sold option: premium comes in, buying back costs', () => {
    const asset = makeAsset({ kind: 'option', position: 'short', contractSize: 100, right: 'put', strike: 30 });
    const open = op(asset, 'buy', '2026-05-01', 2, 1.5, 4);
    expect(open.cashAmount).toBe(296);
    expect(summarizeAsset(asset, [open], TODAY)).toMatchObject({ value: -300, grossProfit: 0, netProfit: -4 });
    const back = op(asset, 'redeem', '2026-05-20', 2, 0.5, 4);
    expect(back.cashAmount).toBe(-104);
    expect(withClosings([asset], [open, back])[0].closing).toMatchObject({ grossProfit: 200, netProfit: 192 });
  });

  it('closes an option that expires worthless', () => {
    const asset = makeAsset({ kind: 'option', position: 'long', contractSize: 100 });
    const operations = [op(asset, 'buy', '2026-05-01', 1, 2), op(asset, 'redeem', '2026-05-15', 1, 0)];
    expect(withClosings([asset], operations)[0].closing).toMatchObject({ grossProfit: -200, grossReturn: -1 });
  });

  it('refuses redemptions above what was held on the date', () => {
    const asset = makeAsset();
    const buy = op(asset, 'buy', '2026-02-01', 10, 1);
    expect(operationsFit([buy, op(asset, 'redeem', '2026-03-01', 10, 1)])).toBe(true);
    expect(operationsFit([buy, op(asset, 'redeem', '2026-03-01', 11, 1)])).toBe(false);
    expect(operationsFit([buy, op(asset, 'redeem', '2026-01-01', 5, 1)])).toBe(false);
  });
});

describe('effect on the accounts', () => {
  const asset = makeAsset();
  const operations = [op(asset, 'opening', '2026-01-01', 10, 10), op(asset, 'buy', '2026-05-05', 10, 20, 1), op(asset, 'redeem', '2026-06-05', 5, 30, 2), op(asset, 'proceeds', '2026-06-06', 1, 50, 5)];
  const state = makeState([asset], operations);
  const { entries } = ledgerState(state);

  it('moves the balance on purchases, redemptions and proceeds, but not on opening positions', () => {
    const bank = state.accounts.find((account) => account.id === 'acc-bank')!;
    expect(investmentEntries(state)).toHaveLength(3);
    expect(accountBalance(bank, entries)).toBe(1000 - 201 + 148 + 45);
    expect(state.entries).toHaveLength(0);
  });

  it('counts only proceeds as income of the month', () => {
    expect(monthTotals(entries, '2026-05')).toEqual({ income: 0, expense: 0, net: 0 });
    expect(monthTotals(entries, '2026-06')).toEqual({ income: 45, expense: 0, net: 45 });
  });

  it('agrees across total balance, cash flow and accounts analysis', () => {
    const total = totalBalanceMain(state.accounts, entries, state.settings);
    const cashflow = buildCashflow(state, { today: TODAY });
    const month = cashflow.months.find((item) => item.month === '2026-06')!;
    expect(cashflow.summary.balanceToday).toBe(total);
    expect(month).toMatchObject({ income: 45, expense: 0, investments: 148, balance: total });
    expect(buildAccountAnalysis(state, '2026-06').netWorth).toBe(total);
  });

  it('uses the account currency for the cash side', () => {
    const foreign = makeAsset({ currency: 'USD' });
    const buy = op(foreign, 'buy', '2026-05-05', 1, 100, 1, { BRL: 1, USD: 5 });
    expect(buy).toMatchObject({ cashAmount: -505, cashCurrency: 'BRL', rate: 5, cashRate: 1 });
  });
});

describe('portfolio', () => {
  it('is not affected by contributions and redemptions', () => {
    const asset = makeAsset({ prices: [{ date: '2026-01-31', price: 11 }, { date: '2026-02-28', price: 11 }, { date: '2026-03-31', price: 12.1 }] });
    const operations = [op(asset, 'buy', '2026-01-02', 10, 10), op(asset, 'buy', '2026-02-10', 100, 11), op(asset, 'redeem', '2026-03-31', 110, 12.1)];
    const months = portfolioMonths(makeState([asset], operations), '2026-04', TODAY);
    expect(months.map((item) => item.month)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']);
    expect(months[0].monthReturn).toBeCloseTo(0.1);
    expect(months[1].monthReturn).toBeCloseTo(0);
    expect(months[2].monthReturn).toBeCloseTo(0.1);
    expect(months[2]).toMatchObject({ value: 0, redeemed: 1331, profit: 121 });
    expect(months[3]).toMatchObject({ value: 0, monthReturn: null });
    expect(months[3].accumulated).toBeCloseTo(0.21);
  });

  it('includes proceeds and fees in the return', () => {
    const asset = makeAsset();
    const [month] = portfolioMonths(makeState([asset], [op(asset, 'buy', '2026-01-02', 10, 10, 1), op(asset, 'proceeds', '2026-01-20', 1, 5)]), '2026-01', TODAY);
    expect(month).toMatchObject({ profit: 4, proceeds: 5, fees: 1 });
    expect(month.monthReturn).toBeCloseTo(0.99 * 1.05 - 1);
  });

  it('gives weights by asset, type and account, and flags old prices', () => {
    const first = makeAsset({ id: 'a' });
    const second = makeAsset({ id: 'b', kind: 'etf', currency: 'USD', accountId: 'acc-cash', prices: [{ date: '2026-06-10', price: 20, manual: true }] });
    const state = makeState([first, second], [op(first, 'buy', '2026-05-02', 10, 10), op(second, 'buy', '2026-05-02', 3, 10, 0, { BRL: 1, USD: 4 })], { USD: 5 });
    const rows = portfolioRows(state, '2026-06', TODAY);
    expect(rows.map((row) => [row.asset.id, row.valueMain, row.weight, row.stale])).toEqual([['b', 300, 0.75, false], ['a', 100, 0.25, true]]);
    expect(weightsBy(rows, (row) => row.asset.accountId)).toEqual([{ key: 'acc-cash', value: 300, weight: 0.75 }, { key: 'acc-bank', value: 100, weight: 0.25 }]);
    expect(portfolioValue(state, TODAY, TODAY)).toBe(400);
  });
});

describe('storage', () => {
  it('survives a backup and drops broken records', () => {
    const asset = makeAsset({ kind: 'option', position: 'short', right: 'put', strike: 10, contractSize: 100, maturity: '2026-07-17', prices: [{ date: '2026-06-01', price: 1, manual: true }] });
    const state = makeState([asset], [op(asset, 'buy', '2026-05-02', 1, 1)]);
    const restored = sanitizeState(JSON.parse(JSON.stringify(state)))!;
    expect(restored.assets).toEqual(state.assets);
    expect(restored.operations).toEqual(state.operations);
    expect(stateLastModifiedAt(restored)).toBeGreaterThan(0);
    const broken = sanitizeState({ ...state, assets: [null, { id: 'x', kind: 'nope', prices: [{}] }], operations: [{ id: 'o', assetId: 'gone', date: '2026-01-01', kind: 'buy', total: 1 }] })!;
    expect(broken.assets).toMatchObject([{ id: 'x', kind: 'other', prices: [] }]);
    expect(broken.operations).toEqual([]);
  });

  it('reads data saved before investments existed', () => {
    const { assets: _assets, operations: _operations, ...old } = createInitialState('BRL', 'en');
    expect(sanitizeState(old)).toMatchObject({ assets: [], operations: [] });
  });

  it('saves only the fields of the chosen type', () => {
    const draft = { ...emptyDraft('acc-bank', 'BRL'), kind: 'option' as const, underlying: 'PETR4', strike: '38', right: 'put' as const, maturity: '2026-12-18', issuer: 'Bank', benchmark: 'CDI' };
    const asset = draftToAsset(draft, 'x', 1);
    expect(asset).toMatchObject({ name: 'PETR4 PUT 38 2026-12-18', strike: 38, right: 'put', position: 'long', contractSize: 100, autoPrice: false });
    expect(asset.issuer).toBeUndefined();
    expect(draftToAsset({ ...draft, kind: 'stock', name: 'S' }, 'x', 1).strike).toBeUndefined();
  });

  it('links assets to operations by id', () => {
    const asset = makeAsset();
    const operations = [op(asset, 'redeem', '2026-03-01', 1, 1), op(asset, 'buy', '2026-02-01', 1, 1), { ...op(asset, 'buy', '2026-01-01', 1, 1), assetId: 'b' }];
    expect(assetOperations(operations, 'a').map((item) => item.kind)).toEqual(['buy', 'redeem']);
  });
});

describe('asset prices', () => {
  const seconds = (iso: string) => Date.parse(iso) / 1000;
  const payload = (currency: string, closes: number[], latest: number, gmtoffset = 0) => ({
    chart: { result: [{ meta: { currency, regularMarketPrice: latest, gmtoffset }, timestamp: [seconds('2026-04-01T00:00:00Z') - gmtoffset, seconds('2026-05-01T00:00:00Z') - gmtoffset], indicators: { quote: [{ close: closes }] } }] },
  });

  it('reads monthly closes in the exchange time zone and prices in pence', () => {
    const quotes = parseMonthlyQuotes(payload('GBp', [100, 200], 250, 7200), TODAY)!;
    expect(quotes.currency).toBe('GBP');
    expect([...quotes.closes]).toEqual([['2026-04', 1], ['2026-05', 2], ['2026-06', 2.5]]);
  });

  it('sends only the symbol, and saves the exchange rate of each month', async () => {
    const urls: string[] = [];
    const fetcher = async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify(url.includes('BRL') ? payload('BRL', [5, 5], 4) : payload('USD', [10, 20], 30)));
    };
    const result = await fetchAssetPrices({ symbol: 'ABC', currency: 'USD' }, 'BRL', '2026-04-01', currencyQuotes('2026-04-01', { fetcher, today: TODAY }), { fetcher, today: TODAY });
    expect(result).toEqual({ prices: [{ date: '2026-04-30', price: 10, rate: 5 }, { date: '2026-05-31', price: 20, rate: 5 }, { date: TODAY, price: 30, rate: 4 }] });
    expect(urls).toHaveLength(2);
    const wrong = await fetchAssetPrices({ symbol: 'ABC', currency: 'EUR' }, 'BRL', '2026-04-01', currencyQuotes('2026-04-01', { fetcher }), { fetcher, today: TODAY });
    expect(wrong).toEqual({ failure: 'currency' });
  });

  it('keeps the values typed by the user', () => {
    const merged = mergeAssetPrices([{ date: '2026-04-30', price: 9, manual: true }, { date: '2026-03-31', price: 1 }], [{ date: '2026-04-30', price: 10 }, { date: '2026-05-31', price: 11 }]);
    expect(merged).toEqual([{ date: '2026-04-30', price: 9, manual: true }, { date: '2026-05-31', price: 11 }]);
  });
});
