import { AI_CONSENT_VERSION } from '../lib/ai';
import type { Account, AccountType, AppState, Budget, Category, Entry, InvestmentAsset, InvestmentOperation, Recurring, Settings, Tag } from '../types';
import { defaultRatesFor, roundAmount } from '../lib/currencies';
import { buildOperation, monthEnd, withClosings } from '../lib/investments';
import { addDays, addMonthsToKey, currentMonthKey, daysInMonth, todayISO } from '../lib/date';
import { getLanguage, LANGUAGES, translate, type Language, type MessageKey } from '../lib/i18n';
import { AUTO_LOCK_DELAY_MS } from '../lib/appLock';

export const ACCOUNT_TYPES: Record<AccountType, { icon: string }> = {
  cash: { icon: '💵' },
  checking: { icon: '🏦' },
  savings: { icon: '🐷' },
  credit: { icon: '💳' },
  investment: { icon: '📈' },
  other: { icon: '📁' },
};

export const ACCOUNT_TYPE_KEYS: Record<AccountType, MessageKey> = {
  cash: 'accountType.cash',
  checking: 'accountType.checking',
  savings: 'accountType.savings',
  credit: 'accountType.credit',
  investment: 'accountType.investment',
  other: 'accountType.other',
};

export const COLORS = ['#2452B8', '#2F6FED', '#1E9E6A', '#E07A1F', '#7B4BD6', '#0E9AA7', '#D63384', '#C79A00', '#8B5E3C', '#5B6B7F', '#E85D75', '#14B8A6'];

const DEFAULT_NAMES: Record<string, Record<Language, string>> = {
  'c-food': { pt: 'Alimentação', en: 'Food', es: 'Alimentación', de: 'Essen', fr: 'Alimentation', it: 'Cibo' },
  'c-groceries': { pt: 'Mercado', en: 'Groceries', es: 'Supermercado', de: 'Lebensmittel', fr: 'Courses', it: 'Spesa' },
  'c-restaurants': { pt: 'Restaurantes', en: 'Restaurants', es: 'Restaurantes', de: 'Restaurants', fr: 'Restaurants', it: 'Ristoranti' },
  'c-transport': { pt: 'Transporte', en: 'Transport', es: 'Transporte', de: 'Transport', fr: 'Transport', it: 'Trasporti' },
  'c-housing': { pt: 'Moradia', en: 'Housing', es: 'Vivienda', de: 'Wohnen', fr: 'Logement', it: 'Casa' },
  'c-utilities': { pt: 'Contas & serviços', en: 'Utilities & services', es: 'Servicios y facturas', de: 'Nebenkosten & Services', fr: 'Charges & services', it: 'Utenze e servizi' },
  'c-clothing': { pt: 'Vestuário', en: 'Clothing', es: 'Ropa', de: 'Kleidung', fr: 'Vêtements', it: 'Abbigliamento' },
  'c-health': { pt: 'Saúde', en: 'Health', es: 'Salud', de: 'Gesundheit', fr: 'Santé', it: 'Salute' },
  'c-entertainment': { pt: 'Lazer', en: 'Entertainment', es: 'Ocio', de: 'Unterhaltung', fr: 'Loisirs', it: 'Tempo libero' },
  'c-education': { pt: 'Educação', en: 'Education', es: 'Educación', de: 'Bildung', fr: 'Éducation', it: 'Istruzione' },
  'c-gifts': { pt: 'Presentes & doações', en: 'Gifts & donations', es: 'Regalos y donaciones', de: 'Geschenke & Spenden', fr: 'Cadeaux & dons', it: 'Regali e donazioni' },
  'c-travel': { pt: 'Viagens', en: 'Travel', es: 'Viajes', de: 'Reisen', fr: 'Voyages', it: 'Viaggi' },
  'c-pets': { pt: 'Pets', en: 'Pets', es: 'Mascotas', de: 'Haustiere', fr: 'Animaux', it: 'Animali' },
  'c-sports': { pt: 'Esportes', en: 'Sports', es: 'Deportes', de: 'Sport', fr: 'Sport', it: 'Sport' },
  'c-hobbies': { pt: 'Hobbies', en: 'Hobbies', es: 'Pasatiempos', de: 'Hobbys', fr: 'Passions', it: 'Hobby' },
  'c-shopping': { pt: 'Compras', en: 'Shopping', es: 'Compras', de: 'Einkäufe', fr: 'Achats', it: 'Acquisti' },
  'c-bills': { pt: 'Impostos & taxas', en: 'Taxes & fees', es: 'Impuestos y tasas', de: 'Steuern & Gebühren', fr: 'Impôts & frais', it: 'Tasse e commissioni' },
  'c-insurance': { pt: 'Seguros', en: 'Insurance', es: 'Seguros', de: 'Versicherungen', fr: 'Assurances', it: 'Assicurazioni' },
  'c-other': { pt: 'Outros', en: 'Other', es: 'Otros', de: 'Sonstiges', fr: 'Autre', it: 'Altro' },
  'i-salary': { pt: 'Salário', en: 'Salary', es: 'Salario', de: 'Gehalt', fr: 'Salaire', it: 'Stipendio' },
  'i-freelance': { pt: 'Freelance', en: 'Freelance', es: 'Freelance', de: 'Freiberuflich', fr: 'Freelance', it: 'Freelance' },
  'i-investments': { pt: 'Investimentos', en: 'Investments', es: 'Inversiones', de: 'Investitionen', fr: 'Investissements', it: 'Investimenti' },
  'i-bonus': { pt: 'Bônus', en: 'Bonus', es: 'Bonificación', de: 'Bonus', fr: 'Prime', it: 'Bonus' },
  'i-sales': { pt: 'Vendas', en: 'Sales', es: 'Ventas', de: 'Verkäufe', fr: 'Ventes', it: 'Vendite' },
  'i-refund': { pt: 'Reembolsos', en: 'Refunds', es: 'Reembolsos', de: 'Rückerstattungen', fr: 'Remboursements', it: 'Rimborsi' },
  'i-other': { pt: 'Outras receitas', en: 'Other income', es: 'Otros ingresos', de: 'Sonstige Einnahmen', fr: 'Autres revenus', it: 'Altri redditi' },
  't-family': { pt: 'Família', en: 'Family', es: 'Familia', de: 'Familie', fr: 'Famille', it: 'Famiglia' },
  't-friends': { pt: 'Amigos', en: 'Friends', es: 'Amigos', de: 'Freunde', fr: 'Amis', it: 'Amici' },
  't-work': { pt: 'Trabalho', en: 'Work', es: 'Trabajo', de: 'Arbeit', fr: 'Travail', it: 'Lavoro' },
  't-business': { pt: 'Negócios', en: 'Business', es: 'Negocios', de: 'Geschäft', fr: 'Affaires', it: 'Affari' },
  't-travel': { pt: 'Viagem', en: 'Trip', es: 'Viaje', de: 'Reise', fr: 'Voyage', it: 'Viaggio' },
  't-kids': { pt: 'Filhos', en: 'Kids', es: 'Hijos', de: 'Kinder', fr: 'Enfants', it: 'Figli' },
  't-gift': { pt: 'Presente', en: 'Gift', es: 'Regalo', de: 'Geschenk', fr: 'Cadeau', it: 'Regalo' },
  'acc-cash': { pt: 'Carteira', en: 'Wallet', es: 'Cartera', de: 'Geldbörse', fr: 'Portefeuille', it: 'Portafoglio' },
  'acc-bank': { pt: 'Conta corrente', en: 'Checking account', es: 'Cuenta corriente', de: 'Girokonto', fr: 'Compte courant', it: 'Conto corrente' },
  'acc-invest': { pt: 'Corretora', en: 'Brokerage account', es: 'Cuenta de inversión', de: 'Depot', fr: 'Compte-titres', it: 'Conto titoli' },
  'sample-asset-etf': { pt: 'ETF Mundo (exemplo)', en: 'World ETF (sample)', es: 'ETF Mundo (ejemplo)', de: 'Welt-ETF (Beispiel)', fr: 'ETF Monde (exemple)', it: 'ETF Mondo (esempio)' },
  'sample-asset-stock': { pt: 'Empresa Exemplo S.A.', en: 'Sample Company Inc.', es: 'Empresa Ejemplo S.A.', de: 'Beispiel AG', fr: 'Société Exemple SA', it: 'Società Esempio S.p.A.' },
  'sample-asset-deposit': { pt: 'Depósito a prazo (exemplo)', en: 'Term deposit (sample)', es: 'Depósito a plazo (ejemplo)', de: 'Festgeld (Beispiel)', fr: 'Compte à terme (exemple)', it: 'Conto deposito (esempio)' },
  'sample-asset-reit': { pt: 'Fundo imobiliário (exemplo)', en: 'Property fund (sample)', es: 'Fondo inmobiliario (ejemplo)', de: 'Immobilienfonds (Beispiel)', fr: 'Fonds immobilier (exemple)', it: 'Fondo immobiliare (esempio)' },
  'acc-card': { pt: 'Cartão de crédito', en: 'Credit card', es: 'Tarjeta de crédito', de: 'Kreditkarte', fr: 'Carte de crédit', it: 'Carta di credito' },
};

const EXPENSE_DEFS: Array<{ id: string; icon: string; color: string }> = [
  { id: 'c-food', icon: '🍽️', color: '#E07A1F' },
  { id: 'c-groceries', icon: '🛒', color: '#1E9E6A' },
  { id: 'c-restaurants', icon: '🍔', color: '#D9534F' },
  { id: 'c-transport', icon: '🚌', color: '#2F6FED' },
  { id: 'c-housing', icon: '🏠', color: '#7B4BD6' },
  { id: 'c-utilities', icon: '💡', color: '#C79A00' },
  { id: 'c-clothing', icon: '👕', color: '#D63384' },
  { id: 'c-health', icon: '🩺', color: '#0E9AA7' },
  { id: 'c-entertainment', icon: '🎬', color: '#8E44AD' },
  { id: 'c-education', icon: '📚', color: '#3B82F6' },
  { id: 'c-gifts', icon: '🎁', color: '#E85D75' },
  { id: 'c-travel', icon: '✈️', color: '#14B8A6' },
  { id: 'c-pets', icon: '🐾', color: '#A16207' },
  { id: 'c-sports', icon: '⚽', color: '#16A34A' },
  { id: 'c-hobbies', icon: '🎮', color: '#6366F1' },
  { id: 'c-shopping', icon: '🛍️', color: '#DB2777' },
  { id: 'c-bills', icon: '🧾', color: '#64748B' },
  { id: 'c-insurance', icon: '🛡️', color: '#475569' },
  { id: 'c-other', icon: '📦', color: '#6B7280' },
];

const INCOME_DEFS: Array<{ id: string; icon: string; color: string }> = [
  { id: 'i-salary', icon: '💼', color: '#1E9E6A' },
  { id: 'i-freelance', icon: '💻', color: '#2F6FED' },
  { id: 'i-investments', icon: '📈', color: '#7B4BD6' },
  { id: 'i-bonus', icon: '🏆', color: '#C79A00' },
  { id: 'i-sales', icon: '🤝', color: '#E07A1F' },
  { id: 'i-refund', icon: '↩️', color: '#0E9AA7' },
  { id: 'i-other', icon: '✨', color: '#6B7280' },
];

const TAG_DEFS: Array<{ id: string; color: string }> = [
  { id: 't-family', color: '#E85D75' },
  { id: 't-friends', color: '#2F6FED' },
  { id: 't-work', color: '#64748B' },
  { id: 't-business', color: '#7B4BD6' },
  { id: 't-travel', color: '#14B8A6' },
  { id: 't-kids', color: '#C79A00' },
  { id: 't-gift', color: '#D63384' },
];

const SAMPLE_ENTRY_KEYS: Record<string, MessageKey> = {
  'sample-1': 'sample.salary',
  'sample-2': 'sample.rent',
  'sample-3': 'sample.monthlyGroceries',
  'sample-4': 'sample.lunch',
  'sample-5': 'sample.rideApp',
  'sample-6': 'sample.freelance',
  'sample-7': 'sample.electricity',
  'sample-8': 'sample.cinema',
  'sample-9': 'sample.pharmacy',
  'sample-10': 'sample.familyDinner',
  'sample-11': 'sample.streaming',
  'sample-12': 'sample.savingsTransfer',
  'sample-13': 'sample.salary',
  'sample-14': 'sample.rent',
  'sample-15': 'sample.supermarket',
  'sample-16': 'sample.restaurant',
  'sample-17': 'sample.fuel',
  'sample-18': 'sample.houseBills',
  'sample-19': 'sample.concert',
  'sample-20': 'sample.doctor',
  'sample-21': 'sample.sneakers',
  'sample-22': 'sample.refund',
  'sample-23': 'sample.salary',
  'sample-24': 'sample.rent',
  'sample-25': 'sample.supermarket',
  'sample-26': 'sample.transport',
  'sample-27': 'sample.houseBills',
  'sample-28': 'sample.onlineCourse',
  'sample-29': 'sample.leisure',
};

const SAMPLE_RECURRING_KEYS: Record<string, MessageKey> = {
  'rc-salary': 'sample.salary',
  'rc-rent': 'sample.rent',
  'rc-streaming': 'sample.streaming',
};

function defaultName(id: string, lang: Language): string {
  return DEFAULT_NAMES[id]?.[lang] ?? id;
}

export function defaultExpenseCategories(lang: Language = getLanguage()): Category[] {
  return EXPENSE_DEFS.map((def) => ({ id: def.id, name: defaultName(def.id, lang), type: 'expense' as const, icon: def.icon, color: def.color }));
}

export function defaultIncomeCategories(lang: Language = getLanguage()): Category[] {
  return INCOME_DEFS.map((def) => ({ id: def.id, name: defaultName(def.id, lang), type: 'income' as const, icon: def.icon, color: def.color }));
}

export function defaultTags(lang: Language = getLanguage()): Tag[] {
  return TAG_DEFS.map((def) => ({ id: def.id, name: defaultName(def.id, lang), color: def.color }));
}

export function DEFAULT_SETTINGS(mainCurrency = 'USD', lang: Language = getLanguage()): Settings {
  return {
    onboarded: false,
    userName: '',
    mainCurrency,
    enabledCurrencies: Array.from(new Set([mainCurrency, 'USD', 'EUR'])),
    btcInSats: false,
    rates: defaultRatesFor(mainCurrency),
    ratesUpdatedAt: null,
    ratesSource: '',
    theme: 'system',
    language: lang,
    virtualKeypad: true,
    decimalSeparator: 'auto',
    dateFormat: 'auto',
    driveClientId: '',
    driveAutoSync: true,
    driveLastSyncedAt: null,
    aiProvider: 'free',
    aiReceiptConsent: false,
    aiConsistencyConsent: false,
    aiEvaluationConsent: false,
    aiConsentVersion: AI_CONSENT_VERSION,
    aiOwnBaseUrl: '',
    aiOwnApiKey: '',
    aiOwnModel: '',
    backupIncludeAiKeys: false,
    sampleDataActive: false,
    appLockEnabled: false,
    appLockPinHash: '',
    appLockPinSalt: '',
    appLockPasskey: false,
    appLockAutoLockMs: AUTO_LOCK_DELAY_MS,
    hideValuesByDefault: true,
    driveReconnectNoticeDismissed: false,
    driveSyncPaused: false,
    dataUpdatedAt: null,
  };
}

export function createInitialState(mainCurrency = 'USD', lang: Language = getLanguage()): AppState {
  return {
    version: 1,
    settings: DEFAULT_SETTINGS(mainCurrency, lang),
    accounts: [],
    categories: [...defaultExpenseCategories(lang), ...defaultIncomeCategories(lang)],
    tags: defaultTags(lang),
    entries: [],
    budgets: [],
    recurring: [],
    receipts: [],
    imports: [],
    assets: [],
    operations: [],
  };
}

export function defaultAccounts(mainCurrency: string, lang: Language = getLanguage()): Account[] {
  return [
    { id: 'acc-cash', name: defaultName('acc-cash', lang), type: 'cash', currency: mainCurrency, initialBalance: 0, color: '#1E9E6A', icon: '💵' },
    { id: 'acc-bank', name: defaultName('acc-bank', lang), type: 'checking', currency: mainCurrency, initialBalance: 0, color: '#2F6FED', icon: '🏦' },
  ];
}

function dateInMonth(monthKey: string, day: number, maxDay?: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const last = maxDay ? Math.min(maxDay, daysInMonth(year, month - 1)) : daysInMonth(year, month - 1);
  const safeDay = Math.max(1, Math.min(day, last));
  return `${monthKey}-${String(safeDay).padStart(2, '0')}`;
}

export function createSampleData(mainCurrency: string, lang: Language = getLanguage()): Pick<AppState, 'accounts' | 'entries' | 'budgets' | 'recurring' | 'assets' | 'operations'> {
  const now = Date.now();
  const today = todayISO();
  const m0 = currentMonthKey();
  const m1 = addMonthsToKey(m0, -1);
  const m2 = addMonthsToKey(m0, -2);
  const todayDay = Number(today.slice(8, 10));

  const accounts: Account[] = [
    { id: 'acc-cash', name: defaultName('acc-cash', lang), type: 'cash', currency: mainCurrency, initialBalance: 150, color: '#1E9E6A', icon: '💵' },
    { id: 'acc-bank', name: defaultName('acc-bank', lang), type: 'checking', currency: mainCurrency, initialBalance: 2500, color: '#2F6FED', icon: '🏦' },
    { id: 'acc-card', name: defaultName('acc-card', lang), type: 'credit', currency: mainCurrency, initialBalance: 0, color: '#2452B8', icon: '💳' },
    { id: 'acc-invest', name: defaultName('acc-invest', lang), type: 'investment', currency: mainCurrency, initialBalance: 12000, color: '#7B4BD6', icon: '📊' },
  ];

  let counter = 0;
  const entries: Entry[] = [];
  const add = (
    date: string,
    type: Entry['type'],
    amount: number,
    accountId: string,
    categoryId: string | null,
    descriptionKey: MessageKey,
    tags: string[] = [],
    extra: Partial<Entry> = {},
  ) => {
    counter++;
    entries.push({
      id: `sample-${counter}`,
      type,
      amount,
      currency: mainCurrency,
      accountId,
      categoryId: categoryId ?? undefined,
      date,
      description: translate(lang, descriptionKey),
      tags,
      rate: 1,
      createdAt: now - counter * 1000,
      updatedAt: now - counter * 1000,
      ...extra,
    });
  };

  const cur = (day: number) => dateInMonth(m0, day, todayDay);
  add(cur(1), 'income', 5200, 'acc-bank', 'i-salary', 'sample.salary');
  add(cur(2), 'expense', 1500, 'acc-bank', 'c-housing', 'sample.rent');
  add(cur(3), 'expense', 380.5, 'acc-card', 'c-groceries', 'sample.monthlyGroceries', ['t-family']);
  add(cur(5), 'expense', 42.9, 'acc-cash', 'c-food', 'sample.lunch', ['t-work']);
  add(cur(7), 'expense', 28.7, 'acc-card', 'c-transport', 'sample.rideApp');
  add(cur(9), 'income', 850, 'acc-bank', 'i-freelance', 'sample.freelance', ['t-work']);
  add(cur(10), 'expense', 163.4, 'acc-bank', 'c-utilities', 'sample.electricity');
  add(cur(12), 'expense', 70, 'acc-card', 'c-entertainment', 'sample.cinema', ['t-friends']);
  add(cur(13), 'expense', 89.3, 'acc-cash', 'c-health', 'sample.pharmacy');
  add(cur(14), 'expense', 129.8, 'acc-card', 'c-restaurants', 'sample.familyDinner', ['t-family']);
  add(cur(16), 'expense', 39.9, 'acc-card', 'c-entertainment', 'sample.streaming');
  add(cur(18), 'transfer', 300, 'acc-bank', null, 'sample.savingsTransfer', [], { toAccountId: 'acc-cash', toAmount: 300 });

  add(dateInMonth(m1, 1), 'income', 5200, 'acc-bank', 'i-salary', 'sample.salary');
  add(dateInMonth(m1, 2), 'expense', 1500, 'acc-bank', 'c-housing', 'sample.rent');
  add(dateInMonth(m1, 4), 'expense', 410.2, 'acc-card', 'c-groceries', 'sample.supermarket', ['t-family']);
  add(dateInMonth(m1, 8), 'expense', 96, 'acc-card', 'c-restaurants', 'sample.restaurant', ['t-friends']);
  add(dateInMonth(m1, 11), 'expense', 210, 'acc-card', 'c-transport', 'sample.fuel');
  add(dateInMonth(m1, 14), 'expense', 158.3, 'acc-bank', 'c-utilities', 'sample.houseBills');
  add(dateInMonth(m1, 17), 'expense', 110, 'acc-card', 'c-entertainment', 'sample.concert');
  add(dateInMonth(m1, 20), 'expense', 65, 'acc-cash', 'c-health', 'sample.doctor');
  add(dateInMonth(m1, 23), 'expense', 220, 'acc-card', 'c-clothing', 'sample.sneakers');
  add(dateInMonth(m1, 25), 'income', 320, 'acc-bank', 'i-refund', 'sample.refund');

  add(dateInMonth(m2, 1), 'income', 5000, 'acc-bank', 'i-salary', 'sample.salary');
  add(dateInMonth(m2, 2), 'expense', 1500, 'acc-bank', 'c-housing', 'sample.rent');
  add(dateInMonth(m2, 5), 'expense', 395, 'acc-card', 'c-groceries', 'sample.supermarket');
  add(dateInMonth(m2, 10), 'expense', 180, 'acc-card', 'c-transport', 'sample.transport');
  add(dateInMonth(m2, 13), 'expense', 149, 'acc-bank', 'c-utilities', 'sample.houseBills');
  add(dateInMonth(m2, 18), 'expense', 180, 'acc-card', 'c-education', 'sample.onlineCourse');
  add(dateInMonth(m2, 22), 'expense', 95, 'acc-card', 'c-entertainment', 'sample.leisure');

  const budgets: Budget[] = [
    { id: 'bg-overall', categoryId: null, amount: 4500, startMonth: m2, endMonth: null, createdAt: now - 5000 },
    { id: 'bg-groceries', categoryId: 'c-groceries', amount: 500, startMonth: m2, endMonth: null, createdAt: now - 4000 },
    { id: 'bg-entertainment', categoryId: 'c-entertainment', amount: 150, startMonth: m1, endMonth: null, createdAt: now - 3000 },
    { id: 'bg-transport', categoryId: 'c-transport', amount: 250, startMonth: m1, endMonth: null, createdAt: now - 2000 },
  ];

  const nextMonth = addMonthsToKey(m0, 1);
  const nextMonth2 = addMonthsToKey(m0, 2);
  const recurring: Recurring[] = [
    {
      id: 'rc-salary',
      type: 'income',
      amount: 5200,
      currency: mainCurrency,
      accountId: 'acc-bank',
      categoryId: 'i-salary',
      description: translate(lang, 'sample.salary'),
      tags: [],
      frequency: 'monthly',
      interval: 1,
      startDate: dateInMonth(nextMonth, 5),
      endDate: null,
      nextDate: dateInMonth(nextMonth, 5),
      active: true,
      createdAt: now - 1000,
    },
    {
      id: 'rc-rent',
      type: 'expense',
      amount: 1500,
      currency: mainCurrency,
      accountId: 'acc-bank',
      categoryId: 'c-housing',
      description: translate(lang, 'sample.rent'),
      tags: [],
      frequency: 'monthly',
      interval: 1,
      startDate: dateInMonth(nextMonth, 2),
      endDate: null,
      nextDate: dateInMonth(nextMonth, 2),
      active: true,
      createdAt: now - 900,
    },
    {
      id: 'rc-streaming',
      type: 'expense',
      amount: 39.9,
      currency: mainCurrency,
      accountId: 'acc-card',
      categoryId: 'c-entertainment',
      description: translate(lang, 'sample.streaming'),
      tags: [],
      frequency: 'monthly',
      interval: 1,
      startDate: dateInMonth(nextMonth2, 16),
      endDate: null,
      nextDate: dateInMonth(nextMonth2, 16),
      active: true,
      createdAt: now - 800,
    },
  ];

  return { accounts, entries, budgets, recurring, ...createSampleInvestments(mainCurrency, lang, now) };
}

/** A few months of history, so that every view of the Investments menu has something to show. */
function createSampleInvestments(currency: string, lang: Language, now: number): Pick<AppState, 'assets' | 'operations'> {
  const today = todayISO();
  const month = (back: number) => addMonthsToKey(currentMonthKey(), -back);
  const assets: InvestmentAsset[] = [];
  const operations: InvestmentOperation[] = [];
  const asset = (id: string, kind: InvestmentAsset['kind'], prices: number[], extra: Partial<InvestmentAsset> = {}): InvestmentAsset => {
    const next: InvestmentAsset = {
      id,
      kind,
      name: defaultName(id, lang),
      currency,
      accountId: 'acc-invest',
      // The last price is the one of the current month.
      prices: prices.map((price, index) => ({ date: monthEnd(month(prices.length - 1 - index), today), price, manual: true })),
      createdAt: now,
      updatedAt: now,
      ...extra,
    };
    assets.push(next);
    return next;
  };
  const operate = (target: InvestmentAsset, kind: InvestmentOperation['kind'], date: string, quantity: number, unitPrice: number, fees = 0) => {
    const income = kind === 'proceeds';
    const id = `sample-op-${operations.length + 1}`;
    const trade = { quantity: income ? 0 : quantity, unitPrice: income ? 0 : unitPrice, total: roundAmount(quantity * unitPrice, currency) };
    operations.push(buildOperation({ id, asset: target, kind, accountId: 'acc-invest', cashCurrency: currency, date, trade, fees, rates: {}, extra: { proceedsKind: target.kind === 'reit' ? 'rent' : 'dividend' }, now: now - 1000 + operations.length }));
  };

  const etf = asset('sample-asset-etf', 'etf', [100, 103, 101, 106, 110, 112]);
  operate(etf, 'buy', dateInMonth(month(5), 6), 30, 100, 4);
  operate(etf, 'buy', dateInMonth(month(2), 6), 10, 105, 2);
  const deposit = asset('sample-asset-deposit', 'deposit', [1, 1.007, 1.014, 1.021, 1.028, 1.035], { interestRate: 8.5, maturity: dateInMonth(month(-12), 15) });
  operate(deposit, 'buy', dateInMonth(month(5), 15), 3000, 1);
  const reit = asset('sample-asset-reit', 'reit', [96, 97, 95, 98]);
  operate(reit, 'buy', dateInMonth(month(3), 10), 15, 95, 2);
  operate(reit, 'proceeds', dateInMonth(month(2), 14), 15, 0.8);
  operate(reit, 'proceeds', dateInMonth(month(1), 14), 15, 0.85);
  const stock = asset('sample-asset-stock', 'stock', [40, 43, 47, 46]);
  operate(stock, 'buy', dateInMonth(month(4), 8), 25, 40, 3);
  operate(stock, 'redeem', dateInMonth(month(1), 20), 25, 46.5, 3);
  return { assets: withClosings(assets, operations), operations };
}

export function sampleState(mainCurrency: string, lang: Language = getLanguage()): AppState {
  const base = createInitialState(mainCurrency, lang);
  const sample = createSampleData(mainCurrency, lang);
  return {
    ...base,
    settings: { ...base.settings, onboarded: true, sampleDataActive: true, userName: translate(lang, 'sample.userName') },
    ...sample,
  };
}

export function localizeState(state: AppState, lang: Language): AppState {
  let changed = false;

  const localizeName = (id: string, current: string): string => {
    const names = DEFAULT_NAMES[id];
    if (!names) return current;
    if (!Object.values(names).includes(current)) return current;
    return names[lang];
  };

  const localizeDescription = (id: string, current: string, keys: Record<string, MessageKey>): string => {
    const key = keys[id];
    if (!key) return current;
    const variants = LANGUAGES.map((code) => translate(code, key));
    if (!variants.includes(current)) return current;
    return translate(lang, key);
  };

  const accounts = state.accounts.map((account) => {
    const name = localizeName(account.id, account.name);
    if (name === account.name) return account;
    changed = true;
    return { ...account, name };
  });

  const categories = state.categories.map((category) => {
    const name = localizeName(category.id, category.name);
    if (name === category.name) return category;
    changed = true;
    return { ...category, name };
  });

  const tags = state.tags.map((tag) => {
    const name = localizeName(tag.id, tag.name);
    if (name === tag.name) return tag;
    changed = true;
    return { ...tag, name };
  });

  const entries = state.entries.map((entry) => {
    const description = localizeDescription(entry.id, entry.description, SAMPLE_ENTRY_KEYS);
    if (description === entry.description) return entry;
    changed = true;
    return { ...entry, description };
  });

  const recurring = state.recurring.map((rec) => {
    const description = localizeDescription(rec.id, rec.description, SAMPLE_RECURRING_KEYS);
    if (description === rec.description) return rec;
    changed = true;
    return { ...rec, description };
  });

  const assets = state.assets.map((asset) => {
    const name = localizeName(asset.id, asset.name);
    if (name === asset.name) return asset;
    changed = true;
    return { ...asset, name };
  });

  if (!changed) return state;
  return { ...state, accounts, categories, tags, entries, recurring, assets };
}

export function nextOccurrenceAfter(day: number, frequency: 'daily' | 'weekly' | 'monthly' | 'yearly' = 'monthly'): string {
  const today = todayISO();
  if (frequency === 'daily') return addDays(today, 1);
  if (frequency === 'weekly') return addDays(today, 7);
  const month = currentMonthKey();
  const candidate = dateInMonth(month, day);
  if (candidate > today) return candidate;
  return dateInMonth(addMonthsToKey(month, 1), day);
}
