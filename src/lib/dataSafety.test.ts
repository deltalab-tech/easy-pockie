import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Account, AppState, Entry, Recurring } from '../types';
import { createInitialState, defaultAccounts } from '../data/defaults';
import { clearLockAttempts, loadLockAttempts, registerFailedAttempt } from './appLock';
import { AI_CONSENT_VERSION, aiConsentMessage } from './ai';
import { backupFileName, buildBackupSnapshot, rebaseRates, restoreBackupSecrets } from './backup';
import { buildCashflow } from './cashflow';
import { adjustClosedInvoices, applyDueCardInvoices, dueDateForClosing, invoiceAdjustments } from './creditCard';
import { DriveError, driveSource, remoteChangedElsewhere, uploadBackupToDrive } from './drive';
import { deleteEntries, deleteImport, postRecurringNow, previewRecurringPause, rescheduleRecurringState, upsertEntries, withEntryStatus } from './entryActions';
import { setLanguage, type Language } from './i18n';
import { assignImportRefs, isAlreadyImported, parseStatement } from './importers';
import { LEGACY_DRIVE_BACKUP_NAME } from './legacyNames';
import { ProfilePersistence, type OverflowStorage } from './persistence';
import { DRIVE_SESSION_PREFIX, LOCK_ATTEMPTS_PREFIX, PROFILES_INDEX_KEY, legacyKey, loadProfiles, readProfilesIndex, userStateKey } from './profiles';
import { applyDueRecurring, recurringEntriesForRange, upcomingOccurrences } from './recurring';
import { sanitizeState } from './state';
import { accountBalance, entriesToCsv } from './stats';

function makeState(patch: Partial<AppState> = {}): AppState {
  const state = createInitialState('BRL', 'pt');
  state.settings.onboarded = true;
  return { ...state, accounts: defaultAccounts('BRL', 'pt'), ...patch };
}

let counter = 0;
function makeEntry(patch: Partial<Entry>): Entry {
  return {
    id: `e${++counter}`, type: 'expense', amount: 10, currency: 'BRL', accountId: 'card', date: '2026-01-05', description: 'x',
    tags: [], rate: 1, status: 'confirmed', createdAt: 1, updatedAt: 1, ...patch,
  };
}

function memoryStorage(limit = Infinity) {
  const data = new Map<string, string>();
  return {
    data,
    limit,
    getItem(key: string) { return data.get(key) ?? null; },
    setItem(key: string, value: string) {
      if (value.length > this.limit) throw new Error('QuotaExceededError');
      data.set(key, value);
    },
    removeItem(key: string) { data.delete(key); },
  };
}

function memoryOverflow(): OverflowStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: async (key) => data.get(key) ?? null,
    put: async (key, value) => { data.set(key, value); },
    delete: async (key) => { data.delete(key); },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('backup', () => {
  it('names files with the local date and time', () => {
    expect(backupFileName(new Date(2026, 0, 2, 3, 4, 5))).toBe('easy-pockie-backup-2026-01-02-03-04-05.json');
  });

  it('leaves exchange rates out and keeps the ones on the device when restoring', () => {
    const current = makeState();
    current.settings.rates = { BRL: 1, USD: 5, EUR: 6 };
    const snapshot = buildBackupSnapshot(current);
    expect(snapshot.settings.rates).toEqual({});
    expect(snapshot.settings.ratesUpdatedAt).toBeNull();
    const incoming = sanitizeState(JSON.parse(JSON.stringify(snapshot)))!;
    expect(restoreBackupSecrets(incoming, current).settings.rates).toEqual({ BRL: 1, USD: 5, EUR: 6 });
    incoming.settings.mainCurrency = 'USD';
    expect(restoreBackupSecrets(incoming, current).settings.rates).toEqual({ BRL: 0.2, USD: 1, EUR: 1.2 });
    expect(rebaseRates({}, 'USD').USD).toBe(1);
  });

  it('never sends the saved key to an address that came from a file', () => {
    const current = makeState();
    Object.assign(current.settings, { aiProvider: 'own', aiOwnApiKey: 'secret', aiOwnBaseUrl: 'https://good.example/v1', aiOwnModel: 'm', aiReceiptConsent: true });
    const incoming = makeState();
    Object.assign(incoming.settings, { aiProvider: 'own', aiOwnBaseUrl: 'https://evil.example/v1', aiReceiptConsent: true });
    const kept = restoreBackupSecrets(incoming, current).settings;
    expect([kept.aiOwnBaseUrl, kept.aiOwnApiKey]).toEqual(['https://good.example/v1', 'secret']);
    incoming.settings.aiOwnApiKey = 'other';
    const replaced = restoreBackupSecrets(incoming, current).settings;
    expect([replaced.aiOwnBaseUrl, replaced.aiOwnApiKey, replaced.aiReceiptConsent]).toEqual(['https://evil.example/v1', 'other', false]);
  });

  it('survives malformed backups by dropping unusable records', () => {
    const good = makeEntry({ id: 'ok' });
    const clean = sanitizeState({
      settings: { onboarded: true },
      accounts: [null, { id: 'a' }],
      categories: [5, { id: 'c' }],
      tags: [null],
      entries: [{}, null, { ...good, tags: null }],
      budgets: [{ id: 'b' }],
      recurring: [{ id: 'r' }],
      receipts: [null, { id: 'rc', items: [null] }],
      imports: [3],
    })!;
    expect(clean.accounts).toMatchObject([{ id: 'a', type: 'other', initialBalance: 0 }]);
    expect(clean.categories).toMatchObject([{ id: 'c', name: 'c' }]);
    expect(clean.entries).toMatchObject([{ id: 'ok', tags: [] }]);
    expect([clean.tags, clean.budgets, clean.recurring, clean.imports]).toEqual([[], [], [], []]);
    expect(clean.receipts).toMatchObject([{ id: 'rc', items: [] }]);
  });
});

describe('Google Drive backup', () => {
  const remote = { id: 'f1', modifiedTime: '2026-01-01T00:00:00.000Z' };

  function mockDrive(files: unknown[]) {
    const calls: Array<{ url: string; method?: string; body?: string }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method, body: init.body as string });
      const json = url.includes('/upload/') ? { id: 'f1', modifiedTime: '2026-01-02T00:00:00.000Z' } : { files };
      return new Response(JSON.stringify(json));
    });
    return calls;
  }

  it('updates and renames the single file, finding the old name too', async () => {
    const calls = mockDrive([remote]);
    const saved = await uploadBackupToDrive('t', '{"a":1}');
    expect(decodeURIComponent(calls[0].url)).toContain(LEGACY_DRIVE_BACKUP_NAME);
    expect(calls[1]).toMatchObject({ method: 'PATCH' });
    expect(calls[1].body).toMatch(/"name":"easy-pockie-backup-\d{4}(-\d\d){5}\.json"/);
    expect(calls[1].body).toContain('{"a":1}');
    expect(saved.modifiedTime).toBe(Date.parse('2026-01-02T00:00:00.000Z'));
  });

  it('creates the file when there is none', async () => {
    const calls = mockDrive([]);
    await uploadBackupToDrive('t', '{}');
    expect(calls[1]).toMatchObject({ method: 'POST' });
    expect(calls[1].body).toContain('appDataFolder');
  });

  it('refuses to overwrite a backup sent by another device', async () => {
    const calls = mockDrive([remote]);
    const known = { driveLastSyncedAt: 5, driveRemoteModifiedAt: 7 };
    await expect(uploadBackupToDrive('t', '{}', (file) => !remoteChangedElsewhere(file, known))).rejects.toBeInstanceOf(DriveError);
    expect(calls).toHaveLength(1);
  });

  it('recognizes its own last upload', () => {
    const file = { id: 'f', modifiedTime: 1_000_000 };
    expect(remoteChangedElsewhere(file, { driveLastSyncedAt: 1, driveRemoteModifiedAt: 1_000_000 })).toBe(false);
    expect(remoteChangedElsewhere(file, { driveLastSyncedAt: 990_000 })).toBe(false);
    expect(remoteChangedElsewhere(file, { driveLastSyncedAt: 500_000 })).toBe(true);
    expect(remoteChangedElsewhere(file, { driveLastSyncedAt: null })).toBe(true);
    const items = new Map<string, string>();
    const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
    const source = driveSource(storage, 'u1');
    expect(driveSource(storage, 'u1')).toBe(source);
    // An upload whose answer was lost is still recognized; one by another user of this browser is not.
    expect(remoteChangedElsewhere({ ...file, source }, { driveLastSyncedAt: 1, driveRemoteModifiedAt: 5 }, source)).toBe(false);
    expect(remoteChangedElsewhere({ ...file, source }, { driveLastSyncedAt: 1, driveRemoteModifiedAt: 5 }, driveSource(storage, 'u2'))).toBe(true);
  });
});

describe('saving', () => {
  it('uses the larger storage when localStorage is full and goes back when it fits', async () => {
    const local = memoryStorage();
    const overflow = memoryOverflow();
    const persistence = new ProfilePersistence(local, overflow);
    const state = makeState();
    expect(await persistence.save('u', state)).toBe('saved');
    local.limit = 10;
    const changed = { ...state, entries: [makeEntry({ id: 'new', updatedAt: 99 })] };
    expect(await persistence.save('u', changed)).toBe('overflow');
    expect(local.data.has(userStateKey('u'))).toBe(false);
    expect((await new ProfilePersistence(local, overflow).load('u'))?.entries).toHaveLength(1);
    local.limit = Infinity;
    expect(await persistence.save('u', changed)).toBe('saved');
    expect(overflow.data.size).toBe(0);
    expect(local.data.has(userStateKey('u'))).toBe(true);
  });

  it('keeps the last of several quick changes', async () => {
    const local = memoryStorage(10);
    const persistence = new ProfilePersistence(local, memoryOverflow());
    await Promise.all([1, 2, 3].map((amount) => persistence.save('u', makeState({ entries: [makeEntry({ amount, updatedAt: amount })] }))));
    expect((await persistence.load('u'))?.entries[0].amount).toBe(3);
  });

  it('reports a failure when nothing can be written, keeping the previous copy', async () => {
    const local = memoryStorage();
    const overflow = memoryOverflow();
    overflow.put = async () => { throw new Error('full'); };
    const persistence = new ProfilePersistence(local, overflow);
    await persistence.save('u', makeState());
    local.limit = 10;
    expect(await persistence.save('u', makeState())).toBe('failed');
    expect(await persistence.load('u')).not.toBeNull();
  });

  it('reports unreadable profiles instead of dropping them', () => {
    const local = memoryStorage();
    local.setItem(PROFILES_INDEX_KEY, JSON.stringify({ version: 1, activeUserId: null, order: ['a', 'b'] }));
    local.setItem(userStateKey('a'), JSON.stringify(makeState()));
    local.setItem(userStateKey('b'), '{"broken');
    const loaded = loadProfiles(local);
    expect(loaded.users.map((user) => user.id)).toEqual(['a']);
    expect(loaded.unreadableIds).toEqual(['b']);
  });

  describe('names from older versions', () => {
    const seedLegacy = (local: ReturnType<typeof memoryStorage>, states: Record<string, string>) => {
      local.setItem(legacyKey(PROFILES_INDEX_KEY), JSON.stringify({ version: 1, activeUserId: Object.keys(states)[0], order: Object.keys(states) }));
      for (const [id, value] of Object.entries(states)) local.setItem(legacyKey(userStateKey(id)), value);
    };
    const stateWith = (amount: number, updatedAt: number) => JSON.stringify(makeState({ entries: [makeEntry({ amount, updatedAt })] }));

    it('renames everything saved for every user, even with no room for two copies', () => {
      const local = memoryStorage();
      seedLegacy(local, { a: stateWith(5, 1), b: '{"broken' });
      local.setItem(legacyKey(`${DRIVE_SESSION_PREFIX}a`), 'session');
      local.setItem(legacyKey(`${LOCK_ATTEMPTS_PREFIX}a`), 'attempts');
      const original = new Map(local.data);
      local.limit = [...original].reduce((sum, [key, value]) => sum + key.length + value.length, 0);
      const loaded = loadProfiles(local);
      expect(loaded).toMatchObject({ activeUserId: 'a', unreadableIds: ['b'] });
      expect(loaded.users[0].state.entries[0].amount).toBe(5);
      expect(local.data.size).toBe(original.size);
      for (const [key, value] of original) {
        expect(local.data.has(key)).toBe(false);
        expect([...local.data.values()]).toContain(value);
      }
      expect(loadProfiles(local).users).toHaveLength(1);
    });

    it('still reads the old names when nothing can be written', () => {
      const local = memoryStorage();
      seedLegacy(local, { a: stateWith(5, 1) });
      const setItem = local.setItem;
      local.setItem = (key, value) => {
        if (!key.startsWith('financas')) throw new Error('blocked');
        setItem.call(local, key, value);
      };
      expect(loadProfiles(local).users[0].state.entries[0].amount).toBe(5);
      expect(readProfilesIndex(local)?.activeUserId).toBe('a');
      expect(local.data.size).toBe(2);
    });

    it('takes the newest data when a tab with the older version kept writing', () => {
      const local = memoryStorage();
      seedLegacy(local, { a: stateWith(5, 1), b: stateWith(6, 1) });
      loadProfiles(local);
      seedLegacy(local, { a: stateWith(7, 9e12), b: '{"broken', c: stateWith(8, 1) });
      const loaded = loadProfiles(local);
      expect(loaded.users.map((user) => [user.id, user.state.entries[0].amount])).toEqual([['a', 7], ['b', 6], ['c', 8]]);
    });

    it('renames data in the larger storage and removes both names', async () => {
      const local = memoryStorage();
      const overflow = memoryOverflow();
      await overflow.put(legacyKey(userStateKey('a')), stateWith(5, 1));
      const persistence = new ProfilePersistence(local, overflow);
      expect((await persistence.load('a'))?.entries[0].amount).toBe(5);
      expect([...overflow.data.keys()]).toEqual([userStateKey('a')]);
      await overflow.put(legacyKey(userStateKey('a')), stateWith(5, 1));
      local.setItem(legacyKey(userStateKey('a')), stateWith(5, 1));
      await persistence.remove('a');
      expect(local.data.size + overflow.data.size).toBe(0);
    });
  });

  it('remembers wrong PIN attempts and the waiting time across reloads', () => {
    const local = memoryStorage();
    for (let index = 0; index < 4; index++) registerFailedAttempt(local, 'u', 1000);
    expect(loadLockAttempts(local, 'u', 1000).failed).toBe(4);
    expect(registerFailedAttempt(local, 'u', 1000).blockedUntil).toBe(31_000);
    expect(loadLockAttempts(local, 'u', 5000).blockedUntil).toBe(31_000);
    expect(loadLockAttempts(local, 'u', 31_000).blockedUntil).toBe(0);
    clearLockAttempts(local, 'u');
    expect(local.data.size).toBe(0);
  });
});

describe('statement import', () => {
  it('recognizes a row without description imported in another language', () => {
    const parse = (lang: Language) => {
      setLanguage(lang);
      return parseStatement('date,description,amount\n2026-01-05,,-15.00', 'a.csv').transactions;
    };
    const [portuguese, english] = [parse('pt'), parse('en')];
    expect([portuguese[0].description, english[0].description]).toEqual(['Lançamento', 'Entry']);
    expect(assignImportRefs(english)).toEqual(assignImportRefs(portuguese));
    expect(assignImportRefs(english)).toEqual(assignImportRefs([{ date: '2026-01-05', amount: -15, description: 'Lançamento' }]));
  });

  it('suggests flipping signs only for card bills with positive purchases', () => {
    const bill = parseStatement('date,title,amount\n2026-01-05,Market,150.00\n2026-01-06,Uber,20.00\n2026-01-07,Payment,-90.00', 'credit card bill.csv');
    expect(bill).toMatchObject({ guessedKind: 'credit', invertSuggested: true });
    const usual = parseStatement('date,title,amount\n2026-01-05,Market,-150.00', 'credit card bill.csv');
    expect(usual.invertSuggested).toBe(false);
  });

  it('reads back its own CSV in every language', () => {
    const [from, to] = defaultAccounts('BRL', 'pt');
    const entries = [
      makeEntry({ accountId: from.id, amount: 50, description: 'Test', date: '2026-01-10' }),
      makeEntry({ accountId: from.id, type: 'income', amount: 70, description: 'Test', date: '2026-01-11' }),
      makeEntry({ accountId: from.id, toAccountId: to.id, type: 'transfer', amount: 30, description: 'Test', date: '2026-01-12' }),
    ];
    for (const lang of ['pt', 'en', 'es', 'de', 'fr', 'it'] as const) {
      const parsed = parseStatement(entriesToCsv(makeState({ entries }), lang), 'x.csv').transactions;
      expect(parsed.map((tx) => [tx.date, tx.amount, tx.description]), lang).toEqual([
        ['2026-01-10', -50, 'Test'], ['2026-01-11', 70, 'Test'], ['2026-01-12', -30, 'Test'],
      ]);
    }
  });

  it('uses one date order for the whole file', () => {
    const file = 'Date,Description,Amount\n03/04/2026,A,-1\n03/13/2026,B,-2';
    expect(parseStatement(file).transactions.map((tx) => tx.date)).toEqual(['2026-03-04', '2026-03-13']);
    const ambiguous = 'Date,Description,Amount\n03/04/2026,A,-1';
    expect(parseStatement(ambiguous)).toMatchObject({ dateOrder: 'dmy', transactions: [{ date: '2026-04-03' }] });
    expect(parseStatement(ambiguous, '', { dateOrder: 'mdy' }).transactions[0].date).toBe('2026-03-04');
    expect(parseStatement('Date,Description,Amount\n2026-04-03,A,-1').dateOrder).toBeUndefined();
  });

  it('keeps different OFX transactions that share an identifier', () => {
    const file = ['10.00', '20.00'].map((amount) => `<STMTTRN><DTPOSTED>20260101<TRNAMT>-${amount}<FITID>1</STMTTRN>`).join('');
    const { transactions } = parseStatement(`<OFX>${file}`, 'a.ofx');
    const refs = assignImportRefs(transactions);
    expect(new Set(refs).size).toBe(2);
    const legacy = [makeEntry({ importRef: 'ofx:1', date: '2026-01-01' })];
    expect(isAlreadyImported(transactions[0], refs[0], legacy)).toBe(true);
    expect(isAlreadyImported({ ...transactions[0], date: '2026-02-01' }, 'other', legacy)).toBe(false);
  });

  it('reads OFX amounts with three decimals', () => {
    const amounts = ['-12.345', '1234,56', '-1,234.56', '7'].map(
      (amount) => parseStatement(`<OFX><STMTTRN><DTPOSTED>20260101<TRNAMT>${amount}</STMTTRN>`, 'a.ofx').transactions[0].amount,
    );
    expect(amounts).toEqual([-12.345, 1234.56, -1234.56, 7]);
  });
});

describe('recurrences', () => {
  const rec: Recurring = {
    id: 'r', type: 'expense', amount: 100, currency: 'BRL', accountId: defaultAccounts('BRL', 'pt')[0].id, description: 'Rent', tags: [], frequency: 'monthly',
    interval: 1, startDate: '2026-01-10', nextDate: '2026-02-10', active: true, createdAt: 1,
  };
  const series = () => {
    const state = makeState({ recurring: [rec] });
    return { ...state, entries: recurringEntriesForRange(rec, state, '2026-01-10', '2026-01-10', 1) };
  };
  const february = (state: AppState) => state.entries.filter((entry) => entry.date.startsWith('2026-02'));

  it('does not bring back a deleted occurrence', () => {
    const state = series();
    const deleted = deleteEntries(state, february(state)[0].id, 'single');
    const saved = sanitizeState(JSON.parse(JSON.stringify(deleted)))!;
    expect(february(applyDueRecurring(saved, '2026-02-10').state)).toHaveLength(0);
    expect(applyDueRecurring(saved, '2026-03-10').state.entries.filter((entry) => entry.date === '2026-03-10')).toHaveLength(1);
    expect(upcomingOccurrences(saved.recurring, '2026-02-01', 20)).toHaveLength(0);
    expect(buildCashflow(saved, { today: '2026-01-15' }).upcoming.some((item) => item.date === '2026-02-10')).toBe(false);
  });

  it('does not duplicate a moved occurrence', () => {
    const state = series();
    const moved = upsertEntries(state, [{ ...february(state)[0], date: '2026-02-12' }]);
    expect(february(applyDueRecurring(moved, '2026-02-10').state).map((entry) => entry.date)).toEqual(['2026-02-12']);
    expect(buildCashflow(moved, { today: '2026-01-15' }).upcoming.filter((item) => item.date.startsWith('2026-02'))).toHaveLength(1);
  });

  it('posts the next occurrence early without repeating it later', () => {
    const posted = postRecurringNow(series(), 'r', '2026-01-20', 5);
    expect(posted.entries.find((entry) => entry.date === '2026-01-20')).toMatchObject({ status: 'confirmed', recurrenceDate: '2026-02-10' });
    expect(february(applyDueRecurring(posted, '2026-02-10').state)).toHaveLength(0);
  });

  it('keeps a moved occurrence when the recurrence is changed', () => {
    const state = series();
    const target = february(state)[0];
    const moved = upsertEntries(state, [{ ...target, date: '2026-02-12' }]);
    const next = rescheduleRecurringState(moved, { ...rec, occurrenceCount: 6 }, '2026-01-20', 5, target.id);
    expect(february(next).map((entry) => entry.date)).toEqual(['2026-02-12']);
  });

  it('keeps confirmed future entries when pausing and does not duplicate them when resuming', () => {
    const today = '2026-01-20';
    const state = series();
    const future = state.entries.filter((entry) => entry.recurringId === rec.id && entry.date > today);
    const confirmed = future[1];
    const start = { ...state, entries: state.entries.map((entry) => (entry.id === confirmed.id ? { ...entry, status: 'confirmed' as const } : entry)) };
    expect(previewRecurringPause(start.entries, rec.id, today)).toEqual({ count: future.length - 1, from: future[0].date });
    const paused = rescheduleRecurringState(start, { ...start.recurring[0], active: false }, today, 5);
    expect(paused.entries).toHaveLength(start.entries.length - future.length + 1);
    expect(paused.entries.find((entry) => entry.id === confirmed.id)?.status).toBe('confirmed');
    expect(previewRecurringPause(paused.entries, rec.id, today)).toBeNull();
    const resumed = rescheduleRecurringState(paused, { ...paused.recurring[0], active: true }, today, 6);
    expect(resumed.entries.filter((entry) => entry.date === confirmed.date).map((entry) => entry.id)).toEqual([confirmed.id]);
    expect(resumed.recurring[0].nextDate).toBe(future[0].date);
  });

  it('ends the series when deleting the following occurrences', () => {
    const state = series();
    const ended = deleteEntries(state, state.entries[2].id, 'following');
    expect(ended.entries).toHaveLength(2);
    expect(ended.recurring).toHaveLength(0);
  });
});

describe('closed card bills', () => {
  const bank = defaultAccounts('BRL', 'pt')[0];
  const card: Account = {
    id: 'card', name: 'Card', type: 'credit', currency: 'BRL', initialBalance: 0, color: '', icon: '',
    statementClosingDay: 10, paymentDueDay: 17, linkedAccountId: bank.id,
  };
  const closed = (patch: Partial<Account> = {}) =>
    applyDueCardInvoices(makeState({ accounts: [bank, { ...card, ...patch }], entries: [makeEntry({ id: 'buy', amount: 100 })] }), '2026-01-12', 5).state;
  const invoice = (state: AppState) => state.entries.find((entry) => entry.invoiceKey)!;

  it('finds the due date after the closing date', () => {
    expect(dueDateForClosing('2026-01-10', 17)).toBe('2026-01-17');
    expect(dueDateForClosing('2026-01-25', 5)).toBe('2026-02-05');
    expect(dueDateForClosing('2026-01-31', 31)).toBe('2026-02-28');
    expect(dueDateForClosing('2026-12-25', 5)).toBe('2027-01-05');
    expect(dueDateForClosing('2026-01-10')).toBe('2026-01-10');
  });

  it('schedules the period total from the linked account on the due date', () => {
    expect(invoice(closed())).toMatchObject({ type: 'transfer', amount: 100, accountId: bank.id, toAccountId: 'card', date: '2026-01-17', status: 'pending' });
    expect(invoice(closed({ paymentDueDay: 5 })).date).toBe('2026-02-05');
  });

  it('moves payments scheduled by older versions, but not edited or paid ones', () => {
    const state = closed();
    const old = { ...invoice(state), date: '2026-01-10' };
    const run = (entry: Entry) => invoice(applyDueCardInvoices(upsertEntries(state, [entry]), '2026-01-12').state).date;
    expect(run(old)).toBe('2026-01-17');
    expect(run({ ...old, status: 'confirmed' })).toBe('2026-01-10');
    expect(run({ ...old, updatedAt: 999 })).toBe('2026-01-10');
  });

  it('adds a late purchase to the paid bill and settles the card', () => {
    const paid = withEntryStatus(closed(), invoice(closed()).id, 'confirmed', 6);
    const state = { ...paid, entries: paid.entries.map((entry) => (entry.invoiceKey ? { ...entry, status: 'confirmed' as const } : entry)) };
    const next = upsertEntries(state, [makeEntry({ id: 'late', amount: 40, date: '2026-01-08' })]);
    expect(invoiceAdjustments(state.accounts, state.entries, next.entries)).toMatchObject([{ from: 100, to: 140, paid: true, closingDate: '2026-01-10' }]);
    const adjusted = adjustClosedInvoices(state, next);
    expect(invoice(adjusted)).toMatchObject({ amount: 140, toAmount: 140 });
    expect(accountBalance(adjusted.accounts[1], adjusted.entries)).toBe(0);
  });

  it('follows edits, removals and hand-edited payments', () => {
    const state = closed();
    const manual = upsertEntries(state, [{ ...invoice(state), amount: 90, toAmount: 90 }]);
    const result = (change: AppState) => invoice(adjustClosedInvoices(manual, change)).amount;
    expect(result(upsertEntries(manual, [makeEntry({ id: 'buy', amount: 130 })]))).toBe(120);
    expect(result(upsertEntries(manual, [makeEntry({ id: 'buy', amount: 100, description: 'name only' })]))).toBe(90);
    expect(result(deleteEntries(manual, 'buy', 'single'))).toBe(0);
    expect(result(withEntryStatus(manual, 'buy', 'not_done', 9))).toBe(0);
  });

  it('ignores the open period, other accounts and other invoices', () => {
    const state = closed();
    const none = (entry: Entry) => invoiceAdjustments(state.accounts, state.entries, upsertEntries(state, [entry]).entries);
    expect(none(makeEntry({ date: '2026-01-11' }))).toEqual([]);
    expect(none(makeEntry({ date: '2025-12-10' }))).toEqual([]);
    expect(none(makeEntry({ accountId: bank.id }))).toEqual([]);
  });

  it('keeps entries when only the import record is removed', () => {
    const state = makeState({ entries: [makeEntry({ id: 'a', importId: 'i' }), makeEntry({ id: 'b', importId: 'i' })] });
    const next = deleteImport(state, 'i', ['a']);
    expect(next.entries.map((entry) => [entry.id, entry.importId])).toEqual([['b', undefined]]);
  });
});

describe('cash flow by account', () => {
  it('counts transfers in and out of the selected account only', () => {
    const [from, to] = defaultAccounts('BRL', 'pt');
    const state = makeState({ entries: [makeEntry({ type: 'transfer', accountId: from.id, toAccountId: to.id, amount: 300, toAmount: 300 })] });
    const balance = (accountId?: string) => buildCashflow(state, { today: '2026-02-01', filters: { accountId } }).summary.balanceToday;
    expect(balance(from.id)).toBe(accountBalance(from, state.entries));
    expect(balance(to.id)).toBe(accountBalance(to, state.entries));
    expect(balance()).toBe(0);
  });
});

describe('AI consent', () => {
  it('names who receives the data', () => {
    const { settings } = makeState();
    expect(aiConsentMessage({ ...settings, aiProvider: 'free' }, 'analysis')).toMatch(/LLM7.*AI Horde.*Pollinations/s);
    expect(aiConsentMessage({ ...settings, aiProvider: 'own', aiOwnBaseUrl: 'https://api.example.com/v1' }, 'receipt')).toContain('api.example.com');
  });

  it('asks again when consent was given under the old notice', () => {
    const base = { accounts: [], entries: [], categories: [] };
    const consent = (settings: object) => sanitizeState({ ...base, settings })!.settings.aiReceiptConsent;
    expect(consent({ aiReceiptConsent: true })).toBe(false);
    expect(consent({ aiReceiptConsent: true, aiConsentVersion: AI_CONSENT_VERSION })).toBe(true);
  });
});
