import type { Mirror } from '../core/sync';
import type { KV } from '../core/sync';

/**
 * Optional copy of every file into a folder the user picks (File System Access API).
 * Only Chrome and Edge allow this; Safari, Firefox and Brave do not.
 */

interface DirHandle {
  name: string;
  getDirectoryHandle(n: string, o?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(n: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: BlobPart): Promise<void>; close(): Promise<void> }> }>;
  removeEntry(n: string, o?: { recursive?: boolean }): Promise<void>;
  queryPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(o: { mode: 'readwrite' }): Promise<PermissionState>;
}

export type FolderState = 'unsupported' | 'none' | 'needs-permission' | 'active' | 'error';

const KEY = 'folder-handle';

export class FolderMirror implements Mirror {
  state: FolderState = 'none';
  name = '';
  lastError = '';
  onChange?: () => void;
  private dir: DirHandle | null = null;

  constructor(private kv: KV) {
    if (!('showDirectoryPicker' in window)) this.state = 'unsupported';
  }

  async init() {
    if (this.state === 'unsupported') return;
    const h = await this.kv.get<DirHandle>(KEY);
    if (!h) return;
    this.dir = h;
    this.name = h.name;
    this.set((await h.queryPermission({ mode: 'readwrite' })) === 'granted' ? 'active' : 'needs-permission');
  }

  /** Ask the user for a folder (must be called from a click), then copy everything into it. */
  async choose(copyAll: (m: FolderMirror) => Promise<void>) {
    const pick = (window as unknown as { showDirectoryPicker(o: object): Promise<DirHandle> }).showDirectoryPicker;
    const h = await pick({ id: 'finwise', mode: 'readwrite' });
    this.dir = h;
    this.name = h.name;
    await this.kv.set(KEY, h);
    this.set('active');
    await copyAll(this);
  }

  /** After a restart the browser asks again before Finwise may write (must be called from a click). */
  async reconnect(copyAll: (m: FolderMirror) => Promise<void>) {
    if (!this.dir) return;
    if ((await this.dir.requestPermission({ mode: 'readwrite' })) !== 'granted') return;
    this.set('active');
    await copyAll(this);
  }

  async forget() {
    this.dir = null;
    this.name = '';
    await this.kv.set(KEY, undefined);
    this.set('none');
  }

  private async folder(path: string, create: boolean) {
    let d = this.dir!;
    for (const p of path.split('/').slice(0, -1)) d = await d.getDirectoryHandle(p, { create });
    return d;
  }

  async write(path: string, data: Uint8Array) {
    if (this.state !== 'active' || !this.dir) return;
    try {
      const f = await (await this.folder(path, true)).getFileHandle(path.split('/').pop()!, { create: true });
      const w = await f.createWritable();
      await w.write(data as BlobPart);
      await w.close();
    } catch (e) {
      this.lastError = (e as Error).message;
      this.set('error');
    }
  }

  async remove(path: string) {
    if (this.state !== 'active' || !this.dir) return;
    try {
      await (await this.folder(path, false)).removeEntry(path.split('/').pop()!, { recursive: true });
    } catch {
      /* already gone */
    }
  }

  private set(s: FolderState) {
    this.state = s;
    this.onChange?.();
  }
}
