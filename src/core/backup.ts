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

/** Optional copy to a second folder chosen by the user (Electron only). */
export type CopyOut = (folder: string, fileName: string, data: Uint8Array) => Promise<void>;

async function save(store: BudgetStore, kind: BackupEntry['kind'], name: string, copyOut?: CopyOut) {
  const data = await exportFull(store);
  const path = `${dirFor(store, kind)}/${name}`;
  await store.fs.write(path, data);
  if (copyOut && store.settings.secondBackupDir) {
    try {
      await copyOut(store.settings.secondBackupDir, `${store.info.id}-${kind}-${name}`, data);
    } catch {
      /* second folder unavailable (e.g. drive not connected) — the main backup still exists */
    }
  }
  return path;
}

/** Once per day: a full backup, keeping the newest 30. Returns true if a backup was made. */
export async function dailyBackup(store: BudgetStore, copyOut?: CopyOut, today = todayISO()): Promise<boolean> {
  const dir = dirFor(store, 'daily');
  const existing = await store.fs.list(dir);
  const name = `${today}.zip`;
  if (existing.includes(name)) return false;
  await save(store, 'daily', name, copyOut);
  const all = [...existing, name].sort();
  for (const old of all.slice(0, Math.max(0, all.length - DAILY_KEEP))) await store.fs.remove(`${dir}/${old}`);
  return true;
}

/** Year-end backup (never deleted automatically). */
export async function yearlyBackup(store: BudgetStore, year: number, copyOut?: CopyOut) {
  const name = `${year}.zip`;
  if ((await store.fs.list(dirFor(store, 'yearly'))).includes(name)) return;
  await save(store, 'yearly', name, copyOut);
}

export async function manualBackup(store: BudgetStore, copyOut?: CopyOut) {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return save(store, 'manual', `${stamp}.zip`, copyOut);
}

export async function listBackups(store: BudgetStore): Promise<BackupEntry[]> {
  const out: BackupEntry[] = [];
  for (const kind of ['manual', 'yearly', 'daily'] as const)
    for (const name of (await store.fs.list(dirFor(store, kind))).sort().reverse())
      out.push({ kind, name, path: `${dirFor(store, kind)}/${name}` });
  return out;
}

/** Hook the yearly backup into the store's rollover. */
export function attachBackups(store: BudgetStore, copyOut?: CopyOut) {
  store.beforeRollover = (y) => yearlyBackup(store, y, copyOut);
}
