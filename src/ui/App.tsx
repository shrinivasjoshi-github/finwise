import { useCallback, useEffect, useRef, useState } from 'react';
import type { SqlJsStatic } from 'sql.js';
import { BudgetStore, BudgetInfo } from '../core/store';
import { attachEngine } from '../core/budget';
import { attachBackups, dailyBackup } from '../core/backup';
import { readArchive, importAsNewBudget } from '../core/archive';
import { readActualExport, importActual, ActualPreview } from '../core/importers';
import { GroupKind, BUCKET_LABEL } from '../core/types';
import { createSampleBudget } from '../core/sample';
import { platform } from '../platform/platform';
import { Ctx, Page } from './ctx';
import { Modal } from './components';
import { Sidebar } from './Sidebar';
import { BudgetPage } from './pages/Budget';
import { AccountPage } from './pages/Account';
import { ReportsPage } from './pages/Reports';
import { SettingsPage } from './pages/Settings';
import { getPrefs, setPrefs } from './prefs';
import logo from '../../assets/logo.svg';

export function setupStore(s: BudgetStore) {
  attachEngine(s);
  attachBackups(s, platform.copyOut);
}

export async function openBudget(SQL: SqlJsStatic, id: string) {
  const s = await BudgetStore.open(SQL, platform.fs, id, { setup: setupStore });
  setPrefs({ lastBudget: id });
  return s;
}

export function App({ SQL }: { SQL: SqlJsStatic }) {
  const [store, setStore] = useState<BudgetStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const last = getPrefs().lastBudget;
    (async () => {
      if (last) {
        try {
          setStore(await openBudget(SQL, last));
        } catch (e) {
          setError(`Could not open your last budget: ${(e as Error).message}`);
        }
      }
      setLoading(false);
    })();
  }, [SQL]);

  if (loading) return <div className="welcome"><img src={logo} width={64} alt="" /></div>;
  if (!store)
    return <Welcome SQL={SQL} error={error} onOpen={(s) => { setError(''); setStore(s); }} />;
  return <Shell key={store.info.id} store={store} onClose={() => { void store.flush(); setPrefs({ lastBudget: null }); setStore(null); }} />;
}

function Shell({ store, onClose }: { store: BudgetStore; onClose(): void }) {
  const [page, setPage] = useState<Page>({ name: 'budget' });
  const [toastMsg, setToast] = useState<{ msg: string; undo?: boolean; error?: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toast = useCallback((msg: string, o: { undo?: boolean; error?: boolean } = {}) => {
    setToast({ msg, ...o });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), o.error ? 6000 : 4000);
  }, []);

  useEffect(() => {
    // Daily backup when a budget is shown, then once an hour while the app stays open.
    const backup = () => void dailyBackup(store, platform.copyOut).catch((e) => toast('Backup failed: ' + (e as Error).message, { error: true }));
    const t = setTimeout(backup, 3000);
    const iv = setInterval(backup, 60 * 60 * 1000);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
    };
  }, [store, toast]);

  useEffect(() => {
    store.onError = (e) => toast('Could not save: ' + (e as Error).message, { error: true });
    const key = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const typing = /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName);
      if (mod && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault();
        const ok = e.shiftKey ? store.redo() : store.undo();
        toast(ok ? (e.shiftKey ? 'Redone' : 'Undone') : 'Nothing to undo');
      }
      if (mod && e.key.toLowerCase() === 'y' && !typing) {
        e.preventDefault();
        if (store.redo()) toast('Redone');
      }
    };
    window.addEventListener('keydown', key);
    const flush = () => void store.flush();
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('beforeunload', flush);
    };
  }, [store, toast]);

  return (
    <Ctx.Provider value={{ store, page, go: setPage, toast, closeBudget: onClose }}>
      <div className="app">
        <Sidebar />
        <main id="main">
          {page.name === 'budget' && <BudgetPage />}
          {page.name === 'reports' && <ReportsPage />}
          {page.name === 'settings' && <SettingsPage section={page.section} />}
          {page.name === 'account' && <AccountPage key={page.id} accountId={page.id} />}
          {page.name === 'all' && <AccountPage key="all" accountId={null} />}
        </main>
      </div>
      {toastMsg && (
        <div className={'toast' + (toastMsg.error ? ' err' : '')} style={{ display: 'flex' }} role="status">
          {toastMsg.msg}
          {toastMsg.undo && <button onClick={() => { store.undo(); setToast(null); }}>Undo</button>}
        </div>
      )}
    </Ctx.Provider>
  );
}

// ───────────────────────── welcome / budget list ─────────────────────────

function Welcome({ SQL, onOpen, error }: { SQL: SqlJsStatic; onOpen(s: BudgetStore): void; error: string }) {
  const [list, setList] = useState<BudgetInfo[] | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState(error);
  const [busy, setBusy] = useState(false);
  const [actual, setActual] = useState<ActualPreview | null>(null);

  useEffect(() => {
    BudgetStore.listBudgets(platform.fs).then(setList);
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    run(async () => {
      const s = await BudgetStore.create(SQL, platform.fs, name.trim() || 'My Budget', { setup: setupStore });
      setPrefs({ lastBudget: s.info.id });
      onOpen(s);
    });

  const importFinwise = () =>
    run(async () => {
      const f = await platform.openFile([{ name: 'Finwise export', extensions: ['zip'] }]);
      if (!f) return;
      const a = await readArchive(f.data);
      const info = await importAsNewBudget(SQL, platform.fs, a);
      onOpen(await openBudget(SQL, info.id));
    });

  const importFromActual = () =>
    run(async () => {
      const f = await platform.openFile([{ name: 'Actual export', extensions: ['zip'] }]);
      if (!f) return;
      setActual(readActualExport(SQL, f.data));
    });

  return (
    <div className="welcome">
      <div className="card">
        <img src={logo} width={52} alt="Finwise logo" />
        <h1>Welcome to Finwise</h1>
        <p className="muted" style={{ marginTop: 0 }}>Private, offline budgeting built around Needs, Wants and Investment. Your data stays on this computer.</p>
        {list && list.length > 0 && (
          <>
            <h3 style={{ fontSize: 13, margin: '18px 0 8px' }}>Open a budget</h3>
            <div className="list">
              {list.map((b) => (
                <div key={b.id} onClick={() => run(async () => onOpen(await openBudget(SQL, b.id)))}>
                  <b>{b.name}</b>
                  <span className="faint">{b.id}</span>
                </div>
              ))}
            </div>
          </>
        )}
        <h3 style={{ fontSize: 13, margin: '18px 0 8px' }}>Start a new budget</h3>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="inp" placeholder="Budget name, e.g. Family Budget" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
          <button className="btn primary" disabled={busy} onClick={create}>Create</button>
        </div>
        <p className="faint" style={{ fontSize: 12 }}>Starts with a ready-made set of Needs, Wants, Investment and Income categories you can change.</p>
        <h3 style={{ fontSize: 13, margin: '18px 0 8px' }}>Or import</h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" disabled={busy} onClick={importFinwise}>Import Finwise export (.zip)</button>
          <button className="btn" disabled={busy} onClick={importFromActual}>Import from Actual Budget (.zip)</button>
          <button className="btn bare" disabled={busy} onClick={() => run(async () => { const s = await createSampleBudget(SQL, platform.fs, setupStore); setPrefs({ lastBudget: s.info.id }); onOpen(s); })}>Explore with sample data</button>
        </div>
        {err && <div className="err">{err}</div>}
        {platform.kind === 'browser' && <div className="note">Preview mode: data is kept in this browser only. Use the desktop app for real use.</div>}
      </div>
      {actual && <ActualMapModal SQL={SQL} preview={actual} onClose={() => setActual(null)} onDone={onOpen} />}
    </div>
  );
}

function ActualMapModal({ SQL, preview, onClose, onDone }: { SQL: SqlJsStatic; preview: ActualPreview; onClose(): void; onDone(s: BudgetStore): void }) {
  const guess = (n: string): GroupKind => (/invest|saving|sip|retire|stock|fund|ppf|nps/i.test(n) ? 'INVESTMENT' : /fun|want|leisure|shopping|entertain|dining|travel|hobb/i.test(n) ? 'WANTS' : 'NEEDS');
  const [map, setMap] = useState<Record<string, GroupKind>>(() => Object.fromEntries(preview.groups.filter((g) => !g.isIncome).map((g) => [g.id, guess(g.name)])));
  const [name, setName] = useState(preview.budgetName);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true);
    try {
      const s = await importActual(SQL, platform.fs, preview, map, name.trim() || 'Imported from Actual', setupStore);
      setPrefs({ lastBudget: s.info.id });
      onDone(s);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal title="Import from Actual Budget" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy} onClick={go}>{busy ? 'Importing…' : 'Import as new budget'}</button></>}>
      <p className="muted">Found {preview.accounts.length} accounts, {preview.groups.length} category groups and {preview.transactionCount} transactions. Nothing in Actual is changed.</p>
      <div className="f"><label>New budget name</label><input value={name} onChange={(e) => setName(e.target.value)} /></div>
      <p style={{ marginBottom: 6 }}><b>Put each category group in a bucket</b></p>
      {preview.groups.map((g) => (
        <div key={g.id} className="srow" style={{ padding: '6px 0' }}>
          <div className="lab"><b>{g.name}</b><span>{g.categories.slice(0, 5).join(', ')}{g.categories.length > 5 ? '…' : ''}</span></div>
          {g.isIncome ? <span className="pill pos">Income</span> : (
            <select value={map[g.id]} onChange={(e) => setMap({ ...map, [g.id]: e.target.value as GroupKind })}>
              {(['NEEDS', 'WANTS', 'INVESTMENT'] as const).map((k) => <option key={k} value={k}>{BUCKET_LABEL[k]}</option>)}
            </select>
          )}
        </div>
      ))}
      {err && <div className="err">{err}</div>}
    </Modal>
  );
}
