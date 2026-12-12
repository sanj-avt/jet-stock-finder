import { useState } from 'react';
import { BookmarkCheck, Truck, Undo2, Clock, Boxes, ScanSearch } from 'lucide-react';
import { api, fmt, kg, ago, until, getName, setName } from '../api.js';
import { useAsync, Skeleton, ErrorBox, Empty, PageHead, Card, Kpi, Badge, Field, Banner, toast } from '../components/ui.jsx';
import { Swatch, Sheet } from '../components/stockops.jsx';
import { go } from '../App.jsx';

const STATUS = { active: ['brand', 'Held'], dispatched: ['green', 'Dispatched'], released: ['gray', 'Released'], expired: ['amber', 'Expired'] };

function DispatchSheet({ hold, onClose, onDone }) {
  const [by, setBy] = useState(getName());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go_ = async () => {
    setBusy(true); setErr('');
    try { const r = await api.dispatchHold(hold._id, by); if (by) setName(by); toast(`${r.movement.ref}: ${fmt(hold.qty)} pcs dispatched from rack ${hold.rack}`); onDone(); onClose(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={`Dispatch ${fmt(hold.qty)} pcs to ${hold.buyer || 'the buyer'}?`} sub={`${hold.design} · ${kg(hold.weightKg)} kg · ${hold.colour} from rack ${hold.rack}`} onClose={onClose}>
      <Banner tone="info">The buyer said yes. This logs the pieces out of storage and closes the hold. You can undo it in Movements for 15 minutes.</Banner>
      <Field label="Logged by" value={by} onChange={e => setBy(e.target.value)} placeholder="Your name" />
      {err && <Banner tone="err">{err}</Banner>}
      <div className="actions"><button className="btn btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={go_} disabled={busy}>{busy ? <span className="spin" /> : <Truck size={15} />} Log dispatch</button></div>
    </Sheet>
  );
}

/** Pieces promised to a buyer but not yet sent (on hand − held = free to offer). */
export default function Holds({ refreshMeta }) {
  const active = useAsync(() => api.holds('active'), []);
  const all = useAsync(() => api.holds('all'), []);
  const [disp, setDisp] = useState(null);
  const reload = () => { active.reload(); all.reload(); refreshMeta(); };
  const release = async h => { try { await api.releaseHold(h._id); toast(`Hold ${h.ref} released: ${fmt(h.qty)} pcs free again`); reload(); } catch (x) { toast(x.message, true); } };
  const rows = active.data || [];
  const soon = rows.filter(h => new Date(h.expiresAt) - Date.now() < 86400000).length;
  const closed = (all.data || []).filter(h => h.status !== 'active');

  return (
    <div className="page">
      <PageHead title="Holds" sub="Pieces promised to a buyer. They stay on the rack, but nobody else is offered them.">
        <button className="btn btn-primary" onClick={() => go('match')}><ScanSearch size={15} /> New buyer request</button>
      </PageHead>
      <div className="grid g-kpi">
        <Kpi label="Active holds" icon={BookmarkCheck} value={active.data ? rows.length : '–'} foot="waiting for the buyer" />
        <Kpi label="Pieces held" icon={Boxes} value={active.data ? fmt(rows.reduce((a, h) => a + h.qty, 0)) : '–'} foot="not offered to others" />
        <Kpi label="Ending within a day" icon={Clock} alert={soon > 0} value={active.data ? soon : '–'} foot="chase these buyers" />
        <Kpi label="Dispatched from holds" icon={Truck} value={all.data ? closed.filter(h => h.status === 'dispatched').length : '–'} foot="holds that became sales" />
      </div>
      <Card title="Active holds" sub="Dispatch when the buyer confirms; release if they say no" body={false}>
        {active.error ? <div className="card-body"><ErrorBox error={active.error} retry={active.reload} /></div> : !active.data ? <div className="card-body"><Skeleton h={34} n={3} /></div> :
          rows.length === 0 ? <Empty icon={BookmarkCheck}>No holds right now. Hold stock from a buyer request's results.</Empty> : (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="dt">
              <thead><tr><th>Buyer</th><th>Stock line</th><th>Rack</th><th className="r">Pieces</th><th>Ends</th><th></th></tr></thead>
              <tbody>
                {rows.map(h => (
                  <tr key={h._id}>
                    <td><span className="strong">{h.buyer || '—'}</span><span className="sub">{h.ref}{h.heldBy ? ` · by ${h.heldBy}` : ''} · {ago(h.createdAt)}</span></td>
                    <td><span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Swatch colour={h.colour} size={11} />{h.design}</span><span className="sub">{kg(h.weightKg)} kg · {h.colour}</span></td>
                    <td><a className="rack" href={`#/racks/${encodeURIComponent(h.rack)}`}>{h.rack}</a></td>
                    <td className="r strong tnum">{fmt(h.qty)}</td>
                    <td>{new Date(h.expiresAt) - Date.now() < 86400000 ? <Badge tone="amber">{until(h.expiresAt)}</Badge> : <span className="muted">{until(h.expiresAt)}</span>}</td>
                    <td className="r"><div className="inline-actions">
                      <button className="btn btn-ghost btn-sm" onClick={() => release(h)}><Undo2 size={14} /> Release</button>
                      <button className="btn btn-secondary btn-sm" onClick={() => setDisp(h)}><Truck size={14} /> Dispatch</button>
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title="Closed holds" sub="What happened to earlier holds" body={false}>
        {!all.data ? <div className="card-body"><Skeleton h={30} n={2} /></div> : closed.length === 0 ? <Empty>None yet.</Empty> : (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="dt">
              <thead><tr><th>Buyer</th><th>Stock line</th><th>Rack</th><th className="r">Pieces</th><th>Outcome</th><th className="r">When</th></tr></thead>
              <tbody>
                {closed.slice(0, 15).map(h => (
                  <tr key={h._id}>
                    <td className="strong">{h.buyer || '—'}<span className="sub">{h.ref}</span></td>
                    <td>{h.design}<span className="sub">{kg(h.weightKg)} kg · {h.colour}</span></td>
                    <td><span className="rack">{h.rack}</span></td>
                    <td className="r tnum">{fmt(h.qty)}</td>
                    <td><Badge tone={STATUS[h.status][0]}>{STATUS[h.status][1]}</Badge></td>
                    <td className="r muted">{ago(h.closedAt || h.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {disp && <DispatchSheet hold={disp} onClose={() => setDisp(null)} onDone={reload} />}
    </div>
  );
}
