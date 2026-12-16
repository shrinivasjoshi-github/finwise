/**
 * Minimal file access the core needs. Paths are relative to the app's data folder and use "/".
 * Electron implements this with the real file system (atomic writes); the browser preview uses IndexedDB;
 * tests use an in-memory map.
 */
export interface FileStore {
  read(path: string): Promise<Uint8Array | null>;
  write(path: string, data: Uint8Array): Promise<void>;
  remove(path: string): Promise<void>;
  /** Names (not paths) of entries directly inside a folder. Empty if the folder does not exist. */
  list(dir: string): Promise<string[]>;
}

export class MemoryFileStore implements FileStore {
  files = new Map<string, Uint8Array>();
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
