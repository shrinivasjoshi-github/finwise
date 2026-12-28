import { useCallback, useEffect, useRef, useState } from 'react';
import type { SqlJsStatic } from 'sql.js';
import { BudgetStore, BudgetInfo } from '../core/store';
import { attachEngine } from '../core/budget';
import { attachBackups, dailyBackup, manualBackup } from '../core/backup';
import { readArchive, importAsNewBudget } from '../core/archive';
import { readActualExport, importActual, ActualPreview } from '../core/importers';
import { GroupKind, BUCKET_LABEL } from '../core/types';
import { createSampleBudget } from '../core/sample';
import { platform, data, useData } from '../platform/platform';
import { Ctx, Page, useApp, useStore } from './ctx';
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
  attachBackups(s);
}

export async function openBudget(SQL: SqlJsStatic, id: string) {
  const s = await BudgetStore.open(SQL, platform.fs, id, { setup: setupStore });
  setPrefs({ lastBudget: id });
  return s;
}

export function App({ SQL }: { SQL: SqlJsStatic }) {
  const [store, setStore] = useState<BudgetStore | null>(null);
  const [stage, setStage] = useState<'loading' | 'gate' | 'ready'>('loading');
  const [error, setError] = useState('');
  const storeRef = useRef<BudgetStore | null>(null);
  storeRef.current = store;

  const openLast = useCallback(async () => {
    const last = getPrefs().lastBudget;
    if (last) {
      try {
        setStore(await openBudget(SQL, last));
      } catch (e) {
        setError(`Could not open your last budget: ${(e as Error).message}`);
      }
    }
    setStage('ready');
  }, [SQL]);

  useEffect(() => {
    // Signed in to Google Drive before? Offer to reconnect first, so the newest copy is used.
    if (data.wasConnected && data.state.driveAvailable) setStage('gate');
    else void openLast();
  }, [openLast]);

  useEffect(() => {
    // Another computer changed the open budget: reload it from the updated files.
    data.onRemoteChange(async (paths) => {
      const s = storeRef.current;
      if (!s || !paths.some((p) => p.startsWith(`budgets/${s.info.id}/`))) return;
      try {
        if (!(await platform.fs.read(`budgets/${s.info.id}/budget.json`))) {
          // Deleted on another computer: close it here without saving it back.
          await s.discard();
          setPrefs({ lastBudget: null });
          setError(`“${s.settings.name}” was deleted on another computer.`);
          setStore(null);
          return;
        }
        setStore(await BudgetStore.open(SQL, platform.fs, s.info.id, { setup: setupStore }));
      } catch (e) {
        setError((e as Error).message);
      }
    });
    return () => data.onRemoteChange(undefined);
  }, [SQL]);

  let body;
  if (stage === 'loading') body = <div className="welcome"><img src={logo} width={64} alt="" /></div>;
  else if (stage === 'gate') body = <DriveGate onDone={() => void openLast()} />;
  else if (!store) body = <Welcome SQL={SQL} error={error} onOpen={(s) => { setError(''); setStore(s); }} />;
  else body = <Shell key={store.info.id} store={store} onClose={() => { void store.flush(); setPrefs({ lastBudget: null }); setStore(null); }} />;
  return <>{body}{stage === 'ready' && <DataModals store={store} />}</>;
}

// ───────────────────────── Google Drive: reconnect, unlock, conflicts ─────────────────────────

function DriveGate({ onDone }: { onDone(): void }) {
  const d = useData();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pw, setPw] = useState('');
  const go = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr('');
    try {
      if ((await fn()) !== 'locked') onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="welcome">
      <div className="card" style={{ maxWidth: 460 }}>
        <img src={logo} width={52} alt="Finwise logo" />
        <h1>Welcome back</h1>
        {d.status === 'locked' ? (
          <>
            <p className="muted">Your Google Drive copy is protected with a password. Enter it to continue.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="inp" type="password" autoFocus placeholder="Drive password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go(() => data.unlock(pw))} />
              <button className="btn primary" disabled={busy || !pw} onClick={() => go(() => data.unlock(pw))}>Unlock</button>
            </div>
          </>
        ) : (
          <>
            <p className="muted">Sign in to Google Drive to get your latest budget{d.account ? <> (<b>{d.account}</b>)</> : ''}.</p>
            <button className="btn primary" disabled={busy} onClick={() => go(() => data.connectDrive())}>{busy ? 'Checking Google Drive…' : 'Continue with Google Drive'}</button>
          </>
        )}
        <p style={{ marginTop: 14 }}><button className="btn bare" disabled={busy} onClick={onDone}>Continue offline</button></p>
        <p className="faint" style={{ fontSize: 12 }}>Offline, Finwise uses the copy saved in this browser. Your changes are sent to Drive the next time you connect.</p>
        {err && <div className="err">{err}</div>}
      </div>
    </div>
  );
}

/** True once the user has not typed or clicked for a few seconds, or asked to see the choice. */
function useIdle(ms: number) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const busy = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), ms);
    };
    const now = () => { clearTimeout(t); setIdle(true); };
    const evs = ['keydown', 'mousedown', 'input', 'wheel'] as const;
    evs.forEach((e) => window.addEventListener(e, busy, true));
    window.addEventListener('finwise-conflict', now);
    busy();
    return () => {
      clearTimeout(t);
      evs.forEach((e) => window.removeEventListener(e, busy, true));
      window.removeEventListener('finwise-conflict', now);
    };
  }, [ms]);
  return idle;
}

function DataModals({ store }: { store: BudgetStore | null }) {
  const d = useData();
  // Never interrupt editing: the "changed on two computers" choice waits until you pause.
  const idle = useIdle(10_000) || !store;
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => {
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
  if (d.status === 'locked')
    return (
      <Modal title="Unlock your Google Drive copy" onClose={() => {}} footer={<button className="btn primary" disabled={busy || !pw} onClick={() => run(() => data.unlock(pw))}>Unlock</button>}>
        <p className="muted">This budget's Google Drive copy is protected with a password. Until you unlock it, changes are kept on this computer only.</p>
        <div className="f"><label>Password</label><input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && pw && run(() => data.unlock(pw))} /></div>
        {err && <div className="err">{err}</div>}
      </Modal>
    );
  if (d.conflicts.length && idle) {
    const ids = [...new Set(d.conflicts.map((p) => p.split('/')[1]))];
    return (
      <Modal title="Changed on two computers" onClose={() => {}} footer={<>
        <button className="btn primary" autoFocus disabled={busy} onClick={() => run(() => data.resolve('local'))}>Keep the version I'm working on</button>
        <button className="btn" disabled={busy} onClick={() => run(async () => { if (store) await manualBackup(store); await data.resolve('remote'); })}>Use the Google Drive version instead</button>
      </>}>
        <p>{ids.length === 1 ? 'A budget was' : `${ids.length} budgets were`} changed on this computer and, separately, on another computer or browser. Finwise can keep only one version.</p>
        <p className="muted">Keeping the version you're working on is the usual choice: it replaces the Drive copy. If you use the Google Drive version instead, a backup of your version is made first. Google Drive also keeps earlier versions of each file for about 30 days.</p>
        {err && <div className="err">{err}</div>}
      </Modal>
    );
  }
  return null;
}

/** Says that the open budget is made-up data, with a way out to a real one. */
function SampleBanner() {
  const store = useStore();
  const { closeBudget } = useApp();
  if (!store.settings.sample) return null;
  return <div className="sample"><span>This is a sample budget with made-up numbers.</span><button className="btn primary" onClick={closeBudget}>Start my own budget</button></div>;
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
    const backup = () => void dailyBackup(store).catch((e) => toast('Backup failed: ' + (e as Error).message, { error: true }));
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
    const flush = () => void store.flush().then(() => data.flush());
    const hidden = () => document.visibilityState === 'hidden' && flush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [store, toast]);

  return (
    <Ctx.Provider value={{ store, page, go: setPage, toast, closeBudget: onClose }}>
      <div className="app">
        <Sidebar />
        <main id="main">
          <SampleBanner />
          {page.name === 'budget' && <BudgetPage />}
          {page.name === 'reports' && <ReportsPage />}
          {page.name === 'settings' && <SettingsPage section={page.section} />}
          {page.name === 'account' && <AccountPage key={page.id} accountId={page.id} />}
          {page.name === 'all' && <AccountPage key={`all-${page.categoryId ?? ''}-${page.month ?? ''}`} accountId={null} filter={page.categoryId && page.month ? { categoryId: page.categoryId, month: page.month } : undefined} />}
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
  const d = useData();

  useEffect(() => {
    BudgetStore.listBudgets(platform.fs).then(setList);
  }, [d.lastSynced]);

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
        <p className="muted" style={{ marginTop: 0 }}>Budgeting built around Needs, Wants and Investment.</p>
        <ul className="promise">
          <li><svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="1.5" /><path d="M2 20h20" /></svg><span><b>Saved in this browser</b>, on this computer. Works offline.</span></li>
          <li><svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 10.2 4 4 0 0 1 17.5 18Z" /></svg><span><b>In your own Google Drive</b>, only if you sign in.</span></li>
          <li><svg className="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg><span><b>Never sent to us.</b> There is no Finwise server, and the developer can't see your budget. <a href="./privacy.html" target="_blank" rel="noopener">Privacy policy</a></span></li>
        </ul>
        {d.account && <div className="note ok">Google Drive: <b>{d.account}</b> {d.status === 'synced' ? '✓ up to date' : d.status === 'syncing' ? '· checking…' : ''}</div>}
        {list && list.length > 0 && (
          <>
            <h3>Open a budget</h3>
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
        <h3>Start a new budget</h3>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="inp" aria-label="Budget name" placeholder="Budget name, e.g. Family Budget" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
          <button className="btn primary" disabled={busy} onClick={create}>Create</button>
        </div>
        <p className="faint" style={{ fontSize: 12, margin: '6px 0 0' }}>Starts with ready-made categories you can change.</p>
        <div className="or">or</div>
        <div className="ways">
          <button disabled={busy} onClick={() => run(async () => { const s = await createSampleBudget(SQL, platform.fs, setupStore); setPrefs({ lastBudget: s.info.id }); onOpen(s); })}><b>Explore a sample budget</b><span>Made-up data for last year and this year. Change anything, delete it later.</span></button>
          {d.driveAvailable && !d.account && <button disabled={busy} onClick={() => run(async () => { await data.connectDrive(); })}><b>Sign in with Google</b><span>Keep your budget in your Google Drive and use it on any computer. Finwise sees only the files it creates.</span></button>}
          <button disabled={busy} onClick={importFinwise}><b>Import a Finwise export</b><span>A .zip file saved from Finwise.</span></button>
          <button disabled={busy} onClick={importFromActual}><b>Import from Actual Budget</b><span>The .zip file from Actual's Export data.</span></button>
        </div>
        {err && <div className="err" role="alert">{err}</div>}
        {!d.account && <p className="faint" style={{ fontSize: 12, margin: '14px 0 0' }}>Not using Google Drive? Download a backup now and then from Settings → Data & backups.</p>}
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
