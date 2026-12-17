import { createContext, useContext, useSyncExternalStore, useCallback } from 'react';
import type { BudgetStore } from '../core/store';
import { formatMoney, formatShort, parseMoney } from '../core/money';

export type Page = { name: 'budget' } | { name: 'reports' } | { name: 'settings'; section?: string } | { name: 'account'; id: string } | { name: 'all'; categoryId?: string; month?: string };

export interface AppCtx {
  store: BudgetStore;
  page: Page;
  go(p: Page): void;
  toast(msg: string, opts?: { undo?: boolean; error?: boolean }): void;
  closeBudget(): void;
}

export const Ctx = createContext<AppCtx>(null!);
export const useApp = () => useContext(Ctx);

/** Re-render when the store changes. */
export function useStore(): BudgetStore {
  const { store } = useApp();
  useSyncExternalStore(
    useCallback((l: () => void) => store.subscribe(l), [store]),
    () => store.version,
  );
  return store;
}

export function useFmt() {
  const s = useStore().settings;
  const o = { currency: s.currency, numberFormat: s.numberFormat, hideDecimals: s.hideDecimals };
  return {
    money: (v: number, extra: { sign?: boolean; symbol?: boolean; forceDecimals?: boolean } = {}) => formatMoney(v, { ...o, ...extra }),
    short: (v: number) => formatShort(v, o),
    parse: (t: string) => parseMoney(t, s.numberFormat),
    /** For editable inputs: always plain number with decimals when needed. */
    input: (v: number) => (v === 0 ? '' : formatMoney(v, { ...o, symbol: false, hideDecimals: v % 100 === 0 })),
    date: (iso: string) => {
      if (!iso) return '';
      const [y, m, d] = iso.split('-');
      return s.dateFormat === 'MM/DD/YYYY' ? `${m}/${d}/${y}` : s.dateFormat === 'YYYY-MM-DD' ? iso : `${d}/${m}/${y}`;
    },
  };
}

/** Run a store change with undo and show errors as a toast. */
export function useAct() {
  const { store, toast } = useApp();
  return <T,>(fn: () => T, msg?: string): T | undefined => {
    try {
      const r = store.act(fn);
      if (msg) toast(msg, { undo: true });
      return r;
    } catch (e) {
      toast((e as Error).message, { error: true });
      return undefined;
    }
  };
}
