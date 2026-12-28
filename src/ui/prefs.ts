import { useSyncExternalStore } from 'react';

/** App-wide preferences (not part of a budget file): theme, font, colours. Stored in localStorage. */
export interface Prefs {
  theme: 'light' | 'soft' | 'dark' | 'system';
  font: 'inter' | 'calibri' | 'system';
  colors: { NEEDS: string; WANTS: string; INVESTMENT: string; INCOME: string };
  monthsShown: 1 | 2 | 3;
  /** Row spacing in the budget and transaction tables. */
  density: 'comfortable' | 'compact';
  lastBudget: string | null;
  nwWithOff: boolean;
  /** When a backup file was last downloaded (ms). Used for the reminder when Drive is not used. */
  lastDownload: number | null;
  /** Bumped when a default changes and saved preferences need adjusting once. */
  v: number;
}

export const DEFAULT_COLORS = { NEEDS: '#2b8fed', WANTS: '#5f91b8', INVESTMENT: '#45b29d', INCOME: '#b7861f' };
const DEFAULTS: Prefs = { theme: 'light', font: 'inter', colors: DEFAULT_COLORS, monthsShown: 3, density: 'comfortable', lastBudget: null, nwWithOff: false, lastDownload: null, v: 3 };
const KEY = 'finwise.prefs';

let prefs: Prefs = load();
const listeners = new Set<() => void>();

function load(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    // v2 (Finwise 0.2.2): net worth now shows "Without off-budget" by default.
    if ((v.v ?? 1) < 2) Object.assign(v, { nwWithOff: false, v: 2 });
    // v3 (Finwise 0.4.0): the old default income green looked the same as Investment in charts.
    if (v.v < 3) {
      if (v.colors?.INCOME === '#27ab83') v.colors.INCOME = DEFAULT_COLORS.INCOME;
      v.v = 3;
    }
    return { ...DEFAULTS, ...v, colors: { ...DEFAULT_COLORS, ...(v.colors || {}) } };
  } catch {
    return { ...DEFAULTS };
  }
}

export function getPrefs() {
  return prefs;
}
export function setPrefs(p: Partial<Prefs>) {
  prefs = { ...prefs, ...p };
  localStorage.setItem(KEY, JSON.stringify(prefs));
  applyPrefs();
  listeners.forEach((l) => l());
}
export function usePrefs(): Prefs {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => prefs);
}

const media = window.matchMedia?.('(prefers-color-scheme: dark)');
media?.addEventListener?.('change', () => applyPrefs());

export function applyPrefs() {
  const r = document.documentElement;
  const theme = prefs.theme === 'system' ? (media?.matches ? 'dark' : 'light') : prefs.theme;
  if (theme === 'light') r.removeAttribute('data-theme');
  else r.setAttribute('data-theme', theme);
  if (prefs.font === 'inter') r.removeAttribute('data-font');
  else r.setAttribute('data-font', prefs.font);
  if (prefs.density === 'compact') r.setAttribute('data-density', 'compact');
  else r.removeAttribute('data-density');
  r.style.setProperty('--needs', prefs.colors.NEEDS);
  r.style.setProperty('--wants', prefs.colors.WANTS);
  r.style.setProperty('--invest', prefs.colors.INVESTMENT);
  r.style.setProperty('--income', prefs.colors.INCOME);
}
