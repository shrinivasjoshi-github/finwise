import { describe, it, expect, beforeAll } from 'vitest';
import initSqlJs, { SqlJsStatic } from 'sql.js';
import { zipSync, unzipSync } from 'fflate';
import { MemoryFileStore, enc } from '../src/core/files';
import { BudgetStore } from '../src/core/store';
import { attachEngine, computeYear, currentBalances } from '../src/core/budget';
import { exportFull, exportYear, readArchive, importAsNewBudget, replaceYear } from '../src/core/archive';
import { readActualExport, importActual, parseCsv, guessMapping, buildCsvRows, commitCsvRows, parseDate } from '../src/core/importers';
import { dailyBackup, listBackups, attachBackups, DAILY_KEEP } from '../src/core/backup';

let SQL: SqlJsStatic;
beforeAll(async () => {
  SQL = await initSqlJs();
});
const setup = (s: BudgetStore) => {
  attachEngine(s);
  s.saveDelay = 0;
};

async function sample(fs = new MemoryFileStore(), today = '2026-12-16') {
  const s = await BudgetStore.create(SQL, fs, 'Demo Family', { today: () => today, setup });
  const bank = s.addAccount({ name: 'Bank', openingDate: '2025-06-01', opening: 1000000 });
  const salary = s.categories.find((c) => c.name === 'Salary')!;
  const groc = s.categories.find((c) => c.name === 'Groceries')!;
  s.addTransaction({ accountId: bank.id, date: '2025-07-01', amount: 5000000, categoryId: salary.id, payee: 'Employer' });
  s.addTransaction({ accountId: bank.id, date: '2026-07-01', amount: 5000000, categoryId: salary.id, payee: 'Employer' });
  s.addTransaction({ accountId: bank.id, date: '2026-07-03', amount: -250000, categoryId: groc.id, payee: 'Shop' });
  s.setBudgeted('2026-07', groc.id, 300000);
  await s.flush();
  return { s, fs, bank, salary, groc };
}

describe('Finwise export / import', () => {
  it('full export round-trips into a new budget', async () => {
    const { s, fs, bank } = await sample();
    const zip = await exportFull(s);
    const a = await readArchive(zip);
    expect(a.manifest.kind).toBe('full');
    expect(Object.keys(a.files).sort()).toEqual(['main.sqlite', 'years/2025.sqlite', 'years/2026.sqlite']);
    const info = await importAsNewBudget(SQL, fs, a, 'Copy');
    const r = await BudgetStore.open(SQL, fs, info.id, { today: () => '2026-12-16', setup });
    await r.loadYear(2025);
    expect(r.settings.name).toBe('Copy');
    expect(currentBalances(r)[bank.id]).toBe(currentBalances(s)[bank.id]);
    expect((await BudgetStore.listBudgets(fs)).length).toBe(2);
  });

  it('rejects a damaged export', async () => {
    const { s } = await sample();
    const files = unzipSync(await exportFull(s));
    files['years/2026.sqlite'] = new Uint8Array([1, 2, 3]);
    await expect(readArchive(zipSync(files))).rejects.toThrow(/checksum/);
    await expect(readArchive(new Uint8Array([1, 2, 3]))).rejects.toThrow(/not a valid/);
  });

  it('year export replaces a year in another budget', async () => {
    const { s, groc } = await sample();
    const zip = await exportYear(s, 2026);
    const a = await readArchive(zip);
    expect(a.manifest.kind).toBe('year');
    expect(a.manifest.year).toBe(2026);
    // another instance that has the same budget but older data
    const fs2 = new MemoryFileStore();
    const full = await readArchive(await exportFull(s));
    const info = await importAsNewBudget(SQL, fs2, full);
    const other = await BudgetStore.open(SQL, fs2, info.id, { today: () => '2026-12-16', setup });
    other.deleteTransaction(other.tx.get(2026)!.find((t) => t.amount === -250000)!.id);
    expect(computeYear(other, 2026).months[6].cats[groc.id].spent).toBe(0);
    await replaceYear(other, a);
    expect(computeYear(other, 2026).months[6].cats[groc.id].spent).toBe(250000);
  });
});

function fakeActualZip() {
  const db = new SQL.Database();
  db.exec(`
    CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT, offbudget INTEGER, closed INTEGER, sort_order REAL, tombstone INTEGER);
    CREATE TABLE category_groups (id TEXT PRIMARY KEY, name TEXT, is_income INTEGER, sort_order REAL, tombstone INTEGER, hidden INTEGER);
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, cat_group TEXT, is_income INTEGER, sort_order REAL, tombstone INTEGER, hidden INTEGER);
    CREATE TABLE category_mapping (id TEXT PRIMARY KEY, transferId TEXT);
    CREATE TABLE payees (id TEXT PRIMARY KEY, name TEXT, transfer_acct TEXT, tombstone INTEGER);
    CREATE TABLE transactions (id TEXT PRIMARY KEY, isParent INTEGER, isChild INTEGER, acct TEXT, category TEXT, amount INTEGER,
      description TEXT, notes TEXT, date INTEGER, starting_balance_flag INTEGER, transferred_id TEXT, parent_id TEXT, cleared INTEGER,
      tombstone INTEGER, sort_order REAL);
    CREATE TABLE zero_budgets (id TEXT PRIMARY KEY, month INTEGER, category TEXT, amount INTEGER, carryover INTEGER, goal INTEGER);
    INSERT INTO accounts VALUES ('a1','Checking',0,0,1,0),('a2','Brokerage',1,0,2,0),('a3','Deleted',0,0,3,1);
    INSERT INTO category_groups VALUES ('g1','Bills',0,1,0,0),('g2','Fun',0,2,0,0),('g3','Income',1,3,0,0),('g4','Saving',0,4,0,0);
    INSERT INTO categories VALUES ('c1','Rent','g1',0,1,0,0),('c2','Movies','g2',0,2,0,0),('c3','Salary','g3',1,3,0,0),
      ('c4','Starting Balances','g3',1,4,0,0),('c5','Index fund','g4',0,5,0,0);
    INSERT INTO category_mapping VALUES ('c1','c1'),('c2','c2'),('c3','c3'),('c4','c4'),('c5','c5');
    INSERT INTO payees VALUES ('p1','Landlord',NULL,0),('p2','Cinema',NULL,0),('p3','Employer',NULL,0),('pt','','a2',0);
    INSERT INTO transactions VALUES
      ('t0',0,0,'a1','c4',100000,NULL,'Starting balance',20260101,1,NULL,NULL,1,0,1),
      ('t1',0,0,'a1','c3',500000,'p3','',20260105,0,NULL,NULL,1,0,2),
      ('t2',0,0,'a1','c1',-150000,'p1','Jan rent',20260106,0,NULL,NULL,1,0,3),
      ('t3',1,0,'a1',NULL,-5000,'p2','',20260110,0,NULL,NULL,0,0,4),
      ('t3a',0,1,'a1','c2',-3000,'p2','',20260110,0,NULL,'t3',0,0,5),
      ('t3b',0,1,'a1','c1',-2000,'p2','',20260110,0,NULL,'t3',0,0,6),
      ('t4',0,0,'a1','c5',-100000,'pt','SIP',20260112,0,'t5',NULL,0,0,7),
      ('t5',0,0,'a2',NULL,100000,'pt','SIP',20260112,0,'t4',NULL,0,0,8),
      ('t6',0,0,'a1','c2',-999,'p2','deleted',20260113,0,NULL,NULL,0,1,9);
    INSERT INTO zero_budgets VALUES ('202601-c1',202601,'c1',150000,0,NULL),('202601-c2',202601,'c2',10000,0,NULL);
  `);
  const bytes = db.export();
  db.close();
  return zipSync({ 'db.sqlite': bytes, 'metadata.json': enc(JSON.stringify({ budgetName: 'My Actual Budget' })) });
}

describe('Actual import', () => {
  it('reads and imports an Actual export', async () => {
    const fs = new MemoryFileStore();
    const p = readActualExport(SQL, fakeActualZip());
    expect(p.budgetName).toBe('My Actual Budget');
    expect(p.accounts.map((a) => a.name)).toEqual(['Checking', 'Brokerage']);
    expect(p.groups.map((g) => g.name)).toEqual(['Bills', 'Fun', 'Income', 'Saving']);
    expect(p.transactionCount).toBe(8);
    const s = await importActual(SQL, fs, p, { g1: 'NEEDS', g2: 'WANTS', g4: 'INVESTMENT' }, 'From Actual', setup);
    const checking = s.accounts.find((a) => a.name === 'Checking')!;
    const brokerage = s.accounts.find((a) => a.name === 'Brokerage')!;
    expect(brokerage.offBudget).toBe(true);
    expect(checking.opening).toBe(100000);
    const bal = currentBalances(s);
    expect(bal[checking.id]).toBe(100000 + 500000 - 150000 - 5000 - 100000);
    expect(bal[brokerage.id]).toBe(100000);
    const jan = computeYear(s, 2026).months[0];
    const rent = s.categories.find((c) => c.name === 'Rent')!;
    const fund = s.categories.find((c) => c.name === 'Index fund')!;
    expect(jan.cats[rent.id].spent).toBe(152000);
    expect(jan.cats[rent.id].budgeted).toBe(150000);
    expect(jan.cats[fund.id].spent).toBe(100000);
    expect(s.kindOf(fund.id)).toBe('INVESTMENT');
    expect(jan.income).toBe(500000); // salary only
    expect(jan.opened).toBe(100000); // starting balance
    const t4 = s.allLoadedTx().find((t) => t.importedId === 'actual:t4')!;
    expect(s.findTx(t4.transferId!)!.tx.accountId).toBe(brokerage.id);
  });

  it('gives a clear error for the wrong file', async () => {
    expect(() => readActualExport(SQL, zipSync({ 'manifest.json': enc('{}') }))).toThrow(/Finwise export/);
    expect(() => readActualExport(SQL, zipSync({ 'x.txt': enc('x') }))).toThrow(/not an Actual/);
  });
});

describe('CSV import', () => {
  const csv = `Date,Description,Withdrawal,Deposit,Ref No
05/07/2026,UPI-CAFE,450.00,,r1
06/07/2026,SALARY JULY,,50000.00,r2
07/07/2026,ATM CASH,"2,000.00",,r3
bad,ROW,1,,r4
`;
  it('guesses columns, parses, flags duplicates and commits', async () => {
    const { s, bank } = await sample();
    const data = parseCsv(csv);
    const m = guessMapping(data[0]);
    expect(m.date).toBe(0);
    expect(m.payee).toBe(1);
    expect(m.debit).toBe(2);
    expect(m.credit).toBe(3);
    let rows = buildCsvRows(s, bank.id, data, m);
    expect(rows.map((r) => r.amount)).toEqual([-45000, 5000000, -200000, -100]);
    expect(rows[3].error).toBe('Unreadable date');
    expect(rows.filter((r) => r.include).length).toBe(3);
    expect(commitCsvRows(s, bank.id, rows)).toBe(3);
    rows = buildCsvRows(s, bank.id, data, m);
    expect(rows.filter((r) => r.duplicate).length).toBe(3);
    expect(rows.filter((r) => r.include).length).toBe(0);
  });
  it('parses date styles', () => {
    expect(parseDate('05/07/2026', 'DD/MM/YYYY')).toBe('2026-07-05');
    expect(parseDate('07/05/2026', 'MM/DD/YYYY')).toBe('2026-07-05');
    expect(parseDate('2026-07-05', 'DD/MM/YYYY')).toBe('2026-07-05');
    expect(parseDate('5-Jul-26', 'DD/MM/YYYY')).toBe('2026-07-05');
    expect(parseDate('31/02/2026', 'DD/MM/YYYY')).toBeNull();
  });
});

describe('backups', () => {
  it('keeps 30 daily backups and makes a yearly backup at rollover', async () => {
    const fs = new MemoryFileStore();
    const { s } = await sample(fs);
    for (let d = 1; d <= DAILY_KEEP + 5; d++) await dailyBackup(s, `2026-11-${String(d).padStart(2, '0')}`);
    expect(await dailyBackup(s, '2026-11-35')).toBe(false);
    const list = await listBackups(s);
    expect(list.filter((b) => b.kind === 'daily').length).toBe(DAILY_KEEP);
    expect(list[0].name).toBe('2026-11-35.zip');
    // rollover into 2027 creates a yearly backup of 2026
    const r = await BudgetStore.open(SQL, fs, s.info.id, { today: () => '2027-01-01', setup: (x) => { setup(x); attachBackups(x); } });
    expect((await listBackups(r)).filter((b) => b.kind === 'yearly').map((b) => b.name)).toEqual(['2026.zip']);
    const restored = await readArchive((await fs.read(`backups/${s.info.id}/yearly/2026.zip`))!);
    expect(restored.manifest.kind).toBe('full');
  });
});
