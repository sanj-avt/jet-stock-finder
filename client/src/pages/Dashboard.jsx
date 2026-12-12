import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, AreaChart, Area, PieChart, Pie, Cell } from 'recharts';
import { Boxes, BookmarkCheck, Hourglass, ScanSearch, ArrowRight, Plus, ArrowLeftRight } from 'lucide-react';
import { api, fmt, kg, ago, day } from '../api.js';
import { useAsync, Skeleton, ErrorBox, Empty, PageHead, Card, Kpi, Delta, ChartTip, Badge } from '../components/ui.jsx';
import { go } from '../App.jsx';

const C = { brand: '#7A12D6', deep: '#57068C', soft: '#C9A6F2', red: '#C11B3E', amber: '#E39A2C', grid: '#EFEDF2', muted: '#77717F' };
const axis = { fontSize: 11.5, fill: C.muted };

export default function Dashboard({ meta }) {
  const ins = useAsync(() => api.insights(), []);
  const aged = useAsync(() => api.aged(), []);
  const reqs = useAsync(() => api.requests(), []);
  const s = meta?.summary, d = ins.data;

  return (
    <div className="page">
      <PageHead title="Overview" sub="What is in storage, what is moving, and what to sell first.">
        <button className="btn btn-secondary" onClick={() => go('log')}><ArrowLeftRight size={15} /> Log movement</button>
        <button className="btn btn-primary" onClick={() => go('match')}><Plus size={15} /> New buyer request</button>
      </PageHead>

      <div className="grid g-kpi">
        <Kpi label="Pieces in storage" icon={Boxes} value={s ? fmt(s.pieces) : '–'}
             foot={d ? `net ${d.last7.in - d.last7.out >= 0 ? '+' : ''}${fmt(d.last7.in - d.last7.out)} this week` : ' '} />
        <Kpi label="Held for buyers" icon={BookmarkCheck} value={s ? fmt(s.held) : '–'} foot={s ? (s.activeHolds ? `pcs in ${s.activeHolds} active ${s.activeHolds === 1 ? 'hold' : 'holds'} · ${fmt(s.available)} free` : `nothing held · ${s.lines} stock lines`) : ' '} />
        <Kpi label="Aged surplus" icon={Hourglass} alert={s?.aged > 0} value={s ? s.aged : '–'} foot={meta ? `lines over ${meta.rule.agedDays} days in storage` : ' '} />
        <Kpi label="Buyer requests (7 days)" icon={ScanSearch} value={d ? d.last7.requests : '–'}
             delta={d && <Delta now={d.last7.requests} prev={d.prev7.requests} />} foot={d ? `${d.prev7.requests} the week before` : ' '} />
      </div>

      {ins.error ? <ErrorBox error={ins.error} retry={ins.reload} /> : (
        <div className="grid g-3-1">
          <Card title="Stock movement" sub="Pieces logged in (runs) and out (dispatches) per week">
            {!d ? <Skeleton h={240} /> : (
              <ResponsiveContainer width="100%" height={250}>
                <AreaChart data={d.weekly.map(w => ({ ...w, label: day(w.week) }))} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.brand} stopOpacity={.28} /><stop offset="100%" stopColor={C.brand} stopOpacity={0} /></linearGradient>
                    <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.amber} stopOpacity={.25} /><stop offset="100%" stopColor={C.amber} stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke={C.grid} />
                  <XAxis dataKey="label" tick={axis} axisLine={false} tickLine={false} minTickGap={24} />
                  <YAxis tick={axis} axisLine={false} tickLine={false} width={48} />
                  <Tooltip content={<ChartTip names={{ in: 'In', out: 'Out' }} />} />
                  <Area type="monotoneX" dataKey="in" stroke={C.brand} strokeWidth={2} fill="url(#gIn)" />
                  <Area type="monotoneX" dataKey="out" stroke={C.amber} strokeWidth={2} fill="url(#gOut)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
            <div className="legend-bands"><Badge tone="brand">In · runs</Badge><Badge tone="amber">Out · dispatches</Badge></div>
          </Card>
          <Card title="Stock by age" sub="Pieces by days in storage">
            {!d ? <Skeleton h={240} /> : (
              <div className="donut-wrap">
                <ResponsiveContainer width="100%" height={150}>
                  <PieChart>
                    <Pie isAnimationActive={false} data={d.ageBands} dataKey="pieces" nameKey="name" innerRadius={46} outerRadius={70} paddingAngle={2} stroke="none">
                      {d.ageBands.map((b, i) => <Cell key={i} fill={[C.brand, C.amber, C.red][i]} />)}
                    </Pie>
                    <Tooltip content={<ChartTip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="donut-legend">
                  {d.ageBands.map((b, i) => <div key={b.name}><i style={{ background: [C.brand, C.amber, C.red][i] }} />{b.name}<b>{fmt(b.pieces)}</b></div>)}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      <div className="grid g-2">
        <Card title="Pieces by rack" sub="Where the surplus sits">
          {!d ? <Skeleton h={220} /> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={d.byRack} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} />
                <YAxis tick={axis} axisLine={false} tickLine={false} width={48} />
                <Tooltip content={<ChartTip />} cursor={{ fill: '#F6F1FD' }} />
                <Bar dataKey="pieces" name="On hand" fill={C.brand} radius={[5, 5, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
        <Card title="Top designs" sub="Pieces on hand">
          {!d ? <Skeleton h={220} /> : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={d.byDesign.slice(0, 6)} layout="vertical" margin={{ top: 0, right: 12, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke={C.grid} />
                <XAxis type="number" tick={axis} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ ...axis, fill: '#4A4553' }} axisLine={false} tickLine={false} width={100} />
                <Tooltip content={<ChartTip />} cursor={{ fill: '#F6F1FD' }} />
                <Bar dataKey="pieces" name="On hand" fill={C.deep} radius={[0, 5, 5, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>
      </div>

      <div className="grid g-2">
        <Card title="Offer these first" sub={`In storage longest (over ${meta?.rule.agedDays ?? 60} days)`} body={false}
              action={<button className="link" onClick={() => go('aged')}>View all <ArrowRight size={14} /></button>}>
          <div style={{ paddingTop: 8 }}>
            {aged.error ? <div className="card-body"><ErrorBox error={aged.error} retry={aged.reload} /></div> : !aged.data ? <div className="card-body"><Skeleton h={40} n={4} /></div> :
              aged.data.length === 0 ? <Empty>Nothing has been waiting too long.</Empty> :
              aged.data.slice(0, 5).map(l => (
                <a className="list-row" key={l.design + l.weightKg + l.colour + l.rack} href={`#/racks/${encodeURIComponent(l.rack)}`}>
                  <span className="rack">{l.rack}</span>
                  <div className="grow"><b>{l.design}</b><small>{kg(l.weightKg)} kg · {l.colour}</small></div>
                  <Badge tone="red">{l.days} days</Badge>
                  <div className="end" style={{ minWidth: 70 }}><b>{fmt(l.onHand)}</b><small>pcs</small></div>
                </a>
              ))}
          </div>
        </Card>
        <Card title="Recent buyer requests" sub="What buyers asked for and what we found" body={false}
              action={<button className="link" onClick={() => go('match')}>New request <ArrowRight size={14} /></button>}>
          <div style={{ paddingTop: 8 }}>
            {reqs.error ? <div className="card-body"><ErrorBox error={reqs.error} retry={reqs.reload} /></div> : !reqs.data ? <div className="card-body"><Skeleton h={40} n={4} /></div> :
              reqs.data.length === 0 ? <Empty icon={ScanSearch}>No buyer requests yet.<button className="btn btn-secondary btn-sm" onClick={() => go('match')}>Try Floral Rose · 2.5 kg · Maroon</button></Empty> :
              reqs.data.slice(0, 5).map(r => (
                <div className="list-row" key={r._id}>
                  <div className="ico brand"><ScanSearch size={15} /></div>
                  <div className="grow"><b>{r.buyer || 'Buyer'} · {r.design}</b><small>{kg(r.weightKg)} kg · {r.colour} · {fmt(r.qty)} pcs · {ago(r.date)}</small></div>
                  {r.offerNow ? <Badge tone="green">Rack {r.topRack}</Badge> : r.alternatives ? <Badge tone="amber">Alternatives</Badge> : <Badge tone="gray">No stock</Badge>}
                </div>
              ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
