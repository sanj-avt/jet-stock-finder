import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, Legend } from 'recharts';
import { api, fmt, kg, ago, day } from '../api.js';
import { useAsync, Skeleton, ErrorBox, Icon, Empty } from '../components/ui.jsx';

const PUR = '#8900E1', DPUR = '#57068C', RED = '#C50F3C', GRID = '#EEE9F2', MUT = '#6D6D6D';
const axis = { fontSize: 11, fill: MUT, fontFamily: 'Montserrat, Arial' };

function ChartCard({ title, sub, children }) {
  return (
    <section className="card chart">
      <h3>{title}</h3>{sub && <p className="muted small">{sub}</p>}
      <div className="chart-box">{children}</div>
    </section>
  );
}

export default function Dashboard({ go }) {
  const ins = useAsync(() => api.insights(), []);
  const aged = useAsync(() => api.aged(), []);
  const reqs = useAsync(() => api.requests(), []);

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Overview</h1><p className="muted">What is in storage, what is moving, and what to sell first.</p></div>
        <div className="actions">
          <button className="btn" onClick={() => go('match')}><Icon name="match" size={18} /> New buyer request</button>
          <button className="btn ghost" onClick={() => go('log')}><Icon name="log" size={18} /> Log movement</button>
        </div>
      </div>

      {ins.error ? <ErrorBox error={ins.error} retry={ins.reload} /> : !ins.data ? <Skeleton h={240} n={2} /> : (
        <div className="grid2">
          <ChartCard title="Pieces by rack" sub="Where the surplus sits right now">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={ins.data.byRack} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} />
                <YAxis tick={axis} axisLine={false} tickLine={false} />
                <Tooltip formatter={v => [fmt(v) + ' pcs', 'On hand']} cursor={{ fill: '#F1E9F7' }} />
                <Bar dataKey="pieces" fill={PUR} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="Pieces in and out per week" sub="Runs logged IN vs dispatches logged OUT">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={ins.data.weekly.map(w => ({ ...w, label: day(w.week) }))} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                <YAxis tick={axis} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v, n) => [fmt(v) + ' pcs', n === 'in' ? 'In' : 'Out']} cursor={{ fill: '#F1E9F7' }} />
                <Legend formatter={v => (v === 'in' ? 'In (runs)' : 'Out (dispatches)')} iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="in" fill={PUR} radius={[4, 4, 0, 0]} />
                <Bar dataKey="out" fill={DPUR} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="How long stock has waited" sub="Pieces by days in storage">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={ins.data.ageBands} layout="vertical" margin={{ top: 4, right: 24, left: 20, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={GRID} />
                <XAxis type="number" tick={axis} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={axis} axisLine={false} tickLine={false} width={104} />
                <Tooltip formatter={v => [fmt(v) + ' pcs', 'Pieces']} cursor={{ fill: '#F1E9F7' }} />
                <Bar dataKey="pieces" radius={[0, 6, 6, 0]}>
                  {ins.data.ageBands.map((b, i) => <Cell key={i} fill={i === 2 ? RED : i === 1 ? DPUR : PUR} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="Top designs in storage" sub="Pieces on hand">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={ins.data.byDesign.slice(0, 6)} layout="vertical" margin={{ top: 4, right: 24, left: 20, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={GRID} />
                <XAxis type="number" tick={axis} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={axis} axisLine={false} tickLine={false} width={104} />
                <Tooltip formatter={v => [fmt(v) + ' pcs', 'On hand']} cursor={{ fill: '#F1E9F7' }} />
                <Bar dataKey="pieces" fill={DPUR} radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      )}

      <div className="grid2">
        <section className="card">
          <div className="row-head"><h3>Offer these first</h3><a href="#/aged" className="link">All aged surplus</a></div>
          {aged.error ? <ErrorBox error={aged.error} retry={aged.reload} /> : !aged.data ? <Skeleton h={56} n={3} /> :
            aged.data.length === 0 ? <Empty>Nothing has been waiting too long.</Empty> :
            aged.data.slice(0, 4).map(l => (
              <div className="line" key={l.design + l.weightKg + l.colour + l.rack}>
                <div className="rack">{l.rack}</div>
                <div className="grow"><b>{l.design}</b><small>{kg(l.weightKg)} kg · {l.colour} · {l.days} days</small></div>
                <div className="num"><b>{fmt(l.onHand)}</b><small>pcs</small></div>
              </div>
            ))}
        </section>
        <section className="card">
          <div className="row-head"><h3>Recent buyer requests</h3><a href="#/match" className="link">New request</a></div>
          {reqs.error ? <ErrorBox error={reqs.error} retry={reqs.reload} /> : !reqs.data ? <Skeleton h={56} n={3} /> :
            reqs.data.length === 0 ? <Empty>No buyer requests yet. Try one: Floral Rose, 2.5 kg, Maroon, 500 pcs.</Empty> :
            reqs.data.slice(0, 4).map(r => (
              <div className="line" key={r._id}>
                <div className={`pill ${r.offerNow ? 'ok' : r.alternatives ? 'alt' : 'no'}`}>{r.bestScore || 0}</div>
                <div className="grow"><b>{r.buyer || 'Buyer'}: {r.design}</b><small>{kg(r.weightKg)} kg · {r.colour} · {fmt(r.qty)} pcs · {ago(r.date)}</small></div>
                <div className="num"><small>{r.topRack ? `Rack ${r.topRack}` : 'No stock'}</small></div>
              </div>
            ))}
        </section>
      </div>
    </div>
  );
}
