import { useEffect, useMemo, useState } from 'react';
import { Search, Download, X, ChevronLeft, ChevronRight, PackageSearch } from 'lucide-react';
import { api, fmt, kg, day } from '../api.js';
import { useAsync, Skeleton, ErrorBox, Empty, PageHead, Th, AgeBadge, AgeBar } from '../components/ui.jsx';
import { Swatch } from '../components/stockops.jsx';

const PER_PAGE = 12;
const cmp = {
  rack: (a, b) => a.rack.localeCompare(b.rack) || a.design.localeCompare(b.design),
  design: (a, b) => a.design.localeCompare(b.design) || a.weightKg - b.weightKg || a.colour.localeCompare(b.colour),
  weightKg: (a, b) => a.weightKg - b.weightKg,
  colour: (a, b) => a.colour.localeCompare(b.colour),
  onHand: (a, b) => a.onHand - b.onHand,
  available: (a, b) => a.available - b.available,
  days: (a, b) => (a.days ?? -1) - (b.days ?? -1)
};

export default function Stock({ meta, params }) {
  const st = useAsync(() => api.stock(), []);
  const [q, setQ] = useState(params?.q || '');
  const [w, setW] = useState('');
  const [c, setC] = useState('');
  const [r, setR] = useState(params?.rack || '');
  const [age, setAge] = useState('');
  const [sort, setSort] = useState({ key: 'design', dir: 'asc' });
  const [page, setPage] = useState(0);
  useEffect(() => { setQ(params?.q || ''); setR(params?.rack || ''); }, [params?.q, params?.rack]);
  useEffect(() => setPage(0), [q, w, c, r, age, sort]);

  const agedDays = meta?.rule.agedDays ?? 60;
  const rows = useMemo(() => {
    if (!st.data) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const out = st.data.filter(l => l.onHand > 0)
      .filter(l => (!w || kg(l.weightKg) === w) && (!c || l.colour === c) && (!r || l.rack === r))
      .filter(l => !age || (age === 'aged' ? l.days > agedDays : age === 'ageing' ? l.days > agedDays / 2 && l.days <= agedDays : l.days <= agedDays / 2))
      .filter(l => { const hay = `${l.design} ${l.colour} rack ${l.rack} ${kg(l.weightKg)}`.toLowerCase(); return words.every(x => hay.includes(x)); });
    out.sort(cmp[sort.key]);
    if (sort.dir === 'desc') out.reverse();
    return out;
  }, [st.data, q, w, c, r, age, sort, agedDays]);
  const total = rows.reduce((a, l) => a + l.onHand, 0);
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const shown = rows.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
  const filtered = q || w || c || r || age;
  const clear = () => { setQ(''); setW(''); setC(''); setR(''); setAge(''); };
  const lists = meta?.lists;
  const key = l => l.design + l.weightKg + l.colour + l.rack;

  return (
    <div className="page">
      <PageHead title="Inventory" sub="Stock on hand by design, weight, colour and rack, worked out from every logged run and dispatch.">
        <a className="btn btn-secondary" href={api.csvUrl()} download><Download size={15} /> Export CSV</a>
      </PageHead>

      <section className="card">
        <div className="toolbar">
          <div className="search"><Search size={15} />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search design, colour or rack" aria-label="Search inventory" />
          </div>
          {lists && <>
            <select value={w} onChange={e => setW(e.target.value)} aria-label="Weight"><option value="">All weights</option>{lists.weights.map(x => <option key={x} value={kg(x)}>{kg(x)} kg</option>)}</select>
            <select value={c} onChange={e => setC(e.target.value)} aria-label="Colour"><option value="">All colours</option>{lists.colours.map(x => <option key={x.name}>{x.name}</option>)}</select>
            <select value={r} onChange={e => setR(e.target.value)} aria-label="Rack"><option value="">All racks</option>{lists.racks.map(x => <option key={x} value={x}>Rack {x}</option>)}</select>
            <select value={age} onChange={e => setAge(e.target.value)} aria-label="Age"><option value="">Any age</option><option value="fresh">Fresh</option><option value="ageing">Ageing</option><option value="aged">Aged</option></select>
          </>}
          {filtered && <button className="btn btn-ghost btn-sm" onClick={clear}><X size={14} /> Clear</button>}
        </div>

        {st.error ? <div className="card-body"><ErrorBox error={st.error} retry={st.reload} /></div> :
          !st.data ? <div className="card-body"><Skeleton h={36} n={8} /></div> :
          rows.length === 0 ? <Empty icon={PackageSearch}>Nothing in storage matches these filters.</Empty> : (
          <>
            <div className="table-wrap desktop-only">
              <table className="dt">
                <thead><tr>
                  <Th id="rack" sort={sort} setSort={setSort}>Rack</Th>
                  <Th id="design" sort={sort} setSort={setSort}>Design</Th>
                  <Th id="weightKg" sort={sort} setSort={setSort}>Weight</Th>
                  <Th id="colour" sort={sort} setSort={setSort}>Colour</Th>
                  <Th id="onHand" sort={sort} setSort={setSort} right>On hand</Th>
                  <Th id="available" sort={sort} setSort={setSort} right>Free</Th>
                  <Th id="days" sort={sort} setSort={setSort}>Time in storage</Th>
                  <th>Status</th>
                </tr></thead>
                <tbody>
                  {shown.map(l => (
                    <tr key={key(l)}>
                      <td><a className="rack" href={`#/racks/${encodeURIComponent(l.rack)}`}>{l.rack}</a></td>
                      <td><a className="strong link" href={`#/designs/${encodeURIComponent(l.design)}`}>{l.design}</a><span className="sub">In since {day(l.firstIn)}</span></td>
                      <td className="tnum">{kg(l.weightKg)} kg</td>
                      <td><span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Swatch colour={l.colour} size={11} />{l.colour}</span></td>
                      <td className="r tnum">{fmt(l.onHand)}</td>
                      <td className="r strong tnum">{fmt(l.available)}{l.held ? <span className="sub" style={{ color: 'var(--amber)' }}>{fmt(l.held)} held</span> : null}</td>
                      <td><AgeBar days={l.days} agedDays={agedDays} /></td>
                      <td><AgeBadge days={l.days} agedDays={agedDays} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mobile-only m-cards">
              {shown.map(l => (
                <a className="list-row" key={key(l)} href={`#/designs/${encodeURIComponent(l.design)}`}>
                  <span className="rack">{l.rack}</span>
                  <div className="grow"><b>{l.design}</b><small>{kg(l.weightKg)} kg · {l.colour} · {l.days}d</small></div>
                  <AgeBadge days={l.days} agedDays={agedDays} />
                  <div className="end"><b>{fmt(l.available)}</b><small>{l.held ? `${fmt(l.held)} held` : 'pcs free'}</small></div>
                </a>
              ))}
            </div>
            <div className="table-foot">
              <span>{rows.length} lines · <b className="tnum">{fmt(total)}</b> pcs{filtered ? ' (filtered)' : ''}</span>
              <div className="pager">
                <span>Page {page + 1} of {pages}</span>
                <button className="btn btn-secondary btn-sm" disabled={page === 0} onClick={() => setPage(p => p - 1)} aria-label="Previous page"><ChevronLeft size={15} /></button>
                <button className="btn btn-secondary btn-sm" disabled={page >= pages - 1} onClick={() => setPage(p => p + 1)} aria-label="Next page"><ChevronRight size={15} /></button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
