import type { Account, AppState, Entry, Settings } from '../types';
import { getLanguage, localeFor, type Language } from './i18n';
import { currencyInfo, numberSeparators, roundAmount } from './currencies';
import { isRealizedEntry } from './entryStatus';

const CSV_HEADERS: Record<Language, string[]> = {
  de: ['Datum', 'Typ', 'Kategorie', 'Beschreibung', 'Konto', 'Zielkonto', 'Betrag', 'Währung', 'Betrag Hauptwährung', 'Tags', 'Ort'],
  en: ['Date', 'Type', 'Category', 'Description', 'Account', 'Destination account', 'Amount', 'Currency', 'Main currency amount', 'Tags', 'Location'],
  es: ['Fecha', 'Tipo', 'Categoría', 'Descripción', 'Cuenta', 'Cuenta destino', 'Importe', 'Moneda', 'Importe moneda principal', 'Etiquetas', 'Ubicación'],
  fr: ['Date', 'Type', 'Catégorie', 'Description', 'Compte', 'Compte de destination', 'Montant', 'Devise', 'Montant en devise principale', 'Étiquettes', 'Lieu'],
  it: ['Data', 'Tipo', 'Categoria', 'Descrizione', 'Conto', 'Conto di destinazione', 'Importo', 'Valuta', 'Importo in valuta principale', 'Etichette', 'Luogo'],
  pt: ['Data', 'Tipo', 'Categoria', 'Descricao', 'Conta', 'Conta destino', 'Valor', 'Moeda', 'Valor moeda principal', 'Tags', 'Local'],
};

const CSV_TYPES: Record<Language, Record<Entry['type'], string>> = {
  de: { expense: 'Ausgabe', income: 'Einnahme', transfer: 'Überweisung' },
  en: { expense: 'Expense', income: 'Income', transfer: 'Transfer' },
  es: { expense: 'Gasto', income: 'Ingreso', transfer: 'Transferencia' },
  fr: { expense: 'Dépense', income: 'Revenu', transfer: 'Virement' },
  it: { expense: 'Spesa', income: 'Entrata', transfer: 'Trasferimento' },
  pt: { expense: 'Despesa', income: 'Receita', transfer: 'Transferencia' },
};

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function accountBalance(account: Account, entries: Entry[]): number {
  let balance = account.initialBalance;
  for (const entry of entries) {
    if (!isRealizedEntry(entry)) continue;
    if (entry.type === 'income' && entry.accountId === account.id) balance += entry.amount;
    else if (entry.type === 'expense' && entry.accountId === account.id) balance -= entry.amount;
    else if (entry.type === 'transfer') {
      if (entry.accountId === account.id) balance -= entry.amount;
      if (entry.toAccountId === account.id) balance += entry.toAmount ?? entry.amount;
    }
  }
  return roundAmount(balance, account.currency);
}

export function accountBalances(accounts: Account[], entries: Entry[]): Record<string, number> {
  const result: Record<string, number> = {};
  for (const account of accounts) result[account.id] = accountBalance(account, entries);
  return result;
}

export function totalBalanceMain(accounts: Account[], entries: Entry[], settings: Settings): number {
  let total = 0;
  for (const account of accounts) {
    if (account.archived) continue;
    const balance = accountBalance(account, entries);
    total += balance * (settings.rates[account.currency] ?? 1);
  }
  return total;
}

export function transferConversion(amount: number, fromCurrency: string, toCurrency: string, rates: Record<string, number>): number {
  const fromRate = rates[fromCurrency] ?? 1;
  const toRate = rates[toCurrency] ?? 1;
  return roundAmount((amount * fromRate) / toRate, toCurrency);
}

export function csvField(value: string): string {
  const needsQuotes = /[";\n\r]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

/** Decimals follow the setting or else the language, as spreadsheets expect; dates are always ISO (YYYY-MM-DD), which is never ambiguous. */
export function csvNumber(value: number, decimal: string, decimals = 2): string {
  return value.toFixed(decimals).replace('.', decimal);
}

export function entriesToCsv(state: AppState, lang: Language = getLanguage()): string {
  const accounts = new Map(state.accounts.map((account) => [account.id, account]));
  const categories = new Map(state.categories.map((category) => [category.id, category]));
  const tags = new Map(state.tags.map((tag) => [tag.id, tag]));
  const { decimal } = numberSeparators(localeFor(lang), state.settings.decimalSeparator ?? 'auto');
  const lines = [CSV_HEADERS[lang].join(';')];
  const sorted = [...state.entries].sort((a, b) => (a.date === b.date ? a.createdAt - b.createdAt : a.date.localeCompare(b.date)));
  for (const entry of sorted) {
    const category = entry.categoryId ? categories.get(entry.categoryId)?.name ?? '' : '';
    const account = accounts.get(entry.accountId)?.name ?? '';
    const toAccount = entry.toAccountId ? accounts.get(entry.toAccountId)?.name ?? '' : '';
    const tagNames = entry.tags.map((id) => tags.get(id)?.name ?? id).join(', ');
    const mainValue = entry.amount * entry.rate;
    lines.push(
      [
        entry.date,
        CSV_TYPES[lang][entry.type],
        category,
        entry.description,
        account,
        toAccount,
        csvNumber(entry.amount, decimal, currencyInfo(entry.currency).decimals),
        entry.currency,
        csvNumber(mainValue, decimal, currencyInfo(state.settings.mainCurrency).decimals),
        tagNames,
        entry.location ?? '',
      ]
        .map(csvField)
        .join(';'),
    );
  }
  return '\uFEFF' + lines.join('\r\n');
}
