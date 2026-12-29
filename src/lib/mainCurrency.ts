import type { AppState } from '../types';
import { CURRENCIES, defaultRatesFor, roundAmount } from './currencies';

/**
 * Changes the currency used for totals. Entries and investment operations keep their own currency and
 * amounts forever; only the rate that brings them to the main currency is restated.
 */
export function withMainCurrency(state: AppState, code: string): AppState {
  const { settings } = state;
  if (code === settings.mainCurrency) return state;
  const factor = settings.rates[code] || 1;
  const rates = defaultRatesFor(code);
  for (const currency of CURRENCIES) {
    const oldRate = settings.rates[currency.code];
    if (oldRate && Number.isFinite(oldRate) && oldRate > 0) rates[currency.code] = oldRate / factor;
  }
  rates[code] = 1;
  return {
    ...state,
    settings: {
      ...settings,
      mainCurrency: code,
      rates,
      enabledCurrencies: Array.from(new Set([code, ...settings.enabledCurrencies])),
      btcInSats: code === 'BTC' ? settings.btcInSats : false,
    },
    entries: state.entries.map((entry) => ({ ...entry, rate: (entry.rate || 1) / factor })),
    operations: state.operations.map((operation) => ({ ...operation, rate: operation.rate / factor, cashRate: operation.cashRate / factor })),
    assets: state.assets.map((asset) => ({ ...asset, prices: asset.prices.map((point) => (point.rate ? { ...point, rate: point.rate / factor } : point)) })),
    // Budgets have no currency of their own: they are set in the main one.
    budgets: state.budgets.map((budget) => ({ ...budget, amount: roundAmount(budget.amount / factor, code) })),
  };
}
