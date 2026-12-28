import { AuthError, OfflineError, Remote, RemoteFile } from '../core/sync';

/**
 * Google Drive storage using only the "drive.file" permission: Finwise can see and change only the
 * files it created itself, inside a visible "Finwise" folder in the user's My Drive.
 * Sign-in uses Google Identity Services in the browser; no Finwise server is involved.
 */

export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER = 'application/vnd.google-apps.folder';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  requestAccessToken(o?: { prompt?: string; login_hint?: string }): void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(c: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }): TokenClient;
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}

let gis: Promise<void> | null = null;
function loadGis() {
  gis ??= new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => {
      gis = null;
      rej(new OfflineError('Could not reach Google. Check your internet connection.'));
    };
    document.head.appendChild(s);
  });
  return gis;
}

export class GoogleDrive implements Remote {
  private token = '';
  private expires = 0;
  private email = '';
  private rootId = '';
  private folders = new Map<string, string>();

  static get available() {
    return !!GOOGLE_CLIENT_ID;
  }

  /** Opens Google's sign-in window. Must be called from a click. */
  async signIn(hint?: string) {
    if (!GOOGLE_CLIENT_ID) throw new Error('Google Drive is not set up in this version of Finwise.');
    await loadGis();
    const r = await new Promise<TokenResponse>((res, rej) => {
      const c = window.google!.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: SCOPE,
        callback: res,
        error_callback: (e) => rej(new Error(e.type === 'popup_closed' ? 'Sign-in window was closed' : e.message || 'Sign-in failed')),
      });
      c.requestAccessToken({ prompt: hint ? '' : 'select_account', login_hint: hint });
    });
    if (!r.access_token) throw new Error(r.error_description || r.error || 'Sign-in failed');
    this.token = r.access_token;
    this.expires = Date.now() + ((r.expires_in ?? 3600) - 60) * 1000;
    this.email = '';
  }

  get signedIn() {
    return !!this.token && Date.now() < this.expires;
  }

  signOut() {
    if (this.token) window.google?.accounts.oauth2.revoke(this.token);
    this.token = '';
    this.expires = 0;
    this.email = '';
    this.rootId = '';
    this.folders.clear();
  }

  private async call(url: string, init: RequestInit = {}): Promise<Response> {
    if (!this.signedIn) throw new AuthError('Google sign-in expired');
    let r: Response;
    try {
      r = await fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${this.token}` } });
    } catch {
      throw new OfflineError('No internet connection');
    }
    if (r.status === 401) {
      this.token = '';
      throw new AuthError('Google sign-in expired');
    }
    if (!r.ok) {
      let msg = `${r.status}`;
      try {
        msg = (await r.json()).error?.message ?? msg;
      } catch {
        /* keep status */
      }
      throw new Error('Google Drive: ' + msg);
    }
    return r;
  }

  async account() {
    if (!this.email) {
      const r = await (await this.call(`${API}/about?fields=user(emailAddress)`)).json();
      this.email = r.user?.emailAddress ?? 'Google account';
    }
    return this.email;
  }

  private q(s: string) {
    return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  }

  private async findOrCreateFolder(name: string, parent: string | null, props: Record<string, string>) {
    const where = [`mimeType='${FOLDER}'`, `name='${this.q(name)}'`, 'trashed=false', parent ? `'${parent}' in parents` : "'root' in parents"];
    const r = await (await this.call(`${API}/files?q=${encodeURIComponent(where.join(' and '))}&fields=files(id)&spaces=drive`)).json();
    if (r.files?.[0]) return r.files[0].id as string;
    const c = await this.call(`${API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER, parents: parent ? [parent] : undefined, appProperties: props }),
    });
    return (await c.json()).id as string;
  }

  /** The folder for a file's path, creating "Finwise/…" folders as needed. */
  private async folderFor(path: string) {
    if (!this.rootId) this.rootId = await this.findOrCreateFolder('Finwise', null, { fwroot: '1' });
    const parts = path.split('/').slice(0, -1);
    let id = this.rootId;
    let at = '';
    for (const p of parts) {
      at = at ? `${at}/${p}` : p;
      const known = this.folders.get(at);
      id = known ?? (await this.findOrCreateFolder(p, id, { fwdir: '1' }));
      this.folders.set(at, id);
    }
    return id;
  }

  async list(): Promise<RemoteFile[]> {
    const out: RemoteFile[] = [];
    let page = '';
    const q = encodeURIComponent("appProperties has { key='fw' and value='1' } and trashed=false");
    do {
      const r = await (
        await this.call(`${API}/files?q=${q}&spaces=drive&pageSize=1000&fields=nextPageToken,files(id,version,md5Checksum,appProperties)${page ? `&pageToken=${page}` : ''}`)
      ).json();
      for (const f of r.files ?? []) {
        const path = f.appProperties?.fwpath;
        if (path) out.push({ id: f.id, path, version: String(f.version), encrypted: f.appProperties?.fwenc === '1', md5: f.md5Checksum });
      }
      page = r.nextPageToken ?? '';
    } while (page);
    return out;
  }

  async download(f: RemoteFile) {
    return new Uint8Array(await (await this.call(`${API}/files/${f.id}?alt=media`)).arrayBuffer());
  }

  async upload(path: string, data: Uint8Array, opts: { id?: string; encrypted: boolean }): Promise<RemoteFile> {
    const meta: Record<string, unknown> = { appProperties: { fw: '1', fwpath: path, fwenc: opts.encrypted ? '1' : '0' } };
    if (!opts.id) {
      meta.name = path.split('/').pop();
      meta.parents = [await this.folderFor(path)];
    }
    const boundary = 'finwise' + Math.random().toString(36).slice(2);
    const body = new Blob([
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
      `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`,
      data as BlobPart,
      `\r\n--${boundary}--`,
    ]);
    const url = opts.id
      ? `${UPLOAD}/files/${opts.id}?uploadType=multipart&fields=id,version,md5Checksum`
      : `${UPLOAD}/files?uploadType=multipart&fields=id,version,md5Checksum`;
    const r = await (await this.call(url, { method: opts.id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body })).json();
    return { id: r.id, path, version: String(r.version), encrypted: opts.encrypted, md5: r.md5Checksum };
  }

  /** Move a file to the Google Drive trash, where it can be restored for about 30 days. */
  async remove(id: string) {
    try {
      await this.call(`${API}/files/${id}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) });
    } catch (e) {
      if (!/404|not found/i.test((e as Error).message)) throw e;
    }
  }
}
