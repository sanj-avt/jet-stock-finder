import { useMemo, useState } from 'react';
import { api, fmt, kg, day } from '../api.js';
import { useAsync, Skeleton, ErrorBox, Icon, Empty } from '../components/ui.jsx';

const SORTS = {
  design: (a, b) => a.design.localeCompare(b.design) || a.weightKg - b.weightKg || b.onHand - a.onHand,
  pieces: (a, b) => b.onHand - a.onHand,
  oldest: (a, b) => (b.days ?? -1) - (a.days ?? -1),
  rack: (a, b) => a.rack.localeCompare(b.rack) || a.design.localeCompare(b.design)
};

export default function Stock({ meta }) {
  const st = useAsync(() => api.stock(), []);
  const [q, setQ] = useState('');
  const [w, setW] = useState('All');
  const [c, setC] = useState('All');
  const [r, setR] = useState('All');
  const [sort, setSort] = useState('design');

  const lists = meta?.lists;
  const rows = useMemo(() => {
    if (!st.data) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return st.data.filter(l => l.onHand > 0)
      .filter(l => (w === 'All' || kg(l.weightKg) === w) && (c === 'All' || l.colour === c) && (r === 'All' || l.rack === r))
      .filter(l => { const hay = `${l.design} ${l.colour} ${l.rack} ${kg(l.weightKg)}`.toLowerCase(); return words.every(x => hay.includes(x)); })
      .sort(SORTS[sort]);
  }, [st.data, q, w, c, r, sort]);
  const total = rows.reduce((a, l) => a + l.onHand, 0);

  const Chips = ({ value, set, options, all, fmtOpt = x => x }) => (
    <div className="chips">
      {['All', ...options].map(o => (
        <button key={o} className={`chip ${value === o ? 'on' : ''}`} onClick={() => set(o)}>{o === 'All' ? all : fmtOpt(o)}</button>
      ))}
    </div>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Stock</h1><p className="muted">Everything in storage, worked out from every logged run and dispatch.</p></div>
        <div className="actions"><a className="btn ghost" href={api.csvUrl()} download><Icon name="download" size={18} /> Export CSV</a></div>
      </div>

      <div className="card filters">
        <div className="search">
          <Icon name="search" size={18} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search design, colour or rack" aria-label="Search stock" />
          {q && <button className="icon-btn" onClick={() => setQ('')} aria-label="Clear search"><Icon name="x" size={16} /></button>}
        </div>
        {lists && <>
          <Chips value={w} set={setW} options={lists.weights.map(kg)} all="All weights" fmtOpt={x => `${x} kg`} />
          <Chips value={c} set={setC} options={lists.colours.map(x => x.name)} all="All colours" />
          <Chips value={r} set={setR} options={lists.racks} all="All racks" fmtOpt={x => `Rack ${x}`} />
        </>}
      </div>

      <div className="row-head">
        <p className="muted small">{rows.length} stock lines · {fmt(total)} pcs</p>
        <label className="sort">Sort
          <select value={sort} onChange={e => setSort(e.target.value)}>
            <option value="design">Design</option><option value="pieces">Most pieces</option>
            <option value="oldest">Longest in storage</option><option value="rack">Rack</option>
          </select>
        </label>
      </div>

      {st.error ? <ErrorBox error={st.error} retry={st.reload} /> : !st.data ? <Skeleton h={64} n={6} /> :
        rows.length === 0 ? <Empty>Nothing in storage matches that.</Empty> : (
        <>
          <table className="table desktop-only">
            <thead><tr><th>Rack</th><th>Design</th><th>Weight</th><th>Colour</th><th className="r">On hand</th><th>In since</th><th className="r">Days</th><th></th></tr></thead>
            <tbody>
              {rows.map(l => (
                <tr key={l.design + l.weightKg + l.colour + l.rack}>
                  <td><span className="rack sm">{l.rack}</span></td><td><b>{l.design}</b></td><td>{kg(l.weightKg)} kg</td><td>{l.colour}</td>
                  <td className="r"><b>{fmt(l.onHand)}</b></td><td>{day(l.firstIn)}</td><td className="r">{l.days ?? ''}</td>
                  <td>{l.aged && <span className="tag aged">AGED</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mobile-only">
            {rows.map(l => (
              <div className="card line" key={l.design + l.weightKg + l.colour + l.rack}>
                <div className="rack">{l.rack}</div>
                <div className="grow"><b>{l.design}{l.aged && <span className="tag aged">AGED</span>}</b><small>{kg(l.weightKg)} kg · {l.colour}{l.days != null && ` · ${l.days} days`}</small></div>
                <div className="num"><b>{fmt(l.onHand)}</b><small>pcs</small></div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
