export type Bucket = 'NEEDS' | 'WANTS' | 'INVESTMENT';
export type GroupKind = Bucket | 'INCOME';
export const BUCKETS: Bucket[] = ['NEEDS', 'WANTS', 'INVESTMENT'];
export const BUCKET_LABEL: Record<GroupKind, string> = { NEEDS: 'Needs', WANTS: 'Wants', INVESTMENT: 'Investment', INCOME: 'Income' };

export type BudgetType = 'envelope' | 'tracking';

export const ACCOUNT_TYPES = [
  'Savings', 'Current', 'Cash', 'Credit card', 'Wallet / UPI',
  'PPF', 'Government savings scheme', 'EPF', 'NPS', 'Mutual funds', 'Stocks / Demat', 'FD / RD', 'Gold',
  'Loan', 'Property', 'Other',
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
/** Types that are usually off-budget; used only to suggest a default. */
export const OFF_BUDGET_TYPES: string[] = ['PPF', 'Government savings scheme', 'EPF', 'NPS', 'Mutual funds', 'Stocks / Demat', 'FD / RD', 'Gold', 'Loan', 'Property'];

export interface Account {
  id: string;
  name: string;
  type: string;
  offBudget: boolean;
  /** Opening balance in minor units, as of openingDate. */
  opening: number;
  openingDate: string; // YYYY-MM-DD
  primary: boolean;
  includeInTotal: boolean;
  closed: boolean;
  sort: number;
  notes: string;
}

export interface CategoryGroup {
  id: string;
  name: string;
  kind: GroupKind;
  sort: number;
  hidden: boolean;
}

export interface Category {
  id: string;
  groupId: string;
  name: string;
  /** Planned amount per month (minor units). */
  planned: number;
  recurring: boolean;
  dueDay: number; // 0 = not set
  hidden: boolean;
  sort: number;
}

/**
 * Category of a "Balance adjustment" entry: it changes an account and To Budget, but is neither income nor spending.
 * It is a fixed id, not a row in the categories table.
 */
export const ADJUSTMENT = 'adjustment';

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  accountId: string;
  /** Signed minor units: negative = money out of the account. */
  amount: number;
  payee: string;
  categoryId: string | null;
  notes: string;
  cleared: boolean;
  /** Id of the other half of a transfer (in the other account). */
  transferId: string | null;
  /** Split: the parent row has isParent = true and no category; children point to it. */
  parentId: string | null;
  isParent: boolean;
  importedId: string | null;
  createdAt: number;
}

export interface YearPlan {
  year: number;
  monthly: number; // minor units
  NEEDS: number; // percent
  WANTS: number;
  INVESTMENT: number;
}

export interface YearOpening {
  /** Account balances at the start of the year (minor units). */
  accounts: Record<string, number>;
  /** Positive category balances carried into January (envelope mode). */
  categories: Record<string, number>;
  /** To Budget carried into January. */
  toBudget: number;
  /** Overspending in December of the previous year, which reduces January's To Budget. */
  overspent: number;
}

export interface Settings {
  name: string;
  currency: string;
  numberFormat: 'en-IN' | 'en-US' | 'de-DE';
  hideDecimals: boolean;
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
  budgetType: BudgetType;
  lockedYears: number[];
  dashboard: DashboardWidget[];
  /** Set on the sample budget, so the app can say that its numbers are made up. */
  sample?: boolean;
  /** Which Reports view is open. Not set = Standard, or Custom if the layout was changed before views existed. */
  reportView?: ReportView;
  /** 2 = year openings were recalculated with the 0.5.0 rules. */
  calc?: number;
}

export type ReportView = 'all' | 'standard' | 'custom';

export interface DashboardWidget {
  id: string;
  type: string;
  span?: number;
}

export const DEFAULT_DASHBOARD: DashboardWidget[] = [
  { id: 'w1', type: 'yearsum', span: 12 },
  { id: 'w2', type: 'trend', span: 8 },
  { id: 'w4', type: 'nwi', span: 4 },
  { id: 'w3', type: 'thismonth', span: 6 },
  { id: 'w6', type: 'cash3', span: 6 },
  { id: 'w7', type: 'networth', span: 8 },
  { id: 'w5', type: 'alerts', span: 4 },
  { id: 'w8', type: 'nwsum', span: 12 },
];

export const DEFAULT_SETTINGS: Settings = {
  name: 'My Budget',
  currency: 'INR',
  numberFormat: 'en-IN',
  hideDecimals: true,
  dateFormat: 'DD/MM/YYYY',
  budgetType: 'envelope',
  lockedYears: [],
  dashboard: DEFAULT_DASHBOARD,
};

export const monthOf = (date: string) => date.slice(0, 7);
export const yearOf = (date: string) => parseInt(date.slice(0, 4), 10);
export const monthKey = (year: number, m0: number) => `${year}-${String(m0 + 1).padStart(2, '0')}`;
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function todayISO(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function uid(): string {
  return globalThis.crypto.randomUUID();
}
