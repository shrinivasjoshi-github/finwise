// Make build/icon.png, icon.icns (macOS) and icon.ico (Windows) from assets/logo.svg.
// Uses Electron's own renderer to rasterise the SVG, so no extra tools are needed.
// Run with: npx electron scripts/make-icons.mjs
import { app, BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const svg = fs.readFileSync(path.join(root, 'assets/logo.svg'), 'utf8');
const out = path.join(root, 'build');

async function render(win, size) {
  const html = `<html><body style="margin:0;background:transparent"><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${size}" height="${size}"></body></html>`;
  await win.loadURL('data:text/html;base64,' + Buffer.from(html).toString('base64'));
  await new Promise((r) => setTimeout(r, 150));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size });
  return img.resize({ width: size, height: size }).toPNG();
}

function ico(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  let offset = 6 + 16 * pngs.length;
  const dir = [], data = [];
  for (const [size, png] of pngs) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0); e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12);
    offset += png.length; dir.push(e); data.push(png);
  }
  return Buffer.concat([header, ...dir, ...data]);
}

function icns(pngs) {
  const types = { 16: 'icp4', 32: 'icp5', 64: 'icp6', 128: 'ic07', 256: 'ic08', 512: 'ic09', 1024: 'ic10' };
  const chunks = pngs.filter(([s]) => types[s]).map(([s, png]) => {
    const h = Buffer.alloc(8); h.write(types[s], 0, 'ascii'); h.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([h, png]);
  });
  const body = Buffer.concat(chunks);
  const h = Buffer.alloc(8); h.write('icns', 0, 'ascii'); h.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([h, body]);
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1024, height: 1024, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  const sizes = [16, 32, 48, 64, 128, 256, 512, 1024];
  const pngs = [];
  for (const s of sizes) pngs.push([s, await render(win, s)]);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'icon.png'), pngs.find(([s]) => s === 512)[1]);
  fs.writeFileSync(path.join(out, 'icon.ico'), ico(pngs.filter(([s]) => [16, 32, 48, 64, 128, 256].includes(s))));
  fs.writeFileSync(path.join(out, 'icon.icns'), icns(pngs));
  console.log('Icons written to build/');
  app.quit();
});
