import { useEffect, useMemo, useState } from 'react';
import { api, fmt, kg, ago } from '../api.js';
import { useAsync, Select, Field, Icon, toast, Skeleton, Empty } from '../components/ui.jsx';

export default function Log({ meta, refreshMeta }) {
  const lists = meta?.lists;
  const stock = useAsync(() => api.stock(), []);
  const recent = useAsync(() => api.movements(15), []);
  const [type, setType] = useState('IN');
  const [f, setF] = useState({ design: '', weightKg: '2.5', colour: '', rack: '', qty: '', ref: '', loggedBy: '' });
  const [last, setLast] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!lists) return;
    setF(x => ({ ...x, design: x.design || lists.designs[0], colour: x.colour || lists.colours[0]?.name, rack: x.rack || lists.racks[0],
      weightKg: lists.weights.map(kg).includes(x.weightKg) ? x.weightKg : kg(lists.weights[0]) }));
    try { const by = localStorage.getItem('jet-logged-by'); if (by) setF(x => ({ ...x, loggedBy: by })); } catch { /* ignore */ }
  }, [lists]);

  const set = k => v => { setErr(''); setF(x => ({ ...x, [k]: v })); };
  const have = useMemo(() => {
    const l = stock.data?.find(s => s.design === f.design && kg(s.weightKg) === f.weightKg && s.colour === f.colour && s.rack === f.rack);
    return l ? l.onHand : 0;
  }, [stock.data, f]);

  const submit = async e => {
    e.preventDefault();
    if (!(Number(f.qty) > 0)) return setErr('Enter the number of pieces.');
    if (type === 'OUT' && Number(f.qty) > have) return setErr(`Only ${have} pcs of that line are in rack ${f.rack}.`);
    setBusy(true); setErr('');
    try {
      const r = await api.logMovement({ ...f, type });
      try { localStorage.setItem('jet-logged-by', f.loggedBy); } catch { /* ignore */ }
      setLast(r); setF(x => ({ ...x, qty: '', ref: '' }));
      toast(`Logged ${r.movement.ref}. Rack ${r.movement.rack} now has ${fmt(r.onHand)} pcs.`);
      stock.reload(); recent.reload(); refreshMeta();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  const undo = async m => {
    try { await api.undoMovement(m._id); toast(`Undid ${m.ref}`); setLast(null); stock.reload(); recent.reload(); refreshMeta(); }
    catch (x) { toast(x.message, true); }
  };
  const fresh = m => Date.now() - new Date(m.createdAt).getTime() < 15 * 60 * 1000;

  if (!lists) return <Skeleton h={300} n={1} />;
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Log a movement</h1><p className="muted">Every run going into storage (IN) and every dispatch going out (OUT). About 30 seconds.</p></div>
      </div>

      <div className="grid-form">
        <form className="card form" onSubmit={submit}>
          <div className="seg" role="tablist">
            <button type="button" className={type === 'IN' ? 'on' : ''} onClick={() => { setType('IN'); setErr(''); }}><Icon name="in" size={16} /> IN · run</button>
            <button type="button" className={type === 'OUT' ? 'on out' : ''} onClick={() => { setType('OUT'); setErr(''); }}><Icon name="out" size={16} /> OUT · dispatch</button>
          </div>
          <Select label="Design" value={f.design} onChange={set('design')} options={lists.designs} />
          <div className="two">
            <Select label="Weight (kg)" value={f.weightKg} onChange={set('weightKg')} options={lists.weights.map(kg)} />
            <Select label="Colour" value={f.colour} onChange={set('colour')} options={lists.colours.map(c => c.name)} />
          </div>
          <div className="two">
            <Field label="Quantity (pcs)" type="number" min="1" inputMode="numeric" value={f.qty} onChange={e => set('qty')(e.target.value)} placeholder="0" />
            <Select label="Rack" value={f.rack} onChange={set('rack')} options={lists.racks} />
          </div>
          <div className="banner info">{stock.data ? <>Rack {f.rack} has <b>{fmt(have)} pcs</b> of this line now.{type === 'OUT' && have === 0 && ' Nothing to dispatch.'}</> : 'Checking stock…'}</div>
          <div className="two">
            <Field label="Run / order ref (optional)" value={f.ref} onChange={e => set('ref')(e.target.value)} placeholder="auto if blank" />
            <Field label="Logged by" value={f.loggedBy} onChange={e => set('loggedBy')(e.target.value)} placeholder="Your name" />
          </div>
          {err && <div className="banner bad">{err}</div>}
          <button className={`btn ${type === 'OUT' ? 'dark' : ''}`} disabled={busy}>{busy ? <span className="spin" /> : <Icon name={type === 'IN' ? 'in' : 'out'} size={18} />} Log {type}</button>
        </form>

        <div>
          {last && (
            <div className="card done">
              <div className="done-icon"><Icon name="check" size={22} /></div>
              <div className="grow">
                <b>Logged {last.movement.ref}: {last.movement.type} {fmt(last.movement.qty)} pcs</b>
                <small>Rack {last.movement.rack} now has {fmt(last.onHand)} pcs of {last.movement.design} {kg(last.movement.weightKg)} kg {last.movement.colour}</small>
              </div>
              <button className="btn ghost sm" onClick={() => undo(last.movement)}><Icon name="undo" size={16} /> Undo</button>
            </div>
          )}
          <section className="card">
            <h3>Latest movements</h3>
            {!recent.data ? <Skeleton h={44} n={4} /> : recent.data.length === 0 ? <Empty>Nothing logged yet.</Empty> :
              recent.data.map(m => (
                <div className="line" key={m._id}>
                  <div className={`dir ${m.type === 'IN' ? 'in' : 'out'}`}><Icon name={m.type === 'IN' ? 'in' : 'out'} size={16} /></div>
                  <div className="grow"><b>{m.type} {fmt(m.qty)} · {m.design}</b><small>{kg(m.weightKg)} kg · {m.colour} · Rack {m.rack} · {m.ref}{m.loggedBy && ` · ${m.loggedBy}`}</small></div>
                  <div className="num"><small>{ago(m.date)}</small>{fresh(m) && <button className="link" onClick={() => undo(m)}>Undo</button>}</div>
                </div>
              ))}
          </section>
        </div>
      </div>
    </div>
  );
}
