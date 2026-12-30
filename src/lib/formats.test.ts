import { afterEach, describe, expect, it } from 'vitest';
import type { Account, Entry, InvestmentAsset } from '../types';
import { createInitialState, sampleState } from '../data/defaults';
import { buildConsistencyMessages, detectLocalIssues } from './analysis';
import { buildBackupSnapshot, restoreBackupSecrets } from './backup';
import { overdueInvoice } from './creditCard';
import { formatMoney, formatPercent, numberSeparators, setDecimalSeparator } from './currencies';
import { formatDateShort, formatDayLabel, maskDate, parseDateInput, setDateFormat } from './date';
import { LANGUAGES, loadLanguage, setLanguage } from './i18n';
import { parseStatement } from './importers';
import { investmentsToCsv } from './investmentsCsv';
import { sanitizeState } from './state';
import { entriesToCsv } from './stats';

afterEach(() => {
  setDecimalSeparator('auto');
  setDateFormat('auto');
  setLanguage('en');
});

describe('decimal separator', () => {
  it('follows the language until the user chooses one', () => {
    expect(numberSeparators('en-US')).toEqual({ group: ',', decimal: '.' });
    expect(numberSeparators('pt-BR')).toEqual({ group: '.', decimal: ',' });
    expect(numberSeparators('en-US', 'comma')).toEqual({ group: '.', decimal: ',' });
    expect(numberSeparators('pt-BR', 'point')).toEqual({ group: ',', decimal: '.' });
    expect(numberSeparators('fr-FR', 'point').decimal).toBe('.');
    setDecimalSeparator('comma');
    expect(formatMoney(-1234567.8, 'USD')).toBe('-$1.234.567,80');
    expect(formatPercent(0.125)).toBe('12,5%');
  });

  it('is used in the CSV files, whose dates are always YYYY-MM-DD and can be imported back', async () => {
    setDateFormat('dmy');
    for (const lang of LANGUAGES) {
      await loadLanguage(lang);
      for (const decimalSeparator of ['auto', 'point', 'comma'] as const) {
        const state = sampleState('BRL', lang);
        state.settings.decimalSeparator = decimalSeparator;
        const csv = entriesToCsv(state, lang);
        const rows = csv.split('\r\n').slice(1).map((line) => line.split(';'));
        expect(rows.every((row) => /^\d{4}-\d{2}-\d{2}$/.test(row[0]))).toBe(true);
        if (decimalSeparator !== 'auto') expect(rows.every((row) => row[6].at(-3) === (decimalSeparator === 'point' ? '.' : ','))).toBe(true);
        const amounts = parseStatement(csv, 'x.csv').transactions.map((tx) => Math.abs(tx.amount));
        expect([...amounts].sort()).toEqual(state.entries.map((entry) => entry.amount).sort());
        const operations = investmentsToCsv(state, lang).split('\r\n').slice(1);
        expect(operations.length).toBeGreaterThan(0);
        expect(operations.every((line) => /^\d{4}-\d{2}-\d{2};/.test(line))).toBe(true);
      }
    }
  });
});

describe('date format', () => {
  it('formats dates in the chosen order', () => {
    expect(formatDateShort('2026-12-30')).toBe('12-30-2026');
    setLanguage('pt');
    expect(formatDateShort('2026-12-30')).toBe('30-12-2026');
    setLanguage('en');
    setDateFormat('dmy');
    expect(formatDateShort('2026-12-30')).toBe('30-12-2026');
    expect(formatDayLabel('2026-12-28', '2026-12-30')).toBe('Mon, 28-12-2026');
    setDateFormat('mdy');
    expect(formatDateShort('2026-12-30')).toBe('12-30-2026');
    setDateFormat('ymd');
    expect(formatDateShort('2026-12-30')).toBe('2026-12-30');
  });

  it('reads typed dates in the chosen order', () => {
    expect(maskDate('3012', 'dmy')).toBe('30-12');
    expect(maskDate('30122026', 'dmy')).toBe('30-12-2026');
    expect(maskDate('30-', 'dmy')).toBe('30-');
    expect(maskDate('20261230', 'ymd')).toBe('2026-12-30');
    expect(parseDateInput('30-12-2026', 'dmy')).toBe('2026-12-30');
    expect(parseDateInput('1/2/2026', 'dmy')).toBe('2026-02-01');
    expect(parseDateInput('1/2/2026', 'mdy')).toBe('2026-01-02');
    expect(parseDateInput('2026-02-30', 'ymd')).toBeNull();
    expect(parseDateInput('30-12-20', 'dmy')).toBeNull();
  });
});

describe('credit card bills', () => {
  const card: Account = { id: 'card', name: 'Card', type: 'credit', currency: 'USD', initialBalance: 0, color: '', icon: '', statementClosingDay: 10, paymentDueDay: 20 };
  const entry = (id: string, date: string, amount: number, extra: Partial<Entry> = {}): Entry => ({
    id, type: 'expense', date, amount, currency: 'USD', accountId: 'card', description: id, tags: [], rate: 1, createdAt: 1, updatedAt: 1, ...extra,
  });
  const payment = (date: string, amount: number, extra: Partial<Entry> = {}) => entry(`pay-${date}`, date, amount, { type: 'transfer', accountId: 'bank', toAccountId: 'card', toAmount: amount, ...extra });

  it('only reports what is left of a bill past its due date', () => {
    const entries = [entry('a', '2026-03-05', 100), entry('b', '2026-03-15', 40)];
    expect(overdueInvoice(card, entries, '2026-03-12')).toBeNull();
    expect(overdueInvoice(card, entries, '2026-03-20')).toBeNull();
    expect(overdueInvoice(card, entries, '2026-03-21')).toEqual({ amount: 100, dueDate: '2026-03-20' });
    expect(overdueInvoice(card, [...entries, payment('2026-03-18', 70)], '2026-03-21')?.amount).toBe(30);
    expect(overdueInvoice(card, [...entries, payment('2026-03-25', 100)], '2026-03-26')).toBeNull();
    expect(overdueInvoice(card, [...entries, payment('2026-03-20', 100, { status: 'pending' })], '2026-03-21')?.amount).toBe(100);
  });

  it('says nothing without billing days or with only an opening balance', () => {
    expect(overdueInvoice({ ...card, paymentDueDay: undefined }, [entry('a', '2026-03-05', 100)], '2026-05-01')).toBeNull();
    expect(overdueInvoice({ ...card, initialBalance: -500 }, [], '2026-05-01')).toBeNull();
  });

  it('tells the AI that an amount owed on a card is normal', () => {
    const state = createInitialState('USD', 'de');
    state.accounts = [{ ...card, initialBalance: -500 }];
    expect(detectLocalIssues(state).filter((issue) => issue.id.startsWith('local-credit'))).toEqual([]);
    const [system, user] = buildConsistencyMessages(state, []).map((message) => message.text);
    expect(system).toContain('never report that as an issue');
    expect(system).toContain('in German');
    expect(user).not.toMatch(/-\s?\$?500/);
  });
});

describe('prices in backups', () => {
  const asset = (prices: InvestmentAsset['prices'], extra: Partial<InvestmentAsset> = {}): InvestmentAsset => ({ id: 'a', kind: 'stock', name: 'A', symbol: 'AAA', currency: 'USD', accountId: 'x', prices, createdAt: 1, updatedAt: 1, ...extra });
  const typed = { date: '2026-01-31', price: 9, manual: true };
  const fetched = { date: '2026-02-28', price: 11 };

  it('leaves out the fetched ones and keeps the ones typed by the user', () => {
    const state = createInitialState('USD', 'en');
    state.assets = [asset([typed, fetched], { priceCheckedAt: 5 })];
    const saved = buildBackupSnapshot(state);
    expect(saved.assets[0].prices).toEqual([typed]);
    expect(saved.assets[0]).not.toHaveProperty('priceCheckedAt');
    expect(state.assets[0].prices).toHaveLength(2);
    const incoming = sanitizeState(JSON.parse(JSON.stringify(saved)))!;
    const restored = restoreBackupSecrets(incoming, state).assets[0];
    expect(restored.prices).toEqual([typed, fetched]);
    // Without the time of the last check, the prices are looked up again.
    expect(restored.priceCheckedAt).toBeUndefined();
    const other = { ...state, settings: { ...state.settings, mainCurrency: 'BRL' } };
    expect(restoreBackupSecrets(incoming, other).assets[0].prices).toEqual([typed]);
  });
});

it('hides the values again when real data replaces the sample data', () => {
  const sample = createInitialState('USD', 'en');
  sample.settings = { ...sample.settings, sampleDataActive: true, hideValuesByDefault: false };
  const real = createInitialState('USD', 'en');
  expect(restoreBackupSecrets(real, sample).settings.hideValuesByDefault).toBe(true);
  expect(restoreBackupSecrets(sample, sample).settings.hideValuesByDefault).toBe(false);
  expect(restoreBackupSecrets(real, { ...sample, settings: { ...sample.settings, sampleDataActive: false } }).settings.hideValuesByDefault).toBe(false);
});
