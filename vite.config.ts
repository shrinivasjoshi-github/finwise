import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

const VERSION: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;

// Content Security Policy for the published app: only Finwise's own code runs; the only outside
// connections allowed are Google sign-in and the Google Drive API.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "connect-src 'self' https://www.googleapis.com https://accounts.google.com/gsi/ https://oauth2.googleapis.com",
  'frame-src https://accounts.google.com/gsi/',
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

/** Adds the CSP and writes sw.js (offline cache + update detection) listing every built file. */
function webApp(): Plugin {
  return {
    name: 'finwise-web-app',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n<meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
    generateBundle(_, bundle) {
      const files = new Set(['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png']);
      for (const f of Object.keys(bundle)) if (!f.endsWith('.map')) files.add('./' + f);
      const sw = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
        .replace('__VERSION__', VERSION)
        .replace("'__ASSETS__'", JSON.stringify([...files]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), webApp()],
  define: { __APP_VERSION__: JSON.stringify(VERSION) },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  server: { port: 5183, strictPort: true },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as any);
