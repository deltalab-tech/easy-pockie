import type { Entry } from '../types';
import { addMonthsClamped, parseISO } from './date';
import { currencyInfo } from './currencies';
import { uid } from './stats';

export const MAX_INSTALLMENTS = 60;

export function splitInstallmentAmounts(total: number, count: number, currency: string): number[] {
  const n = Math.max(1, Math.floor(count));
  const factor = 10 ** currencyInfo(currency).decimals;
  const totalUnits = Math.round(total * factor);
  const sign = totalUnits < 0 ? -1 : 1;
  const absUnits = Math.abs(totalUnits);
  const base = Math.floor(absUnits / n);
  const remainder = absUnits - base * n;
  return Array.from({ length: n }, (_, index) => (sign * (base + (index < remainder ? 1 : 0))) / factor);
}

export function installmentDescription(base: string, number: number, count: number): string {
  const suffix = `(${number}/${count})`;
  const trimmed = base.trim();
  return trimmed ? `${trimmed} ${suffix}` : suffix;
}

export interface InstallmentTemplate
  extends Omit<
    Entry,
    'id' | 'amount' | 'date' | 'description' | 'installmentGroupId' | 'installmentNumber' | 'installmentCount' | 'createdAt' | 'updatedAt'
  > {}

export function buildInstallmentEntries(params: {
  template: InstallmentTemplate;
  total: number;
  description: string;
  firstDate: string;
  count: number;
  today: string;
  now: number;
  opTotal?: number;
  opCurrency?: string;
  groupId?: string;
}): Entry[] {
  const count = Math.max(2, Math.floor(params.count));
  const groupId = params.groupId ?? uid('inst');
  const amounts = splitInstallmentAmounts(params.total, count, params.template.currency);
  const opAmounts =
    params.opTotal !== undefined && params.opCurrency ? splitInstallmentAmounts(params.opTotal, count, params.opCurrency) : null;
  const anchorDay = parseISO(params.firstDate).getDate();
  return amounts.map((amount, index) => {
    const date = addMonthsClamped(params.firstDate, index, anchorDay);
    const entry: Entry = {
      ...params.template,
      id: uid('entry'),
      amount,
      date,
      description: installmentDescription(params.description, index + 1, count),
      installmentGroupId: groupId,
      installmentNumber: index + 1,
      installmentCount: count,
      status: date > params.today ? 'pending' : params.template.status ?? 'confirmed',
      createdAt: params.now,
      updatedAt: params.now,
    };
    if (opAmounts && params.opCurrency) {
      entry.opCurrency = params.opCurrency;
      entry.opAmount = opAmounts[index];
    }
    return entry;
  });
}
