import { useEffect, useState, type ReactNode } from 'react';
import { useApp, useFmt, useStore, useAct } from './ctx';
import { ClearHow, clearBalance, currentBalances, removeAccount, totals } from '../core/budget';
import { Account, ACCOUNT_TYPES, OFF_BUDGET_TYPES, todayISO } from '../core/types';
import { ContextMenu, Icon, Modal } from './components';
import { usePrefs, setPrefs } from './prefs';
import { platform, data, useData } from '../platform/platform';
import { exportFull } from '../core/archive';
import { manualBackup } from '../core/backup';
import logo from '../../assets/logo.svg';

export const REPO_URL = 'https://github.com/shrinivasjoshi-github/finwise';

export function Sidebar() {
  const store = useStore();
  const { page, go, closeBudget } = useApp();
  const f = useFmt();
  const [modal, setModal] = useState<Account | 'new' | null>(null);
  const [help, setHelp] = useState<{ x: number; y: number } | null>(null);
  // Only say "Saving…" if a save takes noticeably long; a flicker on every keystroke is distracting.
  const [saved, setSaved] = useState(true);
  const [dirtySince, setDirtySince] = useState<number | null>(null);
  const bal = currentBalances(store);
  const t = totals(store, bal);
  const open = store.accounts.filter((a) => !a.closed);
  const on = open.filter((a) => !a.offBudget);
  const off = open.filter((a) => a.offBudget);
  const closed = store.accounts.filter((a) => a.closed);
  const [showClosed, setShowClosed] = useState(false);

  useEffect(() => {
    const check = () => {
      if (!store.hasUnsaved) {
        setDirtySince(null);
        setSaved(true);
      } else setDirtySince((d) => {
        const since = d ?? Date.now();
        setSaved(Date.now() - since < 3000);
        return since;
      });
    };
    check();
    const prev = store.onSaved;
    store.onSaved = () => { setDirtySince(null); setSaved(true); };
    const id = setInterval(check, 1000);
    return () => {
      store.onSaved = prev;
      clearInterval(id);
    };
  }, [store, store.version]);

  const acctRow = (a: Account) => (
    <div key={a.id} className={'acct' + (page.name === 'account' && page.id === a.id ? ' on' : '')} onClick={() => go({ name: 'account', id: a.id })} onDoubleClick={() => setModal(a)} title="Double-click to edit">
      <span>{a.primary ? '★ ' : ''}{a.name}</span>
      <span className={bal[a.id] < 0 ? 'neg' : ''}>{f.money(bal[a.id] ?? 0)}</span>
    </div>
  );

  return (
    <aside className="side">
      <div className="brand"><img src={logo} width={36} height={36} alt="" /><span>Fin<b>wise</b></span></div>
      <div className="sdiv" />
      <div className="bname" onClick={closeBudget} title="Switch budget">{store.settings.name} ▾</div>
      <nav className="nav">
        <a className={page.name === 'budget' ? 'on' : ''} onClick={() => go({ name: 'budget' })}>{Icon.budget}Budget</a>
        <a className={page.name === 'reports' ? 'on' : ''} onClick={() => go({ name: 'reports' })}>{Icon.reports}Reports</a>
        <a className={page.name === 'all' ? 'on' : ''} onClick={() => go({ name: 'all' })}>{Icon.all}All transactions</a>
        <a className={page.name === 'settings' ? 'on' : ''} onClick={() => go({ name: 'settings' })}>{Icon.settings}Settings</a>
      </nav>
      <div className="sdiv" />
      <div className="tots">
        <div title="Accounts you spend from: bank, cash, cards"><span>Available balance</span><b>{f.money(t.available)}</b></div>
        <div title="PF, PPF, funds, deposits and loans"><span>Long-term accounts</span><b>{f.money(t.longTerm)}</b></div>
        <div className="sum" title="Available balance + long-term accounts"><span>Total net worth</span><b>{f.money(t.netWorth)}</b></div>
      </div>
      <div className="sdiv" />
      {on.length > 0 && <div className="agrp"><span>Everyday accounts</span></div>}
      {on.map(acctRow)}
      {off.length > 0 && <div className="agrp" style={{ marginTop: 6 }}><span>Long-term accounts</span></div>}
      {off.map(acctRow)}
      {closed.length > 0 && (
        <>
          <div className="agrp" style={{ fontWeight: 400, fontSize: 12, cursor: 'pointer', marginTop: 6 }} onClick={() => setShowClosed(!showClosed)}>
            <span>Closed accounts ({closed.length}) {showClosed ? '▾' : '▸'}</span>
          </div>
          {showClosed && closed.map(acctRow)}
        </>
      )}
      <button className="sbtn" onClick={() => setModal('new')}>+ Add account</button>
      <DataStatus />
      <div className="sfoot">
        <span className={'saved' + (saved ? '' : ' dirty')} title={dirtySince ? 'Saving on this computer' : 'Saved on this computer'}>{saved ? 'Saved' : 'Saving…'}</span>
        <button onClick={(e) => setHelp({ x: e.clientX, y: e.clientY - 150 })} title="Help">{Icon.help}Help</button>
      </div>
      {modal && <AccountModal account={modal === 'new' ? null : modal} onClose={() => setModal(null)} />}
      {help && (
        <ContextMenu x={help.x} y={help.y} onClose={() => setHelp(null)} items={[
          { label: 'User guide', onClick: () => platform.openExternal(REPO_URL + '#readme') },
          { label: 'Keyboard shortcuts', onClick: () => alert('⌘/Ctrl + Z  Undo\n⌘/Ctrl + Shift + Z  Redo\nEnter  Save a row\nEsc  Cancel editing') },
          { label: 'Report a bug', onClick: () => platform.openExternal(REPO_URL + '/issues/new?template=bug_report.yml') },
          { label: 'Request a feature', onClick: () => platform.openExternal(REPO_URL + '/issues/new?template=feature_request.yml') },
          { label: 'Ask a question', onClick: () => platform.openExternal(REPO_URL + '/issues/new?template=question.yml') },
          { label: 'About Finwise', divider: true, onClick: () => go({ name: 'settings', section: 'about' }) },
        ]} />
      )}
    </aside>
  );
}

/** Bring an account to zero: adjust, move or force. Used when closing an account, from Edit account, and to fix older closed accounts. */
export function ClearBalanceModal({ account, mode, onClose }: { account: Account; mode: 'zero' | 'close' | 'fix'; onClose(): void }) {
  const store = useStore();
  const { toast } = useApp();
  const f = useFmt();
  const bal = currentBalances(store)[account.id] ?? 0;
  const others = store.accounts.filter((a) => !a.closed && a.id !== account.id);
  const [how, setHow] = useState<ClearHow['how']>('adjust');
  const [to, setTo] = useState((others.find((a) => a.primary) ?? others[0])?.id ?? '');
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const zero = f.money(0);
  const envelope = store.settings.budgetType === 'envelope';
  const budgetNote = account.offBudget || !envelope ? '' : ` To Budget goes ${bal > 0 ? 'down' : 'up'} by ${f.money(Math.abs(bal))}.`;
  const crosses = others.find((a) => a.id === to)?.offBudget !== account.offBudget;

  const go = async () => {
    if (how !== 'force' && !date) return setErr('Choose a date');
    setBusy(true);
    setErr('');
    try {
      await store.loadAllYears();
      store.act(() => clearBalance(store, account.id, { ...(how === 'force' ? { how } : how === 'move' ? { how, date, to } : { how, date }), close: mode === 'close' }));
      toast(mode === 'close' ? 'Account closed' : `Balance is now ${zero}`, { undo: true });
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  const opt = (k: ClearHow['how'], title: string, text: string, disabled = false) => (
    <label className={disabled ? 'faint' : ''}><input type="radio" name="clear" checked={how === k} disabled={disabled} onChange={() => setHow(k)} /><b>{title}</b><small>{text}</small></label>
  );
  return (
    <Modal title={mode === 'close' ? `Close ${account.name}?` : `Set ${account.name} to ${zero}?`} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn primary" disabled={busy || (how === 'move' && !to)} onClick={() => void go()}>{mode === 'close' ? 'Close account' : `Set to ${zero}`}</button>
    </>}>
      <p style={{ marginTop: 0 }}>This account {mode === 'zero' ? 'has' : 'still has'} <b>{f.money(bal)}</b>. What should happen to it?</p>
      <div className="choice" style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
        {opt('adjust', `Adjust to ${zero}`, `Adds one “Balance adjustment” entry. It is not income or spending.${budgetNote}`)}
        {opt('move', 'Move to another account', others.length ? 'Adds a transfer between the two accounts.' : 'You have no other open account.', !others.length)}
        {opt('force', `Ignore it and force ${zero}`, `Adds no entry. The opening balance is changed instead, so past balances and net worth change too.${budgetNote}`)}
      </div>
      {how !== 'force' && (
        <div className="two">
          {how === 'move' && <div className="f"><label>{bal > 0 ? 'Move to' : 'Pay from'}</label><select value={to} onChange={(e) => setTo(e.target.value)}>{others.map((a) => <option key={a.id} value={a.id}>{a.name}{a.offBudget ? ' (long-term)' : ''}</option>)}</select></div>}
          <div className="f"><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
      )}
      {how === 'move' && crosses && <div className="note">This moves money between everyday and long-term accounts, so Available balance changes by {f.money(Math.abs(bal))}.</div>}
      <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>Your other entries stay. You can undo this until you close Finwise.</p>
      {err && <div className="err" role="alert">{err}</div>}
    </Modal>
  );
}

/** Delete an account. Suggests closing it instead, because deleting also removes its past entries from the budget and Reports. */
function DeleteAccountModal({ account, onCloseInstead, onClose }: { account: Account; onCloseInstead(): void; onClose(): void }) {
  const store = useStore();
  const { toast, page, go } = useApp();
  const f = useFmt();
  const bal = currentBalances(store)[account.id] ?? 0;
  const others = store.accounts.filter((a) => !a.closed && a.id !== account.id);
  const [how, setHow] = useState<'move' | 'remove'>(others.length ? 'move' : 'remove');
  const [to, setTo] = useState((others.find((a) => a.primary) ?? others[0])?.id ?? '');
  const [date, setDate] = useState(todayISO());
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const moving = bal !== 0 && how === 'move';

  useEffect(() => {
    let live = true;
    store.loadAllYears().then(() => live && setCount(store.entryCount(account.id)), (e) => live && setErr((e as Error).message));
    return () => { live = false; };
  }, [store, account.id]);

  const remove = async () => {
    if (moving && !date) return setErr('Choose a date');
    setBusy(true);
    setErr('');
    try {
      await store.loadAllYears();
      store.assertCanDelete(account.id);
      await manualBackup(store);
      store.act(() => removeAccount(store, account.id, moving ? { to, date } : undefined));
      if (page.name === 'account' && page.id === account.id) go({ name: 'budget' });
      toast('Account deleted. A backup was made first.', { undo: true });
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal title={`Delete ${account.name}?`} onClose={onClose} footer={<>
      <button className="btn del" style={{ marginRight: 'auto' }} disabled={busy || count === null} onClick={() => void remove()}>Delete account</button>
      <button className="btn" onClick={onClose}>Cancel</button>
      {!account.closed && <button className="btn primary" disabled={busy} onClick={onCloseInstead}>Close account instead</button>}
    </>}>
      <div className="note" style={{ marginTop: 0 }}>{account.closed
        ? <><b>You can also leave it closed.</b> It is out of your way there, and its past entries stay in your budget and Reports.</>
        : <><b>Closing is usually better.</b> It hides the account but keeps its past entries in your budget and Reports.</>}</div>
      <p>Deleting removes the account{count === null ? ' and its entries' : count ? <> and its <b>{count} {count === 1 ? 'entry' : 'entries'}</b></> : ', which has no entries'}.{count !== 0 && ' Its past income, spending and balances will disappear from your budget and Reports. Other accounts keep theirs.'}</p>
      {bal !== 0 && (
        <>
          <p>This account still has <b>{f.money(bal)}</b>. What should happen to it?</p>
          <div className="choice" style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
            <label className={others.length ? '' : 'faint'}><input type="radio" name="del" checked={how === 'move'} disabled={!others.length} onChange={() => setHow('move')} /><b>Move to another account</b><small>{others.length ? 'The other account’s balance changes by this amount.' : 'You have no other open account.'}</small></label>
            <label><input type="radio" name="del" checked={how === 'remove'} onChange={() => setHow('remove')} /><b>Remove it too</b><small>The balance goes with the account.{account.closed ? '' : ` ${account.offBudget ? 'Total net worth' : 'Available balance'} goes ${bal > 0 ? 'down' : 'up'} by ${f.money(Math.abs(bal))}.`}</small></label>
          </div>
          {moving && (
            <div className="two">
              <div className="f"><label>{bal > 0 ? 'Move to' : 'Pay from'}</label><select value={to} onChange={(e) => setTo(e.target.value)}>{others.map((a) => <option key={a.id} value={a.id}>{a.name}{a.offBudget ? ' (long-term)' : ''}</option>)}</select></div>
              <div className="f"><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            </div>
          )}
        </>
      )}
      <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>A backup is made first. You can also undo this until you close Finwise.</p>
      {err && <div className="err" role="alert">{err}</div>}
    </Modal>
  );
}

export function AccountModal({ account, onClose }: { account: Account | null; onClose(): void }) {
  const store = useStore();
  const { go, toast } = useApp();
  const f = useFmt();
  const act = useAct();
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<string>(account?.type ?? 'Savings');
  const [off, setOff] = useState(account?.offBudget ?? false);
  const [touchedOff, setTouchedOff] = useState(!!account);
  const [opening, setOpening] = useState(account ? f.input(account.opening) : '');
  const [date, setDate] = useState(account?.openingDate ?? todayISO());
  const [primary, setPrimary] = useState(account?.primary ?? false);
  const [notes, setNotes] = useState(account?.notes ?? '');
  const [err, setErr] = useState('');
  const [clearing, setClearing] = useState<'zero' | 'close' | 'fix' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const bal = account ? currentBalances(store)[account.id] ?? 0 : 0;
  const isLoan = /loan|credit/i.test(type);

  const save = async () => {
    const op = opening.trim() ? f.parse(opening) : 0;
    if (op === null) return setErr('Opening balance is not a number');
    const data = { name, type, offBudget: off, opening: op, openingDate: date, primary, notes };
    try {
      // A change to an opening balance runs through every later year.
      if (op || account?.opening) await store.loadAllYears();
      if (account) store.act(() => store.updateAccount(account.id, data));
      else {
        const a = store.act(() => store.addAccount(data));
        go({ name: 'account', id: a.id });
      }
      toast(account ? 'Account saved' : 'Account added', { undo: true });
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const toggleClosed = () => {
    if (!account) return;
    if (!account.closed && bal) return setClearing('close');
    store.loadAllYears().then(() => {
      act(() => store.updateAccount(account.id, { closed: !account.closed }), account.closed ? 'Account reopened' : 'Account closed');
      onClose();
    }, (e) => setErr((e as Error).message));
  };

  if (account && clearing) return <ClearBalanceModal account={account} mode={clearing} onClose={onClose} />;
  if (account && deleting) return <DeleteAccountModal account={account} onClose={onClose} onCloseInstead={() => { setDeleting(false); toggleClosed(); }} />;
  return (
    <Modal title={account ? 'Edit account' : 'Add account'} onClose={onClose} footer={
      <>
        {account && (
          <div style={{ marginRight: 'auto', display: 'flex' }}>
            <button className="btn bare" onClick={toggleClosed}>{account.closed ? 'Reopen account' : 'Close account'}</button>
            <button className="btn bare" style={{ color: 'var(--neg)' }} onClick={() => setDeleting(true)}>Delete account…</button>
          </div>
        )}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={save}>{account ? 'Save' : 'Add account'}</button>
      </>
    }>
      <div className="two">
        <div className="f"><label>Name</label><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Salary account" /></div>
        <div className="f"><label>Type</label>
          <select value={type} onChange={(e) => { setType(e.target.value); if (!touchedOff) setOff(OFF_BUDGET_TYPES.includes(e.target.value)); }}>
            {!(ACCOUNT_TYPES as readonly string[]).includes(type) && <option>{type}</option>}
            {ACCOUNT_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
      </div>
      <div className="choice two" style={{ marginBottom: 12 }}>
        <label><input type="radio" checked={!off} onChange={() => { setOff(false); setTouchedOff(true); }} /><b>Everyday account</b><small>Money you spend from: bank, cash, cards. Counts in Available balance and in your budget.</small></label>
        <label><input type="radio" checked={off} onChange={() => { setOff(true); setTouchedOff(true); }} /><b>Long-term account</b><small>Money you track: PF, PPF, FD, funds, loans. Counts in Total net worth only.</small></label>
      </div>
      {account && off !== account.offBudget && <div className="note">Changing this recalculates your budget and balances for every month this account has activity. You can undo it.</div>}
      <div className="two">
        <div className="f"><label>{isLoan ? 'Opening balance (owed amount as negative)' : 'Opening balance'}</label><input value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" /></div>
        <div className="f"><label>As of date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      {account && bal !== 0 && (
        <div className="srow" style={{ padding: '6px 0', borderBottom: 'none' }}>
          <div className="lab"><b>Balance now: {f.money(bal)}</b><span>Adjust it, move it, or force it to zero.</span></div>
          <button className="btn" onClick={() => setClearing(account.closed ? 'fix' : 'zero')}>Set balance to {f.money(0)}…</button>
        </div>
      )}
      <div className="srow" style={{ padding: '6px 0', borderBottom: 'none' }}>
        <div className="lab"><b>Primary account</b><span>Shown first and used as the default for new transactions.</span></div>
        <input type="checkbox" checked={primary} onChange={(e) => setPrimary(e.target.checked)} />
      </div>
      <div className="f"><label>Notes</label><input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      {err && <div className="err">{err}</div>}
    </Modal>
  );
}

const WEEK = 7 * 24 * 60 * 60 * 1000;

/** Sidebar lines: Google Drive sync state, backup reminder, and "new version ready". */
function DataStatus() {
  const d = useData();
  const store = useStore();
  const { toast, go } = useApp();
  const prefs = usePrefs();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, { error: true });
    } finally {
      setBusy(false);
    }
  };
  const download = () => run(async () => {
    const safe = store.settings.name.replace(/[^\w-]+/g, '-');
    await platform.saveFile(`${safe}-full-${todayISO()}.finwise.zip`, await exportFull(store));
    setPrefs({ lastDownload: Date.now() });
    toast('Backup downloaded — keep it somewhere safe');
  });

  let drive: ReactNode = null;
  if (d.account) {
    const label: Record<string, ReactNode> = {
      // Same wording while waiting, uploading and done, so the line doesn't flicker while you edit.
      synced: <span title="Everything is in Google Drive">Google Drive ✓</span>,
      syncing: <span title="Uploading to Google Drive">Google Drive ✓</span>,
      pending: <span title={`${d.pending} change${d.pending === 1 ? '' : 's'} will upload to Google Drive shortly`}>Google Drive ✓ <span style={{ opacity: 0.6 }}>· uploads shortly</span></span>,
      offline: <span className="warn">Offline · {d.pending} change{d.pending === 1 ? '' : 's'} will sync later</span>,
      conflict: <span className="warn">Google Drive · changed elsewhere — <button onClick={() => window.dispatchEvent(new Event('finwise-conflict'))}>choose</button></span>,
      locked: <span className="warn">Google Drive · locked</span>,
      error: <span className="warn" title={d.lastError}>Google Drive · problem — <button onClick={() => run(data.syncNow)}>retry</button></span>,
      signin: <span className="warn">Google Drive · signed out</span>,
      off: <span className="warn">Google Drive · not connected</span>,
    };
    drive = (
      <>
        <span>{label[d.status]}</span>
        {(d.status === 'off' || d.status === 'signin') && <button disabled={busy} onClick={() => run(data.connectDrive)}>{busy ? 'Connecting…' : 'Connect to Google Drive'}</button>}
      </>
    );
  }
  const safeElsewhere = !!d.account || d.folder === 'active';
  const remind = !safeElsewhere && store.tx.size > 0 && Date.now() - (prefs.lastDownload ?? 0) > WEEK;
  return (
    <>
      {d.updateReady && (
        <div className="upd"><span>A new version is ready</span><button onClick={() => void store.flush().then(() => data.flush()).finally(data.applyUpdate)}>Reload</button></div>
      )}
      <div className="dstat">
        {drive}
        {d.folder === 'needs-permission' && <button onClick={() => run(data.reconnectFolder)}>Allow saving to folder “{d.folderName}”</button>}
        {remind && (
          <>
            <span className="warn">Only saved in this browser</span>
            <span><button disabled={busy} onClick={download}>Download a backup</button> · <button onClick={() => go({ name: 'settings', section: 'data' })}>More options</button></span>
          </>
        )}
      </div>
    </>
  );
}
