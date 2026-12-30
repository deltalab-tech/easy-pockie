import { describe, expect, it } from 'vitest';
import type { InvestmentAsset, InvestmentOperation } from '../types';
import { buildOperation, closingOf, exerciseKind, exerciseOperations, exerciseOutlook, lastPremiumMode, quantityAt, summarizeAsset, underlyingOf } from './investments';

const asset = (patch: Partial<InvestmentAsset>): InvestmentAsset => ({ id: 'x', kind: 'stock', name: 'X', currency: 'BRL', accountId: 'a', autoPrice: false, prices: [], createdAt: 1, updatedAt: 1, ...patch });
const option = (patch: Partial<InvestmentAsset> = {}) =>
  asset({ id: 'opt', kind: 'option', name: 'PETR4 CALL 40', underlying: 'petr4', right: 'call', position: 'long', strike: 40, contractSize: 100, maturity: '2026-11-20', ...patch });
const stock = asset({ id: 'petr', name: 'Petrobras', symbol: 'PETR4.SA', prices: [{ date: '2026-11-19', price: 43 }] });
const buy = (target: InvestmentAsset, quantity: number, unitPrice: number, size = 1): InvestmentOperation =>
  buildOperation({ id: `buy-${target.id}`, asset: target, kind: 'buy', accountId: 'a', cashCurrency: 'BRL', date: '2026-10-01', trade: { quantity, unitPrice, total: quantity * unitPrice * size }, fees: 0, rates: {}, now: 1 });

describe('exercise of options', () => {
  it('receives or delivers the underlying asset according to the position', () => {
    expect(exerciseKind(option())).toBe('buy');
    expect(exerciseKind(option({ position: 'short' }))).toBe('redeem');
    expect(exerciseKind(option({ right: 'put' }))).toBe('redeem');
    expect(exerciseKind(option({ right: 'put', position: 'short' }))).toBe('buy');
  });

  it('finds the underlying asset by symbol or name in the same currency', () => {
    expect(underlyingOf(option(), [option(), stock])?.id).toBe('petr');
    expect(underlyingOf(option({ underlying: 'Petrobras' }), [stock])?.id).toBe('petr');
    expect(underlyingOf(option({ currency: 'USD' }), [stock])).toBeUndefined();
  });

  it('suggests the outcome only with a price near the expiration', () => {
    expect(exerciseOutlook(option(), [stock], [])).toEqual({ outcome: 'exercise', price: 43, date: '2026-11-19' });
    expect(exerciseOutlook(option({ right: 'put' }), [stock], [])?.outcome).toBe('worthless');
    expect(exerciseOutlook(option({ maturity: '2026-12-18' }), [stock], [])).toBeNull();
  });

  it('closes the option at zero and buys at the strike', () => {
    const call = option();
    const opened = buy(call, 2, 1.5, 100);
    const [close, trade] = exerciseOperations({ ids: ['1', '2', 'e'], option: call, underlying: stock, contracts: 2, strike: 40, accountId: 'a', cashCurrency: 'BRL', date: '2026-11-20', fees: 10, rates: {}, now: 5 });
    expect(closingOf(call, [opened, close])?.netProfit).toBe(-300);
    expect(trade).toMatchObject({ kind: 'buy', quantity: 200, unitPrice: 40, total: 8000, cashAmount: -8010, exerciseId: 'e' });
    expect(close).toMatchObject({ cashAmount: 0, exerciseId: 'e' });
  });

  it('can move the premium to the underlying asset without changing the cash', () => {
    const cases = [
      [option(), 8000 + 300],
      [option({ right: 'put', position: 'short' }), 8000 - 300],
      [option({ right: 'put' }), 8000 - 300],
      [option({ position: 'short' }), 8000 + 300],
    ] as const;
    for (const [contract, total] of cases) {
      const input = { ids: ['1', '2', 'e'] as [string, string, string], option: contract, underlying: stock, contracts: 2, strike: 40, accountId: 'a', cashCurrency: 'BRL', date: '2026-11-20', fees: 0, rates: {}, now: 5 };
      const kept = exerciseOperations(input);
      const moved = exerciseOperations({ ...input, premium: 1.5 });
      expect(moved[1].total).toBe(total);
      expect(moved[0].cashAmount + moved[1].cashAmount).toBe(kept[0].cashAmount + kept[1].cashAmount);
      expect(closingOf(contract, [buy(contract, 2, 1.5, 100), moved[0]])?.netProfit).toBe(0);
      expect(lastPremiumMode(moved, [contract, stock])).toBe('cost');
      expect(lastPremiumMode(kept, [contract, stock])).toBe('result');
    }
  });

  it('sells what is held when a sold call is assigned', () => {
    const call = option({ position: 'short' });
    const held = buy(stock, 100, 35);
    const [close, trade] = exerciseOperations({ ids: ['1', '2', 'e'], option: call, underlying: stock, contracts: 1, strike: 40, accountId: 'a', cashCurrency: 'BRL', date: '2026-11-20', fees: 0, rates: {}, now: 5 });
    expect(quantityAt([held, trade])).toBe(0);
    expect(trade.cashAmount).toBe(4000);
    expect(summarizeAsset(call, [buy(call, 1, 2, 100), close]).netProfit).toBe(200);
  });
});
