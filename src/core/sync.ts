import { FileStore, LocalFileStore, dec, enc } from './files';
import { KeyCheck, createKeyCheck, decryptBytes, encryptBytes, openKeyCheck } from './crypto';

/**
 * Keeps the local copy (always written first) in step with a remote copy (Google Drive).
 *
 * - write/remove go to the local store at once and are queued for upload (pushed a few seconds later).
 * - pull() fetches what changed elsewhere. Small/current files are downloaded straight away;
 *   older years and backups are downloaded only when first read (lazy).
 * - If a file changed both here and in Drive since the last sync, it is a conflict: nothing is
 *   overwritten until resolve('local' | 'remote') is called.
 * - Optional password encryption of everything sent to the remote.
 */

export interface RemoteFile {
  id: string;
  /** Finwise path, e.g. budgets/abc/main.sqlite */
  path: string;
  /** Changes every time the file changes in the remote. */
  version: string;
  encrypted: boolean;
  /** Checksum of the content, when the remote provides one. Lets a version bump without a content change be ignored. */
  md5?: string;
}

export interface Remote {
  account(): Promise<string>;
  list(): Promise<RemoteFile[]>;
  download(f: RemoteFile): Promise<Uint8Array>;
  upload(path: string, data: Uint8Array, opts: { id?: string; encrypted: boolean }): Promise<RemoteFile>;
  remove(id: string): Promise<void>;
}

/** Thrown by a Remote when the sign-in expired or was withdrawn. */
export class AuthError extends Error {}
/** Thrown by a Remote when there is no connection. */
export class OfflineError extends Error {}

export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

/** An extra copy of every file (a local folder). Errors are reported, never fatal. */
export interface Mirror {
  write(path: string, data: Uint8Array): Promise<void>;
  remove(path: string): Promise<void>;
}

interface State {
  account?: string;
  /** Remote version each path had when this device last synced it. */
  base: Record<string, { id: string; version: string; md5?: string }>;
  dirty: string[];
  deleted: string[];
}

export type SyncStatus = 'off' | 'syncing' | 'synced' | 'pending' | 'offline' | 'signin' | 'locked' | 'conflict' | 'error';

export const KEY_PATH = '.finwise-key.json';
const STATE_KEY = 'sync-state';

export class SyncedFileStore implements FileStore {
  remote: Remote | null = null;
  mirror: Mirror | null = null;
  status: SyncStatus = 'off';
  lastError = '';
  lastSynced: number | null = null;
  conflicts: string[] = [];
  /** True when the remote copy is password-protected. */
  encrypted = false;
  /** Called after files were replaced by newer versions from the remote. */
  onRemoteChange?: (paths: string[]) => void;
  onChange?: () => void;
  /** Wait after the last edit before uploading, so typing is not interrupted. */
  pushDelay = 15000;
  currentYear = () => new Date().getFullYear();

  private st: State = { base: {}, dirty: [], deleted: [] };
  private index = new Map<string, RemoteFile>();
  private keyCheck: KeyCheck | null = null;
  private key: CryptoKey | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private chain: Promise<unknown> = Promise.resolve();
  /** Bumped on every local write, so an edit made during an upload is not marked as uploaded. */
  private gen = new Map<string, number>();

  constructor(public local: LocalFileStore, private kv: KV) {}

  async init() {
    this.st = { base: {}, dirty: [], deleted: [], ...((await this.kv.get<State>(STATE_KEY)) ?? {}) };
  }

  get pending() {
    return this.st.dirty.length + this.st.deleted.length;
  }
  get account() {
    return this.st.account;
  }

  // ───────────────────────── FileStore ─────────────────────────

  async read(p: string) {
    const d = await this.local.read(p);
    if (d) return d;
    const f = this.index.get(p);
    if (!f || !this.remote || this.status === 'locked') return null;
    return this.serial(async () => {
      const data = await this.fetch(f);
      await this.local.write(p, data);
      this.st.base[p] = { id: f.id, version: f.version, md5: f.md5 };
      await this.save();
      return data;
    });
  }

  async write(p: string, d: Uint8Array) {
    await this.local.write(p, d);
    this.gen.set(p, (this.gen.get(p) ?? 0) + 1);
    void this.mirror?.write(p, d).catch(() => {});
    if (this.st.account !== undefined) {
      this.markDirty(p);
      await this.save();
      this.schedule();
    }
  }

  async remove(p: string) {
    const all = new Set([...(await this.local.keys()), ...this.index.keys(), ...Object.keys(this.st.base)]);
    const hit = [...all].filter((k) => k === p || k.startsWith(p + '/'));
    await this.local.remove(p);
    void this.mirror?.remove(p).catch(() => {});
    if (this.st.account !== undefined) {
      for (const k of hit) {
        this.st.dirty = this.st.dirty.filter((x) => x !== k);
        if (this.index.has(k) || this.st.base[k]) this.st.deleted = [...new Set([...this.st.deleted, k])];
      }
      await this.save();
      this.schedule();
    }
  }

  /** Where the copies of some files are: on this computer, in the remote. */
  async copies(paths: string[]) {
    const here = new Set(await this.local.keys());
    const gone = new Set(this.st.deleted);
    return new Map(paths.map((p) => [p, { local: here.has(p), remote: !gone.has(p) && (this.index.has(p) || !!this.st.base[p]) }]));
  }

  /** Delete files (or folders) from this computer, the remote, or both, and leave the other copy alone. */
  async removeFrom(paths: string[], where: 'both' | 'local' | 'remote') {
    // Queued behind a running sync, so an upload in progress cannot bring a file back.
    await this.serial(async () => {
      if (where !== 'local' && this.st.account !== undefined && (!this.remote || !['synced', 'pending', 'syncing', 'conflict'].includes(this.status)))
        throw new Error('Connect to Google Drive first, so the copy there can be deleted too.');
      if (where === 'both') {
        for (const p of paths) await this.remove(p);
        return;
      }
      if (where === 'remote' && !this.remote) throw new Error('Connect to Google Drive first.');
      for (const p of paths) {
        if (where === 'remote') {
          const id = this.index.get(p)?.id ?? this.st.base[p]?.id;
          if (id) await this.remote!.remove(id);
          this.index.delete(p);
          delete this.st.base[p]; // no base and not queued: the local copy stays and is not uploaded again
        } else {
          await this.local.remove(p);
          await this.mirror?.remove(p).catch(() => {});
        }
        this.st.dirty = this.st.dirty.filter((x) => x !== p);
        await this.save();
      }
    });
    this.onChange?.();
    if (where === 'both') await this.flush();
  }

  async list(dir: string) {
    const out = new Set(await this.local.list(dir));
    const pre = dir.replace(/\/$/, '') + '/';
    const gone = new Set(this.st.deleted);
    for (const k of this.index.keys()) if (k.startsWith(pre) && !gone.has(k)) out.add(k.slice(pre.length).split('/')[0]);
    return [...out].sort();
  }

  // ───────────────────────── connecting ─────────────────────────

  /**
   * Start syncing with a remote. Returns 'locked' if the remote copy is password-protected and unlock() is needed.
   * Local files already here are uploaded; files only in the remote are fetched.
   */
  async connect(remote: Remote): Promise<SyncStatus> {
    this.remote = remote;
    const account = await remote.account();
    if (this.st.account !== account) {
      // First sync with this account on this device: everything local is new to it.
      this.st = { account, base: {}, dirty: await this.local.keys(), deleted: [] };
      await this.save();
    }
    return this.sync();
  }

  disconnect() {
    clearTimeout(this.timer);
    this.remote = null;
    this.index.clear();
    this.key = null;
    this.setStatus('off');
  }

  /** Forget the account entirely (sign out). Local files stay. */
  async forget() {
    this.disconnect();
    this.st = { base: {}, dirty: [], deleted: [] };
    this.encrypted = false;
    await this.save();
  }

  async unlock(password: string) {
    if (!this.keyCheck) throw new Error('Nothing to unlock');
    this.key = await openKeyCheck(this.keyCheck, password);
    return this.sync();
  }

  /** Turn password protection on: re-uploads everything encrypted. */
  async enableEncryption(password: string) {
    if (!this.remote) throw new Error('Connect Google Drive first');
    await this.downloadAll();
    const { check, key } = await createKeyCheck(password);
    await this.serial(() => this.remote!.upload(KEY_PATH, enc(JSON.stringify(check)), { id: this.index.get(KEY_PATH)?.id, encrypted: false }));
    this.keyCheck = check;
    this.key = key;
    this.encrypted = true;
    await this.markAllDirty();
    return this.sync();
  }

  /** Turn password protection off: re-uploads everything readable. */
  async disableEncryption() {
    if (!this.remote) throw new Error('Connect Google Drive first');
    if (!this.key) throw new Error('Unlock first');
    await this.downloadAll();
    const k = this.index.get(KEY_PATH);
    if (k) await this.serial(() => this.remote!.remove(k.id));
    this.index.delete(KEY_PATH);
    this.keyCheck = null;
    this.key = null;
    this.encrypted = false;
    await this.markAllDirty();
    return this.sync();
  }

  // ───────────────────────── syncing ─────────────────────────

  /** Pull then push. Safe to call any time; calls are queued. */
  sync(): Promise<SyncStatus> {
    return this.serial(async () => {
      if (!this.remote) return this.status;
      this.setStatus('syncing');
      try {
        await this.refreshIndex();
        if (this.encrypted && !this.key) return this.setStatus('locked');
        const changed = await this.pull();
        await this.push();
        this.lastSynced = Date.now();
        this.lastError = '';
        if (changed.length) this.onRemoteChange?.(changed);
        return this.setStatus(this.conflicts.length ? 'conflict' : this.pending ? 'pending' : 'synced');
      } catch (e) {
        return this.fail(e);
      }
    });
  }

  /** Settle every conflict one way: keep this device's copy, or take the remote copy. */
  async resolve(choice: 'local' | 'remote') {
    const paths = this.conflicts;
    await this.serial(async () => {
      for (const p of paths) {
        const f = this.index.get(p);
        if (choice === 'local') {
          if (f) this.st.base[p] = { id: f.id, version: f.version, md5: f.md5 };
          if (await this.local.read(p)) this.markDirty(p);
          else this.st.deleted = [...new Set([...this.st.deleted, p])];
        } else {
          this.st.dirty = this.st.dirty.filter((x) => x !== p);
          this.st.deleted = this.st.deleted.filter((x) => x !== p);
          if (f) {
            const data = await this.fetch(f);
            await this.local.write(p, data);
            void this.mirror?.write(p, data).catch(() => {});
            this.st.base[p] = { id: f.id, version: f.version, md5: f.md5 };
          } else {
            await this.local.remove(p);
            delete this.st.base[p];
          }
        }
      }
      this.conflicts = [];
      await this.save();
    });
    if (choice === 'remote') this.onRemoteChange?.(paths);
    return this.sync();
  }

  /** Upload what is waiting now (e.g. when the page is being hidden). */
  flush() {
    clearTimeout(this.timer);
    if (!this.remote || !this.pending) return Promise.resolve(this.status);
    return this.sync();
  }

  // ───────────────────────── internals ─────────────────────────

  private async refreshIndex() {
    const files = await this.remote!.list();
    this.index = new Map(files.map((f) => [f.path, f]));
    const k = this.index.get(KEY_PATH);
    if (k) {
      if (!this.keyCheck) this.keyCheck = JSON.parse(dec(await this.remote!.download(k))) as KeyCheck;
      this.encrypted = true;
    } else {
      this.keyCheck = null;
      this.encrypted = false;
      this.key = null;
    }
  }

  private files() {
    return [...this.index.values()].filter((f) => f.path !== KEY_PATH);
  }

  /** Files needed to open a budget straight away; the rest are fetched on first use. */
  private eager(p: string) {
    if (p.startsWith('backups/')) return false;
    const m = /\/years\/(\d{4})\.sqlite$/.exec(p);
    return !m || +m[1] >= this.currentYear() - 1;
  }

  private async pull(): Promise<string[]> {
    const changed: string[] = [];
    const dirty = new Set(this.st.dirty);
    const deleted = new Set(this.st.deleted);
    const conflicts = new Set<string>();
    const localKeys = new Set(await this.local.keys());
    for (const f of this.files()) {
      const p = f.path;
      const base = this.st.base[p];
      if (base && base.version === f.version) continue;
      if (base && base.md5 && f.md5 && base.md5 === f.md5) {
        // Only the version number moved (Drive does this sometimes); the content is what we already have.
        this.st.base[p] = { ...base, version: f.version };
        continue;
      }
      if (deleted.has(p)) {
        if (base) conflicts.add(p); // removed here, changed there
        continue;
      }
      if (dirty.has(p) || (!base && localKeys.has(p))) {
        // Changed on both sides — unless both copies are byte-identical.
        const mine = await this.local.read(p);
        const theirs = mine ? await this.fetch(f) : null;
        if (mine && theirs && same(mine, theirs)) {
          this.st.base[p] = { id: f.id, version: f.version, md5: f.md5 };
          this.st.dirty = this.st.dirty.filter((x) => x !== p);
        } else conflicts.add(p);
        continue;
      }
      if (this.eager(p)) {
        const data = await this.fetch(f);
        await this.local.write(p, data);
        void this.mirror?.write(p, data).catch(() => {});
        this.st.base[p] = { id: f.id, version: f.version, md5: f.md5 };
        changed.push(p);
      } else if (localKeys.has(p)) {
        // Stale older year or backup: drop it here; it is fetched again when opened.
        await this.local.remove(p);
        delete this.st.base[p];
        changed.push(p);
      }
    }
    // Removed in the remote (e.g. a budget deleted on another computer).
    for (const p of Object.keys(this.st.base)) {
      if (this.index.has(p)) continue;
      if (dirty.has(p)) delete this.st.base[p]; // still wanted here: upload as new
      else {
        await this.local.remove(p);
        void this.mirror?.remove(p).catch(() => {});
        delete this.st.base[p];
        changed.push(p);
      }
    }
    this.st.deleted = this.st.deleted.filter((p) => this.index.has(p) || this.st.base[p]);
    this.conflicts = [...conflicts];
    await this.save();
    return changed;
  }

  private async push() {
    const blocked = new Set(this.conflicts);
    for (const p of [...this.st.dirty]) {
      if (blocked.has(p)) continue;
      const g = this.gen.get(p);
      const data = await this.local.read(p);
      if (!data) {
        this.st.dirty = this.st.dirty.filter((x) => x !== p);
        continue;
      }
      const f = this.index.get(p);
      const body = this.key ? await encryptBytes(this.key, data) : data;
      const up = await this.remote!.upload(p, body, { id: f?.id, encrypted: !!this.key });
      this.index.set(p, up);
      this.st.base[p] = { id: up.id, version: up.version, md5: up.md5 };
      // Edited again while uploading: keep it queued so the newer copy goes up next time.
      if (this.gen.get(p) === g) this.st.dirty = this.st.dirty.filter((x) => x !== p);
      await this.save();
      this.onChange?.();
    }
    for (const p of [...this.st.deleted]) {
      if (blocked.has(p)) continue;
      const f = this.index.get(p);
      if (f) await this.remote!.remove(f.id);
      this.index.delete(p);
      delete this.st.base[p];
      this.st.deleted = this.st.deleted.filter((x) => x !== p);
      await this.save();
    }
  }

  private async fetch(f: RemoteFile) {
    const data = await this.remote!.download(f);
    if (!f.encrypted) return data;
    if (!this.key) throw new Error('This Google Drive copy is password-protected. Unlock it first.');
    return decryptBytes(this.key, data);
  }

  private async downloadAll() {
    await this.serial(async () => {
      await this.refreshIndex();
      for (const f of this.files()) {
        if (await this.local.read(f.path)) continue;
        await this.local.write(f.path, await this.fetch(f));
        this.st.base[f.path] = { id: f.id, version: f.version, md5: f.md5 };
      }
      await this.save();
    });
  }

  private async markAllDirty() {
    for (const k of await this.local.keys()) this.markDirty(k);
    await this.save();
  }

  private markDirty(p: string) {
    if (!this.st.dirty.includes(p)) this.st.dirty.push(p);
    this.st.deleted = this.st.deleted.filter((x) => x !== p);
  }

  private schedule() {
    this.onChange?.();
    if (!this.remote || this.status === 'locked' || this.status === 'signin') return;
    if (this.status !== 'conflict') this.setStatus('pending');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), this.pushDelay);
  }

  private fail(e: unknown): SyncStatus {
    this.lastError = (e as Error).message;
    if (e instanceof AuthError) return this.setStatus('signin');
    if (e instanceof OfflineError) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.sync(), 60_000);
      return this.setStatus('offline');
    }
    return this.setStatus('error');
  }

  private setStatus(s: SyncStatus) {
    this.status = s;
    this.onChange?.();
    return s;
  }

  private save() {
    return this.kv.set(STATE_KEY, this.st);
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => {});
    return run;
  }
}

function same(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** In-memory Remote for tests (behaves like Drive: every upload bumps the version). */
export class MemoryRemote implements Remote {
  files = new Map<string, { id: string; path: string; version: number; data: Uint8Array; encrypted: boolean }>();
  offline = false;
  private n = 0;
  constructor(public email = 'test@example.com') {}
  private check() {
    if (this.offline) throw new OfflineError('No connection');
  }
  async account() {
    this.check();
    return this.email;
  }
  async list() {
    this.check();
    return [...this.files.values()].map((f) => ({ id: f.id, path: f.path, version: String(f.version), encrypted: f.encrypted, md5: sum(f.data) }));
  }
  async download(f: RemoteFile) {
    this.check();
    const x = [...this.files.values()].find((v) => v.id === f.id);
    if (!x) throw new Error('not found');
    return x.data.slice();
  }
  async upload(path: string, data: Uint8Array, opts: { id?: string; encrypted: boolean }) {
    this.check();
    const old = opts.id ? [...this.files.values()].find((v) => v.id === opts.id) : undefined;
    const f = { id: old?.id ?? `f${++this.n}`, path, version: (old?.version ?? 0) + 1, data: data.slice(), encrypted: opts.encrypted };
    this.files.set(f.id, f);
    return { id: f.id, path, version: String(f.version), encrypted: f.encrypted, md5: sum(f.data) };
  }
  async remove(id: string) {
    this.check();
    this.files.delete(id);
  }
  /** Simulate a change made by another device. */
  touch(path: string, data: Uint8Array) {
    const f = [...this.files.values()].find((v) => v.path === path);
    if (f) {
      f.data = data.slice();
      f.version++;
    } else this.files.set(`x${++this.n}`, { id: `x${this.n}`, path, version: 1, data: data.slice(), encrypted: false });
  }
  get(path: string) {
    return [...this.files.values()].find((v) => v.path === path);
  }
}

export class MemoryKV implements KV {
  m = new Map<string, unknown>();
  async get<T>(k: string) {
    return structuredClone(this.m.get(k)) as T | undefined;
  }
  async set(k: string, v: unknown) {
    this.m.set(k, structuredClone(v));
  }
}

/** Simple content checksum for the in-memory test remote. */
function sum(d: Uint8Array) {
  let h = 2166136261;
  for (const b of d) h = Math.imul(h ^ b, 16777619);
  return (h >>> 0).toString(16) + ':' + d.length;
}
