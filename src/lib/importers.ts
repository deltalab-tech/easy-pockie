import type { Account, Category, Entry, StatementKind } from '../types';
import { roundAmount } from './currencies';
import { guessCategoryId } from './categorize';
import { tr } from './i18n';
import { LEGACY_MISSING_DESCRIPTION } from './legacyNames';
import { normalizeFlexibleDate, normalizeText, parseLocalizedNumber } from './parse';

export interface ParsedTransaction {
  date: string;
  description: string;
  amount: number;
  externalId?: string;
  categoryHint?: string;
  /** The statement had no text for it; `description` is a stand-in in the current language. */
  undescribed?: boolean;
}

export type DateOrder = 'dmy' | 'mdy';

export interface ParsedStatement {
  format: 'ofx' | 'csv';
  transactions: ParsedTransaction[];
  currency?: string;
  accountId?: string;
  guessedKind: StatementKind;
  /** Day/month order used for dates such as 03/04/2026; absent when the file has no such dates. */
  dateOrder?: DateOrder;
  /** Card bills usually list purchases as positive amounts, so signs must be flipped. */
  invertSuggested?: boolean;
}

const DECIMAL_PATTERN = /[-+]?\d/;

function collapse(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function describe(text: string): Pick<ParsedTransaction, 'description' | 'undescribed'> {
  const description = collapse(text).slice(0, 200);
  return description ? { description } : { description: tr('imports.noDescription'), undescribed: true };
}

export function decodeStatementBytes(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    try {
      return new TextDecoder('windows-1252').decode(buffer);
    } catch {
      return new TextDecoder('latin1').decode(buffer);
    }
  }
}

function ofxTag(block: string, tag: string): string | undefined {
  const match = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i'));
  return match ? collapse(match[1]) : undefined;
}

/** OFX amounts have a decimal mark but no thousands separator, so "12.345" is never 12345. */
function parseOfxAmount(raw: string | undefined): number | null {
  const text = (raw ?? '').replace(/\s/g, '');
  if (/^[-+]?\d*[.,]?\d+$|^[-+]?\d+[.,]$/.test(text)) return Number(text.replace(',', '.'));
  return parseLocalizedNumber(raw);
}

function parseOfx(text: string, fileName: string): ParsedStatement {
  const blocks = text
    .split(/<STMTTRN>/i)
    .slice(1)
    .map((part) => part.split(/<\/STMTTRN>/i)[0]);
  const transactions: ParsedTransaction[] = [];
  for (const block of blocks) {
    const date = normalizeFlexibleDate(ofxTag(block, 'DTPOSTED'));
    const amount = parseOfxAmount(ofxTag(block, 'TRNAMT'));
    if (!date || amount === null || amount === 0) continue;
    const name = ofxTag(block, 'NAME') ?? ofxTag(block, 'PAYEE');
    const memo = ofxTag(block, 'MEMO');
    let description = name || memo || ofxTag(block, 'TRNTYPE') || '';
    if (name && memo && !normalizeText(name).includes(normalizeText(memo)) && normalizeText(memo) !== normalizeText(name)) {
      description = `${name} · ${memo}`;
    }
    const fitId = ofxTag(block, 'FITID');
    const tx: ParsedTransaction = { date, ...describe(description), amount };
    if (fitId) tx.externalId = fitId;
    transactions.push(tx);
  }
  const curdef = ofxTag(text, 'CURDEF');
  const currency = curdef && /^[A-Za-z]{3}$/.test(curdef) ? curdef.toUpperCase() : undefined;
  const acctId = ofxTag(text, 'ACCTID');
  const acctType = (ofxTag(text, 'ACCTTYPE') ?? '').toLowerCase();
  const creditHint = /credit|cartao|cartão|card/.test(`${acctType} ${fileName.toLowerCase()}`);
  const statement: ParsedStatement = { format: 'ofx', transactions, guessedKind: creditHint ? 'credit' : 'bank' };
  if (currency) statement.currency = currency;
  if (acctId) statement.accountId = acctId;
  return statement;
}

function delimiterOutsideQuotes(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;
  for (let index = 0; index < line.length; index++) {
    const ch = line[index];
    if (ch === '"') {
      if (inQuotes && line[index + 1] === '"') index++;
      else inQuotes = !inQuotes;
    } else if (!inQuotes && ch === delimiter) count++;
  }
  return count;
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim()) ?? '';
  const candidates = [';', ',', '\t', '|'];
  let best = ';';
  let bestCount = 0;
  for (const candidate of candidates) {
    const count = delimiterOutsideQuotes(firstLine, candidate);
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return bestCount > 0 ? best : ';';
}

export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let index = 0; index < text.length; index++) {
    const ch = text[index];
    if (inQuotes) {
      if (ch === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field.trim() === '') {
      inQuotes = true;
      field = '';
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  }
  return rows;
}

interface ColumnMap {
  date: number;
  description?: number;
  amount?: number;
  debit?: number;
  credit?: number;
  type?: number;
  category?: number;
  destination?: number;
}

function headerKey(value: string): string {
  return normalizeText(value).replace(/[^a-z0-9]+/g, ' ').trim();
}

function mapColumns(header: string[]): ColumnMap | null {
  const keys = header.map(headerKey);
  const used = new Set<number>();
  const find = (tester: (key: string) => boolean): number | undefined => {
    for (let index = 0; index < keys.length; index++) {
      if (used.has(index) || !keys[index]) continue;
      if (tester(keys[index])) {
        used.add(index);
        return index;
      }
    }
    return undefined;
  };
  const date = find((key) => !/vencimento|due|fechamento|closing|validade|fallig|faellig/.test(key) && /(^|\s)(data|date|fecha|dt|datum)(\s|$)|data (da |de )?(compra|lancamento|transacao|movimento)|transaction date|posting date/.test(key));
  if (date === undefined) return null;
  const category = find((key) => /categoria|category|kategorie|categorie/.test(key));
  const description = find((key) => /descricao|description|descripcion|estabelecimento|lancamento|historico|memo|title|titulo|merchant|payee|detalhe|referencia|movimentacao|descrizione|beschreibung|libelle/.test(key));
  const type = find((key) => /(^|\s)(tipo|type|natureza|typ)(\s|$)/.test(key));
  const debit = find((key) => /debito|debit|saida|outflow|ausgabe|soll|addebito|uscita/.test(key));
  const credit = find((key) => /credito|credit|entrada|inflow|einnahme|haben|accredito|entrata/.test(key));
  const amount = find((key) => /valor|amount|value|montante|importe|quantia|betrag|montant|importo/.test(key) && !/saldo|balance|taxa|fee|gebuhren/.test(key));
  const destination = find((key) => /^(conta destino|destination account|cuenta destino|zielkonto|compte de destination|conto di destinazione)$/.test(key));
  if (amount === undefined && debit === undefined && credit === undefined) return null;
  const map: ColumnMap = { date };
  if (description !== undefined) map.description = description;
  if (amount !== undefined) map.amount = amount;
  if (debit !== undefined) map.debit = debit;
  if (credit !== undefined) map.credit = credit;
  if (type !== undefined) map.type = type;
  if (category !== undefined) map.category = category;
  if (destination !== undefined) map.destination = destination;
  return map;
}

function looksLikeDateColumn(rows: string[][], column: number): boolean {
  let hits = 0;
  let checked = 0;
  for (const row of rows) {
    const cell = row[column];
    if (cell === undefined || cell.trim() === '') continue;
    checked++;
    if (normalizeFlexibleDate(cell)) hits++;
    if (checked >= 30) break;
  }
  return checked > 0 && hits / checked >= 0.6;
}

function detectPositionalColumns(rows: string[][]): ColumnMap | null {
  const sample = rows.slice(0, 30);
  const width = Math.max(0, ...sample.map((row) => row.length));
  if (width === 0) return null;
  let date = -1;
  let bestDateHits = 0;
  for (let column = 0; column < width; column++) {
    let hits = 0;
    for (const row of sample) {
      const cell = row[column];
      if (cell && normalizeFlexibleDate(cell)) hits++;
    }
    if (hits > bestDateHits) {
      bestDateHits = hits;
      date = column;
    }
  }
  if (date < 0 || bestDateHits < Math.max(1, Math.floor(sample.length * 0.5))) return null;
  let amount = -1;
  let bestAmountScore = 0;
  for (let column = 0; column < width; column++) {
    if (column === date) continue;
    let score = 0;
    for (const row of sample) {
      const cell = row[column];
      if (!cell) continue;
      if (normalizeFlexibleDate(cell)) continue;
      if (!DECIMAL_PATTERN.test(cell)) continue;
      const parsed = parseLocalizedNumber(cell);
      if (parsed === null) continue;
      score += 1;
      if (/[.,]\d{1,2}\b/.test(cell.trim()) || /[$,€£¥]/.test(cell)) score += 0.5;
    }
    if (score > bestAmountScore) {
      bestAmountScore = score;
      amount = column;
    }
  }
  if (amount < 0 || bestAmountScore < Math.max(1, sample.length * 0.5)) return null;
  let description = -1;
  let bestTextScore = 0;
  for (let column = 0; column < width; column++) {
    if (column === date || column === amount) continue;
    let score = 0;
    for (const row of sample) {
      const cell = row[column]?.trim();
      if (!cell) continue;
      if (normalizeFlexibleDate(cell) || parseLocalizedNumber(cell) !== null) continue;
      score += cell.replace(/[^A-Za-zÀ-ÿ]/g, '').length;
    }
    if (score > bestTextScore) {
      bestTextScore = score;
      description = column;
    }
  }
  const map: ColumnMap = { date, amount };
  if (description >= 0) map.description = description;
  return map;
}

/** Decides one order for the whole file: an unambiguous date settles the ambiguous ones. */
function detectDateOrder(cells: string[], fallback: DateOrder): DateOrder | undefined {
  let dmy = 0;
  let mdy = 0;
  let numeric = 0;
  for (const cell of cells) {
    const match = cell.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/);
    if (!match) continue;
    numeric++;
    if (Number(match[1]) > 12) dmy++;
    else if (Number(match[2]) > 12) mdy++;
  }
  if (numeric === 0) return undefined;
  if (dmy === mdy) return fallback;
  return dmy > mdy ? 'dmy' : 'mdy';
}

function transactionFromRow(row: string[], columns: ColumnMap, dateOrder?: DateOrder): ParsedTransaction | null {
  const date = normalizeFlexibleDate(row[columns.date], undefined, dateOrder);
  if (!date) return null;
  let amount: number | null = null;
  if (columns.amount !== undefined) {
    amount = parseLocalizedNumber(row[columns.amount]);
  } else {
    const debit = columns.debit !== undefined ? parseLocalizedNumber(row[columns.debit]) : null;
    const credit = columns.credit !== undefined ? parseLocalizedNumber(row[columns.credit]) : null;
    if (debit !== null && Math.abs(debit) > 0) amount = -Math.abs(debit);
    else if (credit !== null && Math.abs(credit) > 0) amount = Math.abs(credit);
  }
  if (amount === null || !Number.isFinite(amount) || amount === 0) return null;
  if (columns.type !== undefined && amount > 0) {
    const typeText = normalizeText(row[columns.type] ?? '');
    if (/debit|saida|expense|compra|gasto|outflow|despesa|ausgabe|depense|spesa|uscita/.test(typeText)) amount = -amount;
    // Our own export: a transfer leaves the account it is listed under.
    else if (columns.destination !== undefined && (row[columns.destination] ?? '').trim()) amount = -amount;
  }
  let description = columns.description !== undefined ? collapse(row[columns.description] ?? '') : '';
  const categoryHint = columns.category !== undefined ? collapse(row[columns.category] ?? '') : undefined;
  if (!description) description = categoryHint || '';
  const tx: ParsedTransaction = { date, ...describe(description), amount };
  if (categoryHint) tx.categoryHint = categoryHint;
  return tx;
}

function parseCsv(text: string, fileName: string, options: ParseOptions): ParsedStatement {
  const clean = text.replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(clean);
  const rows = parseDelimited(clean, delimiter);
  let columns: ColumnMap | null = null;
  let startIndex = 0;
  for (let index = 0; index < Math.min(rows.length, 10); index++) {
    const mapped = mapColumns(rows[index]);
    if (mapped) {
      columns = mapped;
      startIndex = index + 1;
      break;
    }
  }
  if (!columns) {
    const positional = detectPositionalColumns(rows);
    if (positional) {
      columns = positional;
      let firstData = 0;
      while (firstData < rows.length && !normalizeFlexibleDate(rows[firstData][positional.date])) firstData++;
      startIndex = firstData;
    }
  }
  const transactions: ParsedTransaction[] = [];
  let dateOrder: DateOrder | undefined;
  if (columns) {
    const dateColumn = columns.date;
    // The app's own English export writes MM/DD/YYYY.
    const ownEnglish = rows[0]?.some((cell) => headerKey(cell) === 'main currency amount');
    const detected = detectDateOrder(
      rows.slice(startIndex).map((row) => row[dateColumn] ?? ''),
      ownEnglish ? 'mdy' : (options.defaultDateOrder ?? 'dmy'),
    );
    dateOrder = detected && (options.dateOrder ?? detected);
    for (let index = startIndex; index < rows.length; index++) {
      const tx = transactionFromRow(rows[index], columns, dateOrder);
      if (tx) transactions.push(tx);
    }
  }
  const headerText = rows.slice(0, 3).flat().map(headerKey).join(' ');
  const creditHint = /cartao|cartão|fatura|credit card|cartao de credito/.test(normalizeText(`${fileName} ${headerText}`).replace(/\s+/g, ' '));
  const statement: ParsedStatement = { format: 'csv', transactions, guessedKind: creditHint ? 'credit' : 'bank' };
  if (dateOrder) statement.dateOrder = dateOrder;
  const signsKnown = columns !== null && (columns.type !== undefined || columns.amount === undefined);
  const positives = transactions.filter((tx) => tx.amount > 0).length;
  statement.invertSuggested = !signsKnown && positives > transactions.length / 2;
  return statement;
}

export interface ParseOptions {
  /** Order picked by the user, overriding detection. */
  dateOrder?: DateOrder;
  /** Order assumed when no date in the file settles it. */
  defaultDateOrder?: DateOrder;
}

export function parseStatement(text: string, fileName = '', options: ParseOptions = {}): ParsedStatement {
  const clean = text.replace(/^\uFEFF/, '');
  if (/<OFX|<STMTTRN/i.test(clean)) return parseOfx(clean, fileName);
  return parseCsv(clean, fileName, options);
}

export function guessStatementKind(fileName: string): StatementKind {
  return /cartao|cartão|fatura|credit|card|extrato.*cartao/.test(fileName.toLowerCase()) ? 'credit' : 'bank';
}

function hashText(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** The same in every language, so the same row is recognized when imported again. */
function referenceText(tx: ParsedTransaction): string {
  return tx.undescribed ? LEGACY_MISSING_DESCRIPTION : normalizeText(tx.description).slice(0, 80);
}

export function statementImportRef(tx: ParsedTransaction, occurrence = 0): string {
  // Some banks reuse the same FITID, so the date and amount are part of the reference.
  if (tx.externalId) return `ofx:${tx.externalId}:${tx.date}:${tx.amount.toFixed(2)}`;
  const description = referenceText(tx);
  return `csv:${tx.date}:${tx.amount.toFixed(2)}:${hashText(description)}:${occurrence}`;
}

/** Also recognizes entries imported before references carried the date and amount. */
export function isAlreadyImported(tx: ParsedTransaction, ref: string, entries: Entry[]): boolean {
  const legacyRef = tx.externalId ? `ofx:${tx.externalId}` : null;
  return entries.some((entry) => entry.importRef === ref || (legacyRef !== null && entry.importRef === legacyRef && entry.date === tx.date));
}

export function assignImportRefs(transactions: ParsedTransaction[]): string[] {
  const counts = new Map<string, number>();
  return transactions.map((tx) => {
    if (tx.externalId) return statementImportRef(tx);
    const base = `${tx.date}|${tx.amount.toFixed(2)}|${referenceText(tx)}`;
    const occurrence = counts.get(base) ?? 0;
    counts.set(base, occurrence + 1);
    return statementImportRef(tx, occurrence);
  });
}

export function buildImportedEntry(
  tx: ParsedTransaction,
  options: {
    account: Account;
    categories: Category[];
    rates: Record<string, number>;
    statementCurrency?: string;
    categoryId?: string;
    importRef: string;
    now?: number;
  },
): Entry {
  const now = options.now ?? Date.now();
  const account = options.account;
  const statementCurrency = options.statementCurrency || account.currency;
  const statementRate = options.rates[statementCurrency] ?? 1;
  const accountRate = options.rates[account.currency] ?? 1;
  const converted = (Math.abs(tx.amount) * statementRate) / accountRate;
  const amount = Math.max(0, roundAmount(converted, account.currency));
  const type: Entry['type'] = tx.amount < 0 ? 'expense' : 'income';
  const categoryType = type === 'income' ? 'income' : 'expense';
  let categoryId = options.categoryId;
  if (categoryId && !options.categories.some((category) => category.id === categoryId && category.type === categoryType)) {
    categoryId = undefined;
  }
  if (!categoryId) {
    categoryId = guessCategoryId(`${tx.categoryHint ?? ''} ${tx.description}`, categoryType, options.categories);
  }
  const entry: Entry = {
    id: `imp-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    amount,
    currency: account.currency,
    accountId: account.id,
    date: tx.date,
    description: collapse(tx.description) || tr('imports.noDescription'),
    tags: [],
    rate: accountRate,
    importRef: options.importRef,
    createdAt: now,
    updatedAt: now,
  };
  if (categoryId) entry.categoryId = categoryId;
  return entry;
}
