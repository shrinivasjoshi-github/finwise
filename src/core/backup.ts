import { BudgetStore } from './store';
import { exportFull } from './archive';
import { todayISO } from './types';

export const DAILY_KEEP = 30;

export interface BackupEntry {
  kind: 'daily' | 'yearly' | 'manual';
  name: string;
  path: string;
}

const dirFor = (store: BudgetStore, kind: BackupEntry['kind']) => `backups/${store.info.id}/${kind}`;

/** Backups are written next to the budget, so they also reach Google Drive and the local folder when those are on. */
async function save(store: BudgetStore, kind: BackupEntry['kind'], name: string) {
  const path = `${dirFor(store, kind)}/${name}`;
  await store.fs.write(path, await exportFull(store));
  return path;
}

/** Once per day: a full backup, keeping the newest 30. Returns true if a backup was made. */
export async function dailyBackup(store: BudgetStore, today = todayISO()): Promise<boolean> {
  const dir = dirFor(store, 'daily');
  const existing = await store.fs.list(dir);
  const name = `${today}.zip`;
  if (existing.includes(name)) return false;
  await save(store, 'daily', name);
  const all = [...existing, name].sort();
  for (const old of all.slice(0, Math.max(0, all.length - DAILY_KEEP))) await store.fs.remove(`${dir}/${old}`);
  return true;
}

/** Year-end backup (never deleted automatically). */
export async function yearlyBackup(store: BudgetStore, year: number) {
  const name = `${year}.zip`;
  if ((await store.fs.list(dirFor(store, 'yearly'))).includes(name)) return;
  await save(store, 'yearly', name);
}

export async function manualBackup(store: BudgetStore) {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return save(store, 'manual', `${stamp}.zip`);
}

export async function listBackups(store: BudgetStore): Promise<BackupEntry[]> {
  const out: BackupEntry[] = [];
  for (const kind of ['manual', 'yearly', 'daily'] as const)
    for (const name of (await store.fs.list(dirFor(store, kind))).sort().reverse())
      out.push({ kind, name, path: `${dirFor(store, kind)}/${name}` });
  return out;
}

export const backupYear = (b: BackupEntry) => +b.name.slice(0, 4);

/** The most recent backup. A year-end backup counts as 31 December of its year. */
export function newestBackup(list: BackupEntry[]): BackupEntry | undefined {
  const when = (b: BackupEntry) => (b.kind === 'yearly' ? `${b.name.slice(0, 4)}-12-31` : b.name.replace('.zip', ''));
  return [...list].sort((a, b) => when(b).localeCompare(when(a)))[0];
}

/** Hook the yearly backup into the store's rollover. */
export function attachBackups(store: BudgetStore) {
  store.beforeRollover = (y) => yearlyBackup(store, y);
}
