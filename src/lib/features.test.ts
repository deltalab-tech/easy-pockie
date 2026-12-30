import { describe, expect, it, vi } from 'vitest';
import type { AppState, Budget, Settings } from '../types';
import { createInitialState } from '../data/defaults';
import { setLanguage } from './i18n';
import { normalizeFlexibleDate, normalizeText, parseLocalizedNumber } from './parse';
import {
  buildRatesFromUsdQuotes,
  clearHistoricalRatesCache,
  fetchYahooQuotes,
  mergeRates,
  parseChartBar,
  parseSparkQuotes,
  resolveDatedRates,
  yahooSymbolFor,
  type ChartPayload,
  type SparkPayload,
} from './rates';
import {
  assignImportRefs,
  buildImportedEntry,
  decodeStatementBytes,
  guessStatementKind,
  parseStatement,
  statementImportRef,
  type ParsedTransaction,
} from './importers';
import { fallbackCategoryId, guessCategoryId } from './categorize';
import { aiConfigProblem, aiProviderReady, callAi, parseJsonFromText } from './ai';
import { parseReceiptDraft } from './receipt';
import {
  accountMetrics,
  buildAccountReviewMessages,
  buildConsistencyMessages,
  detectLocalIssues,
  parseAiEvaluation,
  parseAiIssues,
} from './analysis';
import { todayISO } from './date';
import {
  clearStoredDriveSession,
  deleteBackupFromDrive,
  driveSessionKey,
  DriveError,
  loadDriveSession,
  requestDriveToken,
  saveDriveSession,
  type DriveStorage,
} from './drive';
import { sanitizeSettings } from './state';

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    ...createInitialState('BRL').settings,
    ...overrides,
  };
}

function makeState(overrides: Partial<AppState> = {}): AppState {
  const base = createInitialState('BRL');
  return {
    ...base,
    settings: makeSettings({ language: 'pt' }),
    accounts: [
      { id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 500, color: '#000', icon: '💵' },
      { id: 'acc2', name: 'Dollar', type: 'checking', currency: 'USD', initialBalance: 100, color: '#000', icon: '🏦' },
    ],
    ...overrides,
  };
}

describe('boundary parsing', () => {
  it('parses localized numbers and signs', () => {
    expect(parseLocalizedNumber('1.234,56')).toBe(1234.56);
    expect(parseLocalizedNumber('R$ 1.234,56')).toBe(1234.56);
    expect(parseLocalizedNumber('1,234.56')).toBe(1234.56);
    expect(parseLocalizedNumber('(123,45)')).toBe(-123.45);
    expect(parseLocalizedNumber('123,45-')).toBe(-123.45);
    expect(parseLocalizedNumber('-50')).toBe(-50);
    expect(parseLocalizedNumber('+7,5')).toBe(7.5);
    expect(parseLocalizedNumber('abc')).toBeNull();
    expect(parseLocalizedNumber('')).toBeNull();
    expect(parseLocalizedNumber(42)).toBe(42);
  });

  it('normalizes flexible dates', () => {
    expect(normalizeFlexibleDate('20260310')).toBe('2026-03-10');
    expect(normalizeFlexibleDate('20260310120000')).toBe('2026-03-10');
    expect(normalizeFlexibleDate('2026-03-10')).toBe('2026-03-10');
    expect(normalizeFlexibleDate('10/03/2026')).toBe('2026-03-10');
    expect(normalizeFlexibleDate('13/03/2026')).toBe('2026-03-13');
    expect(normalizeFlexibleDate('03/13/2026')).toBe('2026-03-13');
    expect(normalizeFlexibleDate('03/10/2026')).toBe('2026-10-03');
    expect(normalizeFlexibleDate('5 de março de 2026')).toBe('2026-03-05');
    expect(normalizeFlexibleDate('05/03', 2026)).toBe('2026-03-05');
    expect(normalizeFlexibleDate('31/02/2026')).toBeNull();
    expect(normalizeFlexibleDate('nota 123')).toBeNull();
  });

  it('removes accents for matching', () => {
    expect(normalizeText('  Salário  ')).toBe('salario');
  });
});

describe('Yahoo Finance quotes', () => {
  it('maps fiat and crypto codes to Yahoo symbols', () => {
    expect(yahooSymbolFor('USD')).toBeNull();
    expect(yahooSymbolFor('BRL')).toBe('USDBRL=X');
    expect(yahooSymbolFor('EUR')).toBe('USDEUR=X');
    expect(yahooSymbolFor('BTC')).toBe('BTC-USD');
    expect(yahooSymbolFor('MATIC')).toBe('WMATIC-USD');
    expect(yahooSymbolFor('UNI')).toBe('UNI7083-USD');
  });

  it('extracts positive prices and converts to USD value', () => {
    const payload: SparkPayload = {
      spark: {
        result: [
          { symbol: 'USDBRL=X', response: [{ meta: { regularMarketPrice: 5 } }] },
          { symbol: 'BTC-USD', response: [{ meta: { regularMarketPrice: 60000 } }] },
          { symbol: 'USDEUR=X', response: [{ meta: { regularMarketPrice: 0 } }] },
          { symbol: 'USDJPY=X', response: [{}] },
        ],
      },
    };
    const quotes = parseSparkQuotes(payload, {
      BRL: 'USDBRL=X',
      BTC: 'BTC-USD',
      EUR: 'USDEUR=X',
      JPY: 'USDJPY=X',
      CAD: 'USDCAD=X',
    });
    expect(quotes.BRL).toBeCloseTo(0.2, 10);
    expect(quotes.BTC).toBe(60000);
    expect(quotes.EUR).toBeUndefined();
    expect(quotes.JPY).toBeUndefined();
    expect(quotes.CAD).toBeUndefined();
  });

  it('builds rates relative to the main currency', () => {
    const rates = buildRatesFromUsdQuotes({ BRL: 0.2, BTC: 60000, EUR: 1 }, 'BRL');
    expect(rates).not.toBeNull();
    expect(rates?.BRL).toBe(1);
    expect(rates?.USD).toBeCloseTo(5, 10);
    expect(rates?.EUR).toBeCloseTo(5, 10);
    expect(rates?.BTC).toBeCloseTo(300000, 6);
    expect(buildRatesFromUsdQuotes({ USD: 1 }, 'BRL')).toBeNull();
    expect(buildRatesFromUsdQuotes({ BRL: 0 }, 'BRL')).toBeNull();
  });

  it('merges only valid updates and keeps the main currency at 1', () => {
    const merged = mergeRates({ BRL: 1, USD: 5, EUR: 6 }, { USD: 5.5, EUR: 0, BTC: Number.NaN }, 'BRL');
    expect(merged.USD).toBe(5.5);
    expect(merged.EUR).toBe(6);
    expect(merged.BTC).toBeUndefined();
    expect(mergeRates({ BRL: 1, USD: 5 }, { BRL: 9 }, 'BRL').BRL).toBe(1);
  });

  it('falls back across proxies and keeps going when a chunk fails', async () => {
    const calls: string[] = [];
    const payload: SparkPayload = {
      spark: {
        result: [
          { symbol: 'USDBRL=X', response: [{ meta: { regularMarketPrice: 5 } }] },
          { symbol: 'BTC-USD', response: [{ meta: { regularMarketPrice: 100000 } }] },
        ],
      },
    };
    const fetcher = async (input: string): Promise<Response> => {
      calls.push(input);
      if (input.startsWith('https://proxy.cors.dev/')) {
        return { ok: false, json: async () => ({}) } as unknown as Response;
      }
      return { ok: true, json: async () => payload } as unknown as Response;
    };
    const quotes = await fetchYahooQuotes(['BRL', 'BTC'], { fetcher, timeoutMs: 2000 });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('proxy.cors.dev');
    expect(calls[1]).toContain('allorigins.win');
    expect(quotes.BRL).toBeCloseTo(0.2, 10);
    expect(quotes.BTC).toBe(100000);
  });

  it('throws when every attempt fails', async () => {
    const failing = async (): Promise<Response> => {
      throw new Error('offline');
    };
    await expect(fetchYahooQuotes(['BRL'], { fetcher: failing, timeoutMs: 1000 })).rejects.toThrow('Yahoo Finance unavailable');
  });
});

describe('statement import', () => {
  const ofx = [
    'OFXHEADER:100',
    '<OFX>',
    '<BANKMSGSRSV1><STMTTRNRS><STMTRS>',
    '<CURDEF>BRL',
    '<BANKACCTFROM><ACCTID>12345<ACCTTYPE>CHECKING</BANKACCTFROM>',
    '<BANKTRANLIST>',
    '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260305120000<TRNAMT>-123,45<FITID>ABC1<NAME>Central Bakery<MEMO>Bread</STMTTRN>',
    '<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260310<TRNAMT>2000.00<FITID>ABC2<NAME>Salary</STMTTRN>',
    '</BANKTRANLIST>',
    '</STMTRS></STMTTRNRS></BANKMSGSRSV1>',
    '</OFX>',
  ].join('\n');

  it('parses OFX statements with FITID, currency and account id', () => {
    const parsed = parseStatement(ofx, 'statement.ofx');
    expect(parsed.format).toBe('ofx');
    expect(parsed.currency).toBe('BRL');
    expect(parsed.accountId).toBe('12345');
    expect(parsed.guessedKind).toBe('bank');
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.transactions[0]).toMatchObject({ date: '2026-03-05', amount: -123.45, externalId: 'ABC1' });
    expect(parsed.transactions[0].description).toContain('Central Bakery');
    expect(parsed.transactions[1]).toMatchObject({ date: '2026-03-10', amount: 2000, externalId: 'ABC2', description: 'Salary' });
    expect(parseStatement(ofx, 'fatura-cartao.ofx').guessedKind).toBe('credit');
  });

  it('detects credit card statements from file names', () => {
    expect(guessStatementKind('Fatura_Cartao_2026.csv')).toBe('credit');
    expect(guessStatementKind('extrato-conta.csv')).toBe('bank');
  });

  it('parses semicolon CSV with localized headers', () => {
    const csv = [
      '\uFEFFData;Descrição;Valor',
      '05/03/2026;Padaria;-12,50',
      '06/03/2026;Salário;2.000,00',
    ].join('\r\n');
    const parsed = parseStatement(csv, 'extrato.csv');
    expect(parsed.format).toBe('csv');
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.transactions[0]).toMatchObject({ date: '2026-03-05', amount: -12.5, description: 'Padaria' });
    expect(parsed.transactions[1]).toMatchObject({ date: '2026-03-06', amount: 2000, description: 'Salário' });
  });

  it('parses German, French and Italian CSV headers', () => {
    const de = parseStatement('Datum;Beschreibung;Betrag\n05/03/2026;Supermarkt;-12,50', 'extrato.csv');
    expect(de.transactions[0]).toMatchObject({ date: '2026-03-05', amount: -12.5, description: 'Supermarkt' });
    const fr = parseStatement('Date;Description;Montant\n05/03/2026;Boulangerie;-8,50', 'extrato.csv');
    expect(fr.transactions[0]).toMatchObject({ date: '2026-03-05', amount: -8.5, description: 'Boulangerie' });
    const it = parseStatement('Data;Descrizione;Importo\n05/03/2026;Supermercato;-15,00', 'extrato.csv');
    expect(it.transactions[0]).toMatchObject({ date: '2026-03-05', amount: -15, description: 'Supermercato' });
  });

  it('parses separate debit and credit columns', () => {
    const csv = [
      'Date,Description,Debit,Credit',
      '2026-03-05,Supermarket,50.20,',
      '2026-03-06,Refund,,10.00',
    ].join('\n');
    const parsed = parseStatement(csv, 'bank.csv');
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.transactions[0].amount).toBe(-50.2);
    expect(parsed.transactions[1].amount).toBe(10);
  });

  it('flips positive amounts when a debit type column says so', () => {
    const csv = [
      'Data;Histórico;Valor;Tipo',
      '05/03/2026;Compra mercado;100,00;Débito',
      '06/03/2026;Estorno;20,00;Crédito',
    ].join('\n');
    const parsed = parseStatement(csv, 'fatura.csv');
    expect(parsed.guessedKind).toBe('credit');
    expect(parsed.transactions.map((tx) => tx.amount)).toEqual([-100, 20]);
  });

  it('falls back to positional columns without a header', () => {
    const csv = ['05/03/2026;Central Bakery;-12,50', '06/03/2026;Salary;2000,00'].join('\n');
    const parsed = parseStatement(csv, 'sem-cabecalho.csv');
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.transactions[0]).toMatchObject({ date: '2026-03-05', amount: -12.5, description: 'Central Bakery' });
    expect(parsed.transactions[1]).toMatchObject({ date: '2026-03-06', amount: 2000, description: 'Salary' });
  });

  it('assigns stable, unique import references', () => {
    const duplicates: ParsedTransaction[] = [
      { date: '2026-03-05', description: 'Coffee', amount: -10 },
      { date: '2026-03-05', description: 'Coffee', amount: -10 },
    ];
    const refs = assignImportRefs(duplicates);
    expect(refs[0]).not.toBe(refs[1]);
    expect(new Set(refs).size).toBe(2);
    expect(statementImportRef({ date: '2026-03-05', description: 'X', amount: -1, externalId: 'FIT-9' })).toBe('ofx:FIT-9:2026-03-05:-1.00');
    expect(assignImportRefs(duplicates).slice(0, 1)).toEqual(refs.slice(0, 1));
  });

  it('decodes UTF-8 and falls back to Windows-1252', () => {
    const utf8 = new TextEncoder().encode('Descrição').buffer;
    expect(decodeStatementBytes(utf8)).toBe('Descrição');
    const latin = new Uint8Array([0x63, 0x61, 0x66, 0xe9]).buffer;
    expect(decodeStatementBytes(latin)).toBe('café');
  });

  it('builds converted entries with guessed categories', () => {
    const state = makeState();
    const now = 1700000000000;
    const expense = buildImportedEntry(
      { date: '2026-03-05', description: 'Supermercado Extra', amount: -10, externalId: 'A1' },
      {
        account: state.accounts[0],
        categories: state.categories,
        rates: { BRL: 1, USD: 5 },
        statementCurrency: 'USD',
        importRef: 'ofx:A1',
        now,
      },
    );
    expect(expense.type).toBe('expense');
    expect(expense.amount).toBe(50);
    expect(expense.currency).toBe('BRL');
    expect(expense.accountId).toBe('acc1');
    expect(expense.categoryId).toBe('c-groceries');
    expect(expense.importRef).toBe('ofx:A1');
    expect(expense.rate).toBe(1);
    expect(expense.receiptId).toBeUndefined();

    const income = buildImportedEntry(
      { date: '2026-03-10', description: 'Salary', amount: 2000 },
      { account: state.accounts[0], categories: state.categories, rates: { BRL: 1 }, importRef: 'csv:x', now },
    );
    expect(income.type).toBe('income');
    expect(income.categoryId).toBe('i-salary');
    expect(income.amount).toBe(2000);
  });
});

describe('category guessing', () => {
  const state = makeState();

  it('matches expense and income keywords', () => {
    expect(guessCategoryId('Supermercado Extra', 'expense', state.categories)).toBe('c-groceries');
    expect(guessCategoryId('Uber *Trip', 'expense', state.categories)).toBe('c-transport');
    expect(guessCategoryId('Salário empresa', 'income', state.categories)).toBe('i-salary');
    expect(guessCategoryId('Random subject xyz', 'expense', state.categories)).toBeUndefined();
  });

  it('falls back to the generic category of the same type', () => {
    expect(fallbackCategoryId('expense', state.categories)).toBe('c-other');
    expect(fallbackCategoryId('income', state.categories)).toBe('i-other');
  });
});

describe('AI parsing and configuration', () => {
  it('extracts JSON from plain, fenced and embedded answers', () => {
    expect(parseJsonFromText('{"ok":true}')).toEqual({ ok: true });
    expect(parseJsonFromText('```json\n{"ok":1}\n```')).toEqual({ ok: 1 });
    expect(parseJsonFromText('Claro! {"summary":"ok"} fim')).toEqual({ summary: 'ok' });
    expect(parseJsonFromText('no json')).toBeNull();
  });

  it('validates provider configuration', () => {
    setLanguage('pt');
    expect(aiConfigProblem(makeSettings({ aiProvider: 'free' }))).toBeNull();
    expect(aiProviderReady(makeSettings({ aiProvider: 'free' }))).toBe(true);
    expect(aiConfigProblem(makeSettings({ aiProvider: 'own' }))).not.toBeNull();
    expect(
      aiConfigProblem(makeSettings({ aiProvider: 'own', aiOwnBaseUrl: 'https://api.openai.com/v1', aiOwnModel: 'gpt-4o-mini' })),
    ).toBeNull();
  });

  it('migrates the removed Gemini option to a custom API or free mode', () => {
    const legacy = { ...makeSettings(), aiProvider: 'gemini', aiGeminiApiKey: 'legacy-key', aiGeminiModel: 'gemini-2.5-flash' };
    const migrated = sanitizeSettings(legacy);
    expect(migrated.aiProvider).toBe('own');
    expect(migrated.aiOwnBaseUrl).toBe('https://generativelanguage.googleapis.com/v1beta/openai');
    expect(migrated.aiOwnApiKey).toBe('legacy-key');
    expect(migrated.aiOwnModel).toBe('gemini-2.5-flash');
    expect('aiGeminiApiKey' in migrated).toBe(false);
    expect('aiGeminiModel' in migrated).toBe(false);
    const withoutKey = sanitizeSettings({ ...legacy, aiGeminiApiKey: '' });
    expect(withoutKey.aiProvider).toBe('free');
    expect(withoutKey.aiOwnApiKey).toBe('');
  });

  it('parses receipt drafts with localized numbers and defaults', () => {
    const draft = parseReceiptDraft(
      '```json\n{"merchant":"Central Market","date":"05/03/2026","total":"R$ 1.234,56","currency":"brl","items":[{"description":"Rice","total":"10,50"},"Beans"],"notes":"Card"}\n```',
      'BRL',
    );
    expect(draft).not.toBeNull();
    expect(draft?.merchant).toBe('Central Market');
    expect(draft?.date).toBe('2026-03-05');
    expect(draft?.total).toBe(1234.56);
    expect(draft?.currency).toBe('BRL');
    expect(draft?.items).toEqual([
      { description: 'Rice', total: 10.5 },
      { description: 'Beans' },
    ]);
    expect(draft?.notes).toBe('Card');

    const minimal = parseReceiptDraft('{"merchant":"Store","total":null}', 'EUR');
    expect(minimal?.total).toBeNull();
    expect(minimal?.currency).toBe('EUR');
    expect(minimal?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(parseReceiptDraft('not json', 'BRL')).toBeNull();
  });

  it('falls back across free text providers and sends photos to vision models', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetcher = async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> => {
      const url = String(input);
      calls.push({ url, body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> });
      if (url.includes('api.llm7.io')) {
        return { ok: false, status: 429, text: async () => 'rate limit' } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: '{"summary":"ok","issues":[]}' } }] }),
      } as unknown as Response;
    };
    const settings = makeSettings({ aiProvider: 'free' });
    const text = await callAi(settings, [{ role: 'user', text: 'Analise' }], { fetcher: fetcher as typeof fetch, timeoutMs: 5000 });
    expect(text).toBe('{"summary":"ok","issues":[]}');
    expect(calls[0]?.url).toContain('api.llm7.io');
    expect(calls[1]?.url).toContain('oai.aihorde.net');

    calls.length = 0;
    const vision = await callAi(
      settings,
      [{ role: 'user', text: 'Leia', images: ['data:image/png;base64,AAAA'] }],
      { fetcher: fetcher as typeof fetch, timeoutMs: 5000 },
    );
    expect(vision).toBe('{"summary":"ok","issues":[]}');
    expect(calls[0]?.url).toContain('oai.aihorde.net');
    expect(JSON.stringify(calls[0]?.body)).toContain('image_url');

    const failing = async (): Promise<Response> => {
      throw new Error('offline');
    };
    await expect(
      callAi(settings, [{ role: 'user', text: 'oi' }], { fetcher: failing as typeof fetch, timeoutMs: 5000 }),
    ).rejects.toMatchObject({ code: 'free' });
  });
});

describe('inconsistency detection and account evaluation', () => {
  const month = todayISO().slice(0, 7);
  const today = todayISO();

  it('finds duplicates, invalid links, uncategorized entries, negative balances and exceeded budgets without flagging planned future entries', () => {
    setLanguage('pt');
    const state = makeState({
      accounts: [
        { id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 100, color: '#000', icon: '💵' },
        { id: 'acc-credit', name: 'Card', type: 'credit', currency: 'BRL', initialBalance: -50, color: '#000', icon: '💳' },
        { id: 'acc-neg', name: 'Account', type: 'checking', currency: 'BRL', initialBalance: -10, color: '#000', icon: '🏦' },
      ],
      entries: [
        { id: 'e1', type: 'expense', amount: 20, currency: 'BRL', accountId: 'acc1', date: today, description: 'Coffee', tags: [], rate: 1, createdAt: 1, updatedAt: 1, categoryId: 'c-food' },
        { id: 'e2', type: 'expense', amount: 20, currency: 'BRL', accountId: 'acc1', date: today, description: 'Coffee', tags: [], rate: 1, createdAt: 2, updatedAt: 2, categoryId: 'c-food' },
        { id: 'e3', type: 'expense', amount: 30, currency: 'BRL', accountId: 'missing', date: today, description: 'No account', tags: [], rate: 0, createdAt: 3, updatedAt: 3, categoryId: 'c-food', receiptId: 'missing-receipt' },
        { id: 'e4', type: 'expense', amount: 60, currency: 'BRL', accountId: 'acc1', date: today, description: 'Market', tags: [], rate: 1, createdAt: 4, updatedAt: 4, receiptId: 'r1' },
        { id: 'e5', type: 'expense', amount: 15, currency: 'BRL', accountId: 'acc1', date: today, description: 'No category', tags: [], rate: 1, createdAt: 5, updatedAt: 5 },
        { id: 'e6', type: 'income', amount: 50, currency: 'BRL', accountId: 'acc1', date: '2999-01-01', description: 'Future', tags: [], rate: 1, createdAt: 6, updatedAt: 6, categoryId: 'i-other' },
      ],
      receipts: [
        {
          id: 'r1',
          merchant: 'Market',
          date: today,
          total: 50,
          currency: 'BRL',
          items: [],
          createdAt: 1,
          updatedAt: 1,
          source: 'manual',
        },
      ],
      budgets: [
        { id: 'b1', categoryId: 'c-food', amount: 10, startMonth: month, endMonth: null, createdAt: 1 },
      ] satisfies Budget[],
    });
    const issues = detectLocalIssues(state);
    const ids = issues.map((issue) => issue.id);
    expect(ids).toContain('local-dup-e1');
    expect(ids).toContain('local-account-e3');
    expect(ids).toContain('local-rate-e3');
    expect(ids).toContain('local-receipt-e3');
    expect(ids).toContain('local-receipt-total-e4');
    expect(ids).toContain('local-uncategorized');
    expect(ids).not.toContain('local-future');
    // An open bill is normal; only an overdue one is reported.
    expect(ids).not.toContain('local-credit-acc-credit');
    expect(ids).toContain('local-negative-acc-neg');
    expect(ids).toContain('local-budget-b1');
    expect(issues.every((issue) => issue.source === 'local')).toBe(true);
  });

  it('reports no duplicates for transfers and handles clean states', () => {
    const clean = makeState({
      accounts: [{ id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 500, color: '#000', icon: '💵' }],
      entries: [],
    });
    expect(detectLocalIssues(clean)).toEqual([]);
  });

  it('parses AI issues with severity mapping and source', () => {
    const parsed = parseAiIssues(
      'Here it is:\n```json\n{"summary":"Two issues","issues":[{"title":"Duplicate","detail":"Repeated coffee","severity":"high","suggestion":"Delete one"},{"title":"Note","detail":"Detail","severity":"low"},{"title":"Other","detail":"Detail"}]}\n```',
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.summary).toBe('Two issues');
    expect(parsed?.issues.map((issue) => issue.severity)).toEqual(['error', 'info', 'warning']);
    expect(parsed?.issues.every((issue) => issue.source === 'ai')).toBe(true);
    expect(parsed?.issues[0].suggestion).toBe('Delete one');
    expect(parseAiIssues('any text')).toBeNull();
    expect(parseAiIssues('{"summary":"Nothing found","issues":[]}')).toEqual({ summary: 'Nothing found', issues: [] });
  });

  it('parses AI evaluations and clamps the score', () => {
    const parsed = parseAiEvaluation(
      '{"summary":"Good health","score":"150","strengths":["Savings"],"risks":["Card"],"recommendations":["Pay the bill"]}',
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.score).toBe(100);
    expect(parsed?.strengths).toEqual(['Savings']);
    expect(parsed?.risks).toEqual(['Card']);
    expect(parsed?.recommendations).toEqual(['Pay the bill']);
    expect(parseAiEvaluation('{"summary":"","score":"abc","strengths":[],"risks":[],"recommendations":[]}')).toBeNull();
    expect(parseAiEvaluation('{"summary":"Ok","score":-20}')?.score).toBe(0);
    expect(parseAiEvaluation('{"foo":"bar"}')).toBeNull();
    expect(parseAiEvaluation('no json')).toBeNull();
  });

  it('summarizes account metrics for the last three months', () => {
    setLanguage('pt');
    const state = makeState({
      accounts: [{ id: 'acc1', name: 'Wallet', type: 'cash', currency: 'BRL', initialBalance: 1000, color: '#000', icon: '💵' }],
      settings: makeSettings({ language: 'pt', mainCurrency: 'BRL', rates: { BRL: 1 } }),
      entries: [
        { id: 'i1', type: 'income', amount: 3000, currency: 'BRL', accountId: 'acc1', date: `${month}-01`, description: 'Salary', tags: [], rate: 1, createdAt: 1, updatedAt: 1, categoryId: 'i-salary' },
        { id: 'x1', type: 'expense', amount: 500, currency: 'BRL', accountId: 'acc1', date: `${month}-02`, description: 'Market', tags: [], rate: 1, createdAt: 2, updatedAt: 2, categoryId: 'c-groceries' },
      ],
      budgets: [{ id: 'b1', categoryId: 'c-groceries', amount: 400, startMonth: month, endMonth: null, createdAt: 1 }],
    });
    const metrics = accountMetrics(state);
    expect(metrics.accounts).toHaveLength(1);
    expect(metrics.accounts[0].balance).toBe(3500);
    expect(metrics.accounts[0].entryCount).toBe(2);
    expect(metrics.totalBalanceMain).toBe(3500);
    expect(metrics.savingsRate).toBeCloseTo(((3000 - 500) / 3000) * 100, 6);
    expect(metrics.topCategories[0].amount).toBe(500);
    expect(metrics.budgetCount).toBe(1);
    expect(metrics.budgetOverCount).toBe(1);

    const consistency = buildConsistencyMessages(state, []);
    expect(consistency).toHaveLength(2);
    expect(consistency[0].role).toBe('system');
    expect(consistency[1].text).toContain('Wallet');
    const review = buildAccountReviewMessages(state, metrics);
    expect(review[0].text).toContain('JSON');
    expect(review[1].text).toContain('Wallet');
  });
});

describe('Google Drive backup deletion', () => {
  it('finds and deletes the backup file with the auth token', async () => {
    const calls: Array<{ url: string; method: string; auth: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = (init?.headers ?? {}) as Record<string, string>;
        calls.push({ url, method: init?.method ?? 'GET', auth: headers.Authorization ?? '' });
        if (init?.method === 'DELETE') return new Response(null, { status: 204 });
        return new Response(JSON.stringify({ files: [{ id: 'file-123' }] }), { status: 200 });
      }),
    );
    try {
      await expect(deleteBackupFromDrive('token-abc')).resolves.toBe(true);
      expect(calls).toHaveLength(2);
      expect(calls[0]?.url).toContain('/drive/v3/files?');
      expect(calls[0]?.method).toBe('GET');
      expect(calls[0]?.auth).toBe('Bearer token-abc');
      expect(calls[1]?.url).toContain('/drive/v3/files/file-123');
      expect(calls[1]?.method).toBe('DELETE');
      expect(calls[1]?.auth).toBe('Bearer token-abc');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reports a missing backup without issuing a delete', async () => {
    const methods: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        methods.push(init?.method ?? 'GET');
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }),
    );
    try {
      await expect(deleteBackupFromDrive('token-abc')).resolves.toBe(false);
      expect(methods).toEqual(['GET']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('surfaces API failures as DriveError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'DELETE') return new Response(JSON.stringify({ error: { message: 'Forbidden' } }), { status: 403 });
        return new Response(JSON.stringify({ files: [{ id: 'file-123' }] }), { status: 200 });
      }),
    );
    try {
      await expect(deleteBackupFromDrive('token-abc')).rejects.toBeInstanceOf(DriveError);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('dated exchange rates', () => {
  it('picks the latest valid close on or before the requested date', () => {
    const payload: ChartPayload = {
      chart: {
        result: [
          {
            timestamp: [
              Date.UTC(2026, 2, 6) / 1000,
              Date.UTC(2026, 2, 7) / 1000,
              Date.UTC(2026, 2, 9) / 1000,
              Date.UTC(2026, 2, 10) / 1000,
            ],
            indicators: { quote: [{ close: [5.1, null, 5.25, 5.3] }] },
          },
        ],
      },
    };
    expect(parseChartBar(payload, '2026-03-09')).toEqual({ close: 5.25, date: '2026-03-09' });
    expect(parseChartBar(payload, '2026-03-08')).toEqual({ close: 5.1, date: '2026-03-06' });
    expect(parseChartBar(payload, '2026-03-05')).toBeNull();
    expect(parseChartBar({ chart: { result: [] } }, '2026-03-09')).toBeNull();
  });

  it('converts historical quotes to main currency rates and caches successes', async () => {
    clearHistoricalRatesCache();
    const calls: string[] = [];
    const fetcher = vi.fn(async (input: string) => {
      const url = String(input);
      calls.push(url);
      const brl = url.includes('USDBRL');
      const body: ChartPayload = {
        chart: {
          result: [
            {
              timestamp: [Date.UTC(2026, 2, 6) / 1000],
              indicators: { quote: [{ close: [brl ? 5.2 : 0.92] }] },
            },
          ],
        },
      };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    const result = await resolveDatedRates('2026-03-09', 'BRL', { BRL: 1, USD: 6, EUR: 6.5 }, ['EUR'], {
      fetcher,
      today: '2026-03-25',
    });
    expect(result.stale).toBe(false);
    expect(result.quoteDate).toBe('2026-03-06');
    expect(result.requestedDate).toBe('2026-03-09');
    expect(result.rates.USD).toBeCloseTo(5.2, 6);
    expect(result.rates.EUR).toBeCloseTo(5.2 / 0.92, 6);
    expect(result.rates.BRL).toBe(1);
    const callCount = calls.length;
    expect(callCount).toBe(2);
    const cached = await resolveDatedRates('2026-03-09', 'BRL', { BRL: 1, USD: 6, EUR: 6.5 }, ['EUR'], {
      fetcher,
      today: '2026-03-25',
    });
    expect(calls.length).toBe(callCount);
    expect(cached.rates.EUR).toBeCloseTo(5.2 / 0.92, 6);
  });

  it('keeps saved rates with a stale flag when historical quotes are unavailable', async () => {
    clearHistoricalRatesCache();
    const offline = vi.fn(async () => {
      throw new Error('offline');
    });
    const result = await resolveDatedRates('2026-03-09', 'BRL', { BRL: 1, USD: 5 }, ['USD'], {
      fetcher: offline,
      today: '2026-03-25',
    });
    expect(result.stale).toBe(true);
    expect(result.rates).toEqual({ BRL: 1, USD: 5 });
    expect(offline).toHaveBeenCalled();
  });

  it('uses current rates without fetching for today or future dates', async () => {
    clearHistoricalRatesCache();
    const fetcher = vi.fn(async () => new Response('{}', { status: 200 }));
    const today = await resolveDatedRates('2026-03-25', 'BRL', { BRL: 1, USD: 5 }, ['USD'], { fetcher, today: '2026-03-25' });
    expect(today.stale).toBe(false);
    expect(today.rates).toEqual({ BRL: 1, USD: 5 });
    const future = await resolveDatedRates('2026-04-01', 'BRL', { BRL: 1, USD: 5 }, ['USD'], { fetcher, today: '2026-03-25' });
    expect(future.stale).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('Google Drive session persistence', () => {
  function memoryStorage(): DriveStorage & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        data.set(key, value);
      },
      removeItem: (key) => {
        data.delete(key);
      },
    };
  }

  it('saves, restores and clears a session per user', () => {
    const storage = memoryStorage();
    saveDriveSession(storage, 'u1', { accessToken: 'tok-1', expiresAt: 123456, email: 'user@example.com' });
    const loaded = loadDriveSession(storage, 'u1');
    expect(loaded).toMatchObject({ accessToken: 'tok-1', expiresAt: 123456, email: 'user@example.com' });
    expect(loaded?.savedAt).toBeGreaterThan(0);
    expect(loadDriveSession(storage, 'u2')).toBeNull();
    saveDriveSession(storage, 'u1', { accessToken: '', expiresAt: 0, email: 'user@example.com' });
    expect(loadDriveSession(storage, 'u1')).toMatchObject({ accessToken: '', expiresAt: 0, email: 'user@example.com' });
    saveDriveSession(storage, 'u2', { accessToken: 'tok-2', expiresAt: 999, email: null });
    clearStoredDriveSession(storage, 'u1');
    expect(loadDriveSession(storage, 'u1')).toBeNull();
    expect(loadDriveSession(storage, 'u2')).toMatchObject({ accessToken: 'tok-2', email: null });
  });

  it('ignores malformed or empty stored sessions', () => {
    const storage = memoryStorage();
    expect(loadDriveSession(storage, '')).toBeNull();
    storage.setItem(driveSessionKey('u1'), '{bad');
    expect(loadDriveSession(storage, 'u1')).toBeNull();
    storage.setItem(driveSessionKey('u1'), JSON.stringify({ accessToken: 'tok', expiresAt: 10, email: 'a@b.c' }));
    expect(loadDriveSession(storage, 'u1')).toBeNull();
    storage.setItem(driveSessionKey('u1'), JSON.stringify({ savedAt: 5, accessToken: 7, expiresAt: 'x', email: 9 }));
    expect(loadDriveSession(storage, 'u1')).toEqual({ accessToken: '', expiresAt: 0, email: null, savedAt: 5 });
  });

  it('requests silent tokens without interactive prompt', async () => {
    const requests: Array<{ prompt?: string }> = [];
    vi.stubGlobal('document', {});
    vi.stubGlobal('window', {
      google: {
        accounts: {
          oauth2: {
            initTokenClient: (config: {
              callback: (response: { access_token: string; expires_in: number }) => void;
              error_callback: (error: { type?: string }) => void;
            }) => ({
              requestAccessToken: (overrides?: { prompt?: string }) => {
                requests.push(overrides ?? {});
                config.callback({ access_token: 'silent-token', expires_in: 3600 });
              },
            }),
            revoke: () => undefined,
          },
        },
      },
    });
    try {
      const silent = await requestDriveToken('client-id', { silent: true });
      expect(silent.accessToken).toBe('silent-token');
      expect(silent.expiresAt).toBeGreaterThan(Date.now());
      expect(requests[0]).toEqual({ prompt: '' });
      const explicit = await requestDriveToken('client-id');
      expect(explicit.accessToken).toBe('silent-token');
      expect(requests[1]).toEqual({ prompt: 'consent' });
      await requestDriveToken('client-id', { loginHint: 'me@example.com' });
      expect(requests[2]).toEqual({ prompt: '', login_hint: 'me@example.com' });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
