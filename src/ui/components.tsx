import { ReactNode, useEffect, useRef, useState } from 'react';

export function Modal({ title, children, onClose, wide, footer }: { title: string; children: ReactNode; onClose(): void; wide?: boolean; footer?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="mbg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
        {footer && <div className="mfoot">{footer}</div>}
      </div>
    </div>
  );
}

export interface MenuItem {
  label: string;
  onClick(): void;
  danger?: boolean;
  divider?: boolean;
}

export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    setTimeout(() => window.addEventListener('mousedown', h));
    window.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('mousedown', h);
      window.removeEventListener('keydown', k);
    };
  }, [onClose]);
  const left = Math.min(x, window.innerWidth - 210);
  const top = Math.min(y, window.innerHeight - items.length * 30 - 20);
  return (
    <div className="menu" ref={ref} style={{ left, top }}>
      {items.map((it, i) => (
        <div key={i}>
          {it.divider && <hr />}
          <div
            className={it.danger ? 'danger' : ''}
            onClick={() => {
              onClose();
              it.onClick();
            }}
          >
            {it.label}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange(v: boolean): void; label?: string }) {
  return (
    <label className="sw" aria-label={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <i />
    </label>
  );
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange(v: T): void }) {
  return (
    <div className="seg">
      {options.map(([v, l]) => (
        <button key={String(v)} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

/** Text input that commits on blur / Enter and reverts on Escape. */
export function CommitInput({ value, onCommit, className, placeholder, style, autoFocus, type }: {
  value: string; onCommit(v: string): void; className?: string; placeholder?: string; style?: React.CSSProperties; autoFocus?: boolean; type?: string;
}) {
  const [v, setV] = useState(value);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setV(value);
  }, [value, focus]);
  return (
    <input
      className={className}
      value={v}
      type={type}
      placeholder={placeholder}
      style={style}
      autoFocus={autoFocus}
      onFocus={(e) => {
        setFocus(true);
        e.target.select();
      }}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        setFocus(false);
        if (v !== value) onCommit(v);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setV(value);
          setTimeout(() => (e.target as HTMLInputElement).blur());
        }
      }}
    />
  );
}

export const Icon = {
  budget: <svg className="i" viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M16 14h2" /></svg>,
  reports: <svg className="i" viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
  settings: <svg className="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></svg>,
  all: <svg className="i" viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10" /></svg>,
  help: <svg className="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" /></svg>,
};

// ───────────────────────── tiny SVG charts ─────────────────────────

export interface Series {
  label: string;
  color: string;
  values: number[];
  dashed?: boolean;
}

export function LineChart({ labels, series, height = 160, fmt, bars }: { labels: string[]; series: Series[]; height?: number; fmt(v: number): string; bars?: boolean }) {
  // Draw at the real width so text and bars keep their shape (no stretching).
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(160, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = height, pl = 44, pb = 18, pt = 8, pr = 18;
  const all = series.flatMap((s) => s.values);
  let max = Math.max(0, ...all), min = Math.min(0, ...all);
  if (max === min) max = min + 1;
  const pad = (max - min) * 0.08;
  max += pad;
  if (min < 0) min -= pad;
  const n = Math.max(1, labels.length);
  const band = (W - pl - pr) / n;
  // Bars sit in the middle of equal slots; lines run edge to edge.
  const x = (i: number) => (bars ? pl + band * (i + 0.5) : pl + (labels.length <= 1 ? (W - pl - pr) / 2 : (i * (W - pl - pr)) / (labels.length - 1)));
  const y = (v: number) => pt + ((max - v) / (max - min)) * (H - pt - pb);
  const ticks = [max, (max + min) / 2, min];
  const bw = Math.min(28, Math.max(4, (band * 0.7) / Math.max(1, series.length)));
  return (
    <div ref={ref} style={{ width: '100%' }}>
    <svg className="chart" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
      {ticks.map((t, i) => (
        <g key={i}>
          <line className="grid" x1={pl} x2={W - pr} y1={y(t)} y2={y(t)} />
          <text x={pl - 6} y={y(t) + 3} textAnchor="end">{fmt(t)}</text>
        </g>
      ))}
      {min < 0 && <line x1={pl} x2={W - pr} y1={y(0)} y2={y(0)} stroke="var(--text3)" />}
      {labels.map((l, i) => (
        <text key={i} x={x(i)} y={H - 4} textAnchor="middle">{band < 26 && labels.length === 12 && i % 2 ? '' : l}</text>
      ))}
      {series.map((s, si) =>
        bars ? (
          s.values.map((v, i) => (
            <rect key={si + '-' + i} x={x(i) - (bw * series.length) / 2 + si * bw} width={bw - 1} y={Math.min(y(v), y(0))} height={Math.abs(y(v) - y(0))} fill={s.color} rx={2}>
              <title>{`${s.label} ${labels[i]}: ${fmt(v)}`}</title>
            </rect>
          ))
        ) : (
          <g key={si}>
            <polyline fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
            {s.values.map((v, i) => (
              <circle key={i} cx={x(i)} cy={y(v)} r={2.5} fill={s.color}>
                <title>{`${s.label} ${labels[i]}: ${fmt(v)}`}</title>
              </circle>
            ))}
          </g>
        ),
      )}
    </svg>
    </div>
  );
}

export function Legend({ series }: { series: { label: string; color: string }[] }) {
  return (
    <div className="lg">
      {series.map((s) => (
        <span key={s.label}>
          <i className="dot" style={{ background: s.color }} />
          {s.label}
        </span>
      ))}
    </div>
  );
}
