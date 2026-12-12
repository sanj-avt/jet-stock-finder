import { useMemo, useState } from 'react';
import { ArrowLeft, ScanSearch, BookmarkPlus, Search, Shapes, Layers, Warehouse, Boxes, BookmarkCheck } from 'lucide-react';
import { api, fmt, kg, day, ago } from '../api.js';
import { useAsync, Skeleton, ErrorBox, Empty, PageHead, Card, Kpi, Badge, AgeBadge, AgeBar } from '../components/ui.jsx';
import { Swatch, HoldDialog } from '../components/stockops.jsx';
import { go } from '../App.jsx';

const initials = d => d.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

/** Every design as one product with its weight × colour variants (the Zoho "item group" idea). */
function DesignList({ meta }) {
  const ds = useAsync(() => api.designs(), []);
  const [q, setQ] = useState('');
  const [show, setShow] = useState('stock');
  const rows = (ds.data || []).filter(d => d.design.toLowerCase().includes(q.toLowerCase()))
    .filter(d => show === 'all' || (show === 'stock' ? d.pieces > 0 : d.aged > 0));
  const max = Math.max(1, ...(ds.data || []).map(d => d.pieces));
  return (
    <div className="page">
      <PageHead title="Designs" sub="Each design with its weight and colour variants, and where its stock sits.">
        <div className="search" style={{ minWidth: 220 }}><Search size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a design" aria-label="Find a design" /></div>
        <select value={show} onChange={e => setShow(e.target.value)} aria-label="Show" className="btn btn-secondary" style={{ paddingRight: 30 }}>
          <option value="stock">In stock</option><option value="aged">With aged stock</option><option value="all">All designs</option>
        </select>
      </PageHead>
      {ds.error ? <ErrorBox error={ds.error} retry={ds.reload} /> : !ds.data ? <div className="tiles">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} h={170} />)}</div> :
        rows.length === 0 ? <Card><Empty icon={Shapes}>No designs match.</Empty></Card> : (
        <div className="tiles">
          {rows.map(d => (
            <button key={d.design} className="tile" onClick={() => go('designs', null, d.design)}>
              <div className="tile-head">
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <div className="mark" style={{ width: 38, height: 38, fontSize: 12.5 }}>{initials(d.design)}</div>
                  <div><h3>{d.design}</h3><small>{d.variantsInStock} of {d.variants} variants in stock</small></div>
                </div>
                {d.aged ? <Badge tone="red">{d.aged} aged</Badge> : d.pieces ? <Badge tone="green">Fresh</Badge> : <Badge tone="gray">Empty</Badge>}
              </div>
              <div className="stackbar" title={`${fmt(d.pieces)} pcs`}><i style={{ width: `${(d.pieces / max) * 100}%`, background: 'var(--brand)' }} /></div>
              <div className="tile-stats">
                <div><b>{fmt(d.available)}</b><span>free pcs</span></div>
                <div><b>{d.lines}</b><span>stock lines</span></div>
                <div><b>{d.racks.length}</b><span>racks</span></div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div className="swatches">{d.colours.map(c => <Swatch key={c} colour={c} />)}</div>
                <div className="chips">{d.racks.slice(0, 4).map(r => <span key={r} className="rack">{r}</span>)}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function DesignDetail({ name, meta, refreshMeta }) {
  const st = useAsync(() => api.stock(), []);
  const mv = useAsync(() => api.movements(15, { design: name }), [name]);
  const [pick, setPick] = useState(null);   // {weightKg, colour}
  const [hold, setHold] = useState(null);
  const agedDays = meta?.rule.agedDays ?? 60;
  const lines = useMemo(() => (st.data || []).filter(l => l.design === name && l.onHand > 0), [st.data, name]);
  if (!meta) return <Skeleton h={300} />;
  if (!meta.lists.designs.includes(name)) return <div className="page"><a className="back" href="#/designs"><ArrowLeft size={14} /> Designs</a><Card><Empty icon={Shapes}>“{name}” is not in the design list.</Empty></Card></div>;

  const cell = (w, c) => lines.filter(l => l.weightKg === w && l.colour === c);
  const total = lines.reduce((a, l) => a + l.onHand, 0), free = lines.reduce((a, l) => a + l.available, 0), held = total - free;
  const shown = pick ? lines.filter(l => l.weightKg === pick.weightKg && l.colour === pick.colour) : lines;
  const colours = meta.lists.colours.map(c => c.name);

  return (
    <div className="page">
      <a className="back" href="#/designs"><ArrowLeft size={14} /> Designs</a>
      <div className="page-head">
        <div className="detail-head">
          <div className="big-mark">{initials(name)}</div>
          <div><h1 style={{ fontSize: 22 }}>{name}</h1><p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: 13.5 }}>{lines.length} stock lines across {new Set(lines.map(l => l.rack)).size} racks</p></div>
        </div>
        <div className="actions"><button className="btn btn-primary" onClick={() => go('match', { design: name, ...(pick ? { weightKg: pick.weightKg, colour: pick.colour } : {}) })}><ScanSearch size={15} /> Check a buyer request</button></div>
      </div>

      <div className="grid g-kpi">
        <Kpi label="On hand" icon={Boxes} value={st.data ? fmt(total) : '–'} foot="pieces in storage" />
        <Kpi label="Free to offer" icon={Layers} value={st.data ? fmt(free) : '–'} foot={held ? `${fmt(held)} held for buyers` : 'nothing held'} />
        <Kpi label="Variants in stock" icon={Shapes} value={st.data ? new Set(lines.map(l => `${l.weightKg}|${l.colour}`)).size : '–'} foot={`of ${meta.lists.weights.length * colours.length} weight × colour`} />
        <Kpi label="Aged lines" icon={Warehouse} alert={lines.some(l => l.aged)} value={st.data ? lines.filter(l => l.aged).length : '–'} foot={`over ${agedDays} days`} />
      </div>

      <Card title="Variants" sub="Free pieces for each weight and colour. Click a cell to see its racks." action={pick && <button className="btn btn-ghost btn-sm" onClick={() => setPick(null)}>Show all</button>}>
        {!st.data ? <Skeleton h={200} /> : (
          <div className="matrix-wrap">
            <table className="matrix">
              <thead><tr><th className="row" />{colours.map(c => <th key={c}><span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Swatch colour={c} size={11} />{c}</span></th>)}</tr></thead>
              <tbody>
                {meta.lists.weights.map(w => (
                  <tr key={w}>
                    <th className="row">{kg(w)} kg</th>
                    {colours.map(c => {
                      const ls = cell(w, c);
                      if (!ls.length) return <td key={c} className="nil">·</td>;
                      const on = pick && pick.weightKg === w && pick.colour === c;
                      return (
                        <td key={c} className={`has ${ls.some(l => l.aged) ? 'aged' : ''}`} style={on ? { boxShadow: 'inset 0 0 0 2px var(--brand)' } : null}
                            onClick={() => setPick(on ? null : { weightKg: w, colour: c })} title={ls.map(l => `Rack ${l.rack}: ${l.available} free`).join('\n')}>
                          <b>{fmt(ls.reduce((a, l) => a + l.available, 0))}</b>
                          <small>{ls.map(l => l.rack).join(' · ')}</small>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="legend-inline" style={{ marginTop: 10 }}><span><i style={{ background: 'var(--brand-100)' }} />In stock</span><span><i style={{ background: '#F6C9D3' }} />Has aged stock</span><span><i style={{ background: 'var(--border)' }} />None</span></div>
      </Card>

      <div className="grid g-3-1">
        <Card title={pick ? `${kg(pick.weightKg)} kg · ${pick.colour} by rack` : 'Stock by rack'} sub="Hold pieces for a buyer straight from here" body={false}>
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="dt">
              <thead><tr><th>Rack</th><th>Variant</th><th className="r">On hand</th><th className="r">Free</th><th>Time in storage</th><th></th></tr></thead>
              <tbody>
                {shown.map(l => (
                  <tr key={l.rack + l.weightKg + l.colour}>
                    <td><a className="rack" href={`#/racks/${encodeURIComponent(l.rack)}`}>{l.rack}</a></td>
                    <td><span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Swatch colour={l.colour} size={11} />{kg(l.weightKg)} kg · {l.colour}</span></td>
                    <td className="r tnum">{fmt(l.onHand)}</td>
                    <td className="r strong tnum">{fmt(l.available)}{l.held ? <span className="sub" style={{ color: 'var(--amber)' }}>{fmt(l.held)} held</span> : null}</td>
                    <td><AgeBar days={l.days} agedDays={agedDays} /></td>
                    <td className="r">{l.available > 0 && <button className="btn btn-secondary btn-sm" onClick={() => setHold(l)}><BookmarkPlus size={14} /> Hold</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="History" sub="Latest runs, dispatches and moves" body={false}>
          <div style={{ paddingTop: 8 }}>
            {!mv.data ? <div className="card-body"><Skeleton h={34} n={5} /></div> : mv.data.length === 0 ? <Empty>No movements yet.</Empty> :
              mv.data.slice(0, 8).map(m => (
                <div className="list-row" key={m._id}>
                  <span className="rack">{m.rack}</span>
                  <div className="grow"><b>{m.transfer ? 'Moved' : m.type === 'IN' ? 'Run in' : 'Dispatched'} · {fmt(m.qty)} pcs</b><small>{kg(m.weightKg)} kg · {m.colour} · {ago(m.date)}</small></div>
                  {m.transfer ? <Badge tone="brand">Move</Badge> : m.type === 'IN' ? <Badge tone="green">In</Badge> : <Badge tone="red">Out</Badge>}
                </div>
              ))}
          </div>
        </Card>
      </div>
      {hold && <HoldDialog line={hold} onClose={() => setHold(null)} onDone={() => { st.reload(); refreshMeta(); }} />}
    </div>
  );
}

export default function Designs({ meta, refreshMeta, sub }) {
  return sub ? <DesignDetail name={sub} meta={meta} refreshMeta={refreshMeta} /> : <DesignList meta={meta} />;
}
