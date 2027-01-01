import { beforeAll, describe, expect, it } from 'vitest';
import initSqlJs, { SqlJsStatic } from 'sql.js';
import { MemoryFileStore } from '../src/core/files';
import { BudgetStore } from '../src/core/store';
import { attachEngine, clearBalance, closedWithMoney, computeYear, currentBalances, netWorthSeries, periodSummary, totals } from '../src/core/budget';

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const opts = (day: string) => ({ today: () => day, setup: (s: BudgetStore) => { attachEngine(s); s.saveDelay = 1e6; } });
const YEAR = Array.from({ length: 12 }, (_, i) => i);
const toBudget = (s: BudgetStore, y = 2027, m = 11) => computeYear(s, y).months[m].toBudget;
const reopen = async (fs: MemoryFileStore, s: BudgetStore, day = '2027-01-05') => { await s.flush(); return BudgetStore.open(SQL, fs, s.info.id, opts(day)); };
/** Everything that shows the user's on-budget money must agree. */
const agree = (s: BudgetStore, v: number) => {
  expect(totals(s).netWorthWithout).toBe(v);
  expect(netWorthSeries(s, 2027, false)[11]).toBe(v);
  expect(toBudget(s)).toBe(v);
};

/** Used in 2026 and opened again in 2027: an old account with 1000 and one entry of 500, plus an off-budget one. */
async function budget() {
  const fs = new MemoryFileStore();
  const a = await BudgetStore.create(SQL, fs, 'Demo', opts('2026-12-20'));
  const old = a.addAccount({ name: 'Salary account', opening: 1000, openingDate: '2026-03-01' });
  const ppf = a.addAccount({ name: 'PPF', offBudget: true, opening: 700, openingDate: '2026-03-01' });
  a.addTransaction({ accountId: old.id, date: '2026-04-01', amount: 500, categoryId: a.categories.find((c) => c.name === 'Salary')!.id });
  const s = await reopen(fs, a);
  return { fs, s, old: old.id, ppf: ppf.id };
}

describe('closing an account that has money', () => {
  it('left-over money in a closed account is not in any net worth, and is reported', async () => {
    const { s, old } = await budget();
    agree(s, 1500);
    s.updateAccount(old, { closed: true }); // how it was before 0.5.0
    const fresh = s.addAccount({ name: 'Salary account', opening: 3000, openingDate: '2027-01-01' });
    expect(s.accounts.filter((a) => a.primary)).toEqual([fresh]); // the closed one gives up the star
    expect([...closedWithMoney(s)]).toEqual([old]);
    expect(totals(s).netWorthWithout).toBe(3000);
    expect(netWorthSeries(s, 2027, false)[0]).toBe(3000);
    clearBalance(s, old, { how: 'adjust', date: '2027-01-02' });
    expect(closedWithMoney(s).size).toBe(0);
    agree(s, 3000);
  });

  it('adjust: one entry, not income or spending, past kept, survives saving and can be undone', async () => {
    const { fs, s, old } = await budget();
    await s.loadAllYears();
    const sums = () => { const { res: _, ...rest } = periodSummary(s, 2027, YEAR); return rest; };
    const income = sums();
    s.act(() => clearBalance(s, old, { how: 'adjust', date: '2027-01-02', close: true }));
    agree(s, 0);
    expect(sums()).toEqual(income);
    expect(netWorthSeries(s, 2026, false)[11]).toBe(1500);
    expect(s.payees.has('Balance adjustment')).toBe(false);
    const r = await reopen(fs, s);
    agree(r, 0);
    expect(r.account(old).closed).toBe(true);
    s.undo();
    agree(s, 1500);
    expect(s.account(old).closed).toBe(false);
  });

  it('move: total stays the same between on-budget accounts; To Budget follows when it crosses to off-budget', async () => {
    const { s, old, ppf } = await budget();
    const other = s.addAccount({ name: 'Cash' });
    clearBalance(s, old, { how: 'move', date: '2027-01-02', to: other.id });
    expect(currentBalances(s)[old]).toBe(0);
    expect(currentBalances(s)[other.id]).toBe(1500);
    agree(s, 1500);
    clearBalance(s, other.id, { how: 'move', date: '2027-01-03', to: ppf });
    expect(currentBalances(s)[ppf]).toBe(2200);
    agree(s, 0);
    clearBalance(s, ppf, { how: 'move', date: '2027-01-04', to: other.id });
    agree(s, 2200);
  });

  it('force: no entry, opening changed, past changes too', async () => {
    const { fs, s, old } = await budget();
    await s.loadAllYears();
    const n = s.allLoadedTx().length;
    clearBalance(s, old, { how: 'force', close: true });
    expect(s.allLoadedTx().length).toBe(n);
    expect(s.account(old).opening).toBe(-500);
    agree(s, 0);
    expect(netWorthSeries(s, 2026, false)[11]).toBe(0);
    agree(await reopen(fs, s), 0);
  });

  it('works for owed money and off-budget accounts, and a zero balance adds nothing', async () => {
    const { s, ppf } = await budget();
    const card = s.addAccount({ name: 'Card', opening: -400, openingDate: '2027-01-01' });
    agree(s, 1100);
    clearBalance(s, card.id, { how: 'adjust', date: '2027-01-02' });
    agree(s, 1500);
    clearBalance(s, ppf, { how: 'adjust', date: '2027-01-02' });
    expect(totals(s).offBudget).toBe(0);
    agree(s, 1500);
    const n = s.allLoadedTx().length;
    clearBalance(s, ppf, { how: 'adjust', date: '2027-01-02', close: true });
    expect(s.allLoadedTx().length).toBe(n);
  });

  it('force refuses to change a locked year; deleting all categories keeps adjustments', async () => {
    const { s, old } = await budget();
    s.updateSettings({ lockedYears: [2026] });
    expect(() => s.act(() => clearBalance(s, old, { how: 'force' }))).toThrow(/locked/);
    agree(s, 1500);
    s.updateSettings({ lockedYears: [] });
    await s.loadAllYears();
    clearBalance(s, old, { how: 'adjust', date: '2027-01-02' });
    s.deleteAllCategories('starter');
    expect(toBudget(s)).toBe(-500); // the 500 of income lost its category; the adjustment did not
  });
});

describe('accounts dated in an earlier year', () => {
  it('count in To Budget of a new budget, also after editing and reopening', async () => {
    const fs = new MemoryFileStore();
    const s = await BudgetStore.create(SQL, fs, 'New', opts('2027-01-05'));
    const a = s.addAccount({ name: 'Bank', opening: 1000, openingDate: '2025-06-01' });
    agree(s, 1000);
    await s.loadYear(2026); // what the Reports page does
    s.updateAccount(a.id, { opening: 1200 });
    agree(s, 1200);
    const r = await reopen(fs, s);
    agree(r, 1200);
    r.updateAccount(a.id, { opening: 900 });
    agree(r, 900);
    r.updateAccount(a.id, { openingDate: '2027-01-01' });
    agree(r, 900);
    r.updateAccount(a.id, { offBudget: true });
    agree(r, 0);
  });
  it('count when added later to a budget that already has older years', async () => {
    const { fs, s } = await budget();
    s.addAccount({ name: 'Second', opening: 200, openingDate: '2026-05-01' });
    agree(s, 1700);
    agree(await reopen(fs, s), 1700);
  });
  it('old files with a wrong stored opening are corrected once on opening', async () => {
    const { fs, s, old } = await budget();
    s.openings.set(2027, { ...s.openingFor(2027), toBudget: 7, accounts: { [old]: 7 } });
    s.settings = { ...s.settings, calc: undefined };
    s.markMain();
    const r = await reopen(fs, s);
    agree(r, 1500);
    expect(r.settings.calc).toBe(2);
  });
});
