import { useEffect, useState } from 'react';
import { useApp, useFmt, useStore, useAct } from './ctx';
import { currentBalances, totals } from '../core/budget';
import { Account, ACCOUNT_TYPES, OFF_BUDGET_TYPES, todayISO } from '../core/types';
import { ContextMenu, Icon, Modal } from './components';
import { usePrefs, setPrefs } from './prefs';
import { platform } from '../platform/platform';
import logo from '../../assets/logo.svg';

export const REPO_URL = 'https://github.com/shrinivasjoshi-github/finwise';

export function Sidebar() {
  const store = useStore();
  const { page, go, closeBudget } = useApp();
  const f = useFmt();
  const prefs = usePrefs();
  const [modal, setModal] = useState<Account | 'new' | null>(null);
  const [help, setHelp] = useState<{ x: number; y: number } | null>(null);
  const [saved, setSaved] = useState(true);
  const bal = currentBalances(store);
  const t = totals(store, bal);
  const open = store.accounts.filter((a) => !a.closed);
  const on = open.filter((a) => !a.offBudget);
  const off = open.filter((a) => a.offBudget);
  const closed = store.accounts.filter((a) => a.closed);
  const [showClosed, setShowClosed] = useState(false);

  useEffect(() => {
    setSaved(!store.hasUnsaved);
    const prev = store.onSaved;
    store.onSaved = () => setSaved(true);
    const id = setInterval(() => setSaved(!store.hasUnsaved), 500);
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
      <div className="brand"><img src={logo} width={26} height={26} alt="" /><span>Fin<b>wise</b></span></div>
      <div className="bname" onClick={closeBudget} title="Switch budget">{store.settings.name} ▾</div>
      <nav className="nav">
        <a className={page.name === 'budget' ? 'on' : ''} onClick={() => go({ name: 'budget' })}>{Icon.budget}Budget</a>
        <a className={page.name === 'reports' ? 'on' : ''} onClick={() => go({ name: 'reports' })}>{Icon.reports}Reports</a>
        <a className={page.name === 'all' ? 'on' : ''} onClick={() => go({ name: 'all' })}>{Icon.all}All transactions</a>
        <a className={page.name === 'settings' ? 'on' : ''} onClick={() => go({ name: 'settings' })}>{Icon.settings}Settings</a>
      </nav>
      <div className="sdiv" />
      <div className="agrp ul"><span>Current balance</span><span>{f.money(t.currentBalance)}</span></div>
      <div className="agrp" style={{ fontWeight: 500, fontSize: 12 }}><span>On budget</span><span>{f.money(t.onBudget)}</span></div>
      {on.map(acctRow)}
      <div className="agrp" style={{ fontWeight: 500, fontSize: 12, marginTop: 6 }}><span>Off budget</span><span>{f.money(t.offBudget)}</span></div>
      {off.map(acctRow)}
      {closed.length > 0 && (
        <>
          <div className="agrp" style={{ fontWeight: 400, fontSize: 12, cursor: 'pointer', marginTop: 6 }} onClick={() => setShowClosed(!showClosed)}>
            <span>Closed accounts ({closed.length}) {showClosed ? '▾' : '▸'}</span>
          </div>
          {showClosed && closed.map(acctRow)}
        </>
      )}
      <div className="sdiv" />
      <div className="agrp"><span>Net worth</span><span>{f.money(prefs.nwWithOff ? t.netWorthWith : t.netWorthWithout)}</span></div>
      <div className="nwtoggle">
        <button className={prefs.nwWithOff ? 'on' : ''} onClick={() => setPrefs({ nwWithOff: true })}>With off-budget</button>
        <button className={!prefs.nwWithOff ? 'on' : ''} onClick={() => setPrefs({ nwWithOff: false })}>Without</button>
      </div>
      <button className="sbtn" onClick={() => setModal('new')}>+ Add account</button>
      <div className="sfoot">
        <span className={'saved' + (saved ? '' : ' dirty')}>{saved ? 'Saved ✓' : 'Saving…'}</span>
        <button onClick={(e) => setHelp({ x: e.clientX, y: e.clientY - 150 })} title="Help">{Icon.help}Help</button>
      </div>
      {modal && <AccountModal account={modal === 'new' ? null : modal} onClose={() => setModal(null)} />}
      {help && (
        <ContextMenu x={help.x} y={help.y} onClose={() => setHelp(null)} items={[
          { label: 'User guide', onClick: () => platform.openExternal(REPO_URL + '#readme') },
          { label: 'Keyboard shortcuts', onClick: () => alert('⌘/Ctrl + Z  Undo\n⌘/Ctrl + Shift + Z  Redo\nEnter  Save a row\nEsc  Cancel editing') },
          { label: 'Report a bug', onClick: () => platform.openExternal(REPO_URL + '/issues/new?template=bug_report.yml') },
          { label: 'Request a feature', onClick: () => platform.openExternal(REPO_URL + '/issues/new?template=feature_request.yml') },
          { label: 'About Finwise', divider: true, onClick: () => go({ name: 'settings', section: 'about' }) },
        ]} />
      )}
    </aside>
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
  const [include, setInclude] = useState(account?.includeInTotal ?? true);
  const [notes, setNotes] = useState(account?.notes ?? '');
  const [err, setErr] = useState('');
  const isLoan = /loan|credit/i.test(type);

  const save = () => {
    const op = opening.trim() ? f.parse(opening) : 0;
    if (op === null) return setErr('Opening balance is not a number');
    const data = { name, type, offBudget: off, opening: op, openingDate: date, primary, includeInTotal: include, notes };
    try {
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

  return (
    <Modal title={account ? 'Edit account' : 'Add account'} onClose={onClose} footer={
      <>
        {account && (
          <button className="btn bare" style={{ marginRight: 'auto', color: 'var(--neg)' }} onClick={() => {
            act(() => store.updateAccount(account.id, { closed: !account.closed }), account.closed ? 'Account reopened' : 'Account closed');
            onClose();
          }}>{account.closed ? 'Reopen account' : 'Close account'}</button>
        )}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={save}>{account ? 'Save' : 'Add account'}</button>
      </>
    }>
      <div className="two">
        <div className="f"><label>Name</label><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Salary account" /></div>
        <div className="f"><label>Type</label>
          <select value={type} onChange={(e) => { setType(e.target.value); if (!touchedOff) setOff(OFF_BUDGET_TYPES.includes(e.target.value)); }}>
            {ACCOUNT_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
      </div>
      <div className="choice two" style={{ marginBottom: 12 }}>
        <label><input type="radio" checked={!off} onChange={() => { setOff(false); setTouchedOff(true); }} /><b>On budget</b><small>Money you spend from: bank, cash, cards. Counts in Current balance and To Budget.</small></label>
        <label><input type="radio" checked={off} onChange={() => { setOff(true); setTouchedOff(true); }} /><b>Off budget</b><small>Long-term money you track: PPF, EPF, funds, loans. Counts in Net worth only.</small></label>
      </div>
      {account && off !== account.offBudget && <div className="note">Changing this recalculates To Budget and balances for every month this account has activity. You can undo it.</div>}
      <div className="two">
        <div className="f"><label>{isLoan ? 'Opening balance (owed amount as negative)' : 'Opening balance'}</label><input value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" /></div>
        <div className="f"><label>As of date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      <div className="srow" style={{ padding: '6px 0', borderBottom: 'none' }}>
        <div className="lab"><b>Primary account</b><span>Shown first and used as the default for new transactions.</span></div>
        <input type="checkbox" checked={primary} onChange={(e) => setPrimary(e.target.checked)} />
      </div>
      {!off && (
        <div className="srow" style={{ padding: '6px 0', borderBottom: 'none' }}>
          <div className="lab"><b>Include in Current balance</b><span>Turn off for e.g. a cash float you don't want in the total.</span></div>
          <input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} />
        </div>
      )}
      <div className="f"><label>Notes</label><input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      {err && <div className="err">{err}</div>}
    </Modal>
  );
}
