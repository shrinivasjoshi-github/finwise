import { useSyncExternalStore } from 'react';
import { SyncedFileStore, SyncStatus } from '../core/sync';
import { IdbFileStore, IdbKV } from './idb';
import { GoogleDrive } from './drive';
import { FolderMirror, FolderState } from './folder';
import { onUpdateReady, applyUpdate } from './pwa';

export interface FileFilter {
  name: string;
  extensions: string[];
}

/**
 * Where data lives:
 *  1. This browser (IndexedDB) — always, instantly, works offline.
 *  2. A local folder (Chrome/Edge only) — optional mirror.
 *  3. Google Drive — optional, synced a few seconds after each change.
 */
const kv = new IdbKV();
const local = new IdbFileStore();
const fs = new SyncedFileStore(local, kv);
const drive = new GoogleDrive();
const folder = new FolderMirror(kv);
fs.mirror = folder;

export interface DataState {
  driveAvailable: boolean;
  status: SyncStatus;
  account: string | undefined;
  pending: number;
  conflicts: string[];
  encrypted: boolean;
  lastSynced: number | null;
  lastError: string;
  folder: FolderState;
  folderName: string;
  persisted: boolean;
  updateReady: boolean;
}

let persisted = false;
let updateReady = false;
let state = snapshot();
const listeners = new Set<() => void>();

function snapshot(): DataState {
  return {
    driveAvailable: GoogleDrive.available,
    status: fs.status,
    account: fs.account,
    pending: fs.pending,
    conflicts: fs.conflicts,
    encrypted: fs.encrypted,
    lastSynced: fs.lastSynced,
    lastError: fs.lastError,
    folder: folder.state,
    folderName: folder.name,
    persisted,
    updateReady,
  };
}
function changed() {
  state = snapshot();
  listeners.forEach((l) => l());
}
fs.onChange = changed;
folder.onChange = changed;
onUpdateReady(() => {
  updateReady = true;
  changed();
});

export function useData(): DataState {
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state);
}

async function copyAll(m: FolderMirror) {
  for (const k of await local.keys()) {
    const d = await local.read(k);
    if (d) await m.write(k, d);
  }
}

export const data = {
  /** Load saved sync state and folder; ask the browser not to clear our storage. */
  async init() {
    await fs.init();
    await folder.init();
    try {
      persisted = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false;
    } catch {
      persisted = false;
    }
    changed();
  },
  /** True if this device was signed in to Google Drive before (we then offer to reconnect). */
  get wasConnected() {
    return !!fs.account;
  },
  get state() {
    return state;
  },
  /** Sign in (from a click) and sync. */
  async connectDrive() {
    await drive.signIn(fs.account);
    return fs.connect(drive);
  },
  async disconnectDrive() {
    drive.signOut();
    await fs.forget();
  },
  syncNow: () => fs.sync(),
  flush: () => fs.flush(),
  resolve: (c: 'local' | 'remote') => fs.resolve(c),
  unlock: (pw: string) => fs.unlock(pw),
  enableEncryption: (pw: string) => fs.enableEncryption(pw),
  disableEncryption: () => fs.disableEncryption(),
  onRemoteChange(fn: ((paths: string[]) => void) | undefined) {
    fs.onRemoteChange = fn;
  },
  chooseFolder: () => folder.choose(copyAll),
  reconnectFolder: () => folder.reconnect(copyAll),
  forgetFolder: () => folder.forget(),
  applyUpdate,
};

export const platform = {
  fs,
  appVersion: __APP_VERSION__,
  /** Save a file through the browser's normal download (works everywhere). */
  async saveFile(name: string, bytes: Uint8Array, _filters?: FileFilter[]): Promise<string | null> {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return name;
  },
  openFile(filters: FileFilter[]): Promise<{ name: string; data: Uint8Array } | null> {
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
  openExternal: (u: string) => void window.open(u, '_blank', 'noopener'),
};
