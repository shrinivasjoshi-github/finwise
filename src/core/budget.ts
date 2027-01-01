import type { BudgetStore } from './store';
import { ADJUSTMENT, Bucket, BUCKETS, GroupKind, Transaction, YearOpening, monthKey, monthOf, yearOf } from './types';

export interface CatMonth {
  budgeted: number;
  /** Spending shown as a positive number (outflows minus refunds). */
  spent: number;
  /** Envelope: carry-in + budgeted − spent. Tracking: budgeted − spent. */
  balance: number;
  carryIn: number;
}

export interface MonthResult {
  month: string;
  /** Money received in income categories. Opening balances are not income. */
  income: number;
  /** Opening balances of everyday (on-budget) accounts that start this month. */
  opened: number;
  budgeted: number;
  spent: number;
  toBudget: number;
  /** Money available to budget this month: last month's To Budget plus this month's income. */
  available: number;
  /** Overspending carried in from the previous month (positive number). */
  prevOverspent: number;
  /** Total of negative category balances at month end (positive number). */
  overspent: number;
  cats: Record<string, CatMonth>;
}

export interface YearResult {
  year: number;
  months: MonthResult[];
  closing: YearOpening;
}

/**
 * Rows that count for budgeting: on-budget accounts, not split parents, with a category.
 * Uncategorised entries of a closed account count too (as adjustments), so that an account closed at zero adds up to zero.
 */
function budgetRows(store: BudgetStore, list: Transaction[]): Transaction[] {
  const off = new Set(store.accounts.filter((a) => a.offBudget).map((a) => a.id));
  const closed = new Set(store.accounts.filter((a) => a.closed).map((a) => a.id));
  return list.filter((t) => !t.isParent && !off.has(t.accountId) && (t.categoryId || (closed.has(t.accountId) && !t.transferId)));
}

/** Starting balances of on-budget accounts are there to budget from the month they were opened. */
function openedIn(store: BudgetStore, month: string): number {
  return store.accounts
    .filter((a) => !a.offBudget && a.openingDate && monthOf(a.openingDate) === month)
    .reduce((s, a) => s + a.opening, 0);
}

/** Compute every month of a year for the given budget type. The year must be loaded. */
export function computeYear(store: BudgetStore, year: number, type = store.settings.budgetType): YearResult {
  const opening = store.openingFor(year);
  const list = budgetRows(store, store.tx.get(year) ?? []);
  const kind = new Map<string, GroupKind | null>(store.categories.map((c) => [c.id, store.kindOf(c.id)]));
  const expenseCats = store.categories.filter((c) => {
    const k = kind.get(c.id);
    return k && k !== 'INCOME';
  });

  // activity per month per category
  const act = new Map<string, number>(); // `${m}|${cat}` → sum of amounts
  const income = new Array(12).fill(0);
  const adjusted = new Array(12).fill(0);
  for (const t of list) {
    const m = parseInt(t.date.slice(5, 7), 10) - 1;
    if (!t.categoryId || t.categoryId === ADJUSTMENT) adjusted[m] += t.amount;
    else if (kind.get(t.categoryId) === 'INCOME') income[m] += t.amount;
    else {
      const k = `${m}|${t.categoryId}`;
      act.set(k, (act.get(k) ?? 0) + t.amount);
    }
  }

  const months: MonthResult[] = [];
  let carry: Record<string, number> = type === 'envelope' ? { ...opening.categories } : {};
  let prevToBudget = opening.toBudget;
  let prevOverspent = opening.overspent;
  for (let m = 0; m < 12; m++) {
    const mk = monthKey(year, m);
    const cats: Record<string, CatMonth> = {};
    let budgeted = 0, spent = 0, overspent = 0;
    const nextCarry: Record<string, number> = {};
    for (const c of expenseCats) {
      const b = store.budgeted(mk, c.id);
      const a = act.get(`${m}|${c.id}`) ?? 0;
      const carryIn = type === 'envelope' ? carry[c.id] ?? 0 : 0;
      const bal = carryIn + b + a;
      cats[c.id] = { budgeted: b, spent: 0 - a, balance: bal, carryIn };
      budgeted += b;
      spent += -a;
      if (bal < 0) overspent += -bal;
      if (bal > 0) nextCarry[c.id] = bal;
    }
    const inc = income[m], opened = openedIn(store, mk);
    const before = prevToBudget + adjusted[m] + opened;
    const toBudget = before - prevOverspent + inc - budgeted;
    months.push({ month: mk, income: inc, opened, budgeted, spent, toBudget, available: before + inc, prevOverspent, overspent, cats });
    carry = nextCarry;
    prevToBudget = toBudget;
    prevOverspent = type === 'envelope' ? overspent : 0;
  }

  // account balances at year end
  const accounts: Record<string, number> = { ...opening.accounts };
  for (const a of store.accounts) if (yearOf(a.openingDate) === year) accounts[a.id] = (accounts[a.id] ?? 0) + a.opening;
  for (const t of store.tx.get(year) ?? []) if (!t.parentId) accounts[t.accountId] = (accounts[t.accountId] ?? 0) + t.amount;

  const last = months[11];
  const closing: YearOpening = {
    accounts,
    categories: type === 'envelope' ? carry : {},
    toBudget: type === 'envelope' ? last.toBudget : 0,
    overspent: type === 'envelope' ? last.overspent : 0,
  };
  return { year, months, closing };
}

/** Wire the engine into the store so openings are recomputed on every change. */
export function attachEngine(store: BudgetStore) {
  store.computeClosing = (s, y) => computeYear(s, y).closing;
}

// ───────────────────────── buckets ─────────────────────────

export interface BucketStat {
  bucket: Bucket;
  target: number;
  budgeted: number;
  spent: number;
}

export function bucketStats(store: BudgetStore, res: MonthResult, year: number): BucketStat[] {
  const plan = store.planFor(year);
  return BUCKETS.map((b) => {
    let budgeted = 0, spent = 0;
    for (const c of store.categories) {
      if (store.kindOf(c.id) !== b) continue;
      const cm = res.cats[c.id];
      if (!cm) continue;
      budgeted += cm.budgeted;
      spent += cm.spent;
    }
    return { bucket: b, target: Math.round((plan.monthly * plan[b]) / 100), budgeted, spent };
  });
}

/**
 * A planned amount as a whole % of that year's monthly plan; null when there is nothing to show.
 * over: Needs or Wants planned above their limit (investing more is fine).
 */
export function planShare(store: BudgetStore, year: number, amount: number, bucket?: GroupKind): { label: string; over: boolean } | null {
  const plan = store.planFor(year);
  if (!(plan.monthly > 0) || amount <= 0) return null;
  const pct = Math.round((amount / plan.monthly) * 100);
  return { label: pct ? `${pct}%` : '<1%', over: (bucket === 'NEEDS' || bucket === 'WANTS') && pct > plan[bucket] };
}

/** Planned (bottom-up) per bucket vs the plan target (top-down). */
export function plannedVsTarget(store: BudgetStore, year: number) {
  const plan = store.planFor(year);
  return BUCKETS.map((b) => {
    const cats = store.categories.filter((c) => store.kindOf(c.id) === b && !c.hidden);
    return {
      bucket: b,
      count: cats.length,
      planned: cats.reduce((s, c) => s + c.planned, 0),
      target: Math.round((plan.monthly * plan[b]) / 100),
    };
  });
}

// ───────────────────────── balances ─────────────────────────

/** Balance of each account at the end of a date (inclusive). Uses the year opening + that year's rows. */
export function balancesAt(store: BudgetStore, date: string): Record<string, number> {
  const y = yearOf(date);
  const out: Record<string, number> = { ...store.openingFor(y).accounts };
  for (const a of store.accounts) if (yearOf(a.openingDate) === y && a.openingDate <= date) out[a.id] = (out[a.id] ?? 0) + a.opening;
  for (const t of store.tx.get(y) ?? []) if (!t.parentId && t.date <= date) out[t.accountId] = (out[t.accountId] ?? 0) + t.amount;
  for (const a of store.accounts) out[a.id] ??= 0;
  return out;
}

/** Current balances: everything in loaded years up to the latest loaded date. */
export function currentBalances(store: BudgetStore): Record<string, number> {
  const years = [...store.tx.keys()].sort();
  const y = Math.max(store.currentYear, years[years.length - 1] ?? store.currentYear);
  return balancesAt(store, `${y}-12-31`);
}

export function clearedBalance(store: BudgetStore, accountId: string): number {
  const y = store.currentYear;
  let v = store.openingFor(y).accounts[accountId] ?? 0;
  const a = store.account(accountId);
  if (yearOf(a.openingDate) === y) v += a.opening;
  // Note: cleared state of earlier years is folded into the opening balance.
  for (const t of store.tx.get(y) ?? []) if (!t.parentId && t.accountId === accountId && t.cleared) v += t.amount;
  return v;
}

export interface Totals {
  /** "Available balance": open on-budget accounts. */
  available: number;
  /** "Long-term accounts": open off-budget accounts, loans included as negative. */
  longTerm: number;
  netWorth: number;
}

export function totals(store: BudgetStore, bal = currentBalances(store)): Totals {
  let on = 0, off = 0;
  for (const a of store.accounts) {
    if (a.closed) continue;
    const v = bal[a.id] ?? 0;
    if (a.offBudget) off += v;
    else on += v;
  }
  return { available: on, longTerm: off, netWorth: on + off };
}

/**
 * Accounts that were closed with money still in them (possible before 0.5.0). Totals and net worth leave them out,
 * and the sidebar asks what should happen to the money. Accounts closed properly stay in past net worth.
 */
export function closedWithMoney(store: BudgetStore, bal = currentBalances(store)): Set<string> {
  return new Set(store.accounts.filter((a) => a.closed && bal[a.id]).map((a) => a.id));
}

export type ClearHow = { how: 'adjust'; date: string } | { how: 'move'; date: string; to: string } | { how: 'force' };

/**
 * Bring an account to exactly zero.
 * adjust: one "Balance adjustment" entry. move: a transfer to another account.
 * force: no entry; the opening balance is changed, so past balances change too.
 * Call store.loadAllYears() first and wrap in act().
 */
export function clearBalance(store: BudgetStore, id: string, opts: ClearHow & { close?: boolean }) {
  const a = store.account(id);
  const bal = currentBalances(store)[id] ?? 0;
  if (bal) {
    if (opts.how === 'adjust') store.addTransaction({ accountId: id, date: opts.date, amount: -bal, payee: 'Balance adjustment', categoryId: a.offBudget ? null : ADJUSTMENT, cleared: true });
    else if (opts.how === 'move') store.addTransfer({ from: bal > 0 ? id : opts.to, to: bal > 0 ? opts.to : id, date: opts.date, amount: Math.abs(bal), notes: 'Balance moved', categoryId: ADJUSTMENT, cleared: true });
    else store.forceOpening(id, a.opening - bal);
    if (currentBalances(store)[id]) throw new Error('The balance could not be set to zero. Nothing was changed.');
  }
  if (opts.close) store.updateAccount(id, { closed: true });
}

/** Delete an account, first moving its balance to another account if asked. Call store.loadAllYears() first and wrap in act(). */
export function removeAccount(store: BudgetStore, id: string, move?: { to: string; date: string }) {
  store.assertCanDelete(id); // before anything changes
  if (move) clearBalance(store, id, { how: 'move', ...move });
  store.deleteAccount(id);
}

/** Month-end net worth for each month of a loaded year. */
export function netWorthSeries(store: BudgetStore, year: number, withOffBudget: boolean): number[] {
  const out: number[] = [];
  const skip = closedWithMoney(store);
  for (let m = 0; m < 12; m++) {
    const end = new Date(year, m + 1, 0).getDate();
    const bal = balancesAt(store, `${monthKey(year, m)}-${String(end).padStart(2, '0')}`);
    let v = 0;
    for (const a of store.accounts) if (!skip.has(a.id) && (withOffBudget || !a.offBudget)) v += bal[a.id] ?? 0;
    out.push(v);
  }
  return out;
}

export interface MonthMoney {
  start: number;
  income: number;
  /** Needs + Wants. */
  spent: number;
  invested: number;
  /** Everything else that changed the balance: uncategorised entries, adjustments, uncategorised moves to long-term accounts. */
  other: number;
  left: number;
}

/** How the on-budget money got from the start of a month to its end: start + income − spent − invested + other = left. */
export function monthMoney(store: BudgetStore, res: MonthResult): MonthMoney {
  const y = yearOf(res.month), m = +res.month.slice(5) - 1;
  const skip = closedWithMoney(store);
  const accts = store.accounts.filter((a) => !a.offBudget && !skip.has(a.id));
  const sum = (bal: Record<string, number>) => accts.reduce((s, a) => s + (bal[a.id] ?? 0), 0);
  const left = sum(balancesAt(store, `${res.month}-31`));
  let start = m === 0 ? sum(store.openingFor(y).accounts) : sum(balancesAt(store, `${monthKey(y, m - 1)}-31`));
  const isNew = new Set(accts.filter((a) => monthOf(a.openingDate) === res.month).map((a) => a.id));
  for (const a of accts) if (isNew.has(a.id)) start += a.opening;
  // An account opened and closed out in the same month: its correction belongs to its opening balance.
  const gone = new Set(accts.filter((a) => a.closed && isNew.has(a.id)).map((a) => a.id));
  for (const t of store.tx.get(y) ?? [])
    if (gone.has(t.accountId) && !t.parentId && !t.isParent && !t.transferId && monthOf(t.date) === res.month && (!t.categoryId || t.categoryId === ADJUSTMENT)) start += t.amount;
  let spent = 0, invested = 0;
  for (const [id, c] of Object.entries(res.cats)) store.kindOf(id) === 'INVESTMENT' ? (invested += c.spent) : (spent += c.spent);
  return { start, income: res.income, spent, invested, other: left - start - res.income + spent + invested, left };
}

// ───────────────────────── recurring ─────────────────────────

export type RecurringCell = { state: 'paid'; amount: number } | { state: 'missed' } | { state: 'due' } | { state: 'none' };

/** Recurring grid: paid if any spending in that category that month; missed if the month (or due day) has passed. */
export function recurringGrid(store: BudgetStore, year: number, today: string) {
  const res = computeYear(store, year, 'tracking');
  // Months before the budget has any data are not "missed".
  let first = '9999-99';
  for (const list of store.tx.values()) for (const t of list) if (t.date.slice(0, 7) < first) first = t.date.slice(0, 7);
  for (const a of store.accounts) if (a.openingDate.slice(0, 7) < first && a.opening !== 0) first = a.openingDate.slice(0, 7);
  return store.categories
    .filter((c) => c.recurring && !c.hidden && store.kindOf(c.id) !== 'INCOME')
    .map((c) => ({
      category: c,
      cells: res.months.map((m, i): RecurringCell => {
        const spent = m.cats[c.id]?.spent ?? 0;
        if (spent > 0) return { state: 'paid', amount: spent };
        const mk = monthKey(year, i);
        if (mk < first) return { state: 'none' };
        const due = `${mk}-${String(Math.min(c.dueDay || 28, 28)).padStart(2, '0')}`;
        const monthEnded = mk < today.slice(0, 7);
        const pastDue = mk === today.slice(0, 7) && c.dueDay > 0 && today > due;
        return monthEnded || pastDue ? { state: 'missed' } : { state: 'due' };
      }),
    }));
}

/** Expense spending (Needs + Wants) and investment for a set of months of one year. */
export function periodSummary(store: BudgetStore, year: number, months: number[]) {
  const res = computeYear(store, year);
  const kinds = new Map(store.categories.map((c) => [c.id, store.kindOf(c.id)]));
  let income = 0, expense = 0, invested = 0, count = 0;
  const byBucket: Record<Bucket, number> = { NEEDS: 0, WANTS: 0, INVESTMENT: 0 };
  for (const m of months) {
    const r = res.months[m];
    income += r.income;
    for (const [cid, cm] of Object.entries(r.cats)) {
      const k = kinds.get(cid) as Bucket;
      byBucket[k] += cm.spent;
      if (k === 'INVESTMENT') invested += cm.spent;
      else expense += cm.spent;
    }
  }
  const off = new Set(store.accounts.filter((a) => a.offBudget).map((a) => a.id));
  for (const t of store.tx.get(year) ?? []) {
    const m = parseInt(t.date.slice(5, 7), 10) - 1;
    if (!months.includes(m) || t.isParent || off.has(t.accountId) || !t.categoryId) continue;
    const k = kinds.get(t.categoryId);
    if ((k === 'NEEDS' || k === 'WANTS') && t.amount < 0) count++;
  }
  return { income, expense, invested, count, byBucket, res };
}

/** Category budgets for a month, as Actual's month menu offers them. Load the years involved first. */
export function budgetPreset(store: BudgetStore, month: string, kind: 'copy' | 'zero' | 3 | 6 | 12): Record<string, number> {
  const [y, m] = month.split('-').map(Number);
  const back = (n: number) => {
    const d = new Date(y, m - 1 - n, 1);
    return monthKey(d.getFullYear(), d.getMonth());
  };
  const out: Record<string, number> = {};
  if (kind === 'zero') return out;
  if (kind === 'copy') {
    const prev = back(1);
    for (const c of store.categories) out[c.id] = store.budgeted(prev, c.id);
    return out;
  }
  const years = new Map<number, YearResult>();
  for (let i = 1; i <= kind; i++) {
    const mk = back(i);
    const yy = +mk.slice(0, 4);
    if (!store.tx.has(yy)) continue;
    if (!years.has(yy)) years.set(yy, computeYear(store, yy));
    const r = years.get(yy)!.months[+mk.slice(5, 7) - 1];
    for (const [id, cm] of Object.entries(r.cats)) out[id] = (out[id] ?? 0) + cm.spent;
  }
  for (const id of Object.keys(out)) out[id] = Math.max(0, Math.round(out[id] / kind / 100) * 100);
  return out;
}
