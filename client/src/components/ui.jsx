import { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Inbox, ArrowUpRight, ArrowDownRight, Minus, ChevronsUpDown, ArrowUp, ArrowDown, Info, AlertTriangle } from 'lucide-react';

/* ---------- data loading ---------- */
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setState(s => ({ ...s, loading: true, error: null }));
    fn().then(data => live && setState({ loading: false, data, error: null }))
        .catch(error => live && setState({ loading: false, data: null, error }));
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick(t => t + 1) };
}

/* ---------- layout pieces ---------- */
export const PageHead = ({ title, sub, children }) => (
  <div className="page-head">
    <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
    {children && <div className="actions">{children}</div>}
  </div>
);

export const Card = ({ title, sub, action, children, body = true, className = '' }) => (
  <section className={`card ${className}`}>
    {(title || action) && (
      <div className="card-head">
        <div>{title && <h3>{title}</h3>}{sub && <p>{sub}</p>}</div>
        {action}
      </div>
    )}
    {body ? <div className="card-body">{children}</div> : children}
  </section>
);

export function Kpi({ label, value, icon: I, foot, delta, alert }) {
  return (
    <div className={`card kpi ${alert ? 'alert' : ''}`}>
      {I && <div className="kpi-icon"><I size={17} /></div>}
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-foot">{delta}{foot}</div>
    </div>
  );
}

export function Delta({ now, prev, goodWhenUp = true }) {
  if (prev == null) return null;
  const diff = now - prev;
  const up = diff > 0;
  const cls = diff === 0 ? 'flat' : (up === goodWhenUp ? 'up' : 'down');
  const Ic = diff === 0 ? Minus : up ? ArrowUpRight : ArrowDownRight;
  const txt = prev > 0 ? `${Math.abs(Math.round((diff / prev) * 100))}%` : `${up ? '+' : ''}${diff}`;
  return <span className={`delta ${cls}`}><Ic size={12} />{txt}</span>;
}

export const Badge = ({ tone = 'gray', children, dot = true }) => <span className={`badge ${tone} ${dot ? '' : 'nodot'}`}>{children}</span>;

export function AgeBadge({ days, agedDays }) {
  if (days == null) return <Badge tone="gray">No stock</Badge>;
  if (days > agedDays) return <Badge tone="red">Aged</Badge>;
  if (days > agedDays * 0.5) return <Badge tone="amber">Ageing</Badge>;
  return <Badge tone="green">Fresh</Badge>;
}

export function AgeBar({ days, agedDays }) {
  if (days == null) return <span className="muted">–</span>;
  const pct = Math.min(100, (days / (agedDays * 1.5)) * 100);
  const tone = days > agedDays ? 'red' : days > agedDays * 0.5 ? 'amber' : '';
  return <div className="agebar"><div className="track"><div className={`fill ${tone}`} style={{ width: `${pct}%` }} /></div><span>{days}d</span></div>;
}

/* ---------- states ---------- */
export const Skeleton = ({ h = 16, w = '100%', n = 1, gap = 10 }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap }}>
    {Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ height: h, width: w }} />)}
  </div>
);
export const Banner = ({ tone = 'info', children }) => {
  const I = { info: Info, ok: CheckCircle2, err: AlertCircle, warn: AlertTriangle }[tone];
  return <div className={`banner ${tone}`}><I size={16} /><div>{children}</div></div>;
};
export const ErrorBox = ({ error, retry }) => (
  <Banner tone="err">{error?.message || 'Something went wrong.'} {retry && <button className="link" onClick={retry}>Try again</button>}</Banner>
);
export const Empty = ({ icon: I = Inbox, children }) => <div className="empty"><div className="ico"><I size={18} /></div>{children}</div>;

/* ---------- form controls ---------- */
export function Select({ label, value, onChange, options, render = x => x, hint }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={String(o)} value={o}>{render(o)}</option>)}
      </select>
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Field({ label, hint, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...props} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

/* ---------- sortable table header ---------- */
export function Th({ id, sort, setSort, children, right }) {
  if (!setSort) return <th className={right ? 'r' : ''}>{children}</th>;
  const on = sort.key === id;
  const Ic = !on ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th className={`sortable ${on ? 'sorted' : ''} ${right ? 'r' : ''}`}
        onClick={() => setSort(on ? { key: id, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { key: id, dir: right ? 'desc' : 'asc' })}>
      {children}<span className="sort-ic"><Ic size={13} /></span>
    </th>
  );
}

/* ---------- score ---------- */
export function Score({ value, top }) {
  return <div className={`score ${top ? 'top' : ''}`}><b>{value}</b><small>of 10</small></div>;
}
export function Breakdown({ m, rule }) {
  const items = [['Design', m.d, rule.pDesign], ['Colour', m.c, rule.pColour], ['Weight', m.w, rule.pW1], ['Quantity', m.q, rule.pQty]];
  return (
    <div className="breakdown">
      {items.map(([k, v, max]) => (
        <span key={k} className={`pt ${v ? '' : 'zero'}`}>
          <i>{Array.from({ length: max }, (_, i) => <em key={i} className={i < v ? 'on' : ''} />)}</i>{k} {v}/{max}
        </span>
      ))}
    </div>
  );
}

/* ---------- toasts ---------- */
let push = null;
export function Toaster() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    push = t => { const id = Math.random(); setItems(x => [...x, { ...t, id }]); setTimeout(() => setItems(x => x.filter(y => y.id !== id)), 3600); };
    return () => { push = null; };
  }, []);
  return (
    <div className="toasts" aria-live="polite">
      {items.map(t => <div key={t.id} className={`toast ${t.bad ? 'bad' : ''}`}>{t.bad ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}{t.msg}</div>)}
    </div>
  );
}
export const toast = (msg, bad = false) => push && push({ msg, bad });

/* ---------- chart tooltip ---------- */
export function ChartTip({ active, payload, label, unit = 'pcs', names = {} }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      {label != null && <b>{label}</b>}
      {payload.map(p => (
        <div key={p.dataKey}><i style={{ background: p.color || p.payload?.fill }} />{names[p.dataKey] || p.name}: <strong>{Number(p.value).toLocaleString('en-IN')} {unit}</strong></div>
      ))}
    </div>
  );
}
