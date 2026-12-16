import { app, BrowserWindow, dialog, ipcMain, protocol, net, shell, Menu } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// The data folder name is fixed and separate from the product name, so the app can be renamed later
// without losing anyone's data. Mac: ~/Library/Application Support/Finwise · Windows: %APPDATA%\Finwise
const DATA_FOLDER = 'Finwise';
// FINWISE_DATA_DIR lets developers and tests use a separate folder.
const dataDir = process.env.FINWISE_DATA_DIR ? path.resolve(process.env.FINWISE_DATA_DIR) : path.join(app.getPath('appData'), DATA_FOLDER);
app.setPath('userData', dataDir);

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const DIST = path.join(__dirname, '..', 'dist');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

/** Resolve a data-relative path and refuse anything outside the data folder. */
function safe(rel: string): string {
  if (typeof rel !== 'string' || rel.includes('\0')) throw new Error('Bad path');
  const p = path.resolve(dataDir, rel);
  if (p !== dataDir && !p.startsWith(dataDir + path.sep)) throw new Error('Path outside the data folder');
  return p;
}

/** Write to a temp file then rename, so a crash never leaves a half-written file. */
async function atomicWrite(file: string, data: Uint8Array) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  const h = await fs.open(tmp, 'w');
  try {
    await h.writeFile(data);
    await h.sync();
  } finally {
    await h.close();
  }
  await fs.rename(tmp, file);
}

const toU8 = (d: unknown) => (d instanceof Uint8Array ? d : new Uint8Array(d as ArrayBuffer));

function registerIpc() {
  ipcMain.handle('fs:read', async (_e, rel: string) => {
    try {
      return new Uint8Array(await fs.readFile(safe(rel)));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  });
  ipcMain.handle('fs:write', (_e, rel: string, data: Uint8Array) => atomicWrite(safe(rel), toU8(data)));
  ipcMain.handle('fs:remove', (_e, rel: string) => fs.rm(safe(rel), { recursive: true, force: true }));
  ipcMain.handle('fs:list', async (_e, rel: string) => {
    try {
      return (await fs.readdir(safe(rel))).filter((n) => !n.endsWith('.tmp') && !n.startsWith('.')).sort();
    } catch {
      return [];
    }
  });
  ipcMain.handle('dlg:save', async (e, name: string, data: Uint8Array, filters: Electron.FileFilter[]) => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), name), filters });
    if (r.canceled || !r.filePath) return null;
    await atomicWrite(r.filePath, toU8(data));
    return r.filePath;
  });
  ipcMain.handle('dlg:open', async (e, filters: Electron.FileFilter[]) => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
    if (r.canceled || !r.filePaths[0]) return null;
    const stat = await fs.stat(r.filePaths[0]);
    if (stat.size > 500 * 1024 * 1024) throw new Error('File is too large (over 500 MB).');
    return { name: path.basename(r.filePaths[0]), data: new Uint8Array(await fs.readFile(r.filePaths[0])) };
  });
  ipcMain.handle('dlg:folder', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)!;
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0] ?? null;
  });
  ipcMain.handle('fs:copyOut', async (_e, folder: string, name: string, data: Uint8Array) => {
    if (!path.isAbsolute(folder)) throw new Error('Folder must be absolute');
    await atomicWrite(path.join(folder, path.basename(name)), toU8(data));
  });
  ipcMain.handle('shell:open', (_e, url: string) => {
    if (/^https:\/\//.test(url)) return shell.openExternal(url);
  });
  ipcMain.handle('shell:reveal', () => shell.openPath(dataDir));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'Finwise',
    backgroundColor: '#102a43',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [`--finwise-version=${app.getVersion()}`, `--finwise-data=${dataDir}`],
    },
  });
  win.once('ready-to-show', () => win.show());
  // Links never open inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://') && !(DEV_URL && url.startsWith(DEV_URL))) e.preventDefault();
  });
  if (DEV_URL) void win.loadURL(DEV_URL);
  else void win.loadURL('app://finwise/index.html');
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    { role: 'fileMenu' },
    // Edit menu with Undo/Redo removed so the app's own budget undo (Cmd/Ctrl+Z) handles it outside text fields.
    { label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ]));
}

app.whenReady().then(async () => {
  await fs.mkdir(dataDir, { recursive: true });
  protocol.handle('app', async (req) => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
    if (!file.startsWith(DIST)) return new Response('Not found', { status: 404 });
    const res = await net.fetch(pathToFileURL(file).toString());
    const headers = new Headers(res.headers);
    if (file.endsWith('.wasm')) headers.set('Content-Type', 'application/wasm');
    if (file.endsWith('.html'))
      headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'");
    return new Response(res.body, { status: res.status, headers });
  });
  registerIpc();
  buildMenu();
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on('window-all-closed', () => app.quit());
