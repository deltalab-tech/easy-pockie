import type { Entry, Recurring } from '../types';
import { roundAmount } from './currencies';

export function positiveRate(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

export function rateOrOne(rates: Record<string, number>, code: string): number {
  return positiveRate(rates[code]) ?? 1;
}

export function opCurrencyOf(record: Pick<Entry, 'currency' | 'opCurrency'>): string {
  return record.opCurrency || record.currency;
}

export function opAmountOf(record: Pick<Entry, 'amount' | 'opAmount'>): number {
  return positiveRate(record.opAmount) ?? record.amount;
}

export function feeOf(record: Pick<Entry | Recurring, 'fee'>): number {
  return positiveRate(record.fee) ?? 0;
}

export function convertCurrency(amount: number, fromCurrency: string, toCurrency: string, rates: Record<string, number>): number {
  if (fromCurrency === toCurrency) return roundAmount(amount, toCurrency);
  return roundAmount((amount * rateOrOne(rates, fromCurrency)) / rateOrOne(rates, toCurrency), toCurrency);
}

export interface TransferAmounts {
  debit: number;
  credit: number;
  toOpAmount: number;
  fee: number;
}

export function transferAmounts(params: {
  opAmount: number;
  opCurrency: string;
  fee?: number;
  fromCurrency: string;
  toCurrency: string;
  toAccountCurrency: string;
  rates: Record<string, number>;
}): TransferAmounts {
  const fee = Math.max(0, positiveRate(params.fee) ?? 0);
  const debit = convertCurrency(params.opAmount + fee, params.opCurrency, params.fromCurrency, params.rates);
  const toOpAmount = convertCurrency(params.opAmount, params.opCurrency, params.toCurrency, params.rates);
  const credit =
    params.toCurrency === params.toAccountCurrency
      ? toOpAmount
      : convertCurrency(toOpAmount, params.toCurrency, params.toAccountCurrency, params.rates);
  return { debit, credit, toOpAmount, fee };
}

export function hasOperationFields(record: Pick<Recurring, 'opCurrency' | 'opAmount'>): boolean {
  return (
    typeof record.opCurrency === 'string' &&
    /^[A-Z0-9]{3,5}$/.test(record.opCurrency) &&
    positiveRate(record.opAmount) !== null
  );
}
