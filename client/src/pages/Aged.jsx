import { api, fmt, kg, day } from '../api.js';
import { useAsync, Skeleton, ErrorBox, Empty } from '../components/ui.jsx';

export default function Aged({ meta }) {
  const aged = useAsync(() => api.aged(), []);
  const pieces = aged.data?.reduce((a, l) => a + l.onHand, 0) || 0;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Aged surplus</h1>
          <p className="muted">In storage for more than {meta?.rule.agedDays ?? 60} days. Offer these to the next buyer first.</p>
        </div>
      </div>
      {aged.error ? <ErrorBox error={aged.error} retry={aged.reload} /> : !aged.data ? <Skeleton h={64} n={5} /> :
        aged.data.length === 0 ? <Empty>Nothing has been waiting too long. Good.</Empty> : (
        <>
          <div className="banner warn">{aged.data.length} stock lines · {fmt(pieces)} pcs waiting longer than {meta?.rule.agedDays ?? 60} days</div>
          {aged.data.map(l => (
            <div className="card line" key={l.design + l.weightKg + l.colour + l.rack}>
              <div className="rack">{l.rack}</div>
              <div className="grow"><b>{l.design}</b><small>{kg(l.weightKg)} kg · {l.colour} · in since {day(l.firstIn)}</small></div>
              <div className="days"><b>{l.days}</b><small>days</small></div>
              <div className="num"><b>{fmt(l.onHand)}</b><small>pcs</small></div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
