import type { Database, SqlJsStatic } from 'sql.js';
import { FileStore, enc, dec } from './files';
import {
  ADJUSTMENT, Account, Category, CategoryGroup, DEFAULT_SETTINGS, GroupKind, Settings, Transaction, YearOpening, YearPlan,
  todayISO, uid, yearOf,
} from './types';

export const FORMAT_VERSION = 1;

const MAIN_SCHEMA = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT, type TEXT, offbudget INTEGER, opening INTEGER, opening_date TEXT,
  is_primary INTEGER, include_total INTEGER, closed INTEGER, sort INTEGER, notes TEXT);
CREATE TABLE category_groups (id TEXT PRIMARY KEY, name TEXT, kind TEXT, sort INTEGER, hidden INTEGER);
CREATE TABLE categories (id TEXT PRIMARY KEY, group_id TEXT, name TEXT, planned INTEGER, recurring INTEGER, due_day INTEGER,
  hidden INTEGER, sort INTEGER);
CREATE TABLE payees (name TEXT PRIMARY KEY, last_category TEXT);
CREATE TABLE plans (year INTEGER PRIMARY KEY, monthly INTEGER, needs REAL, wants REAL, invest REAL);
CREATE TABLE year_openings (year INTEGER PRIMARY KEY, data TEXT NOT NULL);
`;
const YEAR_SCHEMA = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE transactions (id TEXT PRIMARY KEY, date TEXT, account_id TEXT, amount INTEGER, payee TEXT, category_id TEXT,
  notes TEXT, cleared INTEGER, transfer_id TEXT, parent_id TEXT, is_parent INTEGER, imported_id TEXT, created_at INTEGER);
CREATE INDEX tx_date ON transactions(date);
CREATE TABLE budget_months (month TEXT, category_id TEXT, amount INTEGER, PRIMARY KEY (month, category_id));
`;

export interface BudgetInfo {
  id: string;
  name: string;
  created: string;
  formatVersion: number;
}

type Listener = () => void;

/** Rows of a query as plain objects. */
function rows(db: Database, sql: string): Record<string, any>[] {
  const res = db.exec(sql);
  if (!res.length) return [];
  const { columns, values } = res[0];
  return values.map((v) => Object.fromEntries(columns.map((c, i) => [c, v[i]])));
}

/**
 * One budget file. In-memory caches are the source of truth while the app runs; SQLite files are the on-disk format:
 *   budgets/<id>/budget.json, budgets/<id>/main.sqlite, budgets/<id>/years/<year>.sqlite
 * Every change marks what is dirty and is flushed to disk shortly after (autosave).
 */
export class BudgetStore {
  settings: Settings = structuredClone(DEFAULT_SETTINGS);
  accounts: Account[] = [];
  groups: CategoryGroup[] = [];
  categories: Category[] = [];
  plans: YearPlan[] = [];
  payees = new Map<string, string | null>();
  openings = new Map<number, YearOpening>();
  /** Loaded years only. */
  tx = new Map<number, Transaction[]>();
  /** year → `${month}|${categoryId}` → amount */
  budgets = new Map<number, Map<string, number>>();
  /** Years that have a file on disk (loaded or not). */
  yearsOnDisk = new Set<number>();
  info: BudgetInfo;
  version = 0;
  saveDelay = 250;

  private listeners = new Set<Listener>();
  private dirtyMain = false;
  private dirtyYears = new Set<number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saving: Promise<void> = Promise.resolve();
  onSaved?: () => void;
  onError?: (e: unknown) => void;

  constructor(public readonly SQL: SqlJsStatic, public fs: FileStore, info: BudgetInfo, public today: () => string = todayISO) {
    this.info = info;
  }

  get dir() {
    return `budgets/${this.info.id}`;
  }
  get currentYear() {
    return yearOf(this.today());
  }

  // ───────────────────────── lifecycle ─────────────────────────

  static async create(SQL: SqlJsStatic, fs: FileStore, name: string, opts: { seed?: boolean; today?: () => string; setup?: (s: BudgetStore) => void } = {}) {
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) + '-' + uid().slice(0, 4);
    const info: BudgetInfo = { id, name, created: new Date().toISOString(), formatVersion: FORMAT_VERSION };
    const s = new BudgetStore(SQL, fs, info, opts.today);
    s.settings.name = name;
    opts.setup?.(s);
    s.settings.calc = 3;
    if (opts.seed !== false) s.seedDefaults();
    s.tx.set(s.currentYear, []);
    s.budgets.set(s.currentYear, new Map());
    s.yearsOnDisk.add(s.currentYear);
    s.markMain();
    s.markYear(s.currentYear);
    await s.flush();
    return s;
  }

  static async open(SQL: SqlJsStatic, fs: FileStore, id: string, opts: { today?: () => string; setup?: (s: BudgetStore) => void } = {}) {
    const infoBytes = await fs.read(`budgets/${id}/budget.json`);
    if (!infoBytes) throw new Error(`Budget "${id}" not found`);
    const info = JSON.parse(dec(infoBytes)) as BudgetInfo;
    if (info.formatVersion > FORMAT_VERSION) throw new Error('This budget was made by a newer version of Finwise. Please update the app.');
    const s = new BudgetStore(SQL, fs, info, opts.today);
    const main = await fs.read(`${s.dir}/main.sqlite`);
    if (!main) throw new Error('main.sqlite is missing');
    s.loadMain(main);
    opts.setup?.(s);
    for (const f of await fs.list(`${s.dir}/years`)) {
      const m = /^(\d{4})\.sqlite$/.exec(f);
      if (m) s.yearsOnDisk.add(+m[1]);
    }
    const cy = s.currentYear;
    // Load the current year and the one before it (needed for the 3-month view in Jan/Feb).
    for (const y of [cy - 1, cy]) if (s.yearsOnDisk.has(y)) await s.loadYear(y);
    await s.rolloverIfNeeded();
    await s.recalcOnce();
    return s;
  }

  static async listBudgets(fs: FileStore): Promise<BudgetInfo[]> {
    const out: BudgetInfo[] = [];
    for (const id of await fs.list('budgets')) {
      const b = await fs.read(`budgets/${id}/budget.json`);
      if (b) {
        try {
          out.push(JSON.parse(dec(b)));
        } catch {
          /* skip broken entry */
        }
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  // ───────────────────────── persistence ─────────────────────────

  markMain() {
    this.dirtyMain = true;
    this.schedule();
  }
  markYear(y: number) {
    this.dirtyYears.add(y);
    this.yearsOnDisk.add(y);
    this.schedule();
  }
  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.saveDelay);
  }

  /** Write everything that changed. Safe to call any time; calls are serialised. */
  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.discarded) return this.saving;
    this.saving = this.saving.then(async () => {
      try {
        if (this.dirtyMain) {
          this.dirtyMain = false;
          await this.fs.write(`${this.dir}/main.sqlite`, this.serializeMain());
          await this.fs.write(`${this.dir}/budget.json`, enc(JSON.stringify({ ...this.info, name: this.settings.name }, null, 2)));
        }
        const ys = [...this.dirtyYears];
        this.dirtyYears.clear();
        for (const y of ys) await this.fs.write(`${this.dir}/years/${y}.sqlite`, this.serializeYear(y));
        this.onSaved?.();
      } catch (e) {
        this.onError?.(e);
        throw e;
      }
    });
    return this.saving;
  }

  private discarded = false;
  /** Stop saving for good, after any save in progress. Used just before the budget's files are deleted. */
  async discard() {
    this.discarded = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.saving.catch(() => {});
  }

  get hasUnsaved() {
    return !this.discarded && (this.dirtyMain || this.dirtyYears.size > 0);
  }

  serializeMain(): Uint8Array {
    const db = new this.SQL.Database();
    try {
      db.exec(MAIN_SCHEMA);
      const meta = db.prepare('INSERT INTO meta VALUES (?,?)');
      meta.run(['formatVersion', String(FORMAT_VERSION)]);
      meta.run(['settings', JSON.stringify(this.settings)]);
      meta.run(['info', JSON.stringify(this.info)]);
      meta.free();
      const a = db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?,?,?,?,?,?,?)');
      for (const x of this.accounts)
        a.run([x.id, x.name, x.type, +x.offBudget, x.opening, x.openingDate, +x.primary, 1, +x.closed, x.sort, x.notes]);
      a.free();
      const g = db.prepare('INSERT INTO category_groups VALUES (?,?,?,?,?)');
      for (const x of this.groups) g.run([x.id, x.name, x.kind, x.sort, +x.hidden]);
      g.free();
      const c = db.prepare('INSERT INTO categories VALUES (?,?,?,?,?,?,?,?)');
      for (const x of this.categories) c.run([x.id, x.groupId, x.name, x.planned, +x.recurring, x.dueDay, +x.hidden, x.sort]);
      c.free();
      const p = db.prepare('INSERT INTO payees VALUES (?,?)');
      for (const [n, cat] of this.payees) p.run([n, cat]);
      p.free();
      const pl = db.prepare('INSERT INTO plans VALUES (?,?,?,?,?)');
      for (const x of this.plans) pl.run([x.year, x.monthly, x.NEEDS, x.WANTS, x.INVESTMENT]);
      pl.free();
      const o = db.prepare('INSERT INTO year_openings VALUES (?,?)');
      for (const [y, x] of this.openings) o.run([y, JSON.stringify(x)]);
      o.free();
      return db.export();
    } finally {
      db.close();
    }
  }

  loadMain(bytes: Uint8Array) {
    const db = new this.SQL.Database(bytes);
    try {
      const meta = Object.fromEntries(rows(db, 'SELECT key, value FROM meta').map((r) => [r.key, r.value]));
      if (+meta.formatVersion > FORMAT_VERSION) throw new Error('This budget was made by a newer version of Finwise.');
      this.settings = { ...structuredClone(DEFAULT_SETTINGS), ...JSON.parse(meta.settings || '{}') };
      this.accounts = rows(db, 'SELECT * FROM accounts ORDER BY sort').map((r) => ({
        id: r.id, name: r.name, type: r.type, offBudget: !!r.offbudget, opening: r.opening, openingDate: r.opening_date,
        primary: !!r.is_primary, closed: !!r.closed, sort: r.sort, notes: r.notes ?? '',
      }));
      this.groups = rows(db, 'SELECT * FROM category_groups ORDER BY sort').map((r) => ({
        id: r.id, name: r.name, kind: r.kind as GroupKind, sort: r.sort, hidden: !!r.hidden,
      }));
      this.categories = rows(db, 'SELECT * FROM categories ORDER BY sort').map((r) => ({
        id: r.id, groupId: r.group_id, name: r.name, planned: r.planned, recurring: !!r.recurring, dueDay: r.due_day ?? 0,
        hidden: !!r.hidden, sort: r.sort,
      }));
      this.payees = new Map(rows(db, 'SELECT * FROM payees').map((r) => [r.name, r.last_category]));
      this.plans = rows(db, 'SELECT * FROM plans ORDER BY year').map((r) => ({
        year: r.year, monthly: r.monthly, NEEDS: r.needs, WANTS: r.wants, INVESTMENT: r.invest,
      }));
      this.openings = new Map(rows(db, 'SELECT * FROM year_openings').map((r) => [r.year, JSON.parse(r.data)]));
    } finally {
      db.close();
    }
  }

  serializeYear(y: number): Uint8Array {
    const db = new this.SQL.Database();
    try {
      db.exec(YEAR_SCHEMA);
      db.run('INSERT INTO meta VALUES (?,?)', ['year', String(y)]);
      db.run('INSERT INTO meta VALUES (?,?)', ['formatVersion', String(FORMAT_VERSION)]);
      const t = db.prepare('INSERT INTO transactions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
      db.exec('BEGIN');
      for (const x of this.tx.get(y) ?? [])
        t.run([x.id, x.date, x.accountId, x.amount, x.payee, x.categoryId, x.notes, +x.cleared, x.transferId, x.parentId,
          +x.isParent, x.importedId, x.createdAt]);
      t.free();
      const b = db.prepare('INSERT INTO budget_months VALUES (?,?,?)');
      for (const [k, v] of this.budgets.get(y) ?? new Map()) {
        const [m, c] = k.split('|');
        if (v !== 0) b.run([m, c, v]);
      }
      b.free();
      db.exec('COMMIT');
      return db.export();
    } finally {
      db.close();
    }
  }

  loadYearBytes(y: number, bytes: Uint8Array) {
    const db = new this.SQL.Database(bytes);
    try {
      const tx = rows(db, 'SELECT * FROM transactions ORDER BY date, created_at').map((r) => ({
        id: r.id, date: r.date, accountId: r.account_id, amount: r.amount, payee: r.payee ?? '', categoryId: r.category_id,
        notes: r.notes ?? '', cleared: !!r.cleared, transferId: r.transfer_id, parentId: r.parent_id, isParent: !!r.is_parent,
        importedId: r.imported_id, createdAt: r.created_at ?? 0,
      })) as Transaction[];
      this.tx.set(y, tx);
      this.budgets.set(y, new Map(rows(db, 'SELECT * FROM budget_months').map((r) => [`${r.month}|${r.category_id}`, r.amount])));
      this.yearsOnDisk.add(y);
    } finally {
      db.close();
    }
  }

  /** Load a year's file if it exists and is not loaded yet. */
  async loadYear(y: number) {
    if (this.tx.has(y)) return;
    const b = await this.fs.read(`${this.dir}/years/${y}.sqlite`);
    if (b) this.loadYearBytes(y, b);
    else {
      this.tx.set(y, []);
      this.budgets.set(y, new Map());
    }
    // Undo steps taken before this year was opened don't know it. Give them the year as it is on disk,
    // otherwise undoing one of them would empty the year.
    const known = { tx: structuredClone(this.tx.get(y)!), budgets: new Map(this.budgets.get(y)!) };
    for (const s of [...this.undoStack, ...this.redoStack])
      if (!s.tx.has(y)) {
        s.tx.set(y, known.tx);
        s.budgets.set(y, known.budgets);
      }
    this.emit();
  }

  /** Make sure a year exists in memory, creating an empty one (marked dirty) if needed. */
  private ensureYear(y: number): Transaction[] {
    if (!this.tx.has(y)) {
      this.tx.set(y, []);
      this.budgets.set(y, new Map());
    }
    return this.tx.get(y)!;
  }

  // ───────────────────────── defaults ─────────────────────────

  seedDefaults() {
    const y = this.currentYear;
    this.plans = [{ year: y, monthly: 0, NEEDS: 50, WANTS: 30, INVESTMENT: 20 }];
    this.seedCategories();
  }
  private seedCategories() {
    const g = (name: string, kind: GroupKind, cats: [string, number?, boolean?][]) => {
      const grp = this.addGroup(name, kind, false);
      for (const [n, p = 0, r = false] of cats) this.addCategory(grp.id, n, { planned: p * 100, recurring: r }, false);
    };
    g('HOME', 'NEEDS', [['Rent', 0, true], ['Electricity', 0, true], ['Household help'], ['Home maintenance']]);
    g('FOOD', 'NEEDS', [['Groceries'], ['Vegetables & fruits'], ['Milk', 0, true]]);
    g('TRANSPORT', 'NEEDS', [['Fuel'], ['Cab / public transport'], ['Vehicle EMI', 0, true]]);
    g('HEALTH', 'NEEDS', [['Medicines'], ['Health insurance', 0, true]]);
    g('BILLS & SUBSCRIPTIONS', 'NEEDS', [['Internet + mobile', 0, true], ['OTT / apps', 0, true]]);
    g('LIFESTYLE', 'WANTS', [['Eating out'], ['Shopping & clothing'], ['Entertainment']]);
    g('GOALS', 'WANTS', [['Vacation fund'], ['Gifts & donations']]);
    g('MUTUAL FUNDS', 'INVESTMENT', [['MF SIP', 0, true]]);
    g('SAVINGS SCHEMES', 'INVESTMENT', [['PPF', 0, true], ['Emergency fund']]);
    g('STOCKS', 'INVESTMENT', [['Stocks']]);
    g('INCOME', 'INCOME', [['Salary'], ['Interest'], ['Dividend'], ['Bonus'], ['Refund'], ['Other income']]);
  }

  // ───────────────────────── settings & plans ─────────────────────────

  updateSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
    if (patch.name) this.info.name = patch.name;
    this.markMain();
    this.emit();
  }

  /** Plan for a year: its own, else the nearest earlier one, else the earliest later one, else a neutral 50/30/20. */
  planFor(year: number): YearPlan {
    const own = this.plans.find((p) => p.year === year);
    if (own) return own;
    const earlier = this.plans.filter((p) => p.year < year).sort((a, b) => b.year - a.year)[0];
    if (earlier) return { ...earlier, year };
    const later = [...this.plans].sort((a, b) => a.year - b.year)[0];
    if (later) return { ...later, year };
    return { year, monthly: 0, NEEDS: 50, WANTS: 30, INVESTMENT: 20 };
  }

  setPlan(plan: YearPlan) {
    this.plans = [...this.plans.filter((p) => p.year !== plan.year), plan].sort((a, b) => a.year - b.year);
    this.markMain();
    this.emit();
  }
  removePlan(year: number) {
    this.plans = this.plans.filter((p) => p.year !== year);
    this.markMain();
    this.emit();
  }

  // ───────────────────────── accounts ─────────────────────────

  addAccount(a: Partial<Account> & { name: string }): Account {
    const name = a.name.trim();
    if (!name) throw new Error('Account name is required');
    if (this.accounts.some((x) => x.name.toLowerCase() === name.toLowerCase() && !x.closed)) throw new Error(`An account called "${name}" already exists`);
    const acc: Account = {
      id: uid(), type: 'Savings', offBudget: false, opening: 0, openingDate: this.today(), primary: false,
      closed: false, sort: this.accounts.length, notes: '', ...a, name,
    };
    if (acc.primary) this.accounts.forEach((x) => (x.primary = false));
    if (!acc.primary && !acc.offBudget && !this.accounts.some((x) => x.primary && !x.closed)) {
      this.accounts.forEach((x) => (x.primary = false));
      acc.primary = true;
    }
    this.accounts.push(acc);
    this.markMain();
    if (acc.opening) {
      this.shiftFirstOpening({ ...acc, opening: 0 }, acc);
      this.recomputeOpeningsFrom(yearOf(acc.openingDate));
    }
    this.emit();
    return acc;
  }

  updateAccount(id: string, patch: Partial<Account>) {
    const a = this.account(id);
    if (patch.name !== undefined) {
      const n = patch.name.trim();
      if (!n) throw new Error('Account name is required');
      if (this.accounts.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase() && !x.closed)) throw new Error(`An account called "${n}" already exists`);
      patch.name = n;
    }
    if (patch.primary) this.accounts.forEach((x) => (x.primary = false));
    const was = { ...a };
    Object.assign(a, patch);
    this.markMain();
    // On/off budget or opening changes affect year openings.
    if ('closed' in patch || 'offBudget' in patch || 'opening' in patch || 'openingDate' in patch) {
      this.shiftFirstOpening(was, a);
      this.recomputeOpeningsFrom(Math.min(yearOf(was.openingDate), yearOf(a.openingDate)));
    }
    this.emit();
  }
  /** The first year can have a stored opening with nothing before it to recalculate it from: move it by the difference. */
  private shiftFirstOpening(was: Account, now: Account) {
    const first = Math.min(...this.yearsOnDisk, ...this.tx.keys());
    const stored = this.openings.get(first);
    if (!stored) return;
    const held = (a: Account) => (a.openingDate < `${first}-01-01` ? a.opening : 0);
    stored.accounts[now.id] = (stored.accounts[now.id] ?? 0) + held(now) - held(was);
    stored.toBudget += (now.offBudget ? 0 : held(now)) - (was.offBudget ? 0 : held(was));
  }
  /** Change an opening balance, refusing if that would alter a locked year. */
  forceOpening(id: string, opening: number) {
    const y = yearOf(this.account(id).openingDate);
    for (const l of this.settings.lockedYears) if (l >= y) this.assertUnlocked(l);
    this.updateAccount(id, { opening });
  }

  /** Entries the user would see in an account, in every loaded year (a split counts once). */
  entryCount(id: string): number {
    return this.allLoadedTx().filter((t) => t.accountId === id && !t.parentId).length;
  }

  /** Deleting an account changes every year from its first money on, so none of those may be locked. */
  assertCanDelete(id: string) {
    const a = this.account(id);
    const years = this.allLoadedTx().filter((t) => t.accountId === id).map((t) => yearOf(t.date));
    if (a.opening) years.push(yearOf(a.openingDate));
    const from = Math.min(...years);
    for (const l of [...this.settings.lockedYears].sort()) if (l >= from) this.assertUnlocked(l);
  }

  /**
   * Delete an account with its entries and opening balance. The other side of its transfers stays as a plain entry, so no
   * other account's balance changes. Call loadAllYears() first, take a backup, and wrap in act().
   */
  deleteAccount(id: string) {
    this.assertCanDelete(id);
    const a = this.account(id);
    const first = Math.min(...this.yearsOnDisk, ...this.tx.keys());
    const all = new Map(this.allLoadedTx().map((t) => [t.id, t]));
    for (const [y, list] of this.tx) {
      const mine = list.filter((t) => t.accountId === id);
      if (!mine.length) continue;
      for (const t of mine) {
        const other = t.transferId ? all.get(t.transferId) : undefined;
        if (!other) continue;
        other.transferId = null;
        // Between two everyday accounts a transfer has no category. It still has to count in To Budget, as an adjustment.
        if (!a.offBudget && !this.account(other.accountId).offBudget && !other.categoryId) other.categoryId = ADJUSTMENT;
        this.markYear(yearOf(other.date));
      }
      this.tx.set(y, list.filter((t) => t.accountId !== id));
      this.markYear(y);
    }
    const stored = this.openings.get(first);
    if (stored) {
      if (!a.offBudget) stored.toBudget -= stored.accounts[id] ?? 0;
      delete stored.accounts[id];
    }
    this.accounts = this.accounts.filter((x) => x.id !== id);
    if (a.primary) {
      const next = this.accounts.find((x) => !x.closed && !x.offBudget);
      if (next) next.primary = true;
    }
    this.markMain();
    this.recomputeOpeningsFrom(0);
    this.emit();
  }

  account(id: string): Account {
    const a = this.accounts.find((x) => x.id === id);
    if (!a) throw new Error('Unknown account');
    return a;
  }

  // ───────────────────────── categories ─────────────────────────

  addGroup(name: string, kind: GroupKind, notify = true): CategoryGroup {
    const g: CategoryGroup = { id: uid(), name: name.trim() || 'New group', kind, sort: this.groups.length, hidden: false };
    this.groups.push(g);
    if (notify) {
      this.markMain();
      this.emit();
    }
    return g;
  }
  updateGroup(id: string, patch: Partial<CategoryGroup>) {
    const g = this.groups.find((x) => x.id === id);
    if (!g) throw new Error('Unknown group');
    Object.assign(g, patch);
    this.markMain();
    this.emit();
  }
  deleteGroup(id: string) {
    if (this.categories.some((c) => c.groupId === id)) throw new Error('Move or delete the categories in this group first');
    this.groups = this.groups.filter((g) => g.id !== id);
    this.markMain();
    this.emit();
  }

  addCategory(groupId: string, name: string, extra: Partial<Category> = {}, notify = true): Category {
    const n = name.trim();
    if (!n) throw new Error('Category name is required');
    if (this.categories.some((c) => c.name.toLowerCase() === n.toLowerCase())) throw new Error(`A category called "${n}" already exists`);
    const c: Category = { id: uid(), groupId, name: n, planned: 0, recurring: false, dueDay: 0, hidden: false, sort: this.categories.length, ...extra };
    this.categories.push(c);
    if (notify) {
      this.markMain();
      this.emit();
    }
    return c;
  }
  updateCategory(id: string, patch: Partial<Category>) {
    const c = this.category(id);
    if (patch.name !== undefined) {
      const n = patch.name.trim();
      if (!n) throw new Error('Category name is required');
      if (this.categories.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) throw new Error(`A category called "${n}" already exists`);
      patch.name = n;
    }
    Object.assign(c, patch);
    this.markMain();
    this.emit();
  }
  /** Delete a category; its transactions and budget amounts move to `moveTo` (or become uncategorised). */
  deleteCategory(id: string, moveTo: string | null) {
    for (const [y, list] of this.tx) {
      let changed = false;
      for (const t of list) if (t.categoryId === id) {
        t.categoryId = moveTo;
        changed = true;
      }
      const b = this.budgets.get(y)!;
      for (const [k, v] of [...b]) {
        const [m, c] = k.split('|');
        if (c === id) {
          b.delete(k);
          if (moveTo) b.set(`${m}|${moveTo}`, (b.get(`${m}|${moveTo}`) ?? 0) + v);
          changed = true;
        }
      }
      if (changed) this.markYear(y);
    }
    this.categories = this.categories.filter((c) => c.id !== id);
    this.markMain();
    this.recomputeOpeningsFrom(Math.min(...this.tx.keys()));
    this.emit();
  }
  category(id: string): Category {
    const c = this.categories.find((x) => x.id === id);
    if (!c) throw new Error('Unknown category');
    return c;
  }
  groupOf(catId: string | null): CategoryGroup | undefined {
    if (!catId) return undefined;
    const c = this.categories.find((x) => x.id === catId);
    return c ? this.groups.find((g) => g.id === c.groupId) : undefined;
  }
  kindOf(catId: string | null): GroupKind | null {
    return this.groupOf(catId)?.kind ?? null;
  }

  // ───────────────────────── transactions ─────────────────────────

  isLocked(year: number) {
    return this.settings.lockedYears.includes(year);
  }
  private assertUnlocked(year: number) {
    if (this.isLocked(year)) throw new Error(`${year} is locked. Unlock it in Settings → Data to make changes.`);
  }

  allLoadedTx(): Transaction[] {
    return [...this.tx.values()].flat();
  }
  findTx(id: string): { tx: Transaction; year: number } | null {
    for (const [y, list] of this.tx) {
      const t = list.find((x) => x.id === id);
      if (t) return { tx: t, year: y };
    }
    return null;
  }

  private insert(t: Transaction) {
    const y = yearOf(t.date);
    this.assertUnlocked(y);
    const list = this.ensureYear(y);
    // keep sorted by date, then entry order
    let i = list.length;
    while (i > 0 && list[i - 1].date > t.date) i--;
    list.splice(i, 0, t);
    this.markYear(y);
    return y;
  }
  private removeRow(id: string): number | null {
    const f = this.findTx(id);
    if (!f) return null;
    this.assertUnlocked(f.year);
    const list = this.tx.get(f.year)!;
    list.splice(list.indexOf(f.tx), 1);
    this.markYear(f.year);
    return f.year;
  }

  addTransaction(t: Partial<Transaction> & { accountId: string; date: string; amount: number }, opts: { notify?: boolean } = {}): Transaction {
    this.account(t.accountId);
    const row: Transaction = {
      id: uid(), payee: '', categoryId: null, notes: '', cleared: false, transferId: null, parentId: null, isParent: false,
      importedId: null, createdAt: Date.now(), ...t,
    };
    if (this.account(row.accountId).offBudget && !row.transferId) row.categoryId = null;
    const y = this.insert(row);
    if (row.payee && row.categoryId && row.categoryId !== ADJUSTMENT && !row.parentId) this.payees.set(row.payee, row.categoryId), this.markMain();
    if (opts.notify !== false) {
      this.recomputeOpeningsFrom(y);
      this.emit();
    }
    return row;
  }

  /**
   * Transfer between two accounts: two linked rows. A category is kept only on the on-budget side and only when the
   * other side is off-budget (e.g. Salary account → PPF with category "PPF" counts as invested).
   */
  addTransfer(p: { from: string; to: string; date: string; amount: number; notes?: string; categoryId?: string | null; cleared?: boolean }) {
    if (p.from === p.to) throw new Error('Choose two different accounts');
    if (p.amount <= 0) throw new Error('Amount must be greater than zero');
    const a = this.account(p.from), b = this.account(p.to);
    const crossing = a.offBudget !== b.offBudget;
    const idA = uid(), idB = uid();
    const now = Date.now();
    const common = { date: p.date, notes: p.notes ?? '', cleared: p.cleared ?? false, parentId: null, isParent: false, importedId: null, createdAt: now };
    const rowA: Transaction = { ...common, id: idA, accountId: a.id, amount: -p.amount, payee: `Transfer → ${b.name}`, transferId: idB,
      categoryId: crossing && !a.offBudget ? p.categoryId ?? null : null };
    const rowB: Transaction = { ...common, id: idB, accountId: b.id, amount: p.amount, payee: `Transfer ← ${a.name}`, transferId: idA,
      categoryId: crossing && !b.offBudget ? p.categoryId ?? null : null };
    this.insert(rowA);
    this.insert(rowB);
    this.recomputeOpeningsFrom(yearOf(p.date));
    this.emit();
    return [rowA, rowB] as const;
  }

  /** Split one transaction into several categories. `parts` amounts must add up to the total. */
  addSplit(p: { accountId: string; date: string; payee: string; notes?: string; cleared?: boolean; parts: { categoryId: string | null; amount: number; notes?: string }[] }) {
    const total = p.parts.reduce((s, x) => s + x.amount, 0);
    if (p.parts.length < 2) throw new Error('A split needs at least two lines');
    const parent = this.addTransaction({ accountId: p.accountId, date: p.date, amount: total, payee: p.payee, notes: p.notes ?? '', cleared: p.cleared ?? false, isParent: true }, { notify: false });
    for (const part of p.parts)
      this.addTransaction({ accountId: p.accountId, date: p.date, amount: part.amount, payee: p.payee, categoryId: part.categoryId, notes: part.notes ?? '', cleared: p.cleared ?? false, parentId: parent.id }, { notify: false });
    this.recomputeOpeningsFrom(yearOf(p.date));
    this.emit();
    return parent;
  }

  children(parentId: string): Transaction[] {
    return this.allLoadedTx().filter((t) => t.parentId === parentId);
  }

  updateTransaction(id: string, patch: Partial<Transaction>) {
    const f = this.findTx(id);
    if (!f) throw new Error('Transaction not found');
    this.assertUnlocked(f.year);
    const t = f.tx;
    const years = new Set([f.year]);
    // Keep transfer halves in sync for date / amount / cleared / notes.
    const other = t.transferId ? this.findTx(t.transferId) : null;
    if (patch.date && yearOf(patch.date) !== f.year) {
      this.removeRow(t.id);
      Object.assign(t, patch);
      this.insert(t);
      years.add(yearOf(t.date));
    } else {
      Object.assign(t, patch);
      if (patch.date) {
        const list = this.tx.get(f.year)!;
        list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt));
      }
      this.markYear(f.year);
    }
    if (other) {
      const op: Partial<Transaction> = {};
      if (patch.amount !== undefined) op.amount = -patch.amount;
      if (patch.date !== undefined) op.date = patch.date;
      if (patch.notes !== undefined) op.notes = patch.notes;
      if (Object.keys(op).length) {
        const oy = other.year;
        if (op.date && yearOf(op.date) !== oy) {
          this.removeRow(other.tx.id);
          Object.assign(other.tx, op);
          this.insert(other.tx);
        } else {
          Object.assign(other.tx, op);
          this.markYear(oy);
        }
        years.add(oy);
      }
    }
    if (t.isParent && (patch.date || patch.accountId || patch.cleared !== undefined)) {
      for (const c of this.children(t.id)) {
        const cp: Partial<Transaction> = {};
        if (patch.date) cp.date = patch.date;
        if (patch.accountId) cp.accountId = patch.accountId;
        if (patch.cleared !== undefined) cp.cleared = patch.cleared;
        this.updateTransaction(c.id, cp);
      }
    }
    if (patch.categoryId && patch.categoryId !== ADJUSTMENT && t.payee && !t.transferId) {
      this.payees.set(t.payee, patch.categoryId);
      this.markMain();
    }
    this.recomputeOpeningsFrom(Math.min(...years));
    this.emit();
  }

  deleteTransaction(id: string) {
    const f = this.findTx(id);
    if (!f) return;
    let minYear = f.year;
    if (f.tx.transferId) {
      const y = this.removeRow(f.tx.transferId);
      if (y !== null) minYear = Math.min(minYear, y);
    }
    for (const c of this.children(id)) this.removeRow(c.id);
    if (f.tx.parentId) {
      // deleting one line of a split: delete the whole split
      this.deleteTransaction(f.tx.parentId);
      return;
    }
    this.removeRow(id);
    this.recomputeOpeningsFrom(minYear);
    this.emit();
  }

  /** Bulk add (used by importers). Skips nothing: duplicate checks happen before calling this. */
  addMany(list: (Partial<Transaction> & { accountId: string; date: string; amount: number })[]) {
    let minY = Infinity;
    for (const t of list) {
      const r = this.addTransaction(t, { notify: false });
      minY = Math.min(minY, yearOf(r.date));
    }
    if (list.length) {
      this.recomputeOpeningsFrom(minY);
      this.emit();
    }
  }

  // ───────────────────────── budget amounts ─────────────────────────

  budgeted(month: string, catId: string): number {
    return this.budgets.get(+month.slice(0, 4))?.get(`${month}|${catId}`) ?? 0;
  }
  setBudgeted(month: string, catId: string, amount: number) {
    const y = +month.slice(0, 4);
    this.assertUnlocked(y);
    this.ensureYear(y);
    const b = this.budgets.get(y)!;
    if (amount === 0) b.delete(`${month}|${catId}`);
    else b.set(`${month}|${catId}`, amount);
    this.markYear(y);
    this.recomputeOpeningsFrom(y);
    this.emit();
  }
  /** Set the budget of every visible expense category for a month in one step (missing ids become 0). */
  setBudgets(month: string, values: Record<string, number>) {
    const y = +month.slice(0, 4);
    this.assertUnlocked(y);
    this.ensureYear(y);
    const b = this.budgets.get(y)!;
    for (const c of this.categories) {
      const k = this.kindOf(c.id);
      if (!k || k === 'INCOME' || c.hidden) continue;
      const v = values[c.id] ?? 0;
      if (v) b.set(`${month}|${c.id}`, v);
      else b.delete(`${month}|${c.id}`);
    }
    this.markYear(y);
    this.recomputeOpeningsFrom(y);
    this.emit();
  }
  /** Give every visible expense category its Planned amount for a month. */
  fillFromPlan(month: string) {
    const y = +month.slice(0, 4);
    this.assertUnlocked(y);
    this.ensureYear(y);
    const b = this.budgets.get(y)!;
    for (const c of this.categories) {
      const k = this.kindOf(c.id);
      if (!k || k === 'INCOME' || c.hidden) continue;
      if (c.planned) b.set(`${month}|${c.id}`, c.planned);
      else b.delete(`${month}|${c.id}`);
    }
    this.markYear(y);
    this.recomputeOpeningsFrom(y);
    this.emit();
  }

  // ───────────────────────── bulk deletes (Settings → Danger zone) ─────────────────────────
  // Call loadAllYears() first, take a backup, and wrap these in act() so they can be undone.

  async loadAllYears() {
    for (const y of this.yearsOnDisk)
      if (!this.tx.has(y) && !(await this.fs.read(`${this.dir}/years/${y}.sqlite`))) throw new Error(`${y} could not be opened. Connect to Google Drive and try again.`);
    await this.ensureChainLoaded(0);
  }

  /** What deleting a period ("2026" or "2026-03") removes: rows, how many entries the user sees, and money per account. */
  periodEntries(period: string) {
    const ids = new Set<string>();
    for (const t of this.allLoadedTx())
      if (t.date.startsWith(period + '-')) {
        ids.add(t.id);
        if (t.transferId) ids.add(t.transferId);
      }
    // Split lines go with their parent.
    const list = this.allLoadedTx().filter((t) => ids.has(t.id) || (t.parentId && ids.has(t.parentId)));
    const removed: Record<string, number> = {};
    let count = 0;
    for (const t of list) {
      if (t.parentId) continue;
      count++;
      removed[t.accountId] = (removed[t.accountId] ?? 0) + t.amount;
    }
    return { list, count, removed };
  }

  /**
   * Delete one month or one year of transactions.
   * balances: 'keep' moves the opening balances so today's figures stay the same, 'change' leaves the openings alone,
   * 'zero' sets every opening balance to 0.
   */
  deleteEntries(period: string, opts: { balances: 'keep' | 'change' | 'zero'; clearBudgets?: boolean }) {
    const { list, count, removed } = this.periodEntries(period);
    const years = new Set([+period.slice(0, 4), ...list.map((t) => yearOf(t.date))]);
    years.forEach((y) => this.assertUnlocked(y));
    const gone = new Set(list.map((t) => t.id));
    for (const y of years) {
      this.ensureYear(y);
      this.tx.set(y, this.tx.get(y)!.filter((t) => !gone.has(t.id)));
      this.markYear(y);
    }
    if (opts.clearBudgets)
      for (const y of years) {
        const b = this.budgets.get(y)!;
        for (const k of [...b.keys()]) if (k.startsWith(period)) b.delete(k); // keys are `YYYY-MM|category`
      }
    if (opts.balances !== 'change') {
      // A first year brought in by a year import has its own stored opening, which holds older accounts' balances.
      const first = Math.min(...this.yearsOnDisk, ...this.tx.keys());
      const stored = this.openings.get(first);
      for (const a of this.accounts) {
        const inStored = !!stored && a.openingDate < `${first}-01-01`;
        if (opts.balances === 'zero') {
          a.opening = 0;
          if (inStored) stored.accounts[a.id] = 0;
        } else {
          const d = removed[a.id] ?? 0;
          a.opening += d;
          if (inStored) stored.accounts[a.id] = (stored.accounts[a.id] ?? 0) + d;
        }
      }
    }
    this.markMain();
    this.recomputeOpeningsFrom(0);
    this.emit();
    return count;
  }

  private assertNothingLocked() {
    const y = [...this.settings.lockedYears].sort()[0];
    if (y !== undefined) this.assertUnlocked(y);
  }

  /** Delete every category. Entries become uncategorised and budgeted amounts go. */
  deleteAllCategories(groups: 'keep' | 'delete' | 'starter') {
    this.assertNothingLocked();
    const n = this.categories.length;
    for (const [y, list] of this.tx) {
      for (const t of list) if (t.categoryId !== ADJUSTMENT) t.categoryId = null;
      this.budgets.set(y, new Map());
      this.markYear(y);
    }
    for (const p of this.payees.keys()) this.payees.set(p, null);
    this.categories = [];
    if (groups !== 'keep') this.groups = [];
    if (groups === 'starter') this.seedCategories();
    this.markMain();
    this.recomputeOpeningsFrom(0);
    this.emit();
    return n;
  }

  /** Remove all entries and budgeted amounts, and start every account again from a balance on a date. */
  startFromScratch(date: string, openings: Record<string, number>) {
    this.assertNothingLocked();
    const y0 = yearOf(date);
    this.ensureYear(y0);
    for (const y of this.tx.keys()) {
      this.tx.set(y, []);
      this.budgets.set(y, new Map());
      this.markYear(y);
    }
    for (const a of this.accounts) {
      a.opening = openings[a.id] ?? 0;
      a.openingDate = date;
    }
    this.openings.clear();
    this.settings = { ...this.settings, sample: undefined }; // from here on the numbers are the user's own
    this.markMain();
    this.recomputeOpeningsFrom(0);
    this.emit();
  }

  // ───────────────────────── years & openings ─────────────────────────

  /** Opening state of a year: stored, or derived from account openings for the first year. */
  openingFor(year: number): YearOpening {
    const stored = this.openings.get(year);
    if (stored) return stored;
    const accounts: Record<string, number> = {};
    let toBudget = 0; // money in on-budget accounts opened before the first year is there to budget
    for (const a of this.accounts)
      if (a.openingDate < `${year}-01-01`) {
        accounts[a.id] = a.opening;
        if (!a.offBudget) toBudget += a.opening;
      }
    return { accounts, categories: {}, toBudget, overspent: 0 };
  }

  /** Hook set by the budget engine so the store can compute next-year openings without a circular import. */
  computeClosing?: (store: BudgetStore, year: number) => YearOpening;

  /**
   * Recalculate stored openings for every year after `fromYear` whose data is on disk or loaded.
   * Years after `fromYear` that aren't loaded are loaded first (late edits to old years stay correct).
   */
  recomputeOpeningsFrom(fromYear: number) {
    if (!this.computeClosing || !isFinite(fromYear)) return;
    const allYears = [...new Set([...this.yearsOnDisk, ...this.tx.keys()])].sort();
    if (!allYears.length) return;
    const first = allYears[0];
    const last = Math.max(allYears[allYears.length - 1], this.currentYear);
    let changed = false;
    for (let y = Math.max(fromYear, first); y < last; y++) {
      if (!this.tx.has(y)) {
        // Not loaded: we can only chain through loaded years synchronously. Missing years are loaded by ensureChainLoaded().
        if (this.yearsOnDisk.has(y)) break;
        this.ensureYear(y);
      }
      const closing = this.computeClosing(this, y);
      const prev = this.openings.get(y + 1);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(closing)) {
        this.openings.set(y + 1, closing);
        changed = true;
      }
    }
    if (changed) this.markMain();
  }

  /** Load every year from `fromYear` to now so openings can be chained (used before editing old years). */
  async ensureChainLoaded(fromYear: number) {
    for (const y of [...this.yearsOnDisk].sort()) if (y >= fromYear) await this.loadYear(y);
  }

  /**
   * Before 0.5.0, money in accounts opened before the first year was missing from To Budget, and an account added with
   * a date in an earlier year was missing from later years. Before 0.5.2, uncategorised entries of closed accounts were
   * missing from To Budget. Recalculate the stored openings once.
   */
  private async recalcOnce() {
    if ((this.settings.calc ?? 1) >= 3 || !this.accounts.some((a) => a.closed || (a.opening && yearOf(a.openingDate) < this.currentYear))) return;
    try {
      await this.loadAllYears();
    } catch {
      return; // a year isn't available right now: try again next time
    }
    this.settings = { ...this.settings, calc: 3 };
    this.recomputeOpeningsFrom(0);
    this.markMain();
    this.emit();
  }

  /** At the first open in a new year: yearly backup, compute openings, create the new year's file. */
  async rolloverIfNeeded(): Promise<{ rolled: boolean; from?: number }> {
    const cy = this.currentYear;
    if (this.yearsOnDisk.has(cy)) return { rolled: false };
    const prevYears = [...this.yearsOnDisk].filter((y) => y < cy).sort();
    const last = prevYears[prevYears.length - 1];
    if (last === undefined) {
      this.ensureYear(cy);
      this.markYear(cy);
      await this.flush();
      return { rolled: false };
    }
    await this.ensureChainLoaded(last);
    if (this.beforeRollover) await this.beforeRollover(last);
    this.ensureYear(cy);
    this.markYear(cy);
    this.recomputeOpeningsFrom(last);
    await this.flush();
    this.emit();
    return { rolled: true, from: last };
  }
  /** Hook for the yearly backup (set by the backup module). */
  beforeRollover?: (closingYear: number) => Promise<void>;

  touch() {
    this.emit();
  }

  // ───────────────────────── undo ─────────────────────────

  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];

  private snapshot(): Snapshot {
    return structuredClone({
      settings: this.settings, accounts: this.accounts, groups: this.groups, categories: this.categories, plans: this.plans,
      payees: this.payees, openings: this.openings, tx: this.tx, budgets: this.budgets,
    });
  }
  private restore(s: Snapshot) {
    const loaded = new Set([...this.tx.keys(), ...s.tx.keys()]);
    Object.assign(this, structuredClone(s));
    this.info.name = this.settings.name;
    this.markMain();
    for (const y of loaded) {
      if (!this.tx.has(y)) {
        this.tx.set(y, []);
        this.budgets.set(y, new Map());
      }
      this.markYear(y);
    }
    this.emit();
  }
  /** Run a change so it can be undone with undo(). Keeps the last 50 steps. */
  act<T>(fn: () => T): T {
    const before = this.snapshot();
    const out = fn();
    this.undoStack.push(before);
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
    return out;
  }
  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }
  undo() {
    const s = this.undoStack.pop();
    if (!s) return false;
    this.redoStack.push(this.snapshot());
    this.restore(s);
    return true;
  }
  redo() {
    const s = this.redoStack.pop();
    if (!s) return false;
    this.undoStack.push(this.snapshot());
    this.restore(s);
    return true;
  }
}

interface Snapshot {
  settings: Settings;
  accounts: Account[];
  groups: CategoryGroup[];
  categories: Category[];
  plans: YearPlan[];
  payees: Map<string, string | null>;
  openings: Map<number, YearOpening>;
  tx: Map<number, Transaction[]>;
  budgets: Map<number, Map<string, number>>;
}
