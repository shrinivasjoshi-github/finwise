import { zipSync, unzipSync } from 'fflate';
import type { SqlJsStatic } from 'sql.js';
import { BudgetStore, BudgetInfo, FORMAT_VERSION } from './store';
import { FileStore, enc, dec } from './files';
import { uid } from './types';

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

export interface Manifest {
  app: 'Finwise';
  formatVersion: number;
  appVersion: string;
  kind: 'full' | 'year';
  year?: number;
  budgetName: string;
  budgetId: string;
  createdAt: string;
  files: Record<string, string>; // name → sha256
  counts: { transactions: number; accounts: number; categories: number };
}

async function sha256(data: Uint8Array): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', data as unknown as ArrayBuffer);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function pack(files: Record<string, Uint8Array>, manifest: Omit<Manifest, 'files'>): Promise<Uint8Array> {
  const sums: Record<string, string> = {};
  for (const [n, d] of Object.entries(files)) sums[n] = await sha256(d);
  const m: Manifest = { ...manifest, files: sums };
  return zipSync({ ...files, 'manifest.json': enc(JSON.stringify(m, null, 2)) }, { level: 6 });
}

/** Full export: every year file + shared data. Flushes pending changes first. */
export async function exportFull(store: BudgetStore): Promise<Uint8Array> {
  await store.flush();
  const files: Record<string, Uint8Array> = { 'main.sqlite': store.serializeMain() };
  let count = 0;
  for (const y of [...store.yearsOnDisk].sort()) {
    const b = store.tx.has(y) ? store.serializeYear(y) : await store.fs.read(`${store.dir}/years/${y}.sqlite`);
    if (b) files[`years/${y}.sqlite`] = b;
    count += store.tx.get(y)?.length ?? 0;
  }
  return pack(files, {
    app: 'Finwise', formatVersion: FORMAT_VERSION, appVersion: APP_VERSION, kind: 'full', budgetName: store.settings.name,
    budgetId: store.info.id, createdAt: new Date().toISOString(),
    counts: { transactions: count, accounts: store.accounts.length, categories: store.categories.length },
  });
}

/** Year export: that year's file + shared data (accounts, categories, plans, openings) so it stands on its own. */
export async function exportYear(store: BudgetStore, year: number): Promise<Uint8Array> {
  await store.loadYear(year);
  await store.flush();
  return pack({ 'main.sqlite': store.serializeMain(), [`years/${year}.sqlite`]: store.serializeYear(year) }, {
    app: 'Finwise', formatVersion: FORMAT_VERSION, appVersion: APP_VERSION, kind: 'year', year, budgetName: store.settings.name,
    budgetId: store.info.id, createdAt: new Date().toISOString(),
    counts: { transactions: store.tx.get(year)?.length ?? 0, accounts: store.accounts.length, categories: store.categories.length },
  });
}

export interface ReadArchive {
  manifest: Manifest;
  files: Record<string, Uint8Array>;
}

/** Open a Finwise export/backup and verify it. Throws a readable error if it is damaged or not ours. */
export async function readArchive(bytes: Uint8Array): Promise<ReadArchive> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw new Error('This file is not a valid .zip file.');
  }
  const m = files['manifest.json'];
  if (!m) {
    if (files['db.sqlite'] && files['metadata.json']) throw new Error('This looks like an Actual Budget export. Use "Import from Actual" instead.');
    throw new Error('This is not a Finwise export (manifest.json is missing).');
  }
  const manifest = JSON.parse(dec(m)) as Manifest;
  if (manifest.app !== 'Finwise') throw new Error('This is not a Finwise export.');
  if (manifest.formatVersion > FORMAT_VERSION) throw new Error('This file was made by a newer version of Finwise. Please update the app first.');
  for (const [name, sum] of Object.entries(manifest.files)) {
    const f = files[name];
    if (!f) throw new Error(`The export is incomplete: ${name} is missing.`);
    if ((await sha256(f)) !== sum) throw new Error(`The export is damaged: ${name} failed its checksum. Nothing was imported.`);
  }
  delete files['manifest.json'];
  return { manifest, files };
}

/** Import any Finwise export as a brand-new budget (never overwrites an existing one). */
export async function importAsNewBudget(SQL: SqlJsStatic, fs: FileStore, archive: ReadArchive, name?: string): Promise<BudgetInfo> {
  const base = (name ?? archive.manifest.budgetName).trim() || 'Imported budget';
  const id = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) + '-' + uid().slice(0, 4);
  const info: BudgetInfo = { id, name: base, created: new Date().toISOString(), formatVersion: FORMAT_VERSION };
  // Rewrite the name inside main.sqlite settings
  const tmp = new BudgetStore(SQL, fs, info);
  tmp.loadMain(archive.files['main.sqlite']);
  tmp.settings.name = base;
  tmp.info = info;
  await fs.write(`budgets/${id}/main.sqlite`, tmp.serializeMain());
  for (const [n, d] of Object.entries(archive.files)) if (n.startsWith('years/')) await fs.write(`budgets/${id}/${n}`, d);
  await fs.write(`budgets/${id}/budget.json`, enc(JSON.stringify(info, null, 2)));
  return info;
}

/**
 * Replace one year of an open budget with the year from an export. Accounts, groups and categories the export uses but
 * the budget lacks are added (matched by id). The caller must take a backup first.
 */
export async function replaceYear(store: BudgetStore, archive: ReadArchive) {
  const y = archive.manifest.year;
  if (archive.manifest.kind !== 'year' || !y) throw new Error('Choose a year export to replace a year.');
  const other = new BudgetStore(store.SQL, store.fs, store.info);
  other.loadMain(archive.files['main.sqlite']);
  for (const a of other.accounts) if (!store.accounts.some((x) => x.id === a.id)) store.accounts.push({ ...a, sort: store.accounts.length });
  for (const g of other.groups) if (!store.groups.some((x) => x.id === g.id)) store.groups.push({ ...g, sort: store.groups.length });
  for (const c of other.categories)
    if (!store.categories.some((x) => x.id === c.id)) {
      const clash = store.categories.some((x) => x.name.toLowerCase() === c.name.toLowerCase());
      store.categories.push({ ...c, name: clash ? `${c.name} (imported)` : c.name, sort: store.categories.length });
    }
  const op = other.openings.get(y);
  if (op && !store.openings.has(y)) store.openings.set(y, op);
  store.loadYearBytes(y, archive.files[`years/${y}.sqlite`]);
  store.markMain();
  store.markYear(y);
  await store.ensureChainLoaded(y);
  store.recomputeOpeningsFrom(y);
  await store.flush();
  store.touch();
}
