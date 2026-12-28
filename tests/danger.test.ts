import { beforeAll, describe, expect, it } from 'vitest';
import initSqlJs, { SqlJsStatic } from 'sql.js';
import { MemoryFileStore, enc, dec } from '../src/core/files';
import { BudgetStore } from '../src/core/store';
import { attachEngine, computeYear, currentBalances } from '../src/core/budget';
import { newestBackup } from '../src/core/backup';
import { createSampleBudget } from '../src/core/sample';
import { GoogleDrive } from '../src/platform/drive';
import { MemoryKV, MemoryRemote, SyncedFileStore } from '../src/core/sync';

let SQL: SqlJsStatic;
beforeAll(async () => {
  SQL = await initSqlJs();
});
const opts = { today: () => '2026-12-28', setup: (s: BudgetStore) => { attachEngine(s); s.saveDelay = 1e6; } };

/** Bank 1000 opened in 2024, PPF off budget; entries in 2024, 2025 and 2026, a transfer and a split in 2025-03. */
async function budget(fs = new MemoryFileStore()) {
  const s = await BudgetStore.create(SQL, fs, 'Demo', opts);
  const cat = (n: string) => s.categories.find((c) => c.name === n)!.id;
  const bank = s.addAccount({ name: 'Bank', opening: 1000, openingDate: '2024-01-01' });
  const ppf = s.addAccount({ name: 'PPF', offBudget: true, opening: 500, openingDate: '2024-01-01' });
  for (const y of [2024, 2025, 2026]) {
    s.addTransaction({ accountId: bank.id, date: `${y}-02-01`, amount: 10000, categoryId: cat('Salary'), payee: 'Employer' });
    s.addTransaction({ accountId: bank.id, date: `${y}-04-01`, amount: -300, categoryId: cat('Groceries') });
  }
  s.addTransfer({ from: bank.id, to: ppf.id, date: '2025-03-05', amount: 2000, categoryId: cat('PPF') });
  s.addSplit({ accountId: bank.id, date: '2025-03-10', payee: 'Mart', notes: '', parts: [{ categoryId: cat('Groceries'), amount: -100 }, { categoryId: cat('Milk'), amount: -50 }] });
  s.setBudgeted('2025-03', cat('Groceries'), 700);
  s.setBudgeted('2025-04', cat('Groceries'), 800);
  await s.flush();
  return { s, fs, bank, ppf, cat };
}
const reopen = async (fs: MemoryFileStore, s: BudgetStore) => {
  await s.flush();
  const r = await BudgetStore.open(SQL, fs, s.info.id, opts);
  await r.loadAllYears();
  return r;
};

describe('danger zone: entries', () => {
  it('deletes a month with both transfer sides and split lines, and leaves the rest', async () => {
    const { s, fs, bank, ppf, cat } = await budget();
    const before = currentBalances(s);
    expect(s.periodEntries('2025-03').count).toBe(3); // two transfer sides + one split
    s.deleteEntries('2025-03', { balances: 'change', clearBudgets: true });
    const r = await reopen(fs, s);
    expect(r.allLoadedTx().length).toBe(6);
    expect(currentBalances(r)[bank.id]).toBe(before[bank.id] + 2150);
    expect(currentBalances(r)[ppf.id]).toBe(before[ppf.id] - 2000);
    expect(r.budgeted('2025-03', cat('Groceries'))).toBe(0);
    expect(r.budgeted('2025-04', cat('Groceries'))).toBe(800);
  });

  it('keep: today\'s balances stay the same after deleting a year, also after reopening', async () => {
    const { s, fs } = await budget();
    const before = currentBalances(s);
    s.deleteEntries('2025', { balances: 'keep' });
    expect(currentBalances(s)).toEqual(before);
    expect(currentBalances(await reopen(fs, s))).toEqual(before);
  });

  it('zero: balances are only the entries that are left', async () => {
    const { s, bank, ppf } = await budget();
    s.deleteEntries('2024', { balances: 'zero' });
    expect(currentBalances(s)[bank.id]).toBe(9700 + 9700 - 2000 - 150);
    expect(currentBalances(s)[ppf.id]).toBe(2000);
  });

  it('keep and zero also work when the first year has a stored opening (year import)', async () => {
    for (const mode of ['keep', 'zero'] as const) {
      const { s, bank } = await budget();
      s.openings.set(2024, { accounts: { [bank.id]: 1000 }, categories: {}, toBudget: 0, overspent: 0 });
      s.updateAccount(bank.id, { openingDate: '2023-05-01' });
      const before = currentBalances(s)[bank.id];
      s.deleteEntries('2025', { balances: mode });
      expect(currentBalances(s)[bank.id]).toBe(mode === 'keep' ? before : 19400);
    }
  });

  it('refuses a locked year and changes nothing', async () => {
    const { s } = await budget();
    s.updateSettings({ lockedYears: [2025] });
    const n = s.allLoadedTx().length;
    expect(() => s.deleteEntries('2025', { balances: 'keep' })).toThrow(/locked/);
    expect(() => s.deleteAllCategories('keep')).toThrow(/locked/);
    expect(() => s.startFromScratch('2026-12-01', {})).toThrow(/locked/);
    expect(s.allLoadedTx().length).toBe(n);
  });

  it('can be undone', async () => {
    const { s, fs } = await budget();
    const before = currentBalances(s), n = s.allLoadedTx().length;
    s.act(() => s.deleteEntries('2025', { balances: 'change', clearBudgets: true }));
    s.undo();
    const r = await reopen(fs, s);
    expect(r.allLoadedTx().length).toBe(n);
    expect(currentBalances(r)).toEqual(before);
  });
});

describe('danger zone: categories and starting again', () => {
  it('deletes all categories in each mode', async () => {
    for (const mode of ['keep', 'delete', 'starter'] as const) {
      const { s, bank } = await budget();
      const g = s.groups.length, bal = currentBalances(s)[bank.id], plans = structuredClone(s.plans);
      s.deleteAllCategories(mode);
      expect(s.groups.length).toBe(mode === 'delete' ? 0 : g);
      expect(s.categories.length > 0).toBe(mode === 'starter');
      expect(s.allLoadedTx().every((t) => t.categoryId === null)).toBe(true);
      expect([...s.budgets.values()].every((b) => b.size === 0)).toBe(true);
      expect(currentBalances(s)[bank.id]).toBe(bal);
      expect(s.plans).toEqual(plans);
    }
  });

  it('starts from scratch with chosen balances; To Budget is the on-budget money', async () => {
    const { s, fs, bank, ppf } = await budget();
    s.startFromScratch('2026-12-01', { [bank.id]: 5000, [ppf.id]: 900 });
    const r = await reopen(fs, s);
    expect(r.allLoadedTx()).toEqual([]);
    expect(currentBalances(r)).toEqual({ [bank.id]: 5000, [ppf.id]: 900 });
    expect(computeYear(r, 2026).months[11].toBudget).toBe(5000);
    expect(computeYear(r, 2026).months[10].toBudget).toBe(0);
    expect(r.categories.length).toBeGreaterThan(0);
  });
});

describe('undo and opening older years', () => {
  it('undoing a change made before an older year was opened does not empty that year', async () => {
    const { s, fs, cat } = await budget();
    const r = await BudgetStore.open(SQL, fs, s.info.id, opts);
    expect(r.tx.has(2024)).toBe(false);
    r.act(() => r.setBudgeted('2026-05', cat('Milk'), 100));
    await r.loadYear(2024);
    r.undo();
    expect((await reopen(fs, r)).tx.get(2024)!.length).toBe(2);
  });
});

describe('deleting files here, in Drive, or both', () => {
  const P = 'backups/a/daily/2025-01-01.zip';
  async function device(remote: MemoryRemote) {
    const local = new MemoryFileStore();
    const s = new SyncedFileStore(local, new MemoryKV());
    s.pushDelay = 60_000;
    await s.init();
    await s.connect(remote);
    return { s, local };
  }
  async function ready() {
    const remote = new MemoryRemote();
    const d = await device(remote);
    await d.s.write(P, enc('zip'));
    await d.s.sync();
    return { remote, ...d };
  }

  it('this computer only: Drive keeps its copy', async () => {
    const { s, local, remote } = await ready();
    await s.removeFrom([P], 'local');
    await s.sync();
    expect(await local.read(P)).toBeNull();
    expect(remote.get(P)).toBeTruthy();
    expect((await s.copies([P])).get(P)).toEqual({ local: false, remote: true });
    expect(dec((await s.read(P))!)).toBe('zip'); // still restorable from Drive
  });

  it('Drive only: the local copy stays and is not uploaded again', async () => {
    const { s, local, remote } = await ready();
    await s.removeFrom([P], 'remote');
    await s.sync();
    expect(remote.get(P)).toBeUndefined();
    expect(await local.read(P)).toBeTruthy();
  });

  it('both: gone everywhere at once; a folder removes everything in it', async () => {
    const { s, local, remote } = await ready();
    await s.write('budgets/a/budget.json', enc('{}'));
    await s.write('budgets/b/budget.json', enc('{}'));
    await s.sync();
    await s.removeFrom(['budgets/a', 'backups/a'], 'both');
    expect(await local.keys()).toEqual(['budgets/b/budget.json']);
    expect([...remote.files.values()].map((f) => f.path)).toEqual(['budgets/b/budget.json']);
  });

  it('asks to connect when Drive was used but is signed out', async () => {
    const { s, local } = await ready();
    s.disconnect();
    await expect(s.removeFrom([P], 'both')).rejects.toThrow(/Connect to Google Drive/);
    expect(await local.read(P)).toBeTruthy();
    await s.removeFrom([P], 'local');
    expect(await local.read(P)).toBeNull();
  });

  it('moves Google Drive files to the trash instead of deleting them for good', async () => {
    const g = new GoogleDrive();
    Object.assign(g, { token: 't', expires: Date.now() + 1e6 });
    const calls: [string, RequestInit][] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (u: string, i: RequestInit) => { calls.push([u, i]); return new Response('{}'); }) as typeof fetch;
    try {
      await g.remove('abc');
    } finally {
      globalThis.fetch = real;
    }
    expect(calls.length).toBe(1);
    expect(calls[0][1].method).toBe('PATCH');
    expect(calls[0][1].body).toBe('{"trashed":true}');
  });

  it('a discarded budget is not saved back', async () => {
    const { s, fs, cat } = await budget();
    s.setBudgeted('2026-05', cat('Milk'), 1);
    await s.discard();
    await fs.remove(s.dir);
    await s.flush();
    expect(fs.files.size).toBe(0);
  });

  it('finds the newest backup', () => {
    const b = (kind: 'daily' | 'yearly' | 'manual', name: string) => ({ kind, name, path: name });
    expect(newestBackup([b('yearly', '2025.zip'), b('daily', '2026-12-27.zip'), b('manual', '2026-12-27-10-00-00.zip')])!.kind).toBe('manual');
    expect(newestBackup([b('yearly', '2025.zip'), b('daily', '2025-06-01.zip')])!.kind).toBe('yearly');
  });
});

describe('sample budget flag', () => {
  it('is set on the sample, survives reopening and goes away after starting from scratch', async () => {
    const fs = new MemoryFileStore();
    const s = await createSampleBudget(SQL, fs, opts.setup);
    const r = await BudgetStore.open(SQL, fs, s.info.id, opts);
    expect(r.settings.sample).toBe(true);
    await r.loadAllYears();
    r.act(() => r.startFromScratch('2026-12-01', {}));
    expect((await reopen(fs, r)).settings.sample).toBeFalsy();
    r.undo();
    expect(r.settings.sample).toBe(true);
    expect((await budget()).s.settings.sample).toBeFalsy();
  });
});
