import { describe, it, expect, beforeAll } from 'vitest';
import initSqlJs, { SqlJsStatic } from 'sql.js';
import { formatMoney, parseMoney, formatShort } from '../src/core/money';
import { MemoryFileStore } from '../src/core/files';
import { BudgetStore } from '../src/core/store';
import { attachEngine, budgetPreset, computeYear, bucketStats, totals, currentBalances, recurringGrid, netWorthSeries, periodSummary } from '../src/core/budget';

let SQL: SqlJsStatic;
beforeAll(async () => {
  SQL = await initSqlJs();
});

const rupees = (n: number) => Math.round(n * 100);

async function newStore(today = '2026-12-16', fs = new MemoryFileStore()) {
  const s = await BudgetStore.create(SQL, fs, 'Test Family', { seed: false, today: () => today });
  attachEngine(s);
  s.saveDelay = 0;
  const needs = s.addGroup('HOME', 'NEEDS');
  const wants = s.addGroup('FUN', 'WANTS');
  const inv = s.addGroup('INVEST', 'INVESTMENT');
  const inc = s.addGroup('INCOME', 'INCOME');
  const cat = {
    rent: s.addCategory(needs.id, 'Rent', { planned: rupees(20000), recurring: true, dueDay: 5 }),
    food: s.addCategory(needs.id, 'Groceries', { planned: rupees(10000) }),
    fun: s.addCategory(wants.id, 'Eating out', { planned: rupees(5000) }),
    ppf: s.addCategory(inv.id, 'PPF', { planned: rupees(12500), recurring: true, dueDay: 10 }),
    salary: s.addCategory(inc.id, 'Salary'),
  };
  s.setPlan({ year: 2026, monthly: rupees(100000), NEEDS: 50, WANTS: 20, INVESTMENT: 30 });
  const bank = s.addAccount({ name: 'Salary account', type: 'Savings', opening: 0, openingDate: '2026-01-01' });
  const ppf = s.addAccount({ name: 'PPF', type: 'PPF', offBudget: true, opening: rupees(500000), openingDate: '2025-04-01' });
  return { s, fs, cat, bank, ppf };
}

describe('money', () => {
  it('formats Indian, international and European grouping', () => {
    expect(formatMoney(15000050, { hideDecimals: false })).toBe('₹1,50,000.50');
    expect(formatMoney(15000050, { numberFormat: 'en-US', currency: 'USD', hideDecimals: false })).toBe('$150,000.50');
    expect(formatMoney(15000050, { numberFormat: 'de-DE', currency: 'EUR', hideDecimals: false })).toBe('€150.000,50');
    expect(formatMoney(-123456789)).toBe('−₹12,34,568');
    expect(formatMoney(500, { symbol: false })).toBe('5');
    expect(formatMoney(0)).toBe('₹0');
  });
  it('parses user input', () => {
    expect(parseMoney('1,50,000')).toBe(15000000);
    expect(parseMoney('₹ 250.5')).toBe(25050);
    expect(parseMoney('-99.99')).toBe(-9999);
    expect(parseMoney('1.234,56', 'de-DE')).toBe(123456);
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('')).toBeNull();
  });
  it('short form', () => {
    expect(formatShort(15000000)).toBe('1.5L');
    expect(formatShort(4500000)).toBe('45k');
    expect(formatShort(250000000, { numberFormat: 'en-US' })).toBe('2.5M');
  });
});

describe('envelope budget', () => {
  it('computes To Budget, rollover and overspending', async () => {
    const { s, cat, bank } = await newStore();
    s.addTransaction({ accountId: bank.id, date: '2026-01-01', amount: rupees(100000), payee: 'Employer', categoryId: cat.salary.id });
    s.setBudgeted('2026-01', cat.rent.id, rupees(20000));
    s.setBudgeted('2026-01', cat.food.id, rupees(10000));
    s.addTransaction({ accountId: bank.id, date: '2026-01-05', amount: -rupees(20000), payee: 'Landlord', categoryId: cat.rent.id });
    s.addTransaction({ accountId: bank.id, date: '2026-01-20', amount: -rupees(7000), payee: 'Shop', categoryId: cat.food.id });
    s.addTransaction({ accountId: bank.id, date: '2026-01-25', amount: -rupees(6000), payee: 'Cafe', categoryId: cat.fun.id });

    const y = computeYear(s, 2026);
    const jan = y.months[0];
    expect(jan.income).toBe(rupees(100000));
    expect(jan.budgeted).toBe(rupees(30000));
    expect(jan.toBudget).toBe(rupees(70000));
    expect(jan.cats[cat.food.id].balance).toBe(rupees(3000));
    expect(jan.cats[cat.fun.id].balance).toBe(-rupees(6000));
    expect(jan.overspent).toBe(rupees(6000));
    // Feb: groceries leftover rolls over, overspending reduces To Budget
    const feb = y.months[1];
    expect(feb.cats[cat.food.id].carryIn).toBe(rupees(3000));
    expect(feb.cats[cat.fun.id].carryIn).toBe(0);
    expect(feb.toBudget).toBe(rupees(64000));
  });

  it('tracking mode has no rollover', async () => {
    const { s, cat, bank } = await newStore();
    s.updateSettings({ budgetType: 'tracking' });
    s.setBudgeted('2026-01', cat.food.id, rupees(10000));
    s.addTransaction({ accountId: bank.id, date: '2026-01-20', amount: -rupees(7000), categoryId: cat.food.id });
    const y = computeYear(s, 2026);
    expect(y.months[0].cats[cat.food.id].balance).toBe(rupees(3000));
    expect(y.months[1].cats[cat.food.id].carryIn).toBe(0);
    expect(y.months[1].cats[cat.food.id].balance).toBe(0);
  });

  it('fill from plan assigns planned amounts', async () => {
    const { s, cat } = await newStore();
    s.fillFromPlan('2026-03');
    expect(s.budgeted('2026-03', cat.rent.id)).toBe(rupees(20000));
    expect(s.budgeted('2026-03', cat.ppf.id)).toBe(rupees(12500));
    expect(s.budgeted('2026-03', cat.salary.id)).toBe(0);
  });

  it('month menu: copy last month, zero, and 3-month average of spending', async () => {
    const { s, cat, bank } = await newStore();
    s.setBudgeted('2026-05', cat.food.id, rupees(9000));
    s.setBudgets('2026-06', budgetPreset(s, '2026-06', 'copy'));
    expect(s.budgeted('2026-06', cat.food.id)).toBe(rupees(9000));
    for (const [m, amt] of [['03', 6000], ['04', 9000], ['05', 12000.4]] as const)
      s.addTransaction({ accountId: bank.id, date: `2026-${m}-10`, amount: -rupees(amt), categoryId: cat.food.id });
    s.setBudgets('2026-06', budgetPreset(s, '2026-06', 3));
    expect(s.budgeted('2026-06', cat.food.id)).toBe(rupees(9000)); // rounded to whole rupees
    expect(s.budgeted('2026-06', cat.rent.id)).toBe(0);
    s.setBudgets('2026-06', budgetPreset(s, '2026-06', 'zero'));
    expect(s.budgeted('2026-06', cat.food.id)).toBe(0);
    const m = computeYear(s, 2026).months[5];
    expect(m.available - m.prevOverspent - m.budgeted).toBe(m.toBudget);
  });
});

describe('buckets and investment counting', () => {
  it('counts a categorised transfer into an off-budget account as invested; on→on transfers count nothing', async () => {
    const { s, cat, bank, ppf } = await newStore();
    const savings = s.addAccount({ name: 'Savings account', openingDate: '2026-01-01' });
    s.addTransaction({ accountId: bank.id, date: '2026-02-01', amount: rupees(100000), categoryId: cat.salary.id });
    s.addTransfer({ from: bank.id, to: ppf.id, date: '2026-02-10', amount: rupees(12500), categoryId: cat.ppf.id });
    s.addTransfer({ from: bank.id, to: savings.id, date: '2026-02-11', amount: rupees(10000), categoryId: cat.ppf.id });
    const y = computeYear(s, 2026);
    const feb = y.months[1];
    const stats = bucketStats(s, feb, 2026);
    const invest = stats.find((x) => x.bucket === 'INVESTMENT')!;
    expect(invest.spent).toBe(rupees(12500));
    expect(invest.target).toBe(rupees(30000));
    expect(stats.find((x) => x.bucket === 'NEEDS')!.target).toBe(rupees(50000));
    // balances
    const bal = currentBalances(s);
    expect(bal[ppf.id]).toBe(rupees(512500));
    expect(bal[bank.id]).toBe(rupees(100000 - 12500 - 10000));
    expect(bal[savings.id]).toBe(rupees(10000));
  });

  it('totals: current balance excludes off-budget; net worth with and without', async () => {
    const { s, bank, ppf } = await newStore();
    s.updateAccount(bank.id, { opening: rupees(50000) });
    const loan = s.addAccount({ name: 'Home loan', type: 'Loan', offBudget: true, opening: -rupees(200000), openingDate: '2026-01-01' });
    const t = totals(s);
    expect(t.currentBalance).toBe(rupees(50000));
    expect(t.offBudget).toBe(rupees(500000 - 200000));
    expect(t.netWorthWith).toBe(rupees(350000));
    expect(t.netWorthWithout).toBe(rupees(50000));
    expect(loan.offBudget).toBe(true);
    expect(ppf.offBudget).toBe(true);
    const series = netWorthSeries(s, 2026, true);
    expect(series[11]).toBe(rupees(350000));
  });

  it('switching an account to off-budget removes it from To Budget', async () => {
    const { s, bank, cat } = await newStore();
    s.updateAccount(bank.id, { opening: rupees(40000) });
    expect(computeYear(s, 2026).months[0].toBudget).toBe(rupees(40000));
    s.addTransaction({ accountId: bank.id, date: '2026-01-02', amount: rupees(1000), categoryId: cat.salary.id });
    s.updateAccount(bank.id, { offBudget: true });
    expect(computeYear(s, 2026).months[0].toBudget).toBe(0);
    expect(totals(s).currentBalance).toBe(0);
  });
});

describe('splits, transfers, edits', () => {
  it('split rows count per category; parent counts for the account balance', async () => {
    const { s, cat, bank } = await newStore();
    s.addSplit({ accountId: bank.id, date: '2026-04-02', payee: 'Mall', parts: [
      { categoryId: cat.food.id, amount: -rupees(3000) },
      { categoryId: cat.fun.id, amount: -rupees(2000) },
    ] });
    const apr = computeYear(s, 2026).months[3];
    expect(apr.cats[cat.food.id].spent).toBe(rupees(3000));
    expect(apr.cats[cat.fun.id].spent).toBe(rupees(2000));
    expect(currentBalances(s)[bank.id]).toBe(-rupees(5000));
  });

  it('editing or deleting one half of a transfer updates the other', async () => {
    const { s, bank, ppf } = await newStore();
    const [a, b] = s.addTransfer({ from: bank.id, to: ppf.id, date: '2026-05-10', amount: rupees(1000) });
    s.updateTransaction(a.id, { amount: -rupees(2500) });
    expect(s.findTx(b.id)!.tx.amount).toBe(rupees(2500));
    s.deleteTransaction(b.id);
    expect(s.findTx(a.id)).toBeNull();
  });

  it('remembers the last category for a payee', async () => {
    const { s, cat, bank } = await newStore();
    s.addTransaction({ accountId: bank.id, date: '2026-06-01', amount: -100, payee: 'Cafe', categoryId: cat.fun.id });
    expect(s.payees.get('Cafe')).toBe(cat.fun.id);
  });

  it('rejects duplicate account and category names', async () => {
    const { s, cat } = await newStore();
    expect(() => s.addAccount({ name: 'salary ACCOUNT' })).toThrow();
    expect(() => s.addCategory(cat.rent.groupId, 'rent')).toThrow();
  });
});

describe('recurring grid', () => {
  it('marks paid, missed and due', async () => {
    const { s, cat, bank, ppf } = await newStore();
    s.updateAccount(ppf.id, { openingDate: '2026-06-01' });
    s.addTransaction({ accountId: bank.id, date: '2026-06-01', amount: rupees(1000), categoryId: cat.salary.id });
    s.addTransaction({ accountId: bank.id, date: '2026-11-05', amount: -rupees(20000), categoryId: cat.rent.id });
    const g = recurringGrid(s, 2026, '2026-12-03');
    const rent = g.find((r) => r.category.id === cat.rent.id)!;
    expect(rent.cells[10]).toEqual({ state: 'paid', amount: rupees(20000) });
    expect(rent.cells[9].state).toBe('missed');
    expect(rent.cells[11].state).toBe('due'); // due on 5th, today is 3rd
    expect(rent.cells[0].state).toBe('none'); // before any data
    const g2 = recurringGrid(s, 2026, '2026-12-16');
    expect(g2.find((r) => r.category.id === cat.rent.id)!.cells[11].state).toBe('missed');
  });
});

describe('persistence and yearly files', () => {
  it('saves and reloads everything', async () => {
    const { s, fs, cat, bank } = await newStore();
    s.addTransaction({ accountId: bank.id, date: '2026-03-01', amount: -rupees(500), payee: 'X', categoryId: cat.food.id, notes: 'hello' });
    s.setBudgeted('2026-03', cat.food.id, rupees(9000));
    await s.flush();
    expect([...fs.files.keys()].sort()).toEqual([
      `budgets/${s.info.id}/budget.json`, `budgets/${s.info.id}/main.sqlite`, `budgets/${s.info.id}/years/2026.sqlite`,
    ]);
    const r = await BudgetStore.open(SQL, fs, s.info.id, { today: () => '2026-12-16' });
    attachEngine(r);
    expect(r.accounts.map((a) => a.name)).toEqual(['Salary account', 'PPF']);
    expect(r.tx.get(2026)!.length).toBe(1);
    expect(r.tx.get(2026)![0].notes).toBe('hello');
    expect(r.budgeted('2026-03', cat.food.id)).toBe(rupees(9000));
    expect(r.planFor(2026).monthly).toBe(rupees(100000));
    expect(r.planFor(2030).INVESTMENT).toBe(30); // falls back to nearest earlier year
    expect((await BudgetStore.listBudgets(fs)).map((b) => b.name)).toEqual(['Test Family']);
  });

  it('rolls over to a new year file with correct openings, and loads old years on demand', async () => {
    const fs = new MemoryFileStore();
    const { s, cat, bank } = await newStore('2026-12-16', fs);
    s.addTransaction({ accountId: bank.id, date: '2026-12-01', amount: rupees(100000), categoryId: cat.salary.id });
    s.setBudgeted('2026-12', cat.food.id, rupees(10000));
    s.addTransaction({ accountId: bank.id, date: '2026-12-10', amount: -rupees(4000), categoryId: cat.food.id });
    await s.flush();

    let backedUp: number | null = null;
    const r = await BudgetStore.open(SQL, fs, s.info.id, {
      today: () => '2027-01-02',
      setup: (st) => {
        attachEngine(st);
        st.beforeRollover = async (y) => { backedUp = y; };
      },
    });
    expect(r.yearsOnDisk.has(2027)).toBe(true);
    const op = r.openingFor(2027);
    expect(op.accounts[bank.id]).toBe(rupees(96000));
    expect(op.categories[cat.food.id]).toBe(rupees(6000));
    expect(op.toBudget).toBe(rupees(90000));
    const jan27 = computeYear(r, 2027).months[0];
    expect(jan27.cats[cat.food.id].carryIn).toBe(rupees(6000));
    expect(jan27.toBudget).toBe(rupees(90000));
    expect(backedUp).toBe(2026);

    // late entry into 2026 updates 2027 openings
    r.addTransaction({ accountId: bank.id, date: '2026-12-30', amount: -rupees(1000), categoryId: cat.food.id });
    expect(r.openingFor(2027).accounts[bank.id]).toBe(rupees(95000));
    expect(r.openingFor(2027).categories[cat.food.id]).toBe(rupees(5000));
  });

  it('locked years reject edits', async () => {
    const { s, bank } = await newStore();
    s.updateSettings({ lockedYears: [2026] });
    expect(() => s.addTransaction({ accountId: bank.id, date: '2026-01-01', amount: 1 })).toThrow(/locked/);
  });
});

describe('period summary', () => {
  it('splits expense (needs+wants) from investment', async () => {
    const { s, cat, bank, ppf } = await newStore();
    s.addTransaction({ accountId: bank.id, date: '2026-07-01', amount: rupees(100000), categoryId: cat.salary.id });
    s.addTransaction({ accountId: bank.id, date: '2026-07-05', amount: -rupees(20000), categoryId: cat.rent.id });
    s.addTransaction({ accountId: bank.id, date: '2026-07-06', amount: -rupees(1000), categoryId: cat.fun.id });
    s.addTransfer({ from: bank.id, to: ppf.id, date: '2026-07-10', amount: rupees(12500), categoryId: cat.ppf.id });
    const p = periodSummary(s, 2026, [6]);
    expect(p.income).toBe(rupees(100000));
    expect(p.expense).toBe(rupees(21000));
    expect(p.invested).toBe(rupees(12500));
    expect(p.count).toBe(2);
  });
});

describe('undo / redo', () => {
  it('undoes and redoes a change', async () => {
    const { s, cat, bank } = await newStore();
    s.act(() => s.addTransaction({ accountId: bank.id, date: '2026-02-01', amount: -500, categoryId: cat.food.id }));
    s.act(() => s.setBudgeted('2026-02', cat.food.id, 1000));
    expect(s.budgeted('2026-02', cat.food.id)).toBe(1000);
    s.undo();
    expect(s.budgeted('2026-02', cat.food.id)).toBe(0);
    expect(s.tx.get(2026)!.length).toBe(1);
    s.undo();
    expect(s.tx.get(2026)!.length).toBe(0);
    expect(s.canUndo).toBe(false);
    s.redo();
    expect(s.tx.get(2026)!.length).toBe(1);
  });
});

describe('sample budget', () => {
  it('creates a consistent demo budget', async () => {
    const { createSampleBudget } = await import('../src/core/sample');
    const fs = new MemoryFileStore();
    const s = await createSampleBudget(SQL, fs, attachEngine, new Date(2026, 11, 16));
    expect(s.accounts.length).toBe(6);
    expect(s.tx.get(2025)!.length).toBeGreaterThan(300);
    const t = totals(s);
    expect(t.offBudget).toBeLessThan(0); // home loan outweighs PPF + MF
    const p = periodSummary(s, 2025, [...Array(12).keys()]);
    expect(p.invested).toBe(rupees(27500 * 12));
    expect(p.income).toBeGreaterThan(rupees(135000 * 12));
  });
});
