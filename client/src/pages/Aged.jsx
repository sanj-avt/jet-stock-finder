import { Hourglass, PartyPopper } from 'lucide-react';
import { api, fmt, kg, day } from '../api.js';
import { useAsync, Skeleton, ErrorBox, Empty, PageHead, Kpi, AgeBar } from '../components/ui.jsx';

export default function Aged({ meta }) {
  const aged = useAsync(() => api.aged(), []);
  const agedDays = meta?.rule.agedDays ?? 60;
  const rows = aged.data || [];
  const pieces = rows.reduce((a, l) => a + l.onHand, 0);
  const oldest = rows[0]?.days;
  return (
    <div className="page">
      <PageHead title="Aged surplus" sub={`Stock in storage for more than ${agedDays} days. Offer these to the next buyer first.`} />
      <div className="grid g-kpi">
        <Kpi label="Aged stock lines" icon={Hourglass} alert value={aged.data ? rows.length : '–'} foot={`over ${agedDays} days`} />
        <Kpi label="Aged pieces" value={aged.data ? fmt(pieces) : '–'} foot={meta ? `${Math.round((pieces / Math.max(meta.summary.pieces, 1)) * 100)}% of all stock` : ' '} />
        <Kpi label="Oldest line" value={oldest != null ? `${oldest} days` : '–'} foot={rows[0] ? `${rows[0].design}, rack ${rows[0].rack}` : ' '} />
        <Kpi label="Threshold" value={`${agedDays} days`} foot="Change it in Settings" />
      </div>
      <section className="card">
        {aged.error ? <div className="card-body"><ErrorBox error={aged.error} retry={aged.reload} /></div> :
          !aged.data ? <div className="card-body"><Skeleton h={36} n={6} /></div> :
          rows.length === 0 ? <Empty icon={PartyPopper}>Nothing has been waiting too long.</Empty> : (
          <div className="table-wrap">
            <table className="dt">
              <thead><tr><th>#</th><th>Rack</th><th>Design</th><th>Weight</th><th>Colour</th><th>In since</th><th>Time in storage</th><th className="r">On hand</th></tr></thead>
              <tbody>
                {rows.map((l, i) => (
                  <tr key={l.design + l.weightKg + l.colour + l.rack}>
                    <td className="muted tnum">{i + 1}</td>
                    <td><span className="rack">{l.rack}</span></td>
                    <td className="strong">{l.design}</td>
                    <td className="tnum">{kg(l.weightKg)} kg</td>
                    <td>{l.colour}</td>
                    <td className="muted">{day(l.firstIn)}</td>
                    <td><AgeBar days={l.days} agedDays={agedDays} /></td>
                    <td className="r strong tnum">{fmt(l.onHand)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
