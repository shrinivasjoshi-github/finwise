import { useEffect, useMemo, useState } from 'react';
import { useApp, useAct, useFmt, useStore } from '../ctx';
import { clearedBalance, currentBalances } from '../../core/budget';
import { ADJUSTMENT, Transaction, todayISO, BUCKET_LABEL, GroupKind, MONTHS_LONG } from '../../core/types';
import { ContextMenu, MenuItem, Modal } from '../components';
import { AccountModal, ClearBalanceModal } from '../Sidebar';
import { platform } from '../../platform/platform';
import { parseCsv, guessMapping, buildCsvRows, commitCsvRows, CsvMapping, CsvRow } from '../../core/importers';
import { dec } from '../../core/files';
import type { BudgetStore } from '../../core/store';

export function CategorySelect({ value, onChange, disabled, allowNone = true, className }: { value: string | null; onChange(v: string | null): void; disabled?: boolean; allowNone?: boolean; className?: string }) {
  const store = useStore();
  const kinds: GroupKind[] = ['INCOME', 'NEEDS', 'WANTS', 'INVESTMENT'];
  return (
    <select className={className} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)}>
      {value === ADJUSTMENT && <option value={ADJUSTMENT}>Balance adjustment</option>}
      {allowNone && <option value="">{disabled ? '—' : 'Uncategorised'}</option>}
      {kinds.flatMap((k) => store.groups.filter((g) => g.kind === k).map((g) => (
        <optgroup key={g.id} label={`${BUCKET_LABEL[k]} · ${g.name}`}>
          {store.categories.filter((c) => c.groupId === g.id && (!c.hidden || c.id === value)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      )))}
    </select>
  );
}

interface Draft {
  date: string;
  accountId: string;
  payee: string;
  categoryId: string | null;
  notes: string;
  out: string;
  inn: string;
}

function draftOf(t: Transaction, f: ReturnType<typeof useFmt>): Draft {
  return {
    date: t.date, accountId: t.accountId, payee: t.payee, categoryId: t.categoryId, notes: t.notes,
    out: t.amount < 0 ? f.input(-t.amount) : '', inn: t.amount > 0 ? f.input(t.amount) : '',
  };
}

export function AccountPage({ accountId, filter }: { accountId: string | null; filter?: { categoryId: string; month: string } }) {
  const store = useStore();
  const f = useFmt();
  const act = useAct();
  const { toast, go } = useApp();
  const account = accountId ? store.accounts.find((a) => a.id === accountId) : null;
  const years = [...new Set([...store.yearsOnDisk, ...store.tx.keys()])].sort().reverse();
  const [year, setYear] = useState<number>(filter ? +filter.month.slice(0, 4) : store.currentYear);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const defaultAcct = accountId ?? store.accounts.find((a) => a.primary && !a.closed)?.id ?? store.accounts.find((a) => !a.closed)?.id ?? '';
  const [adding, setAdding] = useState<Draft | null>(() => (filter && !store.isLocked(+filter.month.slice(0, 4)) ? blank() : null));
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [modal, setModal] = useState<null | 'edit' | 'clear' | 'transfer' | 'split' | 'csv' | { split: Transaction }>(null);

  useEffect(() => {
    void store.loadYear(year);
  }, [year, store]);

  function blank(): Draft {
    // From the Budget page: the category is already chosen and the date falls in that month.
    let date = todayISO();
    if (filter && date.slice(0, 7) !== filter.month) {
      const [y, m] = filter.month.split('-').map(Number);
      date = date.slice(0, 7) > filter.month ? `${filter.month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}` : `${filter.month}-01`;
    }
    return { date, accountId: defaultAcct, payee: '', categoryId: filter?.categoryId ?? null, notes: '', out: '', inn: '' };
  }

  const rows = useMemo(() => {
    const inFilter = (t: Transaction) => !filter || (t.date.startsWith(filter.month) && (t.categoryId === filter.categoryId || (t.isParent && store.children(t.id).some((c) => c.categoryId === filter.categoryId))));
    const list = (store.tx.get(year) ?? []).filter((t) => !t.parentId && (!accountId || t.accountId === accountId) && inFilter(t));
    const q = search.trim().toLowerCase();
    const filtered = q
      ? list.filter((t) => {
          const cat = t.categoryId ? store.categories.find((c) => c.id === t.categoryId)?.name ?? '' : '';
          return `${t.payee} ${t.notes} ${cat} ${f.money(Math.abs(t.amount), { symbol: false })}`.toLowerCase().includes(q);
        })
      : list;
    // running balance (single account, unfiltered)
    const bal = new Map<string, number>();
    if (accountId && !q) {
      let run = store.openingFor(year).accounts[accountId] ?? 0;
      const a = store.account(accountId);
      for (const t of list) {
        run += t.amount;
        bal.set(t.id, run);
      }
      if (+a.openingDate.slice(0, 4) === year) for (const [k, v] of bal) bal.set(k, v + a.opening);
    }
    return { list: [...filtered].reverse(), bal };
  }, [store.version, year, accountId, search, filter?.categoryId, filter?.month]); // eslint-disable-line

  if (accountId && !account) return <div className="empty">This account no longer exists.</div>;

  const toAmount = (d: Draft): number | null => {
    const o = d.out.trim() ? f.parse(d.out) : 0;
    const i = d.inn.trim() ? f.parse(d.inn) : 0;
    if (o === null || i === null) return null;
    return i - Math.abs(o);
  };

  const saveNew = (keepOpen: boolean) => {
    if (!adding) return;
    const amt = toAmount(adding);
    if (amt === null) return toast('Amount is not a number', { error: true });
    if (!adding.accountId) return toast('Add an account first', { error: true });
    const r = act(() => store.addTransaction({ accountId: adding.accountId, date: adding.date, amount: amt, payee: adding.payee.trim(), categoryId: adding.categoryId, notes: adding.notes }), 'Transaction added');
    if (r) setAdding(keepOpen ? { ...blank(), date: adding.date, accountId: adding.accountId } : null);
  };
  const saveEdit = (t: Transaction) => {
    if (!draft) return;
    const amt = toAmount(draft);
    if (amt === null) return toast('Amount is not a number', { error: true });
    const patch: Partial<Transaction> = { date: draft.date, notes: draft.notes };
    if (!t.isParent) patch.amount = amt;
    if (!t.transferId) {
      patch.payee = draft.payee.trim();
      if (!t.isParent) patch.categoryId = draft.categoryId;
      patch.accountId = draft.accountId;
    } else if (t.categoryId !== draft.categoryId) patch.categoryId = draft.categoryId;
    act(() => store.updateTransaction(t.id, patch), 'Saved');
    setEditing(null);
  };

  const rowMenu = (e: React.MouseEvent, t: Transaction) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, items: [
      { label: 'Edit', onClick: () => { setEditing(t.id); setDraft(draftOf(t, f)); } },
      ...(t.isParent ? [{ label: 'Edit split lines', onClick: () => setModal({ split: t }) }] : []),
      { label: t.cleared ? 'Mark uncleared' : 'Mark cleared', onClick: () => act(() => store.updateTransaction(t.id, { cleared: !t.cleared })) },
      { label: 'Duplicate', onClick: () => act(() => {
        if (t.isParent) store.addSplit({ accountId: t.accountId, date: todayISO(), payee: t.payee, notes: t.notes, parts: store.children(t.id).map((c) => ({ categoryId: c.categoryId, amount: c.amount, notes: c.notes })) });
        else if (t.transferId) {
          const o = store.findTx(t.transferId)!.tx;
          store.addTransfer({ from: t.amount < 0 ? t.accountId : o.accountId, to: t.amount < 0 ? o.accountId : t.accountId, date: todayISO(), amount: Math.abs(t.amount), notes: t.notes, categoryId: t.categoryId ?? o.categoryId });
        } else store.addTransaction({ accountId: t.accountId, date: todayISO(), amount: t.amount, payee: t.payee, categoryId: t.categoryId, notes: t.notes });
      }, 'Duplicated with today\'s date') },
      { label: 'Delete', danger: true, divider: true, onClick: () => act(() => store.deleteTransaction(t.id), t.transferId ? 'Transfer deleted (both sides)' : 'Transaction deleted') },
    ] });
  };

  const catName = (t: Transaction) => {
    if (t.isParent) return <span className="split">Split ({store.children(t.id).length})</span>;
    if (!t.categoryId) return <span className="faint">{store.account(t.accountId).offBudget && !t.transferId ? '—' : t.transferId ? '' : 'Uncategorised'}</span>;
    if (t.categoryId === ADJUSTMENT) return <span className="muted">Balance adjustment</span>;
    return store.categories.find((c) => c.id === t.categoryId)?.name ?? '?';
  };
  const payees = [...store.payees.keys()].sort();
  const bal = currentBalances(store);
  const isOff = !!account?.offBudget;

  const editorRow = (d: Draft, set: (d: Draft) => void, onSave: () => void, onCancel: () => void, t?: Transaction) => {
    const off = store.accounts.find((a) => a.id === d.accountId)?.offBudget;
    const isTransfer = !!t?.transferId;
    const otherOff = isTransfer ? store.account(store.findTx(t!.transferId!)!.tx.accountId).offBudget : false;
    const catDisabled = !!t?.isParent || (isTransfer ? !!off === otherOff || !!off : !!off);
    const key = (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') onSave();
      if (e.key === 'Escape') onCancel();
    };
    return (
      <tr className="newrow" onKeyDown={key}>
        <td><input type="date" value={d.date} onChange={(e) => set({ ...d, date: e.target.value })} autoFocus /></td>
        {!accountId && <td><select value={d.accountId} disabled={isTransfer} onChange={(e) => set({ ...d, accountId: e.target.value })}>{store.accounts.filter((a) => !a.closed || a.id === d.accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></td>}
        <td>
          <input list="payees" value={d.payee} disabled={isTransfer} placeholder="Payee" onChange={(e) => {
            const p = e.target.value;
            const remembered = store.payees.get(p);
            set({ ...d, payee: p, categoryId: remembered && !d.categoryId ? remembered : d.categoryId });
          }} />
        </td>
        <td><CategorySelect value={d.categoryId} disabled={catDisabled} onChange={(v) => set({ ...d, categoryId: v })} /></td>
        <td><input value={d.notes} placeholder="Notes" onChange={(e) => set({ ...d, notes: e.target.value })} /></td>
        <td><input className="num" value={d.out} disabled={t?.isParent} placeholder="0" onChange={(e) => set({ ...d, out: e.target.value, inn: e.target.value ? '' : d.inn })} /></td>
        <td><input className="num" value={d.inn} disabled={t?.isParent} placeholder="0" onChange={(e) => set({ ...d, inn: e.target.value, out: e.target.value ? '' : d.out })} /></td>
        {accountId && <td />}
        <td style={{ whiteSpace: 'nowrap' }}>
          <button className="btn primary" onClick={onSave}>Save</button> <button className="btn bare" onClick={onCancel}>✕</button>
        </td>
      </tr>
    );
  };

  return (
    <>
      <div className="ph">
        {filter && <button className="btn bare" onClick={() => go({ name: 'budget' })}>‹ Budget</button>}
        <h1>{account ? account.name : filter ? `${store.categories.find((c) => c.id === filter.categoryId)?.name ?? 'Category'} · ${MONTHS_LONG[+filter.month.slice(5) - 1]} ${filter.month.slice(0, 4)}` : 'All transactions'}</h1>
        {filter && <button className="btn bare" onClick={() => go({ name: 'all' })}>Show all transactions</button>}
        {account && <span className={'pill ' + (account.offBudget ? 'warn' : 'pos')}>{account.offBudget ? 'Long-term' : 'Everyday'}</span>}
        {account && <span className="muted">{account.type}{account.closed ? ' · closed' : ''}</span>}
        {account && <button className="btn bare" onClick={() => setModal('edit')}>Edit account</button>}
        <div className="sp" />
        <input className="searchbox" placeholder="Search payee, notes, category, amount" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="btn" value={year} onChange={(e) => setYear(+e.target.value)} title="Year">
          {(years.length ? years : [store.currentYear]).map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      <div className="abar">
        {account ? (
          <>
            <div><div className="l">Balance</div><div className="v" style={{ color: (bal[account.id] ?? 0) < 0 ? 'var(--neg)' : undefined }}>{f.money(bal[account.id] ?? 0)}</div></div>
            <div><div className="l">Cleared ({store.currentYear})</div><div className="v muted">{f.money(clearedBalance(store, account.id))}</div></div>
          </>
        ) : <div className="muted">{rows.list.length} transaction{rows.list.length === 1 ? '' : 's'}{filter ? '' : ` in ${year}`}{filter ? ` · spent ${f.money(-rows.list.reduce((s, t) => s + (t.isParent ? store.children(t.id).filter((c) => c.categoryId === filter.categoryId).reduce((a, c) => a + c.amount, 0) : t.amount), 0))}` : ''}</div>}
        <div className="sp" />
        <button className="btn primary" onClick={() => setAdding(blank())}>+ Add transaction</button>
        <button className="btn" onClick={() => setModal('transfer')}>⇄ Transfer</button>
        <button className="btn" onClick={() => setModal('split')}>Split</button>
        {account && <button className="btn" onClick={() => setModal('csv')}>Import CSV</button>}
      </div>
      {account?.closed && (bal[account.id] ?? 0) !== 0 && (
        <div className="note" style={{ margin: '0 24px 12px' }}>This closed account still has {f.money(bal[account.id])}{account.offBudget || store.settings.budgetType !== 'envelope' ? '' : ', which is counted in To Budget'}. <button className="link" onClick={() => setModal('clear')}>Fix this</button></div>
      )}
      <datalist id="payees">{payees.map((p) => <option key={p} value={p} />)}</datalist>
      <div className="tbl-wrap">
        <table className="tx">
          <thead>
            <tr>
              <th style={{ width: 120 }}>Date</th>
              {!accountId && <th>Account</th>}
              <th>Payee</th>
              <th style={{ width: 190 }}>Category</th>
              <th>Notes</th>
              <th className="num" style={{ width: 110 }}>Payment</th>
              <th className="num" style={{ width: 110 }}>Deposit</th>
              {accountId && <th className="num" style={{ width: 110 }}>Balance</th>}
              <th style={{ width: 70 }} />
            </tr>
          </thead>
          <tbody>
            {adding && editorRow(adding, setAdding, () => saveNew(true), () => setAdding(null))}
            {rows.list.map((t) =>
              editing === t.id && draft ? (
                <EditorFragment key={t.id}>{editorRow(draft, setDraft, () => saveEdit(t), () => setEditing(null), t)}</EditorFragment>
              ) : (
                <EditorFragment key={t.id}>
                  <tr onDoubleClick={() => { if (!store.isLocked(year)) { setEditing(t.id); setDraft(draftOf(t, f)); } }} onContextMenu={(e) => rowMenu(e, t)}>
                    <td>{f.date(t.date)}</td>
                    {!accountId && <td className="muted">{store.accounts.find((a) => a.id === t.accountId)?.name}</td>}
                    <td>{t.payee || <span className="faint">—</span>}</td>
                    <td className="cat">{catName(t)}</td>
                    <td className="muted">{t.notes}</td>
                    <td className="num">{t.amount < 0 ? f.money(-t.amount) : ''}</td>
                    <td className="num" style={{ color: 'var(--pos)' }}>{t.amount > 0 ? f.money(t.amount) : ''}</td>
                    {accountId && <td className="num muted">{rows.bal.has(t.id) ? f.money(rows.bal.get(t.id)!) : ''}</td>}
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={'clr' + (t.cleared ? ' on' : '')} title={t.cleared ? 'Cleared' : 'Not cleared'} onClick={() => act(() => store.updateTransaction(t.id, { cleared: !t.cleared }))}>●</span>{' '}
                      <button className="ib" onClick={(e) => rowMenu(e, t)}>⋯</button>
                    </td>
                  </tr>
                  {t.isParent && store.children(t.id).map((c) => (
                    <tr key={c.id} className="child">
                      <td />{!accountId && <td />}<td>↳</td>
                      <td className="cat">{store.categories.find((x) => x.id === c.categoryId)?.name ?? 'Uncategorised'}</td>
                      <td>{c.notes}</td>
                      <td className="num">{c.amount < 0 ? f.money(-c.amount) : ''}</td>
                      <td className="num">{c.amount > 0 ? f.money(c.amount) : ''}</td>
                      {accountId && <td />}<td />
                    </tr>
                  ))}
                </EditorFragment>
              ),
            )}
          </tbody>
        </table>
        {rows.list.length === 0 && !adding && (
          <div className="empty">
            No transactions in {year}{search ? ' match your search' : ''}.{' '}
            {!search && <a href="#" onClick={(e) => { e.preventDefault(); setAdding(blank()); }}>Add one</a>}
            {isOff && <p className="faint">Long-term account: record contributions as a Transfer from an everyday account (with an Investment category to count it as invested), and value changes as plain transactions.</p>}
          </div>
        )}
      </div>
      <p className="faint" style={{ padding: '8px 24px', fontSize: 12 }}>Double-click a row to edit. Right-click for more. <kbd>Enter</kbd> saves, <kbd>Esc</kbd> cancels, <kbd>⌘/Ctrl Z</kbd> undoes.</p>
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {modal === 'clear' && account && <ClearBalanceModal account={account} mode="fix" onClose={() => setModal(null)} />}
      {modal === 'edit' && account && <AccountModal account={account} onClose={() => setModal(null)} />}
      {modal === 'transfer' && <TransferModal defaultFrom={defaultAcct} onClose={() => setModal(null)} />}
      {modal === 'split' && <SplitModal accountId={defaultAcct} onClose={() => setModal(null)} />}
      {modal && typeof modal === 'object' && <SplitModal accountId={modal.split.accountId} existing={modal.split} onClose={() => setModal(null)} />}
      {modal === 'csv' && account && <CsvModal accountId={account.id} onClose={() => setModal(null)} />}
    </>
  );
}

function EditorFragment({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function TransferModal({ defaultFrom, onClose }: { defaultFrom: string; onClose(): void }) {
  const store = useStore();
  const f = useFmt();
  const act = useAct();
  const open = store.accounts.filter((a) => !a.closed);
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(open.find((a) => a.id !== defaultFrom)?.id ?? '');
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const a = store.accounts.find((x) => x.id === from), b = store.accounts.find((x) => x.id === to);
  const crossing = a && b && a.offBudget !== b.offBudget;
  const save = () => {
    const n = f.parse(amount);
    if (!n || n <= 0) return setErr('Enter an amount greater than zero');
    try {
      store.act(() => store.addTransfer({ from, to, date, amount: n, notes, categoryId: crossing ? cat : null }));
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
    void act;
  };
  return (
    <Modal title="Transfer between accounts" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Transfer</button></>}>
      <div className="two">
        <div className="f"><label>From</label><select value={from} onChange={(e) => setFrom(e.target.value)}>{open.map((x) => <option key={x.id} value={x.id}>{x.name}{x.offBudget ? ' (long-term)' : ''}</option>)}</select></div>
        <div className="f"><label>To</label><select value={to} onChange={(e) => setTo(e.target.value)}>{open.map((x) => <option key={x.id} value={x.id}>{x.name}{x.offBudget ? ' (long-term)' : ''}</option>)}</select></div>
        <div className="f"><label>Amount</label><input autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" /></div>
        <div className="f"><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      {crossing && (
        <div className="f">
          <label>Category (money leaving or entering your budget)</label>
          <CategorySelect value={cat} onChange={setCat} />
          <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>Tip: choose an Investment category (e.g. PPF) for contributions so they count as invested.</div>
        </div>
      )}
      <div className="f"><label>Notes</label><input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      {err && <div className="err">{err}</div>}
    </Modal>
  );
}

function SplitModal({ accountId, existing, onClose }: { accountId: string; existing?: Transaction; onClose(): void }) {
  const store = useStore();
  const f = useFmt();
  const open = store.accounts.filter((a) => !a.closed);
  const kids = existing ? store.children(existing.id) : [];
  const [acct, setAcct] = useState(existing?.accountId ?? accountId);
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [payee, setPayee] = useState(existing?.payee ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [income, setIncome] = useState(existing ? existing.amount > 0 : false);
  const [parts, setParts] = useState<{ cat: string | null; amt: string }[]>(kids.length ? kids.map((k) => ({ cat: k.categoryId, amt: f.input(Math.abs(k.amount)) })) : [{ cat: null, amt: '' }, { cat: null, amt: '' }]);
  const [err, setErr] = useState('');
  const nums = parts.map((p) => (p.amt.trim() ? f.parse(p.amt) : 0));
  const total = nums.reduce<number>((s, n) => s + (n ?? 0), 0);
  const save = () => {
    if (nums.some((n) => n === null)) return setErr('One of the amounts is not a number');
    if (parts.length < 2) return setErr('A split needs at least two lines');
    const sign = income ? 1 : -1;
    try {
      store.act(() => {
        if (existing) store.deleteTransaction(existing.id);
        store.addSplit({ accountId: acct, date, payee, notes, cleared: existing?.cleared, parts: parts.map((p, i) => ({ categoryId: p.cat, amount: sign * Math.abs(nums[i]!) })) });
      });
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <Modal title={existing ? 'Edit split transaction' : 'Split transaction'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save split</button></>}>
      <div className="two">
        <div className="f"><label>Account</label><select value={acct} onChange={(e) => setAcct(e.target.value)}>{open.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <div className="f"><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="f"><label>Payee</label><input list="payees" value={payee} onChange={(e) => setPayee(e.target.value)} /></div>
        <div className="f"><label>Type</label><select value={income ? 'in' : 'out'} onChange={(e) => setIncome(e.target.value === 'in')}><option value="out">Payment (money out)</option><option value="in">Deposit (money in)</option></select></div>
      </div>
      <label className="muted" style={{ fontSize: 12 }}>Lines</label>
      {parts.map((p, i) => (
        <div key={i} className="splitrow">
          <CategorySelect className="inp" value={p.cat} onChange={(v) => setParts(parts.map((x, j) => (j === i ? { ...x, cat: v } : x)))} />
          <input className="inp num" value={p.amt} placeholder="0" onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, amt: e.target.value } : x)))} />
          <button className="ib" onClick={() => setParts(parts.filter((_, j) => j !== i))} title="Remove line">✕</button>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button className="btn bare" onClick={() => setParts([...parts, { cat: null, amt: '' }])}>+ Add line</button>
        <b>Total {f.money(total)}</b>
      </div>
      <div className="f" style={{ marginTop: 10 }}><label>Notes</label><input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      {err && <div className="err">{err}</div>}
    </Modal>
  );
}

function CsvModal({ accountId, onClose }: { accountId: string; onClose(): void }) {
  const store = useStore();
  const f = useFmt();
  const { toast } = useApp();
  const [data, setData] = useState<string[][] | null>(null);
  const [map, setMap] = useState<CsvMapping | null>(null);
  const [rows, setRows] = useState<CsvRow[]>([]);
  const [err, setErr] = useState('');

  const pick = async () => {
    const file = await platform.openFile([{ name: 'CSV', extensions: ['csv', 'txt'] }]);
    if (!file) return;
    try {
      const d = parseCsv(dec(file.data));
      if (d.length < 2) throw new Error('The file has no rows.');
      const m = guessMapping(d[0]);
      m.dateFormat = store.settings.dateFormat;
      m.numberFormat = store.settings.numberFormat;
      setData(d);
      setMap(m);
      setRows(buildCsvRows(store, accountId, d, m));
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const update = (m: CsvMapping) => {
    setMap(m);
    if (data) setRows(buildCsvRows(store, accountId, data, m));
  };
  const header = data?.[0] ?? [];
  const colSel = (label: string, key: keyof CsvMapping, optional = false) => (
    <div className="f"><label>{label}</label>
      <select value={map![key] as number} onChange={(e) => update({ ...map!, [key]: +e.target.value })}>
        {optional && <option value={-1}>— none —</option>}
        {header.map((h, i) => <option key={i} value={i}>{map!.hasHeader ? h || `Column ${i + 1}` : `Column ${i + 1}`}</option>)}
      </select>
    </div>
  );
  const count = rows.filter((r) => r.include && !r.error).length;
  const commit = () => {
    const n = store.act(() => commitCsvRows(store, accountId, rows));
    toast(`Imported ${n} transaction(s)`, { undo: true });
    onClose();
  };
  return (
    <Modal title={`Import CSV into ${store.account(accountId).name}`} wide onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button>{data && <button className="btn primary" disabled={!count} onClick={commit}>Import {count} transaction(s)</button>}</>}>
      {!data ? (
        <>
          <p>Choose a CSV file exported from your bank. You'll match its columns on the next step. Rows that already exist in this account (same date, amount and payee) are skipped automatically.</p>
          <button className="btn primary" onClick={pick}>Choose CSV file…</button>
        </>
      ) : (
        <>
          <div className="two" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            {colSel('Date column', 'date')}
            {colSel('Payee / description', 'payee')}
            {colSel('Notes', 'notes', true)}
            <div className="f"><label>Date format</label>
              <select value={map!.dateFormat} onChange={(e) => update({ ...map!, dateFormat: e.target.value as CsvMapping['dateFormat'] })}>
                <option>DD/MM/YYYY</option><option>MM/DD/YYYY</option><option>YYYY-MM-DD</option>
              </select>
            </div>
            <div className="f"><label>Amounts</label>
              <select value={map!.amount >= 0 ? 'one' : 'two'} onChange={(e) => update(e.target.value === 'one' ? { ...map!, amount: Math.max(0, map!.debit), debit: -1, credit: -1 } : { ...map!, amount: -1, debit: 0, credit: Math.min(1, header.length - 1) })}>
                <option value="one">One amount column</option><option value="two">Separate debit / credit</option>
              </select>
            </div>
            {map!.amount >= 0 ? colSel('Amount column', 'amount') : <>{colSel('Debit (money out)', 'debit')}{colSel('Credit (money in)', 'credit')}</>}
            {map!.amount >= 0 && (
              <div className="f"><label>Sign</label>
                <select value={map!.invert ? 'inv' : 'norm'} onChange={(e) => update({ ...map!, invert: e.target.value === 'inv' })}>
                  <option value="norm">Negative = money out</option><option value="inv">Positive = money out</option>
                </select>
              </div>
            )}
            <div className="f"><label>First row</label>
              <select value={map!.hasHeader ? 'h' : 'd'} onChange={(e) => update({ ...map!, hasHeader: e.target.value === 'h' })}><option value="h">Is a header</option><option value="d">Is data</option></select>
            </div>
          </div>
          <p className="muted">{rows.length} rows · {count} to import · {rows.filter((r) => r.duplicate).length} duplicates · {rows.filter((r) => r.error).length} with errors</p>
          <div style={{ maxHeight: 320, overflow: 'auto' }}>
            <table className="csvtbl">
              <thead><tr><th /><th>Date</th><th>Payee</th><th>Category</th><th className="num">Amount</th><th /></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className={r.error ? 'bad' : r.duplicate ? 'dup' : ''}>
                    <td><input type="checkbox" disabled={!!r.error} checked={r.include} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} /></td>
                    <td>{r.date ? f.date(r.date) : '?'}</td>
                    <td>{r.payee}</td>
                    <td><CategorySelect value={r.categoryId} onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, categoryId: v } : x)))} disabled={store.account(accountId).offBudget} /></td>
                    <td className="num">{r.error ? '' : f.money(r.amount)}</td>
                    <td className="faint">{r.error ?? (r.duplicate ? 'already exists' : '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {err && <div className="err">{err}</div>}
    </Modal>
  );
}

export type { BudgetStore };
