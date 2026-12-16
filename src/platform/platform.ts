import type { FileStore } from '../core/files';

export interface FileFilter {
  name: string;
  extensions: string[];
}

/** Everything the UI needs from the host (Electron or a plain browser for the preview). */
export interface Platform {
  kind: 'electron' | 'browser';
  fs: FileStore;
  dataPath: string;
  appVersion: string;
  /** Ask where to save and write the file. Returns the chosen path/name, or null if cancelled. */
  saveFile(defaultName: string, data: Uint8Array, filters: FileFilter[]): Promise<string | null>;
  openFile(filters: FileFilter[]): Promise<{ name: string; data: Uint8Array } | null>;
  chooseFolder(): Promise<string | null>;
  copyOut(folder: string, fileName: string, data: Uint8Array): Promise<void>;
  openExternal(url: string): void;
  revealData(): void;
}

/** Shape of window.finwise exposed by electron/preload.ts. */
export interface ElectronBridge {
  version: string;
  dataPath: string;
  read(path: string): Promise<Uint8Array | null>;
  write(path: string, data: Uint8Array): Promise<void>;
  remove(path: string): Promise<void>;
  list(dir: string): Promise<string[]>;
  saveFile(defaultName: string, data: Uint8Array, filters: FileFilter[]): Promise<string | null>;
  openFile(filters: FileFilter[]): Promise<{ name: string; data: Uint8Array } | null>;
  chooseFolder(): Promise<string | null>;
  copyOut(folder: string, fileName: string, data: Uint8Array): Promise<void>;
  openExternal(url: string): Promise<void>;
  revealData(): Promise<void>;
}

declare global {
  interface Window {
    finwise?: ElectronBridge;
  }
}

function electronPlatform(b: ElectronBridge): Platform {
  return {
    kind: 'electron',
    dataPath: b.dataPath,
    appVersion: b.version,
    fs: { read: b.read, write: b.write, remove: b.remove, list: b.list },
    saveFile: b.saveFile,
    openFile: b.openFile,
    chooseFolder: b.chooseFolder,
    copyOut: b.copyOut,
    openExternal: (u) => void b.openExternal(u),
    revealData: () => void b.revealData(),
  };
}

// ───────────────────────── browser preview (IndexedDB) ─────────────────────────

class IdbFileStore implements FileStore {
  private db: Promise<IDBDatabase>;
  constructor() {
    this.db = new Promise((res, rej) => {
      const r = indexedDB.open('finwise-preview', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  private async tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.db;
    return new Promise((res, rej) => {
      const r = fn(db.transaction('files', mode).objectStore('files'));
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async read(p: string) {
    const v = await this.tx<Uint8Array | undefined>('readonly', (s) => s.get(p));
    return v ? new Uint8Array(v) : null;
  }
  async write(p: string, d: Uint8Array) {
    await this.tx('readwrite', (s) => s.put(d.slice(), p));
  }
  async remove(p: string) {
    const keys = (await this.tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) as string[];
    for (const k of keys) if (k === p || k.startsWith(p + '/')) await this.tx('readwrite', (s) => s.delete(k));
  }
  async list(dir: string) {
    const pre = dir.replace(/\/$/, '') + '/';
    const keys = (await this.tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) as string[];
    return [...new Set(keys.filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length).split('/')[0]))].sort();
  }
}

function browserPlatform(): Platform {
  return {
    kind: 'browser',
    dataPath: 'Browser storage (preview mode)',
    appVersion: '0.1.0',
    fs: new IdbFileStore(),
    async saveFile(name, data) {
      const url = URL.createObjectURL(new Blob([data as BlobPart]));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return name;
    },
    openFile(filters) {
      return new Promise((resolve) => {
        const i = document.createElement('input');
        i.type = 'file';
        i.accept = filters.flatMap((f) => f.extensions.map((e) => '.' + e)).join(',');
        i.onchange = async () => {
          const f = i.files?.[0];
          resolve(f ? { name: f.name, data: new Uint8Array(await f.arrayBuffer()) } : null);
        };
        i.click();
      });
    },
    async chooseFolder() {
      return null;
    },
    async copyOut() {},
    openExternal: (u) => void window.open(u, '_blank', 'noopener'),
    revealData() {},
  };
}

export const platform: Platform = window.finwise ? electronPlatform(window.finwise) : browserPlatform();
