import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { BookmarkPlus, X } from 'lucide-react';
import { api, fmt, kg, getName, setName } from '../api.js';
import { Field, Banner, toast } from './ui.jsx';

/* ---------- colours: a swatch for each blanket colour ---------- */
const KNOWN = { maroon: '#7B1E2E', red: '#C62828', navy: '#1F2F5C', beige: '#D9C7A7', grey: '#9A9AA0', gray: '#9A9AA0',
                black: '#222', white: '#F4F4F4', green: '#2E7D4F', blue: '#2F5DA8', cream: '#EFE6CF', brown: '#6D4C35', pink: '#D86A8B' };
export function colourHex(name = '') {
  const k = name.toLowerCase().trim();
  if (KNOWN[k]) return KNOWN[k];
  let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 50%)`;
}
export const Swatch = ({ colour, size = 14 }) => <span className="swatch" title={colour} style={{ background: colourHex(colour), width: size, height: size }} />;

/* ---------- small modal ---------- */
export function Sheet({ title, sub, onClose, children }) {
  useEffect(() => {
    const k = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-back" onMouseDown={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onMouseDown={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Hold pieces of one stock line for a buyer, so nobody else offers them. */
export function HoldDialog({ line, buyer = '', qty, onClose, onDone }) {
  const free = line.available ?? line.onHand;
  const [f, setF] = useState({ buyer, qty: String(Math.min(qty || free, free)), days: '3', heldBy: getName() });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api.hold({ ...line, qty: Number(f.qty), buyer: f.buyer, days: Number(f.days), heldBy: f.heldBy });
      if (f.heldBy) setName(f.heldBy);
      toast(`${fmt(f.qty)} pcs held in rack ${line.rack} for ${f.buyer || 'the buyer'}`);
      onDone?.(r); onClose();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={`Hold stock in rack ${line.rack}`} sub={`${line.design} · ${kg(line.weightKg)} kg · ${line.colour} · ${fmt(free)} pcs free`} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <Field label="Buyer" value={f.buyer} onChange={e => setF(x => ({ ...x, buyer: e.target.value }))} placeholder="Who are these for?" autoFocus />
        <div className="row2">
          <Field label="Pieces to hold" type="number" min="1" max={free} inputMode="numeric" value={f.qty} onChange={e => setF(x => ({ ...x, qty: e.target.value }))} />
          <label className="field"><span>Hold for</span>
            <select value={f.days} onChange={e => setF(x => ({ ...x, days: e.target.value }))}>
              {[1, 2, 3, 5, 7, 14].map(d => <option key={d} value={d}>{d} {d === 1 ? 'day' : 'days'}</option>)}
            </select>
          </label>
        </div>
        <Field label="Held by" value={f.heldBy} onChange={e => setF(x => ({ ...x, heldBy: e.target.value }))} placeholder="Your name" />
        <Banner tone="info">Held pieces stay on the rack but are not offered to other buyers. The hold ends by itself after {f.days} {f.days === '1' ? 'day' : 'days'}.</Banner>
        {err && <Banner tone="err">{err}</Banner>}
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !(Number(f.qty) > 0)}>{busy ? <span className="spin" /> : <BookmarkPlus size={15} />} Hold {fmt(f.qty || 0)} pcs</button>
        </div>
      </form>
    </Sheet>
  );
}

/* ---------- QR code for a rack: scanning it opens the rack in the app ---------- */
export const rackUrl = rack => `${window.location.origin}/#/racks/${encodeURIComponent(rack)}`;
export function QrImg({ text, size = 240, alt }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(text, { margin: 1, width: size, errorCorrectionLevel: 'M', color: { dark: '#17141D', light: '#FFFFFF' } })
      .then(u => live && setSrc(u)).catch(() => {});
    return () => { live = false; };
  }, [text, size]);
  return src ? <img src={src} alt={alt || `QR code for ${text}`} /> : <div className="skeleton" style={{ width: 112, height: 112 }} />;
}
