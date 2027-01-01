import { useEffect, useMemo, useState } from 'react';
import { useAct, useFmt, useStore } from '../ctx';
import { computeYear, netWorthSeries, periodSummary, recurringGrid, balancesAt, closedWithMoney, YearResult } from '../../core/budget';
import { BUCKETS, BUCKET_LABEL, DashboardWidget, DEFAULT_DASHBOARD, MONTHS_LONG, MONTHS_SHORT, ReportView, todayISO, uid, Bucket } from '../../core/types';
import { LineChart, Legend, Modal, Seg } from '../components';
import { bucketColor } from './Budget';
import { usePrefs } from '../prefs';

type Period = 'month' | 'quarter' | 'year';

export const WIDGETS: Record<string, { title: string; desc: string; span: number }> = {
  yearsum: { title: 'Summary', desc: 'Income, expenses, average per month and per transaction', span: 12 },
  trend: { title: 'Monthly spending trend', desc: 'Income vs expenses vs invested, month by month', span: 8 },
  nwi: { title: 'Needs / Wants / Investment vs plan', desc: 'How each bucket compares with your yearly plan', span: 4 },
  thismonth: { title: 'This month trend', desc: 'Day-by-day spending this month vs last month', span: 6 },
  cash3: { title: 'Cash flow (3-month average)', desc: 'Average monthly income, spending and what is left', span: 6 },
  networth: { title: 'Net worth', desc: 'Month-end net worth for the year', span: 8 },
  alerts: { title: 'Alerts', desc: 'Overspent categories, missed recurring, uncategorised', span: 4 },
  nwsum: { title: 'Net worth summary', desc: 'Every account with its balance, on and off budget', span: 12 },
  patterns: { title: 'Spending patterns', desc: 'Which weekdays you spend most', span: 6 },
  savings: { title: 'Savings rate', desc: '(Income − expenses) ÷ income, per month', span: 6 },
  topcats: { title: 'Top categories', desc: 'Where most of the money went', span: 6 },
  recurring: { title: 'Recurring status', desc: 'Paid / missed recurring payments this year', span: 6 },
};

/** Fixed views. "All" is arranged to fit one screen: Summary on top, then three rows. */
const ALL: DashboardWidget[] = ([['yearsum', 12], ['trend', 3], ['nwi', 3], ['networth', 3], ['savings', 3], ['thismonth', 3], ['cash3', 3], ['topcats', 3], ['patterns', 3], ['nwsum', 6], ['alerts', 3], ['recurring', 3]] as [string, number][]).map(([type, span]) => ({ id: 'all-' + type, type, span }));
const STANDARD: DashboardWidget[] = ([['yearsum', 12], ['trend', 8], ['nwi', 4], ['networth', 8], ['alerts', 4]] as [string, number][]).map(([type, span]) => ({ id: 'std-' + type, type, span }));

export function ReportsPage() {
  const store = useStore();
  const act = useAct();
  const today = todayISO();
  const [period, setPeriod] = useState<Period>('year');
  const [year, setYear] = useState(store.currentYear);
  const [sub, setSub] = useState(+today.slice(5, 7) - 1); // month index, or quarter index
  const [adding, setAdding] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  const years = [...new Set([...store.yearsOnDisk, ...store.tx.keys(), store.currentYear])].sort().reverse();

  useEffect(() => {
    void store.loadYear(year);
    void store.loadYear(year - 1);
  }, [year, store]);

  const months = period === 'year' ? [...Array(12).keys()] : period === 'quarter' ? [sub * 3, sub * 3 + 1, sub * 3 + 2] : [sub];
  const label = period === 'year' ? String(year) : period === 'quarter' ? `Q${sub + 1} ${year}` : `${MONTHS_LONG[sub]} ${year}`;
  const ready = store.tx.has(year);
  const changedLayout = JSON.stringify(store.settings.dashboard) !== JSON.stringify(DEFAULT_DASHBOARD);
  const view: ReportView = store.settings.reportView ?? (changedLayout ? 'custom' : 'standard');
  const custom = view === 'custom';
  const dash = view === 'all' ? ALL : view === 'standard' ? STANDARD : store.settings.dashboard;
  const setDash = (d: DashboardWidget[]) => act(() => store.updateSettings({ dashboard: d }));

  const [over, setOver] = useState<string | null>(null);
  const [grabbed, setGrabbed] = useState<string | null>(null);
  const shift = (id: string, by: number) => {
    const d = [...dash];
    const i = d.findIndex((w) => w.id === id), j = i + by;
    if (j < 0 || j >= d.length) return;
    [d[i], d[j]] = [d[j], d[i]];
    setDash(d);
  };
  const move = (from: string, to: string) => {
    const d = [...dash];
    const a = d.findIndex((w) => w.id === from), b = d.findIndex((w) => w.id === to);
    const [x] = d.splice(a, 1);
    d.splice(b, 0, x);
    setDash(d);
  };

  return (
    <>
      <div className="ph">
        <h1>Reports</h1>
        <Seg<Period> value={period} options={[['month', 'Monthly'], ['quarter', 'Quarterly'], ['year', 'Yearly']]} onChange={(p) => { setPeriod(p); setSub(p === 'quarter' ? Math.floor((+today.slice(5, 7) - 1) / 3) : +today.slice(5, 7) - 1); }} />
        {period === 'month' && <select className="btn" value={sub} onChange={(e) => setSub(+e.target.value)}>{MONTHS_LONG.map((m, i) => <option key={m} value={i}>{m}</option>)}</select>}
        {period === 'quarter' && <select className="btn" value={sub} onChange={(e) => setSub(+e.target.value)}>{[0, 1, 2, 3].map((q) => <option key={q} value={q}>Q{q + 1}</option>)}</select>}
        <select className="btn" value={year} onChange={(e) => setYear(+e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select>
        <div className="sp" />
        <Seg<ReportView> value={view} options={[['all', 'All'], ['standard', 'Standard'], ['custom', 'Custom']]} onChange={(v) => store.updateSettings({ reportView: v })} />
        {custom && <button className="btn" onClick={() => setAdding(true)}>+ Add widget</button>}
        {custom && <button className="btn bare" onClick={() => setDash(structuredClone(DEFAULT_DASHBOARD))}>Reset layout</button>}
      </div>
      {!ready ? <div className="empty">Loading {year}…</div> : (
        <div className={'dash ' + view}>
          {dash.map((w) => {
            const def = WIDGETS[w.type];
            if (!def) return null;
            const span = w.span ?? def.span;
            return (
              <div key={w.id} className={'w' + (drag === w.id ? ' dragging' : '') + (over === w.id && drag !== w.id ? ' dragover' : '')} style={{ gridColumn: `span ${span}` }}
                draggable={grabbed === w.id}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', w.id); setDrag(w.id); }}
                onDragEnd={() => { setDrag(null); setOver(null); setGrabbed(null); }}
                onDragOver={(e) => { if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== w.id) setOver(w.id); }}
                onDrop={(e) => { e.preventDefault(); const id = drag ?? e.dataTransfer.getData('text/plain'); if (id && id !== w.id) move(id, w.id); setDrag(null); setOver(null); setGrabbed(null); }}>
                <div className="wh">
                  {custom && <span className="grip" title="Drag to move" onMouseDown={() => setGrabbed(w.id)} onMouseUp={() => setGrabbed(null)}>⠿</span>}
                  <b>{def.title}</b><span className="per">{w.type === 'thismonth' ? `${MONTHS_LONG[+today.slice(5, 7) - 1]}` : w.type === 'nwsum' ? 'today' : label}</span>
                  {custom && <span className="tools">
                    <button title="Move earlier" onClick={() => shift(w.id, -1)}>←</button>
                    <button title="Move later" onClick={() => shift(w.id, 1)}>→</button>
                    <button title="Change width" onClick={() => setDash(dash.map((x) => (x.id === w.id ? { ...x, span: span >= 12 ? 4 : span + 2 } : x)))}>⇔</button>
                    <button title="Remove" onClick={() => setDash(dash.filter((x) => x.id !== w.id))}>✕</button>
                  </span>}
                </div>
                <Widget type={w.type} year={year} months={months} period={period} label={label} narrow={view === 'all' ? w.type !== 'nwsum' : span <= 4} fit={view === 'all'} />
              </div>
            );
          })}
          {dash.length === 0 && <div className="empty" style={{ gridColumn: 'span 12' }}>No widgets. Click “Add widget”.</div>}
        </div>
      )}
      {adding && (
        <Modal title="Add widget" onClose={() => setAdding(false)} footer={<button className="btn" onClick={() => setAdding(false)}>Close</button>}>
          <div className="widgetlist">
            {Object.entries(WIDGETS).map(([k, w]) => (
              <div key={k} onClick={() => { setDash([...dash, { id: uid().slice(0, 8), type: k }]); setAdding(false); }}>
                <b>{w.title}</b>{dash.some((d) => d.type === k) && <span className="tag">on dashboard</span>}<small>{w.desc}</small>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}


function Widget({ type, year, months, period, label, narrow, fit }: { fit?: boolean; type: string; year: number; months: number[]; period: Period; label: string; narrow: boolean }) {
  const store = useStore();
  const f = useFmt();
  const prefs = usePrefs();
  const today = todayISO();
  const res: YearResult = useMemo(() => computeYear(store, year, 'tracking'), [store.version, year]); // eslint-disable-line
  const sum = useMemo(() => periodSummary(store, year, months), [store.version, year, months.join()]); // eslint-disable-line
  const kinds = new Map(store.categories.map((c) => [c.id, store.kindOf(c.id)]));
  const monthSpend = (r: YearResult, m: number) => {
    let e = 0, inv = 0;
    for (const [cid, cm] of Object.entries(r.months[m].cats)) kinds.get(cid) === 'INVESTMENT' ? (inv += cm.spent) : (e += cm.spent);
    return { e, inv, inc: r.months[m].income };
  };
  const pastMonths = months.filter((m) => `${year}-${String(m + 1).padStart(2, '0')}` <= today.slice(0, 7));
  const n = Math.max(1, pastMonths.length);

  switch (type) {
    case 'yearsum':
      return (
        <div className={'kv' + (narrow ? ' sm' : '')}>
          <div><div className="l">Total income</div><div className="v" style={{ color: 'var(--pos)' }}>{f.money(sum.income)}</div></div>
          <div><div className="l">Total expenses</div><div className="v" style={{ color: 'var(--neg)' }}>{f.money(sum.expense)}</div><div className="sub">+ invested {f.money(sum.invested)}</div></div>
          <div><div className="l">Average per month</div><div className="v">{f.money(Math.round(sum.expense / n))}</div><div className="sub">over {n} month{n > 1 ? 's' : ''}</div></div>
          <div><div className="l">Average per transaction</div><div className="v">{f.money(sum.count ? Math.round(sum.expense / sum.count) : 0)}</div><div className="sub">{sum.count} spending transactions</div></div>
        </div>
      );
    case 'trend': {
      const ms = period === 'month' ? [...Array(12).keys()] : months;
      const s = ms.map((m) => monthSpend(res, m));
      const series = [
        { label: 'Income', color: 'var(--income)', values: s.map((x) => x.inc) },
        { label: 'Expenses', color: 'var(--neg)', values: s.map((x) => x.e) },
        { label: 'Invested', color: 'var(--invest)', values: s.map((x) => x.inv) },
      ];
      return <><LineChart labels={ms.map((m) => MONTHS_SHORT[m])} series={series} fmt={f.short} height={fit ? 130 : 160} bars={ms.length <= 3} /><Legend series={series} /></>;
    }
    case 'thismonth': {
      const cy = store.currentYear, cm = +today.slice(5, 7) - 1;
      const days = new Date(cy, cm + 1, 0).getDate();
      const daily = (y: number, m: number) => {
        const out = new Array(31).fill(0);
        const off = new Set(store.accounts.filter((a) => a.offBudget).map((a) => a.id));
        for (const t of store.tx.get(y) ?? []) {
          if (t.isParent || off.has(t.accountId) || !t.categoryId) continue;
          const k = kinds.get(t.categoryId);
          if (k !== 'NEEDS' && k !== 'WANTS') continue;
          if (+t.date.slice(0, 4) !== y || +t.date.slice(5, 7) - 1 !== m) continue;
          out[+t.date.slice(8) - 1] -= t.amount;
        }
        let run = 0;
        return out.map((v) => (run += v));
      };
      const pm = cm === 0 ? 11 : cm - 1, py = cm === 0 ? cy - 1 : cy;
      const thisM = daily(cy, cm).slice(0, Math.min(+today.slice(8), days));
      const lastM = daily(py, pm).slice(0, days);
      const series = [
        { label: 'This month', color: 'var(--accent)', values: thisM },
        { label: 'Last month', color: 'var(--text3)', values: lastM, dashed: true },
      ];
      return (
        <>
          <div className="big" style={{ fontSize: narrow ? 28 : 34 }}>{f.money(thisM[thisM.length - 1] ?? 0)}</div>
          <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>spent so far · last month by today {f.money(lastM[thisM.length - 1] ?? 0)}</div>
          <LineChart labels={Array.from({ length: days }, (_, i) => (i % 5 === 0 ? String(i + 1) : ''))} series={series} fmt={f.short} height={fit ? 88 : 110} />
          <Legend series={series} />
        </>
      );
    }
    case 'cash3': {
      const end = Math.min(11, (pastMonths[pastMonths.length - 1] ?? months[months.length - 1]));
      const ms = [end - 2, end - 1, end].filter((m) => m >= 0);
      const s = ms.map((m) => monthSpend(res, m));
      const avg = (k: 'inc' | 'e' | 'inv') => Math.round(s.reduce((a, x) => a + x[k], 0) / Math.max(1, s.length));
      const left = avg('inc') - avg('e') - avg('inv');
      return (
        <div className={'kv' + (narrow ? ' sm' : '')} style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
          <div><div className="l">Income</div><div className="v" style={{ color: 'var(--pos)', fontSize: 24 }}>{f.money(avg('inc'))}</div></div>
          <div><div className="l">Expenses</div><div className="v" style={{ color: 'var(--neg)', fontSize: 24 }}>{f.money(avg('e'))}</div></div>
          <div><div className="l">Invested</div><div className="v" style={{ fontSize: 24 }}>{f.money(avg('inv'))}</div></div>
          <div><div className="l">Left over</div><div className="v" style={{ fontSize: 24, color: left < 0 ? 'var(--neg)' : undefined }}>{f.money(left)}</div></div>
          <div className="sub" style={{ gridColumn: 'span 2' }}>Average of {ms.map((m) => MONTHS_SHORT[m]).join(', ')} {year}</div>
        </div>
      );
    }
    case 'networth': {
      const withS = netWorthSeries(store, year, true), without = netWorthSeries(store, year, false);
      const cut = year === store.currentYear ? +today.slice(5, 7) : 12;
      const series = [
        { label: 'With off-budget', color: 'var(--accent)', values: withS.slice(0, cut) },
        { label: 'On-budget only', color: 'var(--needs)', values: without.slice(0, cut), dashed: true },
      ];
      return (
        <>
          <div className="big">{f.money((prefs.nwWithOff ? withS : without)[cut - 1])}</div>
          <LineChart labels={MONTHS_SHORT.slice(0, cut)} series={series} fmt={f.short} height={fit ? 95 : 140} />
          <Legend series={series} />
        </>
      );
    }
    case 'nwsum': {
      const date = year === store.currentYear ? today : `${year}-12-31`;
      const bal = balancesAt(store, date);
      const skip = closedWithMoney(store);
      const accts = store.accounts.filter((a) => !a.closed || (bal[a.id] && !skip.has(a.id)));
      const on = accts.filter((a) => !a.offBudget), off = accts.filter((a) => a.offBudget);
      const tot = (l: typeof accts) => l.reduce((s, a) => s + (bal[a.id] ?? 0), 0);
      return (
        <div style={{ display: 'grid', gridTemplateColumns: narrow ? '1fr' : '1fr 1fr 1fr', gap: 18 }}>
          {[['On budget', on], ['Off budget', off]].map(([l, list]) => (
            <div key={l as string}>
              <div className="muted" style={{ marginBottom: 6 }}>{l as string} · <b>{f.money(tot(list as typeof accts))}</b></div>
              {(list as typeof accts).map((a) => <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid var(--border)' }}><span>{a.name}{a.closed && <span className="faint"> (closed)</span>}</span><span className="num" style={{ color: (bal[a.id] ?? 0) < 0 ? 'var(--neg)' : undefined }}>{f.money(bal[a.id] ?? 0)}</span></div>)}
            </div>
          ))}
          <div>
            <div className="l muted">Net worth (with off-budget)</div><div className="big">{f.money(tot(accts))}</div>
            <div className="l muted" style={{ marginTop: 10 }}>Without off-budget</div><div style={{ fontSize: 24 }}>{f.money(tot(on))}</div>
          </div>
        </div>
      );
    }
    case 'nwi': {
      const plan = store.planFor(year);
      const nMonths = Math.max(1, pastMonths.length);
      return (
        <div>
          <div className="faint" style={{ fontSize: 11, marginBottom: 4 }}>Plan {f.money(plan.monthly)}/month × {nMonths} month{nMonths > 1 ? 's' : ''}</div>
          {BUCKETS.map((b: Bucket) => {
            const target = Math.round((plan.monthly * plan[b]) / 100) * nMonths;
            const actual = sum.byBucket[b];
            const pct = target ? (actual / target) * 100 : 0;
            const bad = b === 'INVESTMENT' ? pct < 90 : pct > 100;
            return (
              <div key={b} className="prow" style={{ gridTemplateColumns: narrow ? '118px 1fr' : '118px 1fr 170px' }}>
                <span style={{ whiteSpace: 'nowrap' }}><i className="dot" style={{ background: bucketColor(b) }} /> {BUCKET_LABEL[b]} <span className="faint">{plan[b]}%</span></span>
                <div className="pbar"><i style={{ width: Math.min(100, pct) + '%', background: bad ? (b === 'INVESTMENT' ? 'var(--warn)' : 'var(--neg)') : bucketColor(b) }} /></div>
                <span className="num" style={narrow ? { gridColumn: 'span 2', textAlign: 'left' } : undefined}>{f.money(actual)} / {f.short(target)} <span className={'pill ' + (bad ? (b === 'INVESTMENT' ? 'warn' : 'neg') : 'pos')}>{Math.round(pct)}%</span></span>
              </div>
            );
          })}
        </div>
      );
    }
    case 'alerts': {
      const alerts: { icon: string; text: string }[] = [];
      const cur = store.settings.budgetType === 'envelope' ? computeYear(store, year) : res;
      const lastM = pastMonths[pastMonths.length - 1];
      if (lastM !== undefined) {
        for (const [cid, cm] of Object.entries(cur.months[lastM].cats))
          if (cm.balance < 0) alerts.push({ icon: '🔴', text: `${store.categories.find((c) => c.id === cid)?.name}: overspent by ${f.money(-cm.balance)} in ${MONTHS_SHORT[lastM]}` });
      }
      for (const r of recurringGrid(store, year, today)) {
        const missed = months.filter((m) => r.cells[m].state === 'missed').length;
        if (missed) alerts.push({ icon: '🟠', text: `${r.category.name}: ${missed} missed recurring payment${missed > 1 ? 's' : ''}` });
      }
      const off = new Set(store.accounts.filter((a) => a.offBudget).map((a) => a.id));
      const unc = (store.tx.get(year) ?? []).filter((t) => !t.categoryId && !t.isParent && !t.transferId && !off.has(t.accountId) && months.includes(+t.date.slice(5, 7) - 1)).length;
      if (unc) alerts.push({ icon: '🟡', text: `${unc} uncategorised transaction${unc > 1 ? 's' : ''}` });
      if (!store.plans.some((p) => p.year === year)) alerts.push({ icon: 'ℹ️', text: `No plan for ${year}; using ${store.planFor(year).monthly ? 'an earlier year' : 'defaults'}. Set it in Settings → Budget.` });
      return alerts.length ? <div>{alerts.slice(0, 8).map((a, i) => <div key={i} className="alert"><span>{a.icon}</span><span>{a.text}</span></div>)}{alerts.length > 8 && <div className="faint">+{alerts.length - 8} more</div>}</div> : <div className="muted">All good — nothing needs attention. ✓</div>;
    }
    case 'patterns': {
      const byDay = new Array(7).fill(0);
      const off = new Set(store.accounts.filter((a) => a.offBudget).map((a) => a.id));
      for (const t of store.tx.get(year) ?? []) {
        if (t.isParent || off.has(t.accountId) || !t.categoryId || t.amount >= 0) continue;
        const k = kinds.get(t.categoryId);
        if ((k !== 'NEEDS' && k !== 'WANTS') || !months.includes(+t.date.slice(5, 7) - 1)) continue;
        byDay[new Date(t.date + 'T00:00:00').getDay()] -= t.amount;
      }
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const max = Math.max(1, ...byDay);
      return (
        <div>
          {days.map((d, i) => (
            <div key={d} className="prow" style={{ gridTemplateColumns: '40px 1fr 100px', margin: '5px 0' }}>
              <span className="muted">{d}</span>
              <div className="pbar"><i style={{ width: (byDay[i] / max) * 100 + '%', background: 'var(--wants)' }} /></div>
              <span className="num">{f.money(byDay[i])}</span>
            </div>
          ))}
        </div>
      );
    }
    case 'savings': {
      const ms = period === 'month' ? [...Array(12).keys()] : months;
      const vals = ms.map((m) => {
        const s = monthSpend(res, m);
        return s.inc > 0 ? Math.round(((s.inc - s.e) / s.inc) * 1000) / 10 : 0;
      });
      const tot = sum.income > 0 ? Math.round(((sum.income - sum.expense) / sum.income) * 1000) / 10 : 0;
      return (
        <>
          <div className="big">{tot}%</div>
          <div className="muted" style={{ fontSize: 12 }}>of income not spent on Needs or Wants ({label})</div>
          <LineChart labels={ms.map((m) => MONTHS_SHORT[m])} series={[{ label: 'Savings rate %', color: 'var(--pos)', values: vals }]} fmt={(v) => Math.round(v) + '%'} height={fit ? 100 : 110} bars={ms.length <= 3} />
        </>
      );
    }
    case 'topcats': {
      const tot = new Map<string, number>();
      for (const m of months) for (const [cid, cm] of Object.entries(computeYear(store, year, 'tracking').months[m].cats)) if (cm.spent > 0) tot.set(cid, (tot.get(cid) ?? 0) + cm.spent);
      const list = [...tot].sort((a, b) => b[1] - a[1]).slice(0, fit ? 6 : 8);
      const max = list[0]?.[1] ?? 1;
      return list.length ? (
        <div>
          {list.map(([cid, v]) => {
            const k = kinds.get(cid)!;
            return (
              <div key={cid} className="prow" style={{ gridTemplateColumns: '140px 1fr 100px', margin: '5px 0' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{store.categories.find((c) => c.id === cid)?.name}</span>
                <div className="pbar"><i style={{ width: (v / max) * 100 + '%', background: bucketColor(k) }} /></div>
                <span className="num">{f.money(v)}</span>
              </div>
            );
          })}
        </div>
      ) : <div className="muted">No spending in {label}.</div>;
    }
    case 'recurring': {
      const rows = recurringGrid(store, year, today);
      const paid = rows.reduce((s, r) => s + months.filter((m) => r.cells[m].state === 'paid').length, 0);
      const missed = rows.reduce((s, r) => s + months.filter((m) => r.cells[m].state === 'missed').length, 0);
      const due = rows.reduce((s, r) => s + months.filter((m) => r.cells[m].state === 'due').length, 0);
      return (
        <div className="kv sm" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <div><div className="l">Paid</div><div className="v" style={{ color: 'var(--pos)' }}>{paid}</div></div>
          <div><div className="l">Missed</div><div className="v" style={{ color: missed ? 'var(--neg)' : undefined }}>{missed}</div></div>
          <div><div className="l">Coming up</div><div className="v">{due}</div></div>
          <div className="sub" style={{ gridColumn: 'span 3' }}>{rows.length} recurring categories · open Budget → Recurring for the grid</div>
        </div>
      );
    }
  }
  return null;
}
