import Papa from 'papaparse';
import { unzipSync } from 'fflate';
import type { Database, SqlJsStatic } from 'sql.js';
import { BudgetStore } from './store';
import { FileStore, dec } from './files';
import { GroupKind, Transaction, todayISO, uid } from './types';
import { parseMoney, NumberFormat } from './money';

// ───────────────────────── Actual Budget import ─────────────────────────
// Actual's "Export data" gives a .zip with db.sqlite + metadata.json. Amounts there are integer cents, dates yyyymmdd integers.

export interface ActualPreview {
  budgetName: string;
  accounts: { id: string; name: string; offBudget: boolean; closed: boolean }[];
  groups: { id: string; name: string; isIncome: boolean; categories: string[] }[];
  transactionCount: number;
  budgetType: 'envelope' | 'tracking';
  db: Database;
}

function q(db: Database, sql: string): Record<string, any>[] {
  const r = db.exec(sql);
  if (!r.length) return [];
  return r[0].values.map((v) => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]])));
}
function cols(db: Database, table: string): Set<string> {
  return new Set(q(db, `PRAGMA table_info(${table})`).map((r) => r.name as string));
}
const live = (c: Set<string>) => (c.has('tombstone') ? 'COALESCE(tombstone,0)=0' : '1=1');
const actualDate = (n: number) => {
  const s = String(n);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
};

export function readActualExport(SQL: SqlJsStatic, bytes: Uint8Array): ActualPreview {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('This file is not a valid .zip file.');
  }
  const dbFile = files['db.sqlite'];
  if (!dbFile) {
    if (files['manifest.json']) throw new Error('This is a Finwise export. Use "Import Finwise export" instead.');
    throw new Error('This is not an Actual Budget export (db.sqlite is missing).');
  }
  let meta: Record<string, any> = {};
  try {
    if (files['metadata.json']) meta = JSON.parse(dec(files['metadata.json']));
  } catch {
    /* metadata is optional */
  }
  const db = new SQL.Database(dbFile);
  for (const t of ['accounts', 'categories', 'category_groups', 'transactions'])
    if (!q(db, `SELECT name FROM sqlite_master WHERE type='table' AND name='${t}'`).length) {
      db.close();
      throw new Error(`This Actual export is missing the "${t}" table.`);
    }
  const ac = cols(db, 'accounts'), gc = cols(db, 'category_groups'), cc = cols(db, 'categories'), tc = cols(db, 'transactions');
  const accounts = q(db, `SELECT id, name, ${ac.has('offbudget') ? 'offbudget' : '0 AS offbudget'}, ${ac.has('closed') ? 'closed' : '0 AS closed'} FROM accounts WHERE ${live(ac)} ORDER BY ${ac.has('sort_order') ? 'sort_order' : 'name'}`)
    .map((r) => ({ id: r.id, name: r.name ?? 'Account', offBudget: !!r.offbudget, closed: !!r.closed }));
  const cats = q(db, `SELECT id, name, cat_group FROM categories WHERE ${live(cc)} ORDER BY ${cc.has('sort_order') ? 'sort_order' : 'name'}`);
  const groups = q(db, `SELECT id, name, ${gc.has('is_income') ? 'is_income' : '0 AS is_income'} FROM category_groups WHERE ${live(gc)} ORDER BY ${gc.has('sort_order') ? 'sort_order' : 'name'}`)
    .map((g) => ({ id: g.id, name: g.name, isIncome: !!g.is_income, categories: cats.filter((c) => c.cat_group === g.id).map((c) => c.name) }));
  const count = q(db, `SELECT COUNT(*) AS n FROM transactions WHERE ${live(tc)}`)[0]?.n ?? 0;
  let budgetType: 'envelope' | 'tracking' = 'envelope';
  if (q(db, "SELECT name FROM sqlite_master WHERE name='preferences'").length) {
    const p = q(db, "SELECT value FROM preferences WHERE id='budgetType'")[0];
    if (p?.value === 'tracking' || p?.value === 'report') budgetType = 'tracking';
  }
  return { budgetName: meta.budgetName ?? 'Imported from Actual', accounts, groups, transactionCount: count, budgetType, db };
}

/**
 * Create a new Finwise budget from an Actual export. `groupKinds` maps each Actual category group id to a bucket;
 * income groups are always Income.
 */
export async function importActual(
  SQL: SqlJsStatic, fs: FileStore, p: ActualPreview, groupKinds: Record<string, GroupKind>, name: string,
  setup?: (s: BudgetStore) => void,
): Promise<BudgetStore> {
  const db = p.db;
  const s = await BudgetStore.create(SQL, fs, name, { seed: false, setup });
  s.settings.budgetType = p.budgetType;
  const tc = cols(db, 'transactions'), cc = cols(db, 'categories');

  // groups & categories
  const catMap = new Map<string, string>();
  for (const g of p.groups) {
    const ng = s.addGroup(g.name, g.isIncome ? 'INCOME' : groupKinds[g.id] ?? 'NEEDS', false);
    for (const c of q(db, `SELECT id, name, ${cc.has('hidden') ? 'hidden' : '0 AS hidden'} FROM categories WHERE cat_group='${g.id.replace(/'/g, "''")}' AND ${live(cc)}`)) {
      let nm = String(c.name).trim() || 'Category';
      while (s.categories.some((x) => x.name.toLowerCase() === nm.toLowerCase())) nm += ' (2)';
      const nc = s.addCategory(ng.id, nm, { hidden: !!c.hidden }, false);
      catMap.set(c.id, nc.id);
    }
  }

  // payees
  const payees = new Map<string, string>();
  if (q(db, "SELECT name FROM sqlite_master WHERE name='payees'").length)
    for (const r of q(db, 'SELECT id, name FROM payees')) payees.set(r.id, r.name ?? '');
  // Actual stores category ids through category_mapping when categories were merged.
  const catMapping = new Map<string, string>();
  if (q(db, "SELECT name FROM sqlite_master WHERE name='category_mapping'").length)
    for (const r of q(db, 'SELECT id, transferId FROM category_mapping')) catMapping.set(r.id, r.transferId);
  const mapCat = (id: string | null) => (id ? catMap.get(catMapping.get(id) ?? id) ?? null : null);

  // accounts
  const accMap = new Map<string, string>();
  for (const a of p.accounts) {
    let nm = a.name.trim() || 'Account';
    while (s.accounts.some((x) => x.name.toLowerCase() === nm.toLowerCase())) nm += ' (2)';
    const na = s.addAccount({ name: nm, type: a.offBudget ? 'Other' : 'Savings', offBudget: a.offBudget, closed: a.closed, openingDate: '1970-01-01' });
    accMap.set(a.id, na.id);
  }

  // transactions
  const has = (c: string) => tc.has(c);
  const rows = q(db, `SELECT id, date, acct, amount, category, ${has('description') ? 'description' : 'NULL AS description'},
    ${has('notes') ? 'notes' : "'' AS notes"}, ${has('cleared') ? 'cleared' : '0 AS cleared'},
    ${has('transferred_id') ? 'transferred_id' : 'NULL AS transferred_id'}, ${has('parent_id') ? 'parent_id' : 'NULL AS parent_id'},
    ${has('isParent') ? 'isParent' : '0 AS isParent'}, ${has('isChild') ? 'isChild' : '0 AS isChild'},
    ${has('starting_balance_flag') ? 'starting_balance_flag' : '0 AS starting_balance_flag'}
    FROM transactions WHERE ${live(tc)} AND date IS NOT NULL ORDER BY date`);
  const idMap = new Map<string, string>();
  for (const r of rows) idMap.set(r.id, uid());
  const firstDate = new Map<string, string>();
  const list: Transaction[] = [];
  for (const r of rows) {
    const acct = accMap.get(r.acct);
    if (!acct) continue;
    const date = actualDate(r.date);
    if (!firstDate.has(acct) || date < firstDate.get(acct)!) firstDate.set(acct, date);
    if (r.starting_balance_flag && !r.isChild) {
      // Starting balance → account opening balance
      const a = s.account(acct);
      a.opening += r.amount;
      a.openingDate = date;
      continue;
    }
    const transferId = r.transferred_id ? idMap.get(r.transferred_id) ?? null : null;
    list.push({
      id: idMap.get(r.id)!, date, accountId: acct, amount: r.amount, payee: payees.get(r.description) ?? '',
      categoryId: r.isParent ? null : mapCat(r.category), notes: r.notes ?? '', cleared: !!r.cleared, transferId,
      parentId: r.isChild && r.parent_id ? idMap.get(r.parent_id) ?? null : null, isParent: !!r.isParent, importedId: `actual:${r.id}`,
      createdAt: 0,
    });
  }
  // transfer payee names
  for (const t of list) {
    if (!t.transferId) continue;
    const other = list.find((x) => x.id === t.transferId);
    if (other) t.payee = t.amount < 0 ? `Transfer → ${s.account(other.accountId).name}` : `Transfer ← ${s.account(other.accountId).name}`;
    else t.transferId = null;
  }
  for (const a of s.accounts) if (a.openingDate === '1970-01-01') a.openingDate = firstDate.get(a.id) ?? todayISO();
  const byYear = new Map<number, Transaction[]>();
  list.forEach((t, i) => {
    t.createdAt = i;
    const y = +t.date.slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y)!.push(t);
  });
  for (const [y, l] of byYear) {
    s.tx.set(y, l);
    s.budgets.set(y, s.budgets.get(y) ?? new Map());
    s.markYear(y);
  }

  // budgeted amounts
  const table = p.budgetType === 'tracking' ? 'reflect_budgets' : 'zero_budgets';
  if (q(db, `SELECT name FROM sqlite_master WHERE name='${table}'`).length)
    for (const r of q(db, `SELECT month, category, amount FROM ${table} WHERE amount != 0`)) {
      const cid = mapCat(r.category);
      if (!cid) continue;
      const m = String(r.month);
      const y = +m.slice(0, 4);
      if (!s.budgets.has(y)) {
        s.budgets.set(y, new Map());
        s.tx.set(y, s.tx.get(y) ?? []);
      }
      s.budgets.get(y)!.set(`${m.slice(0, 4)}-${m.slice(4, 6)}|${cid}`, r.amount);
      s.markYear(y);
    }

  s.markMain();
  const years = [...s.tx.keys()].sort();
  if (years.length) s.recomputeOpeningsFrom(years[0]);
  await s.flush();
  db.close();
  return s;
}

// ───────────────────────── CSV import ─────────────────────────

export interface CsvMapping {
  date: number;
  payee: number;
  notes: number; // -1 = none
  /** Either a single signed amount column, or separate debit/credit columns. */
  amount: number;
  debit: number;
  credit: number;
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  numberFormat: NumberFormat;
  /** Flip the sign of the amount column (for statements where spending is positive). */
  invert: boolean;
  hasHeader: boolean;
}

export interface CsvRow {
  date: string;
  payee: string;
  notes: string;
  amount: number;
  categoryId: string | null;
  duplicate: boolean;
  error?: string;
  include: boolean;
}

export function parseCsv(text: string): string[][] {
  const r = Papa.parse<string[]>(text.replace(/^﻿/, ''), { skipEmptyLines: 'greedy' });
  return r.data.map((row) => row.map((c) => (c ?? '').trim()));
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

export function parseDate(text: string, fmt: CsvMapping['dateFormat']): string | null {
  const t = text.trim();
  let y: number, m: number, d: number;
  const named = /^(\d{1,2})[\s\-/.]([A-Za-z]{3})[A-Za-z]*[\s\-/.](\d{2,4})$/.exec(t);
  if (named) {
    d = +named[1];
    m = MONTHS[named[2].toLowerCase()] ?? 0;
    y = +named[3];
  } else {
    const p = t.split(/[\s\-/.T]/).filter(Boolean).map(Number);
    if (p.length < 3 || p.slice(0, 3).some(isNaN)) return null;
    if (fmt === 'YYYY-MM-DD' || String(p[0]).length === 4) [y, m, d] = p;
    else if (fmt === 'MM/DD/YYYY') [m, d, y] = p;
    else [d, m, y] = p;
  }
  if (y < 100) y += 2000;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 1900 && y < 2200)) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Guess the column mapping from a header row. */
export function guessMapping(header: string[]): CsvMapping {
  const find = (...re: RegExp[]) => header.findIndex((h) => re.some((r) => r.test(h.toLowerCase())));
  const debit = find(/withdraw/, /debit/, /^dr\b/, /paid out/);
  const credit = find(/deposit/, /credit/, /^cr\b/, /paid in/);
  const amount = debit >= 0 && credit >= 0 ? -1 : find(/amount/, /value/, /amt/);
  return {
    date: Math.max(0, find(/^date/, /txn date/, /transaction date/, /value date/, /date/)),
    payee: Math.max(0, find(/narration/, /description/, /payee/, /particular/, /details/, /remark/)),
    notes: find(/notes?$/, /memo/, /ref/),
    amount, debit: amount >= 0 ? -1 : debit, credit: amount >= 0 ? -1 : credit,
    dateFormat: 'DD/MM/YYYY', numberFormat: 'en-IN', invert: false, hasHeader: true,
  };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Turn CSV rows into transactions for one account, marking duplicates of existing rows (same date, amount and payee). */
export function buildCsvRows(store: BudgetStore, accountId: string, data: string[][], m: CsvMapping): CsvRow[] {
  const body = m.hasHeader ? data.slice(1) : data;
  const existing = new Map<string, number>();
  for (const t of store.allLoadedTx())
    if (t.accountId === accountId && !t.parentId) {
      const k = `${t.date}|${t.amount}|${norm(t.payee)}`;
      existing.set(k, (existing.get(k) ?? 0) + 1);
    }
  const seen = new Map<string, number>();
  return body.map((r): CsvRow => {
    const date = parseDate(r[m.date] ?? '', m.dateFormat);
    let amount: number | null;
    if (m.amount >= 0) {
      amount = parseMoney((r[m.amount] ?? '').replace(/\s*(cr|dr)$/i, ''), m.numberFormat);
      if (amount !== null && /dr$/i.test(r[m.amount] ?? '')) amount = -Math.abs(amount);
      if (amount !== null && m.invert) amount = -amount;
    } else {
      const d = parseMoney(r[m.debit] ?? '', m.numberFormat) ?? 0;
      const c = parseMoney(r[m.credit] ?? '', m.numberFormat) ?? 0;
      amount = !(r[m.debit] ?? '').trim() && !(r[m.credit] ?? '').trim() ? null : c - Math.abs(d);
    }
    const payee = (r[m.payee] ?? '').replace(/\s+/g, ' ').trim();
    const notes = m.notes >= 0 ? r[m.notes] ?? '' : '';
    const error = !date ? 'Unreadable date' : amount === null ? 'Unreadable amount' : undefined;
    let duplicate = false;
    if (!error) {
      const k = `${date}|${amount}|${norm(payee)}`;
      const n = (seen.get(k) ?? 0) + 1;
      seen.set(k, n);
      duplicate = n <= (existing.get(k) ?? 0);
    }
    return {
      date: date ?? '', payee, notes, amount: amount ?? 0, categoryId: store.payees.get(payee) ?? null, duplicate, error,
      include: !error && !duplicate,
    };
  });
}

export function commitCsvRows(store: BudgetStore, accountId: string, rows: CsvRow[]): number {
  const list = rows.filter((r) => r.include && !r.error).map((r) => ({
    accountId, date: r.date, amount: r.amount, payee: r.payee, notes: r.notes, categoryId: r.categoryId, importedId: 'csv',
  }));
  store.addMany(list);
  return list.length;
}
