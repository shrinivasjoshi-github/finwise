/**
 * Minimal file access the core needs. Paths are relative to Finwise's storage root and use "/".
 * The app keeps files in the browser (IndexedDB), wrapped by SyncedFileStore for Google Drive;
 * tests use an in-memory map.
 */
export interface FileStore {
  read(path: string): Promise<Uint8Array | null>;
  write(path: string, data: Uint8Array): Promise<void>;
  remove(path: string): Promise<void>;
  /** Names (not paths) of entries directly inside a folder. Empty if the folder does not exist. */
  list(dir: string): Promise<string[]>;
}

/** A FileStore that can also list every file it holds (needed for syncing). */
export interface LocalFileStore extends FileStore {
  keys(): Promise<string[]>;
}

export class MemoryFileStore implements LocalFileStore {
  files = new Map<string, Uint8Array>();
  async keys() {
    return [...this.files.keys()].sort();
  }
  async read(p: string) {
    const f = this.files.get(p);
    return f ? f.slice() : null;
  }
  async write(p: string, d: Uint8Array) {
    this.files.set(p, d.slice());
  }
  async remove(p: string) {
    for (const k of [...this.files.keys()]) if (k === p || k.startsWith(p + '/')) this.files.delete(k);
  }
  async list(dir: string) {
    const pre = dir.replace(/\/$/, '') + '/';
    const out = new Set<string>();
    for (const k of this.files.keys()) if (k.startsWith(pre)) out.add(k.slice(pre.length).split('/')[0]);
    return [...out].sort();
  }
}

export const enc = (s: string) => new TextEncoder().encode(s);
export const dec = (b: Uint8Array) => new TextDecoder().decode(b);
