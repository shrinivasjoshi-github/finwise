import { useEffect, useState } from 'react';
import { useApp, useAct, useFmt, useStore } from '../ctx';
import { BUCKETS, BUCKET_LABEL, Category, CategoryGroup, GroupKind, todayISO } from '../../core/types';
import { CURRENCIES } from '../../core/money';
import { plannedVsTarget } from '../../core/budget';
import { exportFull, exportYear, readArchive, importAsNewBudget, replaceYear, APP_VERSION } from '../../core/archive';
import { listBackups, manualBackup, BackupEntry } from '../../core/backup';
import { CommitInput, Modal, Switch } from '../components';
import { DeleteCategoryModal, PromptModal, bucketColor } from './Budget';
import { CategorySelect } from './Account';
import { DangerZone } from './DangerZone';
import { usePrefs, setPrefs, getPrefs, DEFAULT_COLORS } from '../prefs';
import { platform, data, useData } from '../../platform/platform';
import { REPO_URL } from '../Sidebar';
import logo from '../../../assets/logo.svg';

const SECTIONS: [string, string][] = [
  ['general', 'General'], ['budget', 'Budget'], ['categories', 'Categories'], ['display', 'Display'], ['data', 'Data & backups'],
  ['security', 'Security'], ['payees', 'Payees & rules'], ['tags', 'Tags'], ['about', 'About'], ['danger', 'Danger zone'],
];

export function SettingsPage({ section }: { section?: string }) {
  const [sec, setSec] = useState(section ?? 'general');
  useEffect(() => {
    if (section) setSec(section);
  }, [section]);
  return (
    <>
      <div className="ph"><h1>Settings</h1></div>
      <div className="set">
        <div className="snav">{SECTIONS.map(([k, l]) => <div key={k} className={(sec === k ? 'on' : '') + (k === 'danger' ? ' danger' : '')} onClick={() => setSec(k)}>{l}</div>)}</div>
        <div className="sbody">
          {sec === 'general' && <General />}
          {sec === 'budget' && <BudgetSettings />}
          {sec === 'categories' && <Categories />}
          {sec === 'display' && <Display />}
          {sec === 'data' && <Data />}
          {sec === 'security' && <Security />}
          {sec === 'payees' && <Payees />}
          {sec === 'tags' && <Tags />}
          {sec === 'about' && <About />}
          {sec === 'danger' && <DangerZone />}
        </div>
      </div>
    </>
  );
}

function Row({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return <div className="srow"><div className="lab"><b>{title}</b>{desc && <span>{desc}</span>}</div>{children}</div>;
}

function General() {
  const store = useStore();
  const act = useAct();
  const f = useFmt();
  const s = store.settings;
  const set = (p: Partial<typeof s>) => act(() => store.updateSettings(p));
  return (
    <>
      <h2>General</h2>
      <div className="scard">
        <Row title="Budget name"><CommitInput type="text" value={s.name} onCommit={(v) => v.trim() && set({ name: v.trim() })} /></Row>
        <Row title="Currency" desc="Symbol shown next to amounts. Changing it does not convert amounts.">
          <select value={s.currency} onChange={(e) => set({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.symbol.trim()} {c.code} — {c.name}</option>)}</select>
        </Row>
        <Row title="Number format" desc={`Example: ${f.money(12345678, { forceDecimals: true })}`}>
          <select value={s.numberFormat} onChange={(e) => set({ numberFormat: e.target.value as typeof s.numberFormat })}>
            <option value="en-IN">Indian 1,23,456.78</option><option value="en-US">International 123,456.78</option><option value="de-DE">European 123.456,78</option>
          </select>
        </Row>
        <Row title="Hide decimal places" desc="Amounts are still stored exactly."><Switch checked={s.hideDecimals} onChange={(v) => set({ hideDecimals: v })} /></Row>
        <Row title="Date format">
          <select value={s.dateFormat} onChange={(e) => set({ dateFormat: e.target.value as typeof s.dateFormat })}><option>DD/MM/YYYY</option><option>MM/DD/YYYY</option><option>YYYY-MM-DD</option></select>
        </Row>
      </div>
    </>
  );
}

function BudgetSettings() {
  const store = useStore();
  const act = useAct();
  const f = useFmt();
  const { toast } = useApp();
  const years = [...new Set([...store.plans.map((p) => p.year), store.currentYear])].sort().reverse();
  const pvt = plannedVsTarget(store, store.currentYear);
  return (
    <>
      <h2>Budget</h2>
      <h3>Budget type</h3>
      <div className="desc">Same two styles as Actual. You can switch at any time; nothing is lost.</div>
      <div className="choice two">
        <label><input type="radio" checked={store.settings.budgetType === 'envelope'} onChange={() => act(() => store.updateSettings({ budgetType: 'envelope' }), 'Envelope budgeting')} /><b>Envelope (default)</b><small>Give every rupee a job. Leftover money rolls over to next month; overspending reduces next month's To Budget.</small></label>
        <label><input type="radio" checked={store.settings.budgetType === 'tracking'} onChange={() => act(() => store.updateSettings({ budgetType: 'tracking' }), 'Tracking budgeting')} /><b>Tracking</b><small>Plan an amount per category each month and compare with what you spent. Each month starts fresh.</small></label>
      </div>
      <h3>Yearly plan — Needs / Wants / Investment</h3>
      <div className="desc">Your monthly budget and how it splits across the three buckets. A year without its own plan uses the nearest earlier year's plan.</div>
      <div className="scard">
        <table className="pt">
          <thead><tr><th>Year</th><th>Monthly budget</th>{BUCKETS.map((b) => <th key={b}><i className="dot" style={{ background: bucketColor(b) }} /> {BUCKET_LABEL[b]} %</th>)}<th>Total</th><th /></tr></thead>
          <tbody>
            {years.map((y) => {
              const p = store.planFor(y);
              const own = store.plans.some((x) => x.year === y);
              const total = p.NEEDS + p.WANTS + p.INVESTMENT;
              const upd = (patch: Partial<typeof p>) => act(() => store.setPlan({ ...p, ...patch, year: y }));
              return (
                <tr key={y}>
                  <td><b>{y}</b>{!own && <span className="faint"> (inherited)</span>}</td>
                  <td><CommitInput value={f.input(p.monthly)} onCommit={(v) => { const n = f.parse(v || '0'); n === null ? toast('Not a number', { error: true }) : upd({ monthly: n }); }} /></td>
                  {BUCKETS.map((b) => (
                    <td key={b}><CommitInput className="pc" value={String(p[b])} onCommit={(v) => { const n = Number(v); if (isNaN(n) || n < 0 || n > 100) return toast('Enter 0–100', { error: true }); upd({ [b]: n }); }} /></td>
                  ))}
                  <td><span className={'pill ' + (total === 100 ? 'pos' : 'neg')}>{total}%</span></td>
                  <td>{own && y !== store.currentYear && <button className="ib" title="Remove this year's plan" onClick={() => act(() => store.removePlan(y))}>✕</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="srow">
          <button className="btn" onClick={() => {
            const y = Math.max(...years) + 1;
            act(() => store.setPlan({ ...store.planFor(y), year: y }), `Plan for ${y} added`);
          }}>+ Add next year</button>
        </div>
      </div>
      <h3>Planned (category totals) vs plan — {store.currentYear}</h3>
      <div className="desc">Sum of each category's planned monthly amount, compared with the bucket target above.</div>
      <div className="scard">
        {pvt.map((r) => (
          <div key={r.bucket} className="srow">
            <div className="lab"><b><i className="dot" style={{ background: bucketColor(r.bucket) }} /> {BUCKET_LABEL[r.bucket]}</b><span>{r.count} categories</span></div>
            <span className="num">{f.money(r.planned)} of {f.money(r.target)}</span>
            <span className={'pill ' + (r.planned === r.target ? 'pos' : r.planned > r.target ? 'neg' : 'warn')}>{r.planned === r.target ? 'matches' : r.planned > r.target ? `${f.money(r.planned - r.target)} over` : `${f.money(r.target - r.planned)} under`}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function Categories() {
  const store = useStore();
  const act = useAct();
  const f = useFmt();
  const { toast } = useApp();
  const [dlg, setDlg] = useState<null | { add: CategoryGroup } | { addGroup: GroupKind } | { del: Category } | { renameGroup: CategoryGroup }>(null);
  const kinds: GroupKind[] = ['NEEDS', 'WANTS', 'INVESTMENT', 'INCOME'];
  return (
    <>
      <h2>Categories</h2>
      <div className="desc">Groups sit in a bucket; categories sit in a group. Planned is the monthly amount used by “Fill from plan”. Mark bills and SIPs as recurring to track them.</div>
      <div className="scard ctree">
        {kinds.map((k) => (
          <div key={k}>
            <div className="b" style={{ color: `color-mix(in srgb, ${bucketColor(k)} 62%, var(--text))` }}>{BUCKET_LABEL[k]}<span className="sp" style={{ flex: 1 }} /><button className="btn" onClick={() => setDlg({ addGroup: k })}>+ Group</button></div>
            {store.groups.filter((g) => g.kind === k).map((g) => (
              <div key={g.id}>
                <div className="g">
                  <span style={{ flex: 1, opacity: g.hidden ? 0.5 : 1 }}>{g.name}</span>
                  <select value={g.kind} onChange={(e) => act(() => store.updateGroup(g.id, { kind: e.target.value as GroupKind }))} title="Bucket">{kinds.map((x) => <option key={x} value={x}>{BUCKET_LABEL[x]}</option>)}</select>
                  <button className="ib" title="Rename" onClick={() => setDlg({ renameGroup: g })}>✎</button>
                  <button className={'ib' + (g.hidden ? ' act' : '')} title={g.hidden ? 'Show' : 'Hide'} onClick={() => act(() => store.updateGroup(g.id, { hidden: !g.hidden }))}>{g.hidden ? '◌' : '◉'}</button>
                  <button className="ib" title="Delete group" onClick={() => act(() => store.deleteGroup(g.id), 'Group deleted')}>🗑</button>
                  <button className="btn" onClick={() => setDlg({ add: g })}>+ Category</button>
                </div>
                {store.categories.filter((c) => c.groupId === g.id).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })).map((c) => (
                  <div key={c.id} className="c">
                    <CommitInput value={c.name} style={{ flex: 1, textAlign: 'left', width: 'auto', opacity: c.hidden ? 0.5 : 1 }} onCommit={(v) => act(() => store.updateCategory(c.id, { name: v }))} />
                    {k !== 'INCOME' && (
                      <>
                        <span className="faint" style={{ fontSize: 11 }}>Planned</span>
                        <CommitInput value={f.input(c.planned)} placeholder="0" onCommit={(v) => { const n = v.trim() ? f.parse(v) : 0; n === null ? toast('Not a number', { error: true }) : act(() => store.updateCategory(c.id, { planned: n })); }} />
                        <button className={'ib' + (c.recurring ? ' act' : '')} title={c.recurring ? 'Recurring — click to turn off' : 'Mark as recurring'} onClick={() => act(() => store.updateCategory(c.id, { recurring: !c.recurring }))}>↻</button>
                        {c.recurring && <select value={c.dueDay} title="Due day" onChange={(e) => act(() => store.updateCategory(c.id, { dueDay: +e.target.value }))}><option value={0}>due —</option>{Array.from({ length: 28 }, (_, i) => <option key={i} value={i + 1}>due {i + 1}</option>)}</select>}
                      </>
                    )}
                    <select value={c.groupId} title="Group" onChange={(e) => act(() => store.updateCategory(c.id, { groupId: e.target.value }))}>{store.groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                    <button className={'ib' + (c.hidden ? ' act' : '')} title={c.hidden ? 'Show' : 'Hide'} onClick={() => act(() => store.updateCategory(c.id, { hidden: !c.hidden }))}>{c.hidden ? '◌' : '◉'}</button>
                    <button className="ib" title="Delete" onClick={() => setDlg({ del: c })}>🗑</button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      {dlg && 'add' in dlg && <PromptModal title={`New category in ${dlg.add.name}`} initial="" onClose={() => setDlg(null)} onOk={(v) => act(() => store.addCategory(dlg.add.id, v), 'Category added') !== undefined} />}
      {dlg && 'addGroup' in dlg && <PromptModal title={`New group in ${BUCKET_LABEL[dlg.addGroup]}`} initial="" onClose={() => setDlg(null)} onOk={(v) => act(() => store.addGroup(v, dlg.addGroup), 'Group added') !== undefined} />}
      {dlg && 'renameGroup' in dlg && <PromptModal title="Rename group" initial={dlg.renameGroup.name} onClose={() => setDlg(null)} onOk={(v) => act(() => store.updateGroup(dlg.renameGroup.id, { name: v.trim() || dlg.renameGroup.name })) !== undefined || true} />}
      {dlg && 'del' in dlg && <DeleteCategoryModal cat={dlg.del} onClose={() => setDlg(null)} />}
    </>
  );
}

function Display() {
  const p = usePrefs();
  return (
    <>
      <h2>Display</h2>
      <div className="scard">
        <Row title="Theme">
          <select value={p.theme} onChange={(e) => setPrefs({ theme: e.target.value as typeof p.theme })}><option value="light">Light</option><option value="soft">Soft light</option><option value="dark">Dark</option><option value="system">Same as system</option></select>
        </Row>
        <Row title="Font" desc="Inter is the same font Actual uses. Calibri falls back to Carlito where Calibri isn't installed.">
          <select value={p.font} onChange={(e) => setPrefs({ font: e.target.value as typeof p.font })}><option value="inter">Inter (default)</option><option value="calibri">Calibri</option><option value="system">System font</option></select>
        </Row>
        <Row title="Row spacing" desc="Compact fits more categories and transactions on the screen.">
          <select aria-label="Row spacing" value={p.density} onChange={(e) => setPrefs({ density: e.target.value as typeof p.density })}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select>
        </Row>
        <Row title="Months shown on the Budget page"><select value={p.monthsShown} onChange={(e) => setPrefs({ monthsShown: +e.target.value as 1 | 2 | 3 })}><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></Row>
        <Row title="Bucket colours" desc="Used in bars, charts and the Budget page.">
          <div className="colorrow">
            {(['NEEDS', 'WANTS', 'INVESTMENT', 'INCOME'] as const).map((k) => (
              <label key={k} title={BUCKET_LABEL[k]} style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}>
                <input type="color" value={p.colors[k]} onChange={(e) => setPrefs({ colors: { ...p.colors, [k]: e.target.value } })} />{BUCKET_LABEL[k]}
              </label>
            ))}
            <button className="btn bare" onClick={() => setPrefs({ colors: DEFAULT_COLORS })}>Reset</button>
          </div>
        </Row>
      </div>
    </>
  );
}

function Data() {
  const store = useStore();
  const act = useAct();
  const { toast, closeBudget } = useApp();
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState<Awaited<ReturnType<typeof readArchive>> | null>(null);
  const years = [...new Set([...store.yearsOnDisk, ...store.tx.keys()])].sort().reverse();
  const [expYear, setExpYear] = useState(years[0] ?? store.currentYear);
  const refresh = () => listBackups(store).then(setBackups);
  useEffect(() => {
    void refresh();
  }, [store]); // eslint-disable-line
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, { error: true });
    } finally {
      setBusy(false);
    }
  };
  const safeName = store.settings.name.replace(/[^\w-]+/g, '-');
  const zip = [{ name: 'Finwise export', extensions: ['zip'] }];

  return (
    <>
      <h2>Data & backups</h2>
      <WhereSaved />
      <h3>Export</h3>
      <div className="desc">A safety copy you can save anywhere (USB drive, cloud folder). Exports open in Finwise on any computer.</div>
      <div className="scard">
        <Row title="Export everything" desc="All years, accounts, categories and settings.">
          <button className="btn" disabled={busy} onClick={() => run(async () => { const p = await platform.saveFile(`${safeName}-full-${todayISO()}.finwise.zip`, await exportFull(store), zip); setPrefs({ lastDownload: Date.now() }); if (p) toast('Exported to ' + p); })}>Export…</button>
        </Row>
        <Row title="Export one year" desc="That year's transactions plus accounts and categories. Import it on another computer to add or replace that year.">
          <select value={expYear} onChange={(e) => setExpYear(+e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select>
          <button className="btn" disabled={busy} onClick={() => run(async () => { const p = await platform.saveFile(`${safeName}-${expYear}.finwise.zip`, await exportYear(store, expYear), zip); if (p) toast('Exported to ' + p); })}>Export year…</button>
        </Row>
      </div>
      <h3>Import</h3>
      <div className="desc">Imports never overwrite silently: a full export becomes a new budget; a year export can replace a year in this budget after an automatic backup.</div>
      <div className="scard">
        <Row title="Import Finwise export" desc="Full exports open as a new budget. Year exports ask what to do.">
          <button className="btn" disabled={busy} onClick={() => run(async () => {
            const f = await platform.openFile(zip);
            if (!f) return;
            const a = await readArchive(f.data);
            if (a.manifest.kind === 'year') return setReplace(a);
            const info = await importAsNewBudget(store.SQL, platform.fs, a);
            toast(`Imported as new budget "${info.name}". Switch to it from the budget name at the top of the sidebar.`);
          })}>Import…</button>
        </Row>
        <Row title="Import from Actual Budget" desc="In Actual: Settings → Export data. Then close this budget and choose “Import from Actual” on the start screen.">
          <button className="btn" onClick={closeBudget}>Go to start screen</button>
        </Row>
      </div>
      <h3>Backups</h3>
      <div className="desc">Finwise backs up automatically once a day (keeps 30) and at every year end (kept forever). Backups are stored with your data, so they are also in Google Drive and your local folder when those are on.</div>
      <div className="scard">
        <Row title="Back up now"><button className="btn" disabled={busy} onClick={() => run(async () => { await manualBackup(store); await refresh(); toast('Backup made'); })}>Back up now</button></Row>
        <div style={{ maxHeight: 260, overflow: 'auto' }}>
          {backups.map((b) => (
            <div key={b.path} className="srow" style={{ padding: '7px 16px' }}>
              <div className="lab"><b>{b.name.replace('.zip', '')}</b><span>{b.kind}</span></div>
              <button className="btn" onClick={() => run(async () => { const d = await platform.fs.read(b.path); if (d) { const p = await platform.saveFile(`${safeName}-${b.kind}-${b.name}`, d, zip); if (p) toast('Saved to ' + p); } })}>Save copy…</button>
              <button className="btn" onClick={() => run(async () => { const d = await platform.fs.read(b.path); if (!d) return; const info = await importAsNewBudget(store.SQL, platform.fs, await readArchive(d), `${store.settings.name} (restored ${b.name.replace('.zip', '')})`); toast(`Restored as new budget "${info.name}"`); })}>Restore as new budget</button>
            </div>
          ))}
          {!backups.length && <div className="srow faint">No backups yet.</div>}
        </div>
      </div>
      <h3>Lock a year</h3>
      <div className="desc">A locked year can't be changed by mistake. Unlock it to edit.</div>
      <div className="scard">
        {years.map((y) => (
          <Row key={y} title={String(y)}><Switch checked={store.isLocked(y)} onChange={(v) => act(() => store.updateSettings({ lockedYears: v ? [...store.settings.lockedYears, y] : store.settings.lockedYears.filter((x) => x !== y) }), v ? `${y} locked` : `${y} unlocked`)} /></Row>
        ))}
      </div>
      {replace && (
        <Modal title={`Year export: ${replace.manifest.year}`} onClose={() => setReplace(null)} footer={<>
          <button className="btn" onClick={() => setReplace(null)}>Cancel</button>
          <button className="btn" onClick={() => run(async () => { const info = await importAsNewBudget(store.SQL, platform.fs, replace); setReplace(null); toast(`Imported as new budget "${info.name}"`); })}>Import as new budget</button>
          <button className="btn primary" onClick={() => run(async () => {
            if (store.isLocked(replace.manifest.year!)) throw new Error(`${replace.manifest.year} is locked. Unlock it first.`);
            await manualBackup(store);
            await replaceYear(store, replace);
            setReplace(null);
            await refresh();
            toast(`${replace.manifest.year} replaced. A backup was made first.`);
          })}>Replace {replace.manifest.year} in this budget</button>
        </>}>
          <p>From “{replace.manifest.budgetName}”, exported {replace.manifest.createdAt.slice(0, 10)}, with {replace.manifest.counts.transactions} transactions.</p>
          <p className="note">Replacing removes every {replace.manifest.year} transaction and budget amount in “{store.settings.name}” and puts the exported ones in. A backup is made first, and later years are recalculated.</p>
        </Modal>
      )}
    </>
  );
}

/** Settings → Data & backups → where the data is saved: this browser, Google Drive, a local folder. */
function WhereSaved() {
  const store = useStore();
  const d = useData();
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [pwModal, setPwModal] = useState<'on' | 'off' | null>(null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
      if (done) toast(done);
      return true;
    } catch (e) {
      setErr((e as Error).message);
      toast((e as Error).message, { error: true });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const safeName = store.settings.name.replace(/[^\w-]+/g, '-');
  const last = getPrefs().lastDownload;
  const when = (t: number | null) => (t ? new Date(t).toLocaleString() : 'never');
  const driveDesc = !d.driveAvailable
    ? 'Google Drive sign-in is not set up in this version of Finwise yet.'
    : d.account
      ? `${d.account} · ${d.status === 'synced' ? 'up to date' : d.status === 'pending' ? `${d.pending} change(s) waiting` : d.status === 'offline' ? 'offline, will sync later' : d.status === 'off' || d.status === 'signin' ? 'not connected right now' : d.status} · last synced ${when(d.lastSynced)}. Files are in the “Finwise” folder of your Google Drive.`
      : 'Keep a copy in your own Google Drive and use your budget on any computer. Finwise can see only the files it creates.';
  return (
    <>
      <h3>Where your data is saved</h3>
      <div className="desc">Every change is saved in this browser first, so Finwise works without internet. The copies below are extra protection.</div>
      <div className="scard">
        <Row title="This browser" desc={d.persisted ? 'Always saved here. The browser has agreed not to clear it automatically.' : 'Always saved here. The browser may clear it if the computer runs very low on space, or if you clear browsing data, so keep another copy.'}>
          <span className="pill pos">On</span>
        </Row>
        <Row title="Google Drive" desc={driveDesc}>
          {d.driveAvailable && (d.account ? <>
            {(d.status === 'off' || d.status === 'signin') ? <button className="btn primary" disabled={busy} onClick={() => run(data.connectDrive)}>Connect</button>
              : <button className="btn" disabled={busy || d.status === 'syncing'} onClick={() => run(data.syncNow, 'Synced with Google Drive')}>Sync now</button>}
            <button className="btn bare" disabled={busy} onClick={() => confirm('Sign out of Google Drive on this computer? Your files stay in Drive and in this browser.') && run(data.disconnectDrive, 'Signed out of Google Drive')}>Sign out</button>
          </> : <button className="btn primary" disabled={busy} onClick={() => run(data.connectDrive, 'Connected to Google Drive')}>Sign in with Google</button>)}
        </Row>
        {d.account && (
          <Row title="Password-protect the Drive copy" desc={d.encrypted ? 'On. Files in Google Drive can only be read with your password. If you forget it, the Drive copy cannot be recovered.' : 'Off. Optional: encrypt the files in Google Drive with a password only you know. If you forget it, the Drive copy cannot be recovered.'}>
            <Switch checked={d.encrypted} onChange={(v) => { setPw(''); setPw2(''); setErr(''); setPwModal(v ? 'on' : 'off'); }} />
          </Row>
        )}
        <Row title="Local folder" desc={
          d.folder === 'unsupported' ? 'Not available in this browser (works in Chrome and Edge). Tip: install Google Drive for Desktop and your Drive copy also appears as normal files on this computer.'
          : d.folder === 'none' ? 'Also save every change to a folder on this computer, e.g. Documents/Finwise.'
          : d.folder === 'needs-permission' ? `“${d.folderName}” — the browser needs your permission again after a restart.`
          : d.folder === 'error' ? `“${d.folderName}” — could not write to it. Choose it again.`
          : `Saving to “${d.folderName}”.`}>
          {d.folder === 'none' && <button className="btn" disabled={busy} onClick={() => run(data.chooseFolder, 'Folder chosen — everything was copied into it')}>Choose folder…</button>}
          {d.folder === 'needs-permission' && <button className="btn primary" disabled={busy} onClick={() => run(data.reconnectFolder, 'Saving to folder again')}>Allow</button>}
          {(d.folder === 'active' || d.folder === 'error' || d.folder === 'needs-permission') && <>
            {d.folder === 'error' && <button className="btn" disabled={busy} onClick={() => run(data.chooseFolder)}>Choose again…</button>}
            <button className="btn bare" disabled={busy} onClick={() => run(data.forgetFolder)}>Stop</button>
          </>}
        </Row>
        <Row title="Download backup now" desc={`A single file with your whole budget. Works in every browser. Last downloaded: ${when(last)}.`}>
          <button className="btn" disabled={busy} onClick={() => run(async () => { await platform.saveFile(`${safeName}-full-${todayISO()}.finwise.zip`, await exportFull(store)); setPrefs({ lastDownload: Date.now() }); }, 'Backup downloaded')}>Download</button>
        </Row>
      </div>
      {pwModal === 'on' && (
        <Modal title="Password-protect the Google Drive copy" onClose={() => setPwModal(null)} footer={<>
          <button className="btn" onClick={() => setPwModal(null)}>Cancel</button>
          <button className="btn primary" disabled={busy || pw.length < 8 || pw !== pw2} onClick={async () => { if (await run(() => data.enableEncryption(pw), 'Google Drive copy is now password-protected')) setPwModal(null); }}>Protect</button>
        </>}>
          <p className="note"><b>Write this password down.</b> Nobody, including the Finwise authors, can recover it. If it is lost, the Google Drive copy cannot be opened (the copy in this browser is not affected).</p>
          <div className="f"><label>Password (at least 8 characters)</label><input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} /></div>
          <div className="f"><label>Type it again</label><input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
          {pw2 && pw !== pw2 && <div className="err">The passwords don't match.</div>}
          <p className="faint" style={{ fontSize: 12 }}>Other computers will ask for this password once when they connect.</p>
          {err && <div className="err">{err}</div>}
        </Modal>
      )}
      {pwModal === 'off' && (
        <Modal title="Remove password protection?" onClose={() => setPwModal(null)} footer={<>
          <button className="btn" onClick={() => setPwModal(null)}>Cancel</button>
          <button className="btn primary" disabled={busy} onClick={async () => { if (await run(data.disableEncryption, 'Password protection removed')) setPwModal(null); }}>Remove protection</button>
        </>}>
          <p>The files in your Google Drive will be stored without a password again. Anyone with access to your Google account could read them.</p>
          {err && <div className="err">{err}</div>}
        </Modal>
      )}
    </>
  );
}

function Security() {
  return (
    <>
      <h2>Security</h2>
      <div className="scard">
        <Row title="Where your data lives" desc="In this browser, and only if you choose: your own Google Drive, a local folder, or backup files you download. Finwise has no server, no Finwise account and no bank connection. See Data & backups."><span className="pill pos">yours only</span></Row>
        <Row title="Google Drive permission" desc="Finwise asks only for access to the files it creates itself. It cannot see anything else in your Drive."><span className="pill pos">files it creates</span></Row>
        <Row title="Password for the Drive copy" desc="Optional. Turn it on in Data & backups to encrypt everything before it is uploaded to Google Drive."><span /></Row>
        <Row title="App lock (PIN)" desc="Planned for a later version: a lock screen when Finwise opens. Until then, anyone using your computer and browser can open Finwise."><span className="pill warn">planned</span></Row>
      </div>
    </>
  );
}

function Payees() {
  const store = useStore();
  const act = useAct();
  const list = [...store.payees.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  return (
    <>
      <h2>Payees & rules</h2>
      <div className="desc">Finwise remembers the last category you used for each payee and fills it in next time. Change or clear it here. Full rules (match text → set category) are planned.</div>
      <div className="scard">
        {list.length === 0 && <div className="srow faint">No payees yet.</div>}
        {list.map(([p, c]) => (
          <div key={p} className="srow" style={{ padding: '6px 16px' }}>
            <div className="lab"><b>{p}</b></div>
            <CategorySelect value={c} onChange={(v) => act(() => { store.payees.set(p, v); store.markMain(); store.touch(); })} />
            <button className="ib" title="Forget" onClick={() => act(() => { store.payees.delete(p); store.markMain(); store.touch(); })}>✕</button>
          </div>
        ))}
      </div>
    </>
  );
}

function Tags() {
  return (
    <>
      <h2>Tags</h2>
      <div className="scard"><Row title="Tags" desc="Coming in a later version: add #tags in notes and filter reports by them."><span className="pill warn">planned</span></Row></div>
    </>
  );
}

function About() {
  return (
    <>
      <h2>About</h2>
      <div className="scard">
        <div className="srow" style={{ gap: 14 }}>
          <img src={logo} width={48} alt="" />
          <div className="lab"><b style={{ fontSize: 16 }}>Finwise {APP_VERSION}</b><span>Financial + wisdom. Private, offline budgeting built around Needs, Wants and Investment.</span></div>
        </div>
        <Row title="Source code" desc={REPO_URL}><button className="btn" onClick={() => platform.openExternal(REPO_URL)}>Open on GitHub</button></Row>
        <Row title="Report a bug or request a feature" desc="Opens GitHub Issues. Never paste your budget data there."><button className="btn" onClick={() => platform.openExternal(REPO_URL + '/issues/new/choose')}>Open</button></Row>
        <Row title="Licence" desc="MIT — free to use, change and share."><button className="btn" onClick={() => platform.openExternal(REPO_URL + '/blob/main/LICENSE')}>View</button></Row>
        <Row title="Disclaimer" desc="Provided as is, without warranty. Not financial advice. Keep your own backups. The authors are not responsible for any loss."><span /></Row>
        <Row title="Credits" desc="Inspired by Actual Budget (MIT). Fonts: Inter and Carlito (SIL Open Font Licence). Built with React, Vite, sql.js, fflate and Papa Parse. Designed and coded with help from Claude (Anthropic)."><span /></Row>
      </div>
    </>
  );
}
