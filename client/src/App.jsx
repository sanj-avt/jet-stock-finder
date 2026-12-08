import { useCallback, useEffect, useState } from 'react';
import { api, setCode, fmt } from './api.js';
import { Icon, Toaster, ErrorBox } from './components/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Stock from './pages/Stock.jsx';
import Match from './pages/Match.jsx';
import Log from './pages/Log.jsx';
import Aged from './pages/Aged.jsx';
import Settings from './pages/Settings.jsx';

const PAGES = [
  { id: 'home', label: 'Overview', icon: 'home', C: Dashboard },
  { id: 'stock', label: 'Stock', icon: 'stock', C: Stock },
  { id: 'match', label: 'Buyer request', short: 'Request', icon: 'match', C: Match },
  { id: 'log', label: 'Log movement', short: 'Log', icon: 'log', C: Log },
  { id: 'aged', label: 'Aged surplus', short: 'Aged', icon: 'aged', C: Aged },
  { id: 'settings', label: 'Settings', icon: 'settings', C: Settings, desktopOnly: true }
];

const pageFromHash = () => {
  const id = window.location.hash.replace('#/', '');
  return PAGES.some(p => p.id === id) ? id : 'home';
};

function Gate({ onOk }) {
  const [code, setC] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.login(code); setCode(code); onOk(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="gate">
      <form className="card gate-card" onSubmit={submit}>
        <div className="logo big">JET</div>
        <h1>Stock Finder</h1>
        <p className="muted">Jindal Ecotex · enter the team access code</p>
        <label className="field"><span>Access code</span>
          <input type="password" autoFocus value={code} onChange={e => setC(e.target.value)} autoComplete="current-password" />
        </label>
        {err && <div className="banner bad">{err}</div>}
        <button className="btn" disabled={busy || !code}><Icon name="lock" size={18} /> {busy ? 'Checking…' : 'Open'}</button>
      </form>
    </div>
  );
}

export default function App() {
  const [page, setPage] = useState(pageFromHash());
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);
  const [locked, setLocked] = useState(false);

  const loadMeta = useCallback(async () => {
    try { setMeta(await api.meta()); setError(null); setLocked(false); }
    catch (e) { if (e.status === 401) setLocked(true); else setError(e); }
  }, []);

  useEffect(() => { loadMeta(); }, [loadMeta]);
  useEffect(() => {
    const on = () => { setPage(pageFromHash()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  if (locked) return <Gate onOk={loadMeta} />;
  const Current = PAGES.find(p => p.id === page).C;
  const s = meta?.summary;

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><div className="logo">JET</div><div><b>Stock Finder</b><small>Jindal Ecotex</small></div></div>
        <nav>
          {PAGES.map(p => (
            <a key={p.id} href={`#/${p.id}`} className={page === p.id ? 'on' : ''}>
              <Icon name={p.icon} /> {p.label}
              {p.id === 'aged' && s?.aged ? <em>{s.aged}</em> : null}
            </a>
          ))}
        </nav>
        <div className="side-foot">Group 8 prototype<br />MG-UY 2024 · synthetic data</div>
      </aside>

      <main>
        <header className="top">
          <div className="brand mobile-only">
            <div className="logo">JET</div><div><b>Stock Finder</b><small>Jindal Ecotex</small></div>
            <a href="#/settings" className="gear" aria-label="Settings"><Icon name="settings" size={20} /></a>
          </div>
          <div className="top-note desktop-only">Jindal Ecotex storage · Group 8 prototype · synthetic data</div>
          <div className="stats">
            <div><b>{s ? fmt(s.pieces) : '–'}</b><span>pieces in storage</span></div>
            <div><b>{s ? s.lines : '–'}</b><span>stock lines</span></div>
            <div className="warn"><b>{s ? s.aged : '–'}</b><span>aged surplus</span></div>
          </div>
        </header>
        <div className="content">
          {error ? <ErrorBox error={error} retry={loadMeta} /> : <Current meta={meta} refreshMeta={loadMeta} go={id => (window.location.hash = `#/${id}`)} />}
        </div>
      </main>

      <nav className="tabs">
        {PAGES.filter(p => !p.desktopOnly).map(p => (
          <a key={p.id} href={`#/${p.id}`} className={page === p.id ? 'on' : ''}>
            <Icon name={p.icon} size={22} /><span>{p.short || p.label}</span>
          </a>
        ))}
      </nav>
      <Toaster />
    </div>
  );
}
