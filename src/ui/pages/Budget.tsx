import { useEffect, useMemo, useState } from 'react';
import { useApp, useAct, useFmt, useStore } from '../ctx';
import { computeYear, bucketStats, budgetPreset, recurringGrid, MonthResult, monthMoney, totals, planShare } from '../../core/budget';
import { Bucket, BUCKETS, BUCKET_LABEL, Category, CategoryGroup, GroupKind, MONTHS_LONG, MONTHS_SHORT, monthKey, todayISO } from '../../core/types';
import { CommitInput, ContextMenu, MenuItem, Modal } from '../components';
import { usePrefs, setPrefs } from '../prefs';

const COLOR_VAR: Record<GroupKind, string> = { NEEDS: 'var(--needs)', WANTS: 'var(--wants)', INVESTMENT: 'var(--invest)', INCOME: 'var(--income)' };

function addMonths(mk: string, n: number) {
  const [y, m] = mk.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return monthKey(d.getFullYear(), d.getMonth());
}

export function BudgetPage() {
  const store = useStore();
  const f = useFmt();
  const act = useAct();
  const { toast, go } = useApp();
  const prefs = usePrefs();
  const today = todayISO();
  const [anchor, setAnchor] = useState(today.slice(0, 7));
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [dialog, setDialog] = useState<null | { kind: 'recurring' } | { kind: 'rename'; target: Category | CategoryGroup; isGroup: boolean } | { kind: 'delete'; cat: Category } | { kind: 'add'; group: CategoryGroup } | { kind: 'addGroup'; bucket: GroupKind } | { kind: 'planned'; cat: Category }>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showHidden, setShowHidden] = useState(false);
  const tracking = store.settings.budgetType === 'tracking';

  const months = useMemo(() => Array.from({ length: prefs.monthsShown }, (_, i) => addMonths(anchor, i - prefs.monthsShown + 1)), [anchor, prefs.monthsShown]);
  const years = [...new Set(months.map((m) => +m.slice(0, 4)))];
  useEffect(() => {
    years.forEach((y) => void store.loadYear(y));
  }, [years.join()]); // eslint-disable-line

  const results = useMemo(() => {
    const out = new Map<number, ReturnType<typeof computeYear>>();
    for (const y of years) if (store.tx.has(y)) out.set(y, computeYear(store, y));
    return out;
  }, [store.version, years.join()]); // eslint-disable-line
  const resFor = (mk: string): MonthResult | null => results.get(+mk.slice(0, 4))?.months[+mk.slice(5, 7) - 1] ?? null;

  const year = +anchor.slice(0, 4);
  const plan = store.planFor(year);
  const groupsBy = (k: GroupKind) => store.groups.filter((g) => g.kind === k && (showHidden || !g.hidden));
  const catsOf = (g: CategoryGroup) => store.categories.filter((c) => c.groupId === g.id && (showHidden || !c.hidden)).sort(byName);
  /** Planned cell: the amount, with its % of the monthly plan before it when there is room. */
  const planned = (mk: string, amount: number, cell: React.ReactNode, bucket?: GroupKind) => {
    const y = +mk.slice(0, 4), p = planShare(store, y, amount, bucket);
    const limit = bucket && bucket !== 'INCOME' ? ` (your plan: ${store.planFor(y)[bucket]}%)` : '';
    return <div className="pcell">{cell}{p && <span className={'shr' + (p.over ? ' over' : '')} title={`${p.label} of the ${f.money(store.planFor(y).monthly)} monthly plan${limit}`}>{p.label}</span>}</div>;
  };
  const locked = (mk: string) => store.isLocked(+mk.slice(0, 4));

  const catMenu = (e: React.MouseEvent, c: Category) => {
    e.preventDefault();
    const g = store.groups.find((x) => x.id === c.groupId)!;
    const others = store.groups.filter((x) => x.id !== g.id && x.kind !== 'INCOME' && (g.kind === 'INCOME') === false);
    setMenu({ x: e.clientX, y: e.clientY, items: [
      { label: 'Rename', onClick: () => setDialog({ kind: 'rename', target: c, isGroup: false }) },
      ...(g.kind !== 'INCOME' ? [
        { label: `Set planned amount (${f.money(c.planned)})`, onClick: () => setDialog({ kind: 'planned', cat: c }) },
        { label: c.recurring ? 'Unmark recurring' : 'Mark as recurring', onClick: () => act(() => store.updateCategory(c.id, { recurring: !c.recurring }), c.recurring ? 'No longer recurring' : 'Marked as recurring') },
        { label: 'Copy last month\'s budget', onClick: () => act(() => months.forEach((m) => store.setBudgeted(m, c.id, store.budgeted(addMonths(m, -1), c.id)))) },
      ] : []),
      ...others.slice(0, 8).map((o, i) => ({ label: `Move to ${o.name} (${BUCKET_LABEL[o.kind]})`, divider: i === 0, onClick: () => act(() => store.updateCategory(c.id, { groupId: o.id }), `Moved to ${o.name}`) })),
      { label: c.hidden ? 'Show' : 'Hide', divider: true, onClick: () => act(() => store.updateCategory(c.id, { hidden: !c.hidden })) },
      { label: 'Delete…', danger: true, onClick: () => setDialog({ kind: 'delete', cat: c }) },
    ] });
  };
  const groupMenu = (e: React.MouseEvent, g: CategoryGroup) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, items: [
      { label: 'Add category', onClick: () => setDialog({ kind: 'add', group: g }) },
      { label: 'Rename group', onClick: () => setDialog({ kind: 'rename', target: g, isGroup: true }) },
      ...(['NEEDS', 'WANTS', 'INVESTMENT'] as const).filter((k) => k !== g.kind && g.kind !== 'INCOME').map((k, i) => ({ label: `Move group to ${BUCKET_LABEL[k]}`, divider: i === 0, onClick: () => act(() => store.updateGroup(g.id, { kind: k }), `Group moved to ${BUCKET_LABEL[k]}`) })),
      { label: g.hidden ? 'Show group' : 'Hide group', divider: true, onClick: () => act(() => store.updateGroup(g.id, { hidden: !g.hidden })) },
      { label: 'Delete group', danger: true, onClick: () => act(() => store.deleteGroup(g.id), 'Group deleted') },
    ] });
  };

  const sum = (cats: Category[], mk: string, key: 'budgeted' | 'spent' | 'balance') => {
    const r = resFor(mk);
    return cats.reduce((s, c) => s + (r?.cats[c.id]?.[key] ?? 0), 0);
  };
  const monthMenu = (e: React.MouseEvent, mk: string) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const name = MONTHS_LONG[+mk.slice(5) - 1];
    const apply = async (kind: 'copy' | 'zero' | 3 | 6 | 12, msg: string) => {
      const n = typeof kind === 'number' ? kind : 1;
      const need = new Set(Array.from({ length: n + 1 }, (_, i) => +addMonths(mk, -i).slice(0, 4)));
      await Promise.all([...need].map((y) => store.loadYear(y)));
      act(() => store.setBudgets(mk, budgetPreset(store, mk, kind)), `${name}: ${msg}`);
    };
    setMenu({ x: r.right - 240, y: r.bottom + 4, items: [
      { label: 'Copy last month\'s budget', onClick: () => void apply('copy', 'copied last month\'s budget') },
      { label: 'Set budgets to zero', onClick: () => void apply('zero', 'budgets set to zero') },
      { label: 'Set budgets to 3 month average', onClick: () => void apply(3, 'budgets set to 3 month average') },
      { label: 'Set budgets to 6 month average', onClick: () => void apply(6, 'budgets set to 6 month average') },
      { label: 'Set budgets to 12 month average', onClick: () => void apply(12, 'budgets set to 12 month average') },
    ] });
  };
  const toggle = (id: string) => setCollapsed((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const balPill = (v: number) => <span className={'bal ' + (v > 0 ? 'p' : v < 0 ? 'n' : 'z')}>{f.money(v)}</span>;
  const yr = +anchor.slice(0, 4);

  return (
    <>
      <div className="ph">
        <h1>Budget</h1>
        <div className="mstrip">
          <button onClick={() => setAnchor(addMonths(anchor, -12))} title="Previous year">‹ {yr - 1}</button>
          {MONTHS_SHORT.map((m, i) => {
            const mk = monthKey(yr, i);
            return <button key={m} className={(months.includes(mk) ? 'in ' : '') + (mk === today.slice(0, 7) ? 'cur' : '')} onClick={() => setAnchor(mk)}>{m}</button>;
          })}
          <button onClick={() => setAnchor(addMonths(anchor, 12))} title="Next year">{yr + 1} ›</button>
        </div>
        <div className="sp" />
        <button className="btn" onClick={() => setAnchor(today.slice(0, 7))}>Today</button>
        <button className="btn" onClick={() => setDialog({ kind: 'recurring' })}>↻ Recurring</button>
        <button className={'btn' + (showHidden ? ' on' : '')} onClick={() => setShowHidden(!showHidden)}>Hidden</button>
      </div>
      <div className="planline">
        {year} plan: {f.money(plan.monthly)} / month{plan.year !== year || !store.plans.some((p) => p.year === year) ? ' (from an earlier year)' : ''} ·{' '}
        {BUCKETS.map((b) => <span key={b} style={{ marginRight: 10 }}><i className="dot" style={{ background: COLOR_VAR[b] }} /> {BUCKET_LABEL[b]} {plan[b]}% = {f.money(Math.round((plan.monthly * plan[b]) / 100))}</span>)}
        · {tracking ? 'Tracking budget' : 'Envelope budget'}
      </div>
      <div className="bwrap" style={{ maxWidth: 300 + months.length * 450 }}>
        <table className="bg">
          <colgroup><col className="name" style={months.length < 3 ? { width: 300 } : undefined} />{months.map((m) => <col key={m} span={3} />)}</colgroup>
          <tbody>
            <tr className="mhead">
              <td style={{ verticalAlign: 'bottom', color: 'var(--text2)' }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn" onClick={() => setPrefs({ monthsShown: prefs.monthsShown === 3 ? 1 : ((prefs.monthsShown + 1) as 2 | 3) })} title="Months shown">{prefs.monthsShown} month{prefs.monthsShown > 1 ? 's' : ''}</button>
                </div>
              </td>
              {months.map((mk) => {
                const r = resFor(mk);
                const y = +mk.slice(0, 4);
                const stats = r ? bucketStats(store, r, y) : [];
                const mny = r && tracking ? monthMoney(store, r) : null;
                const tb = mny ? mny.left : r?.toBudget ?? 0;
                // The running month says "Available balance" when it equals the side menu (it can differ if later months already have entries).
                const isNow = !!mny && mk === today.slice(0, 7) && mny.left === totals(store).available;
                return (
                  <td key={mk} colSpan={3} className="mstart">
                    <div className="mcard">
                      <div className="mname">
                        {MONTHS_LONG[+mk.slice(5) - 1]} {y}{locked(mk) ? ' 🔒' : ''}
                        {!locked(mk) && !tracking && <button className="mmenu" title="Budget actions" onClick={(e) => monthMenu(e, mk)}>⋮</button>}
                      </div>
                      {!r ? <div className="faint" style={{ textAlign: 'center', padding: 20 }}>Loading…</div> : (
                        <>
                          {mny ? (
                            <div className="msum">
                              <b>{f.money(mny.start)}</b><span title="Balance at the start of the month, plus opening balances of accounts added this month">Started with</span>
                              <b>{mny.income > 0 ? '+' : ''}{f.money(mny.income)}</b><span>Income</span>
                              <b>{f.money(-mny.spent)}</b><span>Spent (Needs + Wants)</span>
                              <b>{f.money(-mny.invested)}</b><span>Invested</span>
                              {mny.other !== 0 && <><b>{mny.other > 0 ? '+' : ''}{f.money(mny.other)}</b><span title="Uncategorised entries, balance adjustments and moves to long-term accounts without a category">Other changes</span></>}
                            </div>
                          ) : (
                            <div className="msum">
                              <b>{f.money(r.available)}</b><span>Available funds</span>
                              <b>{f.money(-r.prevOverspent)}</b><span>Overspent in {MONTHS_SHORT[(+mk.slice(5) + 10) % 12]}</span>
                              <b>{f.money(-r.budgeted)}</b><span>Budgeted</span>
                            </div>
                          )}
                          <div className={'tobud ' + (tb > 0 ? 'ok' : tb < 0 ? 'bad' : 'zero')}>
                            <div className="l">{mny ? (isNow ? 'Available balance' : 'Left at month end') : tb < 0 ? 'Overbudgeted' : 'To Budget'}</div>
                            <div className="v">{f.money(tb)}</div>
                          </div>
                          <div className="mini">
                            {stats.map((s) => {
                              // Same amount as the Needs / Wants / Investment row below, so the two always agree.
                              const pl = sum(groupsBy(s.bucket).flatMap(catsOf), mk, 'budgeted');
                              const inv = s.bucket === 'INVESTMENT'; // investing more than planned is fine
                              const over = (v: number) => s.target > 0 && v > s.target && !inv;
                              const width = (v: number) => (s.target > 0 ? Math.max(0, Math.min(100, (v / s.target) * 100)) : 0) + '%';
                              return (
                                <div key={s.bucket} className="mr2">
                                  <div><b>{BUCKET_LABEL[s.bucket]}</b>{s.target > 0 && <span title={`${store.planFor(y)[s.bucket]}% of the ${f.money(store.planFor(y).monthly)} monthly plan`}>{inv ? 'Target' : 'Limit'} {f.money(s.target)} ({store.planFor(y)[s.bucket]}%)</span>}</div>
                                  <div className="bar" title={`Light: ${tracking ? 'planned' : 'budgeted'}. Solid: ${inv ? 'invested' : 'spent'}. Full bar: your ${inv ? 'target' : 'limit'}.`}>
                                    <i className="pl" style={{ width: width(pl), background: COLOR_VAR[s.bucket] }} />
                                    <i style={{ width: width(s.spent), background: over(s.spent) ? 'var(--neg)' : COLOR_VAR[s.bucket] }} />
                                  </div>
                                  <div className="am">
                                    <span className={over(pl) ? 'over' : ''}>{tracking ? 'Planned' : 'Budgeted'} <b>{f.money(pl)}</b></span>
                                    <span className={over(s.spent) ? 'over' : ''}>{inv ? 'Invested' : 'Spent'} <b>{f.money(s.spent)}</b></span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
            <tr className="colh">
              <th>Category</th>
              {months.map((m) => [
                <th key={m + 'b'} className="mstart"><div className="phead"><div><span>{tracking ? 'Planned' : 'Budgeted'}</span><span title="Share of your whole monthly plan">% of plan</span></div></div></th>,
                <th key={m + 's'}>Spent</th>,
                <th key={m + 'r'}>{tracking ? 'Remaining' : 'Balance'}</th>,
              ])}
            </tr>
            {([...BUCKETS, 'INCOME'] as GroupKind[]).map((k) => {
              const groups = groupsBy(k);
              const allCats = groups.flatMap(catsOf);
              const isInc = k === 'INCOME';
              return [
                <tr key={k} className="bk">
                  <td style={{ color: `color-mix(in srgb, ${COLOR_VAR[k]} 62%, var(--text))` }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {BUCKET_LABEL[k]}
                      <button className="ib" title="Add group" onClick={() => setDialog({ kind: 'addGroup', bucket: k })}>+</button>
                    </span>
                  </td>
                  {months.map((mk) => isInc ? [
                    <td key={mk + 'a'} className="num mstart" />, <td key={mk + 'b'} className="num">{f.money(-sum(allCats, mk, 'spent'))}</td>, <td key={mk + 'c'} className="num faint">received</td>,
                  ] : [
                    <td key={mk + 'a'} className="num mstart">{planned(mk, sum(allCats, mk, 'budgeted'), <span>{f.money(sum(allCats, mk, 'budgeted'))}</span>, k)}</td>,
                    <td key={mk + 'b'} className="num">{f.money(sum(allCats, mk, 'spent'))}</td>,
                    <td key={mk + 'c'} className="num">{f.money(sum(allCats, mk, 'balance'))}</td>,
                  ])}
                </tr>,
                ...groups.flatMap((g) => {
                  const cats = catsOf(g);
                  const closed = collapsed.has(g.id);
                  return [
                    <tr key={g.id} className={'gp' + (g.hidden ? ' hidden-cat' : '')} onContextMenu={(e) => groupMenu(e, g)}>
                      <td onClick={() => toggle(g.id)}>
                        <span className="cname">{closed ? '▸' : '▾'} {g.name}<button className="more" onClick={(e) => { e.stopPropagation(); groupMenu(e, g); }}>⋯</button></span>
                      </td>
                      {months.map((mk) => isInc ? [
                        <td key={mk + 'a'} className="mstart" />, <td key={mk + 'b'} className="num">{f.money(-sum(cats, mk, 'spent'))}</td>, <td key={mk + 'c'} />,
                      ] : [
                        <td key={mk + 'a'} className="num mstart">{planned(mk, sum(cats, mk, 'budgeted'), <span>{f.money(sum(cats, mk, 'budgeted'))}</span>)}</td>,
                        <td key={mk + 'b'} className="num">{f.money(sum(cats, mk, 'spent'))}</td>,
                        <td key={mk + 'c'} className="num">{f.money(sum(cats, mk, 'balance'))}</td>,
                      ])}
                    </tr>,
                    ...(closed ? [] : cats.map((c) => (
                      <tr key={c.id} className={'ct' + (c.hidden ? ' hidden-cat' : '')} onContextMenu={(e) => catMenu(e, c)}>
                        <td>
                          <span className="cname">
                            <span className="cn" title={c.name}>{c.name}</span>
                            {c.recurring && <span className="rec" title="Recurring">↻</span>}
                            <button className="more" onClick={(e) => catMenu(e, c)}>⋯</button>
                          </span>
                        </td>
                        {months.map((mk) => {
                          const cm = resFor(mk)?.cats[c.id];
                          if (isInc) {
                            const got = resFor(mk) ? -sum([c], mk, 'spent') : 0;
                            return [<td key={mk + 'a'} className="mstart" />, <td key={mk + 'b'} className="num"><button className="spent" title="Show and add transactions" onClick={() => go({ name: 'all', categoryId: c.id, month: mk })}>{f.money(got)}</button></td>, <td key={mk + 'c'} />];
                          }
                          return [
                            <td key={mk + 'a'} className="num mstart">
                              {planned(mk, cm?.budgeted ?? 0, locked(mk) ? <span>{f.money(cm?.budgeted ?? 0)}</span> : (
                                <CommitInput className="bud" style={{ flexBasis: `${f.input(cm?.budgeted ?? 0).length + 1}ch` }} value={f.input(cm?.budgeted ?? 0)} placeholder="0" onCommit={(v) => {
                                  const n = v.trim() ? f.parse(v) : 0;
                                  if (n === null) return toast('Not a number', { error: true });
                                  act(() => store.setBudgeted(mk, c.id, n));
                                }} />
                              ))}
                            </td>,
                            <td key={mk + 'b'} className="num"><button className="spent" title="Show and add transactions" onClick={() => go({ name: 'all', categoryId: c.id, month: mk })}>{f.money(cm?.spent ?? 0)}</button></td>,
                            <td key={mk + 'c'} className="num">{balPill(cm?.balance ?? 0)}</td>,
                          ];
                        })}
                      </tr>
                    ))),
                  ];
                }),
              ];
            })}
          </tbody>
        </table>
      </div>
      <p className="faint" style={{ padding: '8px 24px', fontSize: 12 }}>
        Right-click a category or group (or use ⋯) to rename, move, hide or delete it. {tracking ? 'Tracking budget: each month starts fresh.' : 'Envelope budget: leftover money rolls into next month; overspending comes out of next month\'s To Budget.'}
      </p>
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {dialog?.kind === 'recurring' && <RecurringModal year={yr} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'rename' && (
        <PromptModal title={dialog.isGroup ? 'Rename group' : 'Rename category'} initial={dialog.target.name} onClose={() => setDialog(null)} onOk={(v) => {
          const t = dialog.target;
          return act(() => (dialog.isGroup ? store.updateGroup(t.id, { name: v }) : store.updateCategory(t.id, { name: v })), 'Renamed') !== undefined || true;
        }} />
      )}
      {dialog?.kind === 'planned' && (
        <PromptModal title={`Planned amount per month — ${dialog.cat.name}`} initial={f.input(dialog.cat.planned)} onClose={() => setDialog(null)} onOk={(v) => {
          const n = v.trim() ? f.parse(v) : 0;
          if (n === null) return false;
          act(() => store.updateCategory(dialog.cat.id, { planned: n }), 'Planned amount saved');
          return true;
        }} />
      )}
      {dialog?.kind === 'add' && (
        <PromptModal title={`New category in ${dialog.group.name}`} initial="" onClose={() => setDialog(null)} onOk={(v) => act(() => store.addCategory(dialog.group.id, v), 'Category added') !== undefined} />
      )}
      {dialog?.kind === 'addGroup' && (
        <PromptModal title={`New group in ${BUCKET_LABEL[dialog.bucket]}`} initial="" onClose={() => setDialog(null)} onOk={(v) => act(() => store.addGroup(v, dialog.bucket), 'Group added') !== undefined} />
      )}
      {dialog?.kind === 'delete' && <DeleteCategoryModal cat={dialog.cat} onClose={() => setDialog(null)} />}
    </>
  );
}

export function PromptModal({ title, initial, onOk, onClose }: { title: string; initial: string; onOk(v: string): boolean; onClose(): void }) {
  const [v, setV] = useState(initial);
  const ok = () => {
    if (onOk(v)) onClose();
  };
  return (
    <Modal title={title} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={ok}>OK</button></>}>
      <input className="inp" autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()} />
    </Modal>
  );
}

export function DeleteCategoryModal({ cat, onClose }: { cat: Category; onClose(): void }) {
  const store = useStore();
  const act = useAct();
  const kind = store.kindOf(cat.id);
  const others = store.categories.filter((c) => c.id !== cat.id && (store.kindOf(c.id) === 'INCOME') === (kind === 'INCOME'));
  const used = store.allLoadedTx().filter((t) => t.categoryId === cat.id).length;
  const [to, setTo] = useState<string>(others[0]?.id ?? '');
  return (
    <Modal title={`Delete "${cat.name}"`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" style={{ background: 'var(--neg)', borderColor: 'var(--neg)' }} onClick={() => { act(() => store.deleteCategory(cat.id, to || null), 'Category deleted'); onClose(); }}>Delete</button></>}>
      <p>{used ? `${used} transaction(s) use this category.` : 'No transactions use this category.'} Move its transactions and budgeted amounts to:</p>
      <select className="inp" value={to} onChange={(e) => setTo(e.target.value)}>
        <option value="">Leave uncategorised</option>
        {others.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </Modal>
  );
}

function RecurringModal({ year, onClose }: { year: number; onClose(): void }) {
  const store = useStore();
  const f = useFmt();
  const rows = recurringGrid(store, year, todayISO());
  return (
    <Modal title={`Recurring — ${year}`} wide onClose={onClose} footer={<button className="btn" onClick={onClose}>Close</button>}>
      <p className="muted" style={{ marginTop: 0 }}>Categories marked as recurring. <span className="paid">✓ paid</span> · <span className="miss">✗ missed</span> · <span className="due">· due</span>. Mark a category as recurring from its ⋯ menu on the Budget page or in Settings → Categories.</p>
      {rows.length === 0 ? <div className="empty">No recurring categories yet.</div> : (
        <table className="rg" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th>Category</th>{MONTHS_SHORT.map((m) => <th key={m}>{m}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.category.id}>
                <td>{r.category.name}{r.category.dueDay ? <span className="faint"> · due {r.category.dueDay}</span> : null}</td>
                {r.cells.map((c, i) => (
                  <td key={i} title={c.state === 'paid' ? f.money(c.amount) : c.state}>
                    {c.state === 'paid' ? <span className="paid">✓</span> : c.state === 'missed' ? <span className="miss">✗</span> : c.state === 'due' ? <span className="due">·</span> : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });

export const bucketColor = (b: Bucket | GroupKind) => COLOR_VAR[b];
