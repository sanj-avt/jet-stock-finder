import { useState } from 'react';
import { ArrowLeft, Printer, QrCode, BookmarkPlus, Warehouse, Boxes, Hourglass, Layers } from 'lucide-react';
import { api, fmt, kg, ago } from '../api.js';
import { useAsync, Skeleton, ErrorBox, Empty, PageHead, Card, Kpi, Badge, AgeBadge, AgeBar } from '../components/ui.jsx';
import { Swatch, HoldDialog, QrImg, rackUrl } from '../components/stockops.jsx';
import { go } from '../App.jsx';

/** Racks as places, like folders in Sortly: what is on each one, and a QR label to find it. */
function RackList({ meta }) {
  const rk = useAsync(() => api.racks(), []);
  const st = useAsync(() => api.stock(), []);
  const max = Math.max(1, ...(rk.data || []).map(r => r.pieces));
  const agedDays = meta?.rule.agedDays ?? 60;
  return (
    <div className="page">
      <PageHead title="Racks" sub="Every storage rack, what is on it, and how long it has been there.">
        <button className="btn btn-secondary" onClick={() => go('labels')}><QrCode size={15} /> Print rack labels</button>
      </PageHead>
      {rk.error ? <ErrorBox error={rk.error} retry={rk.reload} /> : !rk.data ? <div className="tiles">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={200} />)}</div> : (
        <div className="tiles">
          {rk.data.map(r => {
            const lines = (st.data || []).filter(l => l.rack === r.rack && l.onHand > 0).sort((a, b) => b.onHand - a.onHand);
            const top = Math.max(1, ...lines.map(l => l.onHand));
            return (
              <button key={r.rack} className="tile rack-tile" onClick={() => go('racks', null, r.rack)}>
                <div className="tile-head">
                  <div><div className="rack-id">{r.rack}</div><small>{r.lastMove ? `Last movement ${ago(r.lastMove)}` : 'No movements yet'}</small></div>
                  {r.aged ? <Badge tone="red">{r.aged} aged</Badge> : r.pieces ? <Badge tone="green">Fresh</Badge> : <Badge tone="gray">Empty</Badge>}
                </div>
                <div className="rack-fill" title="One bar per stock line, height = pieces">
                  {lines.length ? lines.map(l => (
                    <i key={l.design + l.weightKg + l.colour} title={`${l.design} ${kg(l.weightKg)} kg ${l.colour}: ${l.onHand} pcs, ${l.days}d`}
                       style={{ height: `${Math.max(8, (l.onHand / top) * 100)}%`, background: l.days > agedDays ? 'var(--red)' : l.days > agedDays / 2 ? '#E39A2C' : 'var(--brand)' }} />
                  )) : <span className="muted" style={{ margin: 'auto', fontSize: 12 }}>Empty</span>}
                </div>
                <div className="tile-stats">
                  <div><b>{fmt(r.pieces)}</b><span>pieces</span></div>
                  <div><b>{r.designs}</b><span>designs</span></div>
                  <div><b>{r.oldest ? `${r.oldest}d` : '–'}</b><span>oldest</span></div>
                </div>
                <div className="stackbar" title={`${Math.round((r.pieces / max) * 100)}% of the fullest rack`}>
                  <i style={{ width: `${(r.pieces / max) * 100}%`, background: 'var(--brand)' }} />
                </div>
              </button>
            );
          })}
        </div>
      )}
      <div className="legend-inline"><span><i style={{ background: 'var(--brand)' }} />Fresh</span><span><i style={{ background: '#E39A2C' }} />Ageing</span><span><i style={{ background: 'var(--red)' }} />Aged (over {agedDays} days)</span></div>
    </div>
  );
}

function RackDetail({ rack, meta, refreshMeta }) {
  const st = useAsync(() => api.stock(), []);
  const mv = useAsync(() => api.movements(12, { rack }), [rack]);
  const [hold, setHold] = useState(null);
  const agedDays = meta?.rule.agedDays ?? 60;
  if (!meta) return <Skeleton h={300} />;
  if (!meta.lists.racks.includes(rack)) return <div className="page"><a className="back" href="#/racks"><ArrowLeft size={14} /> Racks</a><Card><Empty icon={Warehouse}>Rack “{rack}” is not in the rack list.</Empty></Card></div>;
  const lines = (st.data || []).filter(l => l.rack === rack && l.onHand > 0).sort((a, b) => (b.days ?? 0) - (a.days ?? 0));
  const total = lines.reduce((a, l) => a + l.onHand, 0), free = lines.reduce((a, l) => a + l.available, 0);
  return (
    <div className="page">
      <a className="back" href="#/racks"><ArrowLeft size={14} /> Racks</a>
      <div className="page-head">
        <div className="detail-head"><div className="big-mark">{rack}</div><div><h1 style={{ fontSize: 22 }}>Rack {rack}</h1><p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: 13.5 }}>Oldest stock first: offer from the top of this list.</p></div></div>
      </div>
      <div className="grid g-kpi">
        <Kpi label="Pieces on this rack" icon={Boxes} value={st.data ? fmt(total) : '–'} foot={`${lines.length} stock lines`} />
        <Kpi label="Free to offer" icon={Layers} value={st.data ? fmt(free) : '–'} foot={total - free ? `${fmt(total - free)} held for buyers` : 'nothing held'} />
        <Kpi label="Aged lines" icon={Hourglass} alert={lines.some(l => l.aged)} value={st.data ? lines.filter(l => l.aged).length : '–'} foot={`over ${agedDays} days`} />
        <div className="card kpi no-print qr-kpi">
          <div className="qr-card"><QrImg text={rackUrl(rack)} size={240} alt={`QR code that opens rack ${rack}`} />
            <div><div className="kpi-label">Rack label</div><p className="muted" style={{ fontSize: 12, margin: '4px 0 8px' }}>Stick it on the rack. Scanning it with a phone camera opens this page.</p>
              <button className="btn btn-secondary btn-sm" onClick={() => go('labels', { rack })}><Printer size={14} /> Print</button></div>
          </div>
        </div>
      </div>
      <div className="grid g-3-1">
        <Card title="On this rack" sub="Hold pieces for a buyer, or open the design" body={false}>
          {!st.data ? <div className="card-body"><Skeleton h={34} n={5} /></div> : lines.length === 0 ? <Empty icon={Warehouse}>This rack is empty.</Empty> : (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="dt">
                <thead><tr><th>Design</th><th>Variant</th><th className="r">Free</th><th>Time in storage</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {lines.map(l => (
                    <tr key={l.design + l.weightKg + l.colour}>
                      <td><a className="strong link" href={`#/designs/${encodeURIComponent(l.design)}`}>{l.design}</a></td>
                      <td><span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Swatch colour={l.colour} size={11} />{kg(l.weightKg)} kg · {l.colour}</span></td>
                      <td className="r strong tnum">{fmt(l.available)}{l.held ? <span className="sub" style={{ color: 'var(--amber)' }}>{fmt(l.held)} held</span> : null}</td>
                      <td><AgeBar days={l.days} agedDays={agedDays} /></td>
                      <td><AgeBadge days={l.days} agedDays={agedDays} /></td>
                      <td className="r">{l.available > 0 && <button className="btn btn-secondary btn-sm" onClick={() => setHold(l)}><BookmarkPlus size={14} /> Hold</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        <Card title="Rack activity" sub="Latest movements here" body={false}>
          <div style={{ paddingTop: 8 }}>
            {!mv.data ? <div className="card-body"><Skeleton h={34} n={5} /></div> : mv.data.length === 0 ? <Empty>No movements yet.</Empty> :
              mv.data.slice(0, 8).map(m => (
                <div className="list-row" key={m._id}>
                  <div className="grow"><b>{m.design}</b><small>{kg(m.weightKg)} kg · {m.colour} · {ago(m.date)}</small></div>
                  <div className="end"><b>{m.type === 'IN' ? '+' : '−'}{fmt(m.qty)}</b><small>{m.transfer ? 'move' : m.type === 'IN' ? 'run' : 'dispatch'}</small></div>
                </div>
              ))}
          </div>
        </Card>
      </div>
      {hold && <HoldDialog line={hold} onClose={() => setHold(null)} onDone={() => { st.reload(); refreshMeta(); }} />}
    </div>
  );
}

export default function Racks({ meta, refreshMeta, sub }) {
  return sub ? <RackDetail rack={sub} meta={meta} refreshMeta={refreshMeta} /> : <RackList meta={meta} />;
}
