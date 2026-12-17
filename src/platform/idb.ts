import type { LocalFileStore } from '../core/files';
import type { KV } from '../core/sync';

/** The browser's own database (IndexedDB): works in every browser, no permission prompt. */
function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('finwise', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('files');
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

const db = openDb();

async function req<T>(store: 'files' | 'meta', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db;
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => res(r.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export class IdbFileStore implements LocalFileStore {
  async keys() {
    return ((await req<IDBValidKey[]>('files', 'readonly', (s) => s.getAllKeys())) as string[]).sort();
  }
  async read(p: string) {
    const v = await req<Uint8Array | undefined>('files', 'readonly', (s) => s.get(p));
    return v ? new Uint8Array(v) : null;
  }
  async write(p: string, d: Uint8Array) {
    await req('files', 'readwrite', (s) => s.put(d.slice(), p));
  }
  async remove(p: string) {
    for (const k of await this.keys()) if (k === p || k.startsWith(p + '/')) await req('files', 'readwrite', (s) => s.delete(k));
  }
  async list(dir: string) {
    const pre = dir.replace(/\/$/, '') + '/';
    return [...new Set((await this.keys()).filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length).split('/')[0]))].sort();
  }
}

export class IdbKV implements KV {
  async get<T>(k: string) {
    return (await req<T | undefined>('meta', 'readonly', (s) => s.get(k))) ?? undefined;
  }
  async set(k: string, v: unknown) {
    await req('meta', 'readwrite', (s) => (v === undefined ? s.delete(k) : s.put(v, k)) as IDBRequest);
  }
}
