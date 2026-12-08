import { useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Undo2, ClipboardList } from 'lucide-react';
import { api, fmt, kg, ago } from '../api.js';
import { useAsync, Select, Field, toast, Skeleton, Empty, PageHead, Card, Banner, Badge } from '../components/ui.jsx';

export default function Log({ meta, refreshMeta }) {
  const lists = meta?.lists;
  const stock = useAsync(() => api.stock(), []);
  const recent = useAsync(() => api.movements(20), []);
  const [type, setType] = useState('IN');
  const [f, setF] = useState({ design: '', weightKg: '2.5', colour: '', rack: '', qty: '', ref: '', loggedBy: '' });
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
  const after = type === 'IN' ? have + (Number(f.qty) || 0) : have - (Number(f.qty) || 0);

  const submit = async e => {
    e.preventDefault();
    if (!(Number(f.qty) > 0)) return setErr('Enter the number of pieces.');
    if (type === 'OUT' && Number(f.qty) > have) return setErr(`Only ${fmt(have)} pcs of this line are in rack ${f.rack}.`);
    setBusy(true); setErr('');
    try {
      const r = await api.logMovement({ ...f, type });
      try { localStorage.setItem('jet-logged-by', f.loggedBy); } catch { /* ignore */ }
      setF(x => ({ ...x, qty: '', ref: '' }));
      toast(`${r.movement.ref} logged · Rack ${r.movement.rack} now ${fmt(r.onHand)} pcs`);
      stock.reload(); recent.reload(); refreshMeta();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const undo = async m => {
    try { await api.undoMovement(m._id); toast(`${m.ref} undone`); stock.reload(); recent.reload(); refreshMeta(); }
    catch (x) { toast(x.message, true); }
  };
  const fresh = m => Date.now() - new Date(m.createdAt).getTime() < 15 * 60 * 1000;

  if (!lists) return <Skeleton h={320} />;
  return (
    <div className="page">
      <PageHead title="Movements" sub="Log every run going into storage and every dispatch going out. Stock updates instantly." />
      <div className="grid g-form">
        <Card title="Log a movement" sub="About 30 seconds per entry">
          <form className="form" onSubmit={submit}>
            <div className="seg" role="tablist" aria-label="Movement type">
              <button type="button" className={type === 'IN' ? 'on in' : ''} onClick={() => { setType('IN'); setErr(''); }}><ArrowDownToLine size={15} /> Stock in</button>
              <button type="button" className={type === 'OUT' ? 'on out' : ''} onClick={() => { setType('OUT'); setErr(''); }}><ArrowUpFromLine size={15} /> Dispatch</button>
            </div>
            <Select label="Design" value={f.design} onChange={set('design')} options={lists.designs} />
            <div className="row2">
              <Select label="Weight" value={f.weightKg} onChange={set('weightKg')} options={lists.weights.map(kg)} render={x => `${x} kg`} />
              <Select label="Colour" value={f.colour} onChange={set('colour')} options={lists.colours.map(c => c.name)} />
            </div>
            <div className="row2">
              <Field label="Quantity" type="number" min="1" inputMode="numeric" value={f.qty} onChange={e => set('qty')(e.target.value)} placeholder="0" />
              <Select label="Rack" value={f.rack} onChange={set('rack')} options={lists.racks} render={x => `Rack ${x}`} />
            </div>
            <Banner tone="info">
              {stock.data ? <>Rack {f.rack} holds <b>{fmt(have)} pcs</b> of this line{f.qty ? <> · after this: <b>{fmt(Math.max(after, 0))} pcs</b></> : ''}.</> : 'Checking stock…'}
            </Banner>
            <div className="row2">
              <Field label="Reference" value={f.ref} onChange={e => set('ref')(e.target.value)} placeholder="Auto" />
              <Field label="Logged by" value={f.loggedBy} onChange={e => set('loggedBy')(e.target.value)} placeholder="Your name" />
            </div>
            {err && <Banner tone="err">{err}</Banner>}
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? <span className="spin" /> : type === 'IN' ? <ArrowDownToLine size={16} /> : <ArrowUpFromLine size={16} />} {type === 'IN' ? 'Log stock in' : 'Log dispatch'}</button>
          </form>
        </Card>

        <Card title="Recent activity" sub="Mistakes can be undone for 15 minutes" body={false}>
          {!recent.data ? <div className="card-body"><Skeleton h={36} n={6} /></div> : recent.data.length === 0 ? <Empty icon={ClipboardList}>Nothing logged yet.</Empty> : (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="dt">
                <thead><tr><th>Type</th><th>Line</th><th>Rack</th><th className="r">Qty</th><th>Ref</th><th className="r">When</th><th></th></tr></thead>
                <tbody>
                  {recent.data.map(m => (
                    <tr key={m._id}>
                      <td>{m.type === 'IN' ? <Badge tone="green">In</Badge> : <Badge tone="red">Out</Badge>}</td>
                      <td><span className="strong">{m.design}</span><span className="sub">{kg(m.weightKg)} kg · {m.colour}{m.loggedBy ? ` · ${m.loggedBy}` : ''}</span></td>
                      <td><span className="rack">{m.rack}</span></td>
                      <td className="r strong tnum">{m.type === 'IN' ? '+' : '−'}{fmt(m.qty)}</td>
                      <td className="muted tnum">{m.ref}</td>
                      <td className="r muted">{ago(m.date)}</td>
                      <td className="r">{fresh(m) && <button className="btn btn-ghost btn-sm" onClick={() => undo(m)}><Undo2 size={14} /> Undo</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
