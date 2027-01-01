import type { SqlJsStatic } from 'sql.js';
import { BudgetStore } from './store';
import { FileStore } from './files';
import { monthKey } from './types';

/** A demo budget with made-up numbers, so new users can explore. Covers this year and last year up to today. */
export async function createSampleBudget(SQL: SqlJsStatic, fs: FileStore, setup?: (s: BudgetStore) => void, today = new Date()) {
  const s = await BudgetStore.create(SQL, fs, 'Sample budget', { setup });
  s.updateSettings({ sample: true });
  const R = (n: number) => Math.round(n * 100);
  const cat = (n: string) => s.categories.find((c) => c.name === n)!.id;
  const y0 = today.getFullYear() - 1;
  s.setPlan({ year: y0, monthly: R(100000), NEEDS: 50, WANTS: 20, INVESTMENT: 30 });
  s.setPlan({ year: y0 + 1, monthly: R(100000), NEEDS: 50, WANTS: 20, INVESTMENT: 30 });
  const plan: Record<string, number> = {
    Rent: 18000, Electricity: 2500, 'Household help': 4000, Groceries: 9000, 'Vegetables & fruits': 3000, Milk: 1800, Fuel: 4000,
    'Cab / public transport': 1500, 'Health insurance': 2000, 'Internet + mobile': 1200, 'OTT / apps': 600, 'Eating out': 6000,
    'Shopping & clothing': 5000, Entertainment: 2500, 'Vacation fund': 5000, 'MF SIP': 15000, PPF: 12500, 'Emergency fund': 2500,
  };
  for (const [n, v] of Object.entries(plan)) s.updateCategory(cat(n), { planned: R(v) });
  s.updateCategory(cat('Vehicle EMI'), { recurring: false });
  s.updateCategory(cat('Rent'), { recurring: true });
  for (const n of ['Rent', 'Electricity', 'Milk', 'Health insurance', 'Internet + mobile', 'OTT / apps', 'MF SIP', 'PPF']) s.updateCategory(cat(n), { recurring: true, dueDay: n === 'Rent' ? 5 : n === 'MF SIP' ? 10 : 15 });

  const start = `${y0}-01-01`;
  const bank = s.addAccount({ name: 'Salary account', type: 'Savings', opening: R(85000), openingDate: start, primary: true });
  const card = s.addAccount({ name: 'Credit card', type: 'Credit card', opening: 0, openingDate: start });
  const cash = s.addAccount({ name: 'Cash', type: 'Cash', opening: R(5000), openingDate: start });
  const ppf = s.addAccount({ name: 'PPF', type: 'PPF', offBudget: true, opening: R(420000), openingDate: start });
  const mf = s.addAccount({ name: 'Mutual funds', type: 'Mutual funds', offBudget: true, opening: R(310000), openingDate: start });
  s.addAccount({ name: 'Home loan', type: 'Loan', offBudget: true, opening: -R(2400000), openingDate: start });

  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const vary = (v: number, p = 0.25) => R(Math.round(v * (1 - p + rnd() * 2 * p)));
  const endKey = monthKey(today.getFullYear(), today.getMonth());
  const day = (y: number, m: number, d: number) => `${monthKey(y, m)}-${String(Math.min(d, 28)).padStart(2, '0')}`;
  const tx: Parameters<BudgetStore['addMany']>[0] = [];
  const shops = ['Supermarket', 'Corner shop', 'Local market', 'Online grocery'];
  const food = ['Food delivery', 'Restaurant', 'Cafe', 'Pizza place'];

  for (let y = y0; y <= y0 + 1; y++)
    for (let m = 0; m < 12; m++) {
      const mk = monthKey(y, m);
      if (mk > endKey) break;
      const cur = mk === endKey;
      const lim = cur ? today.getDate() : 28;
      const add = (d: number, t: Omit<(typeof tx)[number], 'date'>) => d <= lim && tx.push({ ...t, date: day(y, m, d), cleared: !cur });
      add(1, { accountId: bank.id, amount: R(y === y0 ? 135000 : 150000), payee: 'Employer', categoryId: cat('Salary') });
      add(5, { accountId: bank.id, amount: -R(18000), payee: 'Landlord', categoryId: cat('Rent') });
      add(12, { accountId: bank.id, amount: -vary(2500, 0.4), payee: 'Electricity board', categoryId: cat('Electricity') });
      add(2, { accountId: cash.id, amount: -R(4000), payee: 'Household help', categoryId: cat('Household help') });
      add(3, { accountId: bank.id, amount: -R(1800), payee: 'Milk vendor', categoryId: cat('Milk') });
      add(15, { accountId: bank.id, amount: -R(1199), payee: 'Phone & internet', categoryId: cat('Internet + mobile') });
      add(18, { accountId: card.id, amount: -R(649), payee: 'Streaming service', categoryId: cat('OTT / apps') });
      add(20, { accountId: bank.id, amount: -R(2000), payee: 'Insurance co.', categoryId: cat('Health insurance') });
      for (const d of [4, 11, 19, 26]) add(d, { accountId: card.id, amount: -vary(2300), payee: shops[(d + m) % 4], categoryId: cat('Groceries') });
      for (const d of [6, 13, 21, 27]) add(d, { accountId: cash.id, amount: -vary(700), payee: 'Vegetable market', categoryId: cat('Vegetables & fruits') });
      for (const d of [7, 22]) add(d, { accountId: card.id, amount: -vary(2000), payee: 'Petrol pump', categoryId: cat('Fuel') });
      for (const d of [9, 16, 23]) add(d, { accountId: card.id, amount: -vary(1900, 0.5), payee: food[(d + m) % 4], categoryId: cat('Eating out') });
      add(14, { accountId: card.id, amount: -vary(4500, 0.6), payee: 'Clothes shop', categoryId: cat('Shopping & clothing') });
      add(24, { accountId: card.id, amount: -vary(1200, 0.5), payee: 'Cinema', categoryId: cat('Entertainment') });
      add(8, { accountId: bank.id, amount: -vary(1400, 0.5), payee: 'Cab', categoryId: cat('Cab / public transport') });
      if (m === 10) add(17, { accountId: card.id, amount: -R(42000), payee: 'Travel agency', categoryId: cat('Vacation fund') });
      add(25, { accountId: bank.id, amount: R(m % 6 === 5 ? 3200 : 150), payee: 'Bank', categoryId: cat('Interest') });
    }
  s.addMany(tx);
  // Card bill, SIP and PPF are transfers. SIP/PPF carry an Investment category, so they count as invested.
  for (let y = y0; y <= y0 + 1; y++)
    for (let m = 0; m < 12; m++) {
      const mk = monthKey(y, m);
      if (mk > endKey) break;
      const lim = mk === endKey ? today.getDate() : 28;
      const cleared = mk !== endKey;
      s.addTransfer({ from: bank.id, to: cash.id, date: day(y, m, 1), amount: R(7500), notes: 'ATM withdrawal', cleared });
      if (lim >= 10) s.addTransfer({ from: bank.id, to: mf.id, date: day(y, m, 10), amount: R(15000), categoryId: cat('MF SIP'), notes: 'SIP', cleared });
      if (lim >= 15) s.addTransfer({ from: bank.id, to: ppf.id, date: day(y, m, 15), amount: R(12500), categoryId: cat('PPF'), notes: 'PPF', cleared });
      if (lim >= 27) {
        const spent = -tx.filter((t) => t.accountId === card.id && t.date.startsWith(mk)).reduce((a, t) => a + t.amount, 0);
        if (spent > 0) s.addTransfer({ from: bank.id, to: card.id, date: day(y, m, 27), amount: spent, notes: 'Card bill', cleared });
      }
      if (m % 3 === 2 && lim >= 28) s.addTransaction({ accountId: mf.id, date: day(y, m, 28), amount: vary(9000, 0.9), payee: 'Market value change', notes: 'Quarterly revaluation' });
      s.fillFromPlan(mk);
    }
  await s.flush();
  return s;
}
