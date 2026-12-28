import type { Language } from './lib/i18n';

export type EntryType = 'expense' | 'income' | 'transfer';

export type EntryStatus = 'pending' | 'confirmed' | 'not_done';

export type ThemeMode = 'system' | 'light' | 'dark';

export type AccountType = 'cash' | 'checking' | 'savings' | 'credit' | 'investment' | 'other';

export type RepeatFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export type AiProvider = 'own' | 'free';

export type FeeMode = 'add' | 'deduct';

export type StatementKind = 'bank' | 'credit';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  initialBalance: number;
  color: string;
  icon: string;
  archived?: boolean;
  statementClosingDay?: number;
  paymentDueDay?: number;
  linkedAccountId?: string;
  lastScheduledInvoice?: string;
}

export interface Category {
  id: string;
  name: string;
  type: 'expense' | 'income';
  icon: string;
  color: string;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
}

export interface Entry {
  id: string;
  type: EntryType;
  amount: number;
  currency: string;
  accountId: string;
  toAccountId?: string;
  toAmount?: number;
  categoryId?: string;
  date: string;
  description: string;
  tags: string[];
  location?: string;
  rate: number;
  opCurrency?: string;
  opAmount?: number;
  fee?: number;
  feeMode?: FeeMode;
  toCurrency?: string;
  toOpAmount?: number;
  rateDate?: string;
  rateSource?: string;
  recurringId?: string;
  receiptId?: string;
  importRef?: string;
  importId?: string;
  installmentGroupId?: string;
  installmentNumber?: number;
  installmentCount?: number;
  invoiceKey?: string;
  status?: EntryStatus;
  createdAt: number;
  updatedAt: number;
}

export interface Budget {
  id: string;
  categoryId: string | null;
  amount: number;
  startMonth: string;
  endMonth?: string | null;
  createdAt: number;
}

export interface Recurring {
  id: string;
  type: EntryType;
  amount: number;
  currency: string;
  opCurrency?: string;
  opAmount?: number;
  fee?: number;
  feeMode?: FeeMode;
  toCurrency?: string;
  toOpAmount?: number;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  description: string;
  tags: string[];
  frequency: RepeatFrequency;
  interval: number;
  occurrenceCount?: number;
  startDate: string;
  endDate?: string | null;
  nextDate: string;
  active: boolean;
  createdAt: number;
}

export interface ReceiptItem {
  description: string;
  total?: number;
}

export interface Receipt {
  id: string;
  createdAt: number;
  updatedAt: number;
  merchant: string;
  date: string;
  total: number | null;
  currency: string;
  taxId?: string;
  categoryId?: string;
  items: ReceiptItem[];
  notes?: string;
  source: 'ai' | 'manual';
}

export interface ImportRecord {
  id: string;
  fileName: string;
  accountId: string;
  kind: StatementKind;
  format: 'ofx' | 'csv';
  count: number;
  importedAt: number;
}

export interface Settings {
  onboarded: boolean;
  userName: string;
  mainCurrency: string;
  enabledCurrencies: string[];
  btcInSats: boolean;
  rates: Record<string, number>;
  ratesUpdatedAt: number | null;
  ratesSource: string;
  theme: ThemeMode;
  language: Language;
  virtualKeypad: boolean;
  driveClientId: string;
  driveAutoSync: boolean;
  driveLastSyncedAt: number | null;
  aiProvider: AiProvider;
  aiReceiptConsent: boolean;
  aiConsistencyConsent: boolean;
  aiEvaluationConsent: boolean;
  aiOwnBaseUrl: string;
  aiOwnApiKey: string;
  aiOwnModel: string;
  backupIncludeAiKeys: boolean;
  sampleDataActive: boolean;
  appLockEnabled: boolean;
  appLockPinHash: string;
  appLockPinSalt: string;
  appLockBiometric: boolean;
  appLockCredentialId: string;
  appLockAutoLockMs: number;
  hideValuesByDefault: boolean;
  driveReconnectNoticeDismissed: boolean;
  dataUpdatedAt: number | null;
}

export interface AppState {
  version: number;
  settings: Settings;
  accounts: Account[];
  categories: Category[];
  tags: Tag[];
  entries: Entry[];
  budgets: Budget[];
  recurring: Recurring[];
  receipts: Receipt[];
  imports: ImportRecord[];
}
