import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutDashboard, Boxes, ScanSearch, ArrowLeftRight, Hourglass, Settings as SettingsIcon, Search, Lock, ChevronRight, Package } from 'lucide-react';
import { api, setCode, kg, fmt } from './api.js';
import { Toaster, ErrorBox, Field, Banner } from './components/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Stock from './pages/Stock.jsx';
import Match from './pages/Match.jsx';
import Log from './pages/Log.jsx';
import Aged from './pages/Aged.jsx';
import Settings from './pages/Settings.jsx';

export const PAGES = [
  { id: 'home', label: 'Overview', icon: LayoutDashboard, C: Dashboard, group: 'Operations' },
  { id: 'stock', label: 'Inventory', icon: Boxes, C: Stock, group: 'Operations' },
  { id: 'match', label: 'Buyer requests', short: 'Requests', icon: ScanSearch, C: Match, group: 'Operations' },
  { id: 'log', label: 'Movements', icon: ArrowLeftRight, C: Log, group: 'Operations' },
  { id: 'aged', label: 'Aged surplus', short: 'Aged', icon: Hourglass, C: Aged, group: 'Insights' },
  { id: 'settings', label: 'Settings', icon: SettingsIcon, C: Settings, group: 'Admin', desktopOnly: true }
];

const parseHash = () => {
  const [path, query = ''] = window.location.hash.replace(/^#\/?/, '').split('?');
  return { id: PAGES.some(p => p.id === path) ? path : 'home', params: Object.fromEntries(new URLSearchParams(query)) };
};
export const go = (id, params) => { window.location.hash = `#/${id}${params ? '?' + new URLSearchParams(params) : ''}`; };

function Gate({ onOk }) {
  const [code, setC] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.login(code); setCode(code); onOk(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="gate">
      <form className="card gate-card" onSubmit={submit}>
        <div className="mark" style={{ width: 44, height: 44, fontSize: 14 }}>JET</div>
        <div><h1>Sign in to Stock Finder</h1><p>Jindal Ecotex storage. Enter your team access code.</p></div>
        <Field label="Access code" type="password" autoFocus value={code} onChange={e => setC(e.target.value)} autoComplete="current-password" />
        {err && <Banner tone="err">{err}</Banner>}
        <button className="btn btn-primary btn-block" disabled={busy || !code}><Lock size={15} /> {busy ? 'Checking…' : 'Continue'}</button>
      </form>
    </div>
  );
}

/** Cmd/Ctrl+K: jump to a page or search stock. */
function Palette({ open, onClose, meta }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const ref = useRef(null);
  useEffect(() => { if (open) { setQ(''); setI(0); setTimeout(() => ref.current?.focus(), 10); } }, [open]);
  const items = useMemo(() => {
    const s = q.toLowerCase().trim();
    const pages = PAGES.filter(p => !s || p.label.toLowerCase().includes(s)).map(p => ({ group: 'Pages', label: p.label, icon: p.icon, run: () => go(p.id) }));
    const designs = (meta?.lists.designs || []).filter(d => s && d.toLowerCase().includes(s))
      .map(d => ({ group: 'Designs', label: d, icon: Package, hint: 'Show in inventory', run: () => go('stock', { q: d }) }));
    const racks = (meta?.lists.racks || []).filter(r => s && `rack ${r}`.toLowerCase().includes(s))
      .map(r => ({ group: 'Racks', label: `Rack ${r}`, icon: Boxes, hint: 'Show in inventory', run: () => go('stock', { rack: r }) }));
    const search = s ? [{ group: 'Search', label: `Search inventory for “${q}”`, icon: Search, run: () => go('stock', { q }) }] : [];
    return [...pages, ...designs, ...racks, ...search];
  }, [q, meta]);
  if (!open) return null;
  const run = it => { it.run(); onClose(); };
  let lastGroup = null;
  return (
    <div className="palette-back" onMouseDown={onClose}>
      <div className="palette" onMouseDown={e => e.stopPropagation()}>
        <div className="p-search"><Search size={18} />
          <input ref={ref} value={q} onChange={e => { setQ(e.target.value); setI(0); }} placeholder="Jump to a page, design or rack…"
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI(x => Math.min(items.length - 1, x + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI(x => Math.max(0, x - 1)); }
              if (e.key === 'Enter' && items[i]) run(items[i]);
              if (e.key === 'Escape') onClose();
            }} />
          <kbd>Esc</kbd>
        </div>
        <ul>
          {items.map((it, k) => {
            const head = it.group !== lastGroup ? <div className="p-group">{it.group}</div> : null;
            lastGroup = it.group;
            const I = it.icon;
            return (
              <div key={it.group + it.label}>{head}
                <li className={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => run(it)}><I size={16} />{it.label}{it.hint && <small>{it.hint}</small>}</li>
              </div>
            );
          })}
          {!items.length && <div className="p-group" style={{ textTransform: 'none' }}>No results</div>}
        </ul>
      </div>
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState(parseHash());
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);
  const [locked, setLocked] = useState(false);
  const [palette, setPalette] = useState(false);

  const loadMeta = useCallback(async () => {
    try { setMeta(await api.meta()); setError(null); setLocked(false); }
    catch (e) { if (e.status === 401) setLocked(true); else setError(e); }
  }, []);
  useEffect(() => { loadMeta(); }, [loadMeta]);
  useEffect(() => {
    const on = () => { setRoute(parseHash()); window.scrollTo(0, 0); };
    const key = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); } };
    window.addEventListener('hashchange', on); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('hashchange', on); window.removeEventListener('keydown', key); };
  }, []);

  if (locked) return <Gate onOk={loadMeta} />;
  const page = PAGES.find(p => p.id === route.id);
  const Current = page.C;
  const groups = [...new Set(PAGES.map(p => p.group))];
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="org"><div className="mark">JET</div><div><b>Stock Finder</b><small>Jindal Ecotex</small></div></div>
        <nav className="nav">
          {groups.map(g => (
            <div key={g}>
              <div className="nav-group">{g}</div>
              {PAGES.filter(p => p.group === g).map(p => {
                const I = p.icon;
                return (
                  <a key={p.id} href={`#/${p.id}`} className={route.id === p.id ? 'on' : ''}>
                    <I size={17} /> {p.label}
                    {p.id === 'aged' && meta?.summary.aged ? <span className="count">{meta.summary.aged}</span> : null}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <b>Main storage</b>
          <span>{meta ? `${fmt(meta.summary.pieces)} pcs across ${meta.lists.racks.length} racks` : 'Loading…'}</span>
          <div className="env">Prototype · synthetic data</div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="org"><div className="mark">JET</div><div><b>Stock Finder</b><small>{page.label}</small></div></div>
          <div className="crumbs">Jindal Ecotex <ChevronRight size={14} /> <b>{page.label}</b></div>
          <button className="top-search" onClick={() => setPalette(true)}><Search size={15} /><span>Search designs, racks, pages…</span><kbd>{isMac ? '⌘' : 'Ctrl'} K</kbd></button>
          <a className="avatar" href="#/settings" title="Settings">G8</a>
        </header>
        <div className="content">
          {error ? <ErrorBox error={error} retry={loadMeta} />
            : <Current meta={meta} refreshMeta={loadMeta} params={route.params} />}
        </div>
      </div>

      <nav className="tabbar">
        {PAGES.filter(p => !p.desktopOnly).map(p => {
          const I = p.icon;
          return <a key={p.id} href={`#/${p.id}`} className={route.id === p.id ? 'on' : ''}><I size={21} /><span>{p.short || p.label}</span></a>;
        })}
      </nav>
      <Palette open={palette} onClose={() => setPalette(false)} meta={meta} />
      <Toaster />
    </div>
  );
}
