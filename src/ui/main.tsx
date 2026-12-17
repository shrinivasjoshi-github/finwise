import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import '@fontsource-variable/inter';
import '@fontsource/carlito/400.css';
import '@fontsource/carlito/700.css';
import './styles.css';
import { App } from './App';
import { applyPrefs } from './prefs';
import { data } from '../platform/platform';
import { registerServiceWorker } from '../platform/pwa';

applyPrefs();
const root = createRoot(document.getElementById('root')!);

(async () => {
  try {
    const wasmBinary = await fetch(wasmUrl).then((r) => r.arrayBuffer());
    const SQL = await initSqlJs({ wasmBinary });
    await data.init();
    void registerServiceWorker();
    root.render(<StrictMode><App SQL={SQL} /></StrictMode>);
  } catch (e) {
    root.render(<div className="empty">Finwise could not start: {(e as Error).message}</div>);
  }
})();
