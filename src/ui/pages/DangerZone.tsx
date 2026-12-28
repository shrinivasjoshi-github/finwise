import { ReactNode, useEffect, useState } from 'react';
import { useApp, useFmt, useStore } from '../ctx';
import { currentBalances } from '../../core/budget';
import { exportFull } from '../../core/archive';
import { BackupEntry, backupYear, listBackups, manualBackup, newestBackup } from '../../core/backup';
import { MONTHS_LONG, monthKey, todayISO } from '../../core/types';
import { Modal } from '../components';
import { platform, data, useData } from '../../platform/platform';

type Where = 'both' | 'local' | 'remote';
type Balances = 'keep' | 'change' | 'zero';
type Start = 'keep' | 'zero' | 'own';
type Dialog = null | { kind: 'backups'; list: BackupEntry[]; newest: BackupEntry | undefined } | { kind: 'entries' } | { kind: 'categories' } | { kind: 'scratch' } | { kind: 'budget' };

const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export function DangerZone() {
  const store = useStore();
  const f = useFmt();
  const d = useData();
  const { toast, closeBudget } = useApp();
  const now = todayISO();
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [copies, setCopies] = useState(new Map<string, { local: boolean; remote: boolean }>());
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const [dlg, setDlg] = useState<Dialog>(null);
  const [connecting, setConnecting] = useState(false);

  const [bYear, setBYear] = useState('all');
  const [bKind, setBKind] = useState<'all' | BackupEntry['kind']>('all');
  const [where, setWhere] = useState<Where>('both');
  const [scope, setScope] = useState<'month' | 'year'>('month');
  const [month, setMonth] = useState(+now.slice(5, 7) - 1);
  const [year, setYear] = useState(store.currentYear);
  const [clearBudgets, setClearBudgets] = useState(false);
  const [groups, setGroups] = useState<'keep' | 'delete' | 'starter'>('keep');
  const [balances, setBalances] = useState<Balances>('keep');
  const [start, setStart] = useState<Start>('keep');
  const [own, setOwn] = useState<Record<string, string>>({});
  const [date, setDate] = useState(now.slice(0, 8) + '01');

  // Older years may exist only in Google Drive, so these actions need Drive to be reachable once it has been used.
  const connected = !d.account || ['synced', 'pending', 'syncing'].includes(d.status);

  const refresh = async () => {
    const l = await listBackups(store);
    setBackups(l);
    setCopies(await platform.fs.copies(l.map((b) => b.path)));
  };
  useEffect(() => {
    void refresh();
  }, [store, d.lastSynced]); // eslint-disable-line
  useEffect(() => {
    if (!connected) return setReady(false);
    let live = true;
    store.loadAllYears().then(() => live && (setLoadErr(''), setReady(true)), (e: Error) => live && setLoadErr(e.message));
    return () => { live = false; };
  }, [store, connected]);

  // ── what is selected ──
  const inPlace = (b: BackupEntry) => {
    const c = copies.get(b.path);
    return !!c && (where === 'both' || (where === 'local' ? c.local : c.remote));
  };
  const placed = backups.filter(inPlace);
  const chosen = placed.filter((b) => (bYear === 'all' || backupYear(b) === +bYear) && (bKind === 'all' || b.kind === bKind));
  const backupYears = [...new Set(backups.map(backupYear))].sort().reverse();
  const years = [...new Set([...store.yearsOnDisk, ...store.tx.keys()])].sort().reverse();
  const period = scope === 'year' ? String(year) : monthKey(year, month);
  const periodName = scope === 'year' ? String(year) : `${MONTHS_LONG[month]} ${year}`;
  const sel = store.periodEntries(period);
  const hasBudgets = [...(store.budgets.get(year)?.keys() ?? [])].some((k) => k.startsWith(period));
  const allCount = store.allLoadedTx().filter((t) => !t.parentId).length;
  const bal = currentBalances(store);
  const accounts = store.accounts.filter((a) => !a.closed || bal[a.id]);

  const open = (kind: 'entries' | 'categories' | 'scratch' | 'budget') => {
    const locked = kind === 'entries' ? (store.isLocked(year) ? [year] : []) : kind === 'budget' ? [] : [...store.settings.lockedYears].sort();
    if (locked.length) return toast(`${locked.join(', ')} ${locked.length === 1 ? 'is' : 'are'} locked. Unlock in Settings → Data & backups first.`, { error: true });
    if (kind === 'entries' && !sel.count && !(clearBudgets && hasBudgets)) return toast(`There is nothing to delete in ${periodName}`, { error: true });
    if (kind === 'categories' && !store.categories.length && groups === 'keep') return toast('There are no categories to delete', { error: true });
    if (kind === 'entries') setBalances('keep');
    if (kind === 'scratch') { setStart('keep'); setOwn({}); }
    setDlg({ kind });
  };
  const done = async (msg: string, undo = false) => {
    setDlg(null);
    toast(msg, { undo });
    await refresh();
  };

  const after = (id: string) => {
    const a = store.account(id), today = bal[id] ?? 0, gone = sel.removed[id] ?? 0;
    return balances === 'keep' ? today : balances === 'change' ? today - gone : today - gone - a.opening;
  };
  const blocked = !ready;

  return (
    <>
      <h2>Danger zone</h2>
      <div className="desc">These actions delete data in “{store.settings.name}”. You always see what will go and confirm it first.</div>
      {!connected && (
        <div className="note" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <span style={{ flex: 1 }}>{d.status === 'conflict' ? 'This budget was changed on two computers. Choose which version to keep first.' : 'Connect to Google Drive first. Some of this budget may be stored only there.'}</span>
          {d.status !== 'conflict' && d.status !== 'locked' && (
            <button className="btn" disabled={connecting} onClick={async () => {
              setConnecting(true);
              try { await (d.status === 'off' || d.status === 'signin' ? data.connectDrive() : data.syncNow()); } catch (e) { toast((e as Error).message, { error: true }); } finally { setConnecting(false); }
            }}>{connecting ? 'Connecting…' : 'Connect'}</button>
          )}
        </div>
      )}
      {loadErr && <div className="err">{loadErr}</div>}
      <div className="scard dz">
        <Item title="Delete backups" desc="Removes old backup files. Your current budget is not touched. Every backup holds all years; the year here is when it was made.">
          <select aria-label="Backup year" value={bYear} onChange={(e) => setBYear(e.target.value)}><option value="all">All years</option>{backupYears.map((y) => <option key={y} value={y}>{y}</option>)}</select>
          <select aria-label="Backup type" value={bKind} onChange={(e) => setBKind(e.target.value as typeof bKind)}><option value="all">All types</option><option value="daily">Daily</option><option value="manual">Manual</option><option value="yearly">Year-end</option></select>
          {d.account && <select aria-label="Delete from" value={where} onChange={(e) => setWhere(e.target.value as Where)}><option value="both">This computer and Google Drive</option><option value="local">This computer only</option><option value="remote">Google Drive only</option></select>}
          <span className="faint">{plural(chosen.length, 'backup')}</span>
          <button className="btn del" disabled={where !== 'local' && !connected} onClick={() => (chosen.length ? setDlg({ kind: 'backups', list: chosen, newest: newestBackup(placed) }) : toast('No backups match. Choose another year or type.', { error: true }))}>Delete backups…</button>
        </Item>
        <Item title="Delete entries" desc="Removes one month or one year of transactions. Accounts and categories stay, and you choose what happens to balances.">
          <select aria-label="Month or year" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}><option value="month">One month</option><option value="year">One year</option></select>
          {scope === 'month' && <select aria-label="Month" value={month} onChange={(e) => setMonth(+e.target.value)}>{MONTHS_LONG.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>}
          <select aria-label="Year" value={year} onChange={(e) => setYear(+e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
          <label className="ck"><input type="checkbox" checked={clearBudgets} onChange={(e) => setClearBudgets(e.target.checked)} /> Also clear budgeted amounts</label>
          <span className="faint">{ready ? plural(sel.count, 'entry', 'entries') : ''}</span>
          <button className="btn del" disabled={blocked} onClick={() => open('entries')}>Delete entries…</button>
        </Item>
        <Item title="Delete all categories" desc="Entries stay but become uncategorised. All budgeted amounts are removed.">
          <select aria-label="Category groups" value={groups} onChange={(e) => setGroups(e.target.value as typeof groups)}><option value="keep">Keep the groups</option><option value="delete">Delete the groups too</option><option value="starter">Replace with the starter list</option></select>
          <span className="faint">{plural(store.categories.length, 'category', 'categories')}</span>
          <button className="btn del" disabled={blocked} onClick={() => open('categories')}>Delete all categories…</button>
        </Item>
        <Item title="Start from scratch" desc="Removes every entry and budgeted amount. Accounts, categories, plan, settings and backups stay.">
          <button className="btn del" disabled={blocked} onClick={() => open('scratch')}>Start from scratch…</button>
        </Item>
        <Item title="Delete this budget" desc="Removes the whole budget: accounts, entries, categories and backups. Your other budgets are not touched.">
          <button className="btn del" disabled={blocked} onClick={() => open('budget')}>Delete this budget…</button>
        </Item>
      </div>

      {dlg?.kind === 'backups' && (
        <Confirm title={`Delete ${plural(dlg.list.length, 'backup')}?`} word="DELETE" action="Delete" onClose={() => setDlg(null)}
          check={dlg.list.some((b) => b.path === dlg.newest?.path) ? `Keep the newest one, ${dlg.newest!.name.replace('.zip', '')} (recommended)` : undefined}
          onOk={async (keep) => {
            const list = dlg.list.filter((b) => !(keep && b.path === dlg.newest?.path));
            if (!list.length) throw new Error('The newest backup is the only one selected. Untick the box to delete it.');
            await platform.fs.removeFrom(list.map((b) => b.path), where);
            await done(`${plural(list.length, 'backup')} deleted`);
          }}>
          <ul>
            <li>{bYear === 'all' ? 'All years' : bYear}, {bKind === 'all' ? 'all types' : bKind === 'yearly' ? 'year-end' : bKind}{d.account ? `, from ${where === 'both' ? 'this computer and Google Drive' : where === 'local' ? 'this computer only' : 'Google Drive only'}` : ''}</li>
            {d.account && where !== 'local' && <li>Google Drive copies go to its trash, where you can restore them for about 30 days.</li>}
            {where !== 'remote' && <li>Copies on this computer cannot be brought back.</li>}
          </ul>
        </Confirm>
      )}
      {dlg?.kind === 'entries' && (
        <Confirm title={`Delete ${plural(sel.count, 'entry', 'entries')} from ${periodName}?`} word="DELETE" action="Delete" check="Make a backup first (recommended)" onClose={() => setDlg(null)}
          onOk={async (backup) => {
            if (backup) await manualBackup(store);
            const n = store.act(() => store.deleteEntries(period, { balances, clearBudgets }));
            await done(`${plural(n, 'entry', 'entries')} deleted from ${periodName}`, true);
          }}>
          <ul>
            <li>Both sides of a transfer are deleted.</li>
            <li>{clearBudgets ? `Budgeted amounts for ${periodName} are cleared.` : 'Budgeted amounts stay as they are.'}</li>
            <li>You can undo this until you close Finwise.</li>
          </ul>
          <p className="q">What should happen to account balances?</p>
          <Choice<Balances> name="bal" value={balances} onChange={setBalances} options={[
            ['keep', 'Keep today\'s balances', 'Opening balances are adjusted to match'],
            ['change', 'Let balances change', 'Recalculated without the deleted entries'],
            ...(scope === 'year' ? [['zero', 'Start from zero', 'Opening balances become 0, so only the entries left count'] as [Balances, string, string]] : []),
          ]} />
          <table className="pv">
            <thead><tr><th>Account</th><th>Today</th><th>After</th></tr></thead>
            <tbody>{accounts.map((a) => <tr key={a.id}><td>{a.name}</td><td>{f.money(bal[a.id] ?? 0)}</td><td>{f.money(after(a.id))}</td></tr>)}</tbody>
          </table>
        </Confirm>
      )}
      {dlg?.kind === 'categories' && (
        <Confirm title={`Delete ${plural(store.categories.length, 'category', 'categories')}?`} word="DELETE" action="Delete" check="Make a backup first (recommended)" onClose={() => setDlg(null)}
          onOk={async (backup) => {
            if (backup) await manualBackup(store);
            const n = store.act(() => store.deleteAllCategories(groups));
            await done(`${plural(n, 'category', 'categories')} deleted`, true);
          }}>
          <ul>
            <li>{plural(allCount, 'entry', 'entries')} will have no category. Income too, so To Budget changes until you choose categories again.</li>
            <li>Budgeted amounts in every month are removed.</li>
            <li>{groups === 'keep' ? 'The groups stay, empty.' : groups === 'delete' ? 'The groups are deleted too.' : 'The starter categories are added.'}</li>
            <li>You can undo this until you close Finwise.</li>
          </ul>
        </Confirm>
      )}
      {dlg?.kind === 'scratch' && (
        <Confirm title="Start from scratch?" word="START AGAIN" action="Start again" onClose={() => setDlg(null)}
          onOk={async () => {
            if (!date || date > now) throw new Error('Choose a start date that is not in the future.');
            const open: Record<string, number> = {};
            if (start === 'keep') for (const a of store.accounts) open[a.id] = bal[a.id] ?? 0;
            if (start === 'own')
              for (const a of accounts) {
                const v = own[a.id]?.trim() ? f.parse(own[a.id]) : null;
                if (v === null) throw new Error(`Enter a number for ${a.name} (0 is fine).`);
                open[a.id] = v;
              }
            await manualBackup(store);
            store.act(() => store.startFromScratch(date, open));
            await done('Started from scratch. A backup was made first.', true);
          }}>
          <ul>
            <li>{plural(allCount, 'entry', 'entries')} and all budgeted amounts are deleted.</li>
            <li>Accounts, categories, plan, settings and backups stay.</li>
            <li>A backup is always made first. You can undo this until you close Finwise.</li>
          </ul>
          <p className="q">What should each account start with?</p>
          <Choice<Start> name="start" value={start} onChange={setStart} options={[
            ['keep', 'Today\'s balances', 'Drop the history, carry on with your real money'],
            ['zero', 'Zero', 'A completely empty start'],
            ['own', 'Enter my own', 'Type each account\'s balance. Use a minus for money you owe'],
          ]} />
          <table className="pv">
            <thead><tr><th>Account</th><th>Today</th><th>Starts with</th></tr></thead>
            <tbody>{accounts.map((a) => (
              <tr key={a.id}><td>{a.name}</td><td>{f.money(bal[a.id] ?? 0)}</td><td>{start === 'own'
                ? <input aria-label={`Starting balance for ${a.name}`} inputMode="decimal" placeholder="0" value={own[a.id] ?? ''} onChange={(e) => setOwn({ ...own, [a.id]: e.target.value })} />
                : f.money(start === 'zero' ? 0 : bal[a.id] ?? 0)}</td></tr>
            ))}</tbody>
          </table>
          <div className="f"><label htmlFor="dz-date">Start date</label><input id="dz-date" type="date" max={now} value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </Confirm>
      )}
      {dlg?.kind === 'budget' && (
        <Confirm title={`Delete “${store.settings.name}”?`} word={store.settings.name.trim()} action="Delete budget" check="Download a copy first (recommended)" onClose={() => setDlg(null)}
          onOk={async (copy) => {
            if (copy) await platform.saveFile(`${store.settings.name.replace(/[^\w-]+/g, '-')}-full-${now}.finwise.zip`, await exportFull(store));
            await store.discard();
            await platform.fs.removeFrom([`budgets/${store.info.id}`, `backups/${store.info.id}`], 'both');
            closeBudget();
          }}>
          <ul>
            <li>{plural(store.accounts.length, 'account')}, {plural(allCount, 'entry', 'entries')}, {plural(store.categories.length, 'category', 'categories')} and {plural(backups.length, 'backup')} are deleted.</li>
            <li>{d.account ? 'From this computer and Google Drive. Drive copies stay in its trash for about 30 days.' : 'From this computer. This cannot be undone.'}</li>
            <li>Your other budgets are not touched.</li>
          </ul>
        </Confirm>
      )}
    </>
  );
}

function Item({ title, desc, children }: { title: string; desc: string; children: ReactNode }) {
  return <div className="dzi"><b>{title}</b><span className="muted">{desc}</span><div className="dzc">{children}</div></div>;
}

function Choice<T extends string>({ name, value, onChange, options }: { name: string; value: T; onChange(v: T): void; options: [T, string, string][] }) {
  return <>{options.map(([v, t, s]) => (
    <label key={v} className="opt"><input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} /><span>{t}<small>{s}</small></span></label>
  ))}</>;
}

/** Confirmation that needs a typed word. `check` is an optional safety tick, on by default. */
function Confirm({ title, word, action, check, children, onOk, onClose }: { title: string; word: string; action: string; check?: string; children: ReactNode; onOk(checked: boolean): Promise<void>; onClose(): void }) {
  const [typed, setTyped] = useState('');
  const [on, setOn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const close = () => { if (!busy) onClose(); };
  const ok = async () => {
    if (busy) return;
    if (typed.trim() !== word) return setErr(`Type ${word} exactly as shown.`);
    setBusy(true);
    setErr('');
    try {
      await onOk(!!check && on);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal title={title} onClose={close} footer={<><button className="btn" disabled={busy} onClick={close}>Cancel</button><button className="btn dgo" disabled={busy} onClick={ok}>{busy ? 'Working…' : action}</button></>}>
      <div className="dzd" onInput={() => setErr('')}>
        {children}
        {check && <label className="opt"><input type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); setErr(''); }} /><span>{check}</span></label>}
        <div className="f"><label htmlFor="dz-word">Type <b>{word}</b> to confirm</label><input id="dz-word" autoComplete="off" value={typed} onChange={(e) => { setTyped(e.target.value); setErr(''); }} onKeyDown={(e) => e.key === 'Enter' && void ok()} /></div>
        <div className="err" aria-live="polite">{err}</div>
      </div>
    </Modal>
  );
}
