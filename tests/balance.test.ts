import { beforeAll, describe, expect, it } from 'vitest';
import initSqlJs, { SqlJsStatic } from 'sql.js';
import { MemoryFileStore } from '../src/core/files';
import { BudgetStore } from '../src/core/store';
import { attachEngine, clearBalance, closedWithMoney, computeYear, currentBalances, monthMoney, netWorthSeries, periodSummary, planShare, removeAccount, totals } from '../src/core/budget';

let SQL: SqlJsStatic;
beforeAll(async () => { SQL = await initSqlJs(); });
const opts = (day: string) => ({ today: () => day, setup: (s: BudgetStore) => { attachEngine(s); s.saveDelay = 1e6; } });
const YEAR = Array.from({ length: 12 }, (_, i) => i);
const toBudget = (s: BudgetStore, y = 2027, m = 11) => computeYear(s, y).months[m].toBudget;
const reopen = async (fs: MemoryFileStore, s: BudgetStore, day = '2027-01-05') => { await s.flush(); return BudgetStore.open(SQL, fs, s.info.id, opts(day)); };
/** Everything that shows the user's on-budget money must agree. */
const agree = (s: BudgetStore, v: number) => {
  expect(totals(s).available).toBe(v);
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
    expect(totals(s).available).toBe(3000);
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
    expect(totals(s).longTerm).toBe(0);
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

describe('the month box', () => {
  const box = (s: BudgetStore, y: number, m: number) => monthMoney(s, computeYear(s, y, 'tracking').months[m]);
  const adds = (s: BudgetStore, y: number) => {
    for (let m = 0; m < 12; m++) {
      const b = box(s, y, m);
      expect(b.start + b.income - b.spent - b.invested + b.other).toBe(b.left);
      if (m < 11 && !computeYear(s, y).months[m + 1].opened) expect(box(s, y, m + 1).start).toBe(b.left);
    }
  };
  /** A fresh start on 1 January: the old account is forced to zero and closed, the new one has two entries. */
  const fresh = async (how: 'adjust' | 'force', from: 'opening' | 'entry') => {
    const s = await BudgetStore.create(SQL, new MemoryFileStore(), 'Fresh', opts('2027-01-01'));
    const id = (n: string) => s.categories.find((c) => c.name === n)!.id;
    const o = s.addAccount({ name: 'Old', opening: from === 'opening' ? 2000 : 0, openingDate: '2027-01-01' });
    if (from === 'entry') s.addTransaction({ accountId: o.id, date: '2027-01-01', amount: 2000 });
    clearBalance(s, o.id, how === 'force' ? { how, close: true } : { how, date: '2027-01-01', close: true });
    const n = s.addAccount({ name: 'New', opening: 5000, openingDate: '2027-01-01' });
    s.addTransaction({ accountId: n.id, date: '2027-01-01', amount: -100, categoryId: id('Eating out') });
    s.addTransaction({ accountId: n.id, date: '2027-01-01', amount: -70, categoryId: id('MF SIP') });
    return { s, n };
  };
  for (const how of ['adjust', 'force'] as const) for (const from of ['opening', 'entry'] as const)
    it(`opening balances are not income, and a closed account (${how}, ${from}) leaves no trace`, async () => {
      const { s } = await fresh(how, from);
      expect(box(s, 2027, 0)).toEqual({ start: 5000, income: 0, spent: 100, invested: 70, other: 0, left: 4830 });
      expect(totals(s).available).toBe(4830);
      expect(periodSummary(s, 2027, YEAR).income).toBe(0);
      expect(toBudget(s)).toBe(4830);
      adds(s, 2027);
    });
  it('uncategorised entries get their own line, and December leads into January', async () => {
    const { s, n } = await fresh('adjust', 'opening');
    s.addTransaction({ accountId: n.id, date: '2027-02-10', amount: -30 });
    s.addTransaction({ accountId: n.id, date: '2027-02-11', amount: 900, categoryId: s.categories.find((c) => c.name === 'Salary')!.id });
    expect(box(s, 2027, 1)).toEqual({ start: 4830, income: 900, spent: 0, invested: 0, other: -30, left: 5700 });
    adds(s, 2027);
    const b = await budget();
    adds(b.s, 2026);
    expect(box(b.s, 2027, 0).start).toBe(box(b.s, 2026, 11).left);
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
    expect(r.settings.calc).toBe(3);
  });
});

describe('deleting an account', () => {
  const id = (s: BudgetStore, n: string) => s.categories.find((c) => c.name === n)!.id;
  /** Salary account with transfers to Cash (everyday) and PPF (long-term, counted as invested), and a split. */
  const full = async () => {
    const b = await budget();
    const { s, old, ppf } = b;
    await s.loadAllYears();
    const cash = s.addAccount({ name: 'Cash', opening: 50, openingDate: '2026-05-01' }).id;
    s.addTransfer({ from: old, to: cash, date: '2026-06-01', amount: 200 });
    s.addTransfer({ from: old, to: ppf, date: '2027-01-02', amount: 100, categoryId: id(s, 'PPF') });
    s.addSplit({ accountId: old, date: '2027-01-03', payee: 'Shop', parts: [{ categoryId: id(s, 'Milk'), amount: -10 }, { categoryId: id(s, 'Groceries'), amount: -20 }] });
    return { ...b, cash };
  };
  const tidy = (s: BudgetStore, gone: string) => {
    const ids = new Set(s.allLoadedTx().map((t) => t.id));
    for (const t of s.allLoadedTx()) {
      expect(t.accountId).not.toBe(gone);
      if (t.transferId) expect(ids.has(t.transferId)).toBe(true);
      if (t.parentId) expect(ids.has(t.parentId)).toBe(true);
    }
  };

  it('removes its entries in every year, keeps other balances, survives saving and can be undone', async () => {
    const { fs, s, old, ppf, cash } = await full();
    const before = { bal: currentBalances(s), n: s.allLoadedTx().length, tb: toBudget(s) };
    expect(s.entryCount(old)).toBe(4);
    s.act(() => removeAccount(s, old));
    const check = (x: BudgetStore) => {
      tidy(x, old);
      expect(x.accounts.map((a) => a.id).sort()).toEqual([ppf, cash].sort());
      expect(currentBalances(x)).toEqual({ [ppf]: before.bal[ppf], [cash]: before.bal[cash] });
      expect(x.account(cash).primary).toBe(true);
      agree(x, 250);
    };
    check(s);
    const r = await reopen(fs, s);
    await r.loadAllYears();
    check(r);
    s.undo();
    expect(s.allLoadedTx().length).toBe(before.n);
    expect(currentBalances(s)).toEqual(before.bal);
    expect(toBudget(s)).toBe(before.tb);
  });

  it('moves the balance first when asked, so the total stays the same', async () => {
    const { s, old, cash } = await full();
    const was = totals(s);
    removeAccount(s, old, { to: cash, date: '2027-01-04' });
    tidy(s, old);
    expect(totals(s)).toEqual(was);
    agree(s, was.available);
  });

  it('a closed account whose balance was moved can go without changing anything else', async () => {
    const { s, old, cash } = await full();
    clearBalance(s, old, { how: 'move', date: '2027-01-04', to: cash, close: true });
    const was = totals(s);
    removeAccount(s, old);
    expect(totals(s)).toEqual(was);
    agree(s, was.available);
  });

  it('deleting a long-term account keeps the money that left the bank as invested', async () => {
    const { s, ppf } = await full();
    const was = { a: totals(s).available, inv: computeYear(s, 2027).months[0].cats[id(s, 'PPF')].spent };
    removeAccount(s, ppf);
    agree(s, was.a);
    expect(totals(s).longTerm).toBe(0);
    expect(computeYear(s, 2027).months[0].cats[id(s, 'PPF')].spent).toBe(was.inv);
  });

  it('refuses when it would change a locked year, and then changes nothing', async () => {
    const { s, old, cash } = await full();
    s.updateSettings({ lockedYears: [2026] });
    const was = { bal: currentBalances(s), n: s.allLoadedTx().length };
    expect(() => removeAccount(s, old, { to: cash, date: '2027-01-04' })).toThrow('2026 is locked');
    expect({ bal: currentBalances(s), n: s.allLoadedTx().length }).toEqual(was);
    const fresh = s.addAccount({ name: 'Wallet', opening: 10, openingDate: '2027-01-01' });
    removeAccount(s, fresh.id);
    expect(s.accounts.some((a) => a.id === fresh.id)).toBe(false);
  });
});

describe('planned % of the monthly plan', () => {
  it('uses that year\'s plan, warns only for Needs and Wants, and hides when there is nothing to show', async () => {
    const s = await BudgetStore.create(SQL, new MemoryFileStore(), 'Plan', opts('2027-01-05'));
    s.setPlan({ year: 2026, monthly: 9000000, NEEDS: 50, WANTS: 25, INVESTMENT: 25 });
    s.setPlan({ year: 2027, monthly: 10000000, NEEDS: 50, WANTS: 20, INVESTMENT: 30 });
    expect(planShare(s, 2027, 3500000, 'NEEDS')).toEqual({ label: '35%', over: false });
    expect(planShare(s, 2027, 5000000, 'NEEDS')).toEqual({ label: '50%', over: false });
    expect(planShare(s, 2027, 5460000, 'NEEDS')).toEqual({ label: '55%', over: true });
    expect(planShare(s, 2026, 5460000, 'NEEDS')).toEqual({ label: '61%', over: true });
    expect(planShare(s, 2027, 2500000, 'WANTS')).toEqual({ label: '25%', over: true });
    expect(planShare(s, 2027, 4100000, 'INVESTMENT')).toEqual({ label: '41%', over: false });
    expect(planShare(s, 2027, 9000000)).toEqual({ label: '90%', over: false });
    expect(planShare(s, 2027, 40000)).toEqual({ label: '<1%', over: false });
    expect(planShare(s, 2027, 0, 'NEEDS')).toBeNull();
    s.setPlan({ year: 2027, monthly: 0, NEEDS: 50, WANTS: 20, INVESTMENT: 30 });
    expect(planShare(s, 2027, 100, 'NEEDS')).toBeNull();
  });
});
