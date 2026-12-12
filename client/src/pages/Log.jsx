import { useEffect, useMemo, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, ArrowRightLeft, ArrowRight, Undo2, ClipboardList } from 'lucide-react';
import { api, fmt, kg, ago, getName, setName } from '../api.js';
import { useAsync, Select, Field, toast, Skeleton, Empty, PageHead, Card, Banner, Badge } from '../components/ui.jsx';

/** Group the two halves of a move between racks into one row. */
function groupMoves(list) {
  const out = [], seen = {};
  for (const m of list) {
    if (!m.transfer) { out.push(m); continue; }
    if (seen[m.ref]) { seen[m.ref][m.type === 'OUT' ? 'from' : 'to'] = m.rack; continue; }
    const row = { ...m, kind: 'MOVE', from: m.type === 'OUT' ? m.rack : '', to: m.type === 'IN' ? m.rack : '' };
    seen[m.ref] = row; out.push(row);
  }
  return out;
}

export default function Log({ meta, refreshMeta, params = {} }) {
  const lists = meta?.lists;
  const stock = useAsync(() => api.stock(), []);
  const recent = useAsync(() => api.movements(30), []);
  const [type, setType] = useState(['IN', 'OUT', 'MOVE'].includes(params.mode) ? params.mode : 'IN');
  const [f, setF] = useState({ design: '', weightKg: '2.5', colour: '', rack: '', toRack: '', qty: '', ref: '', loggedBy: getName() });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!lists) return;
    setF(x => ({ ...x, design: x.design || lists.designs[0], colour: x.colour || lists.colours[0]?.name, rack: x.rack || lists.racks[0],
      toRack: x.toRack || lists.racks[1] || lists.racks[0],
      weightKg: lists.weights.map(kg).includes(x.weightKg) ? x.weightKg : kg(lists.weights[0]) }));
  }, [lists]);

  const set = k => v => { setErr(''); setF(x => ({ ...x, [k]: v })); };
  const lineAt = rack => stock.data?.find(s => s.design === f.design && kg(s.weightKg) === f.weightKg && s.colour === f.colour && s.rack === rack);
  const cur = useMemo(() => lineAt(f.rack), [stock.data, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const dest = useMemo(() => lineAt(f.toRack), [stock.data, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const have = cur?.onHand || 0, free = cur?.available ?? have;
  const n = Number(f.qty) || 0;
  // racks that hold this variant, for "move from"
  const sourceRacks = useMemo(() => (stock.data || []).filter(s => s.design === f.design && kg(s.weightKg) === f.weightKg && s.colour === f.colour && s.available > 0).map(s => s.rack),
    [stock.data, f.design, f.weightKg, f.colour]);

  const submit = async e => {
    e.preventDefault();
    if (!(n > 0)) return setErr('Enter the number of pieces.');
    if (type !== 'IN' && n > free) return setErr(`Only ${fmt(free)} pcs of this line are free in rack ${f.rack}${cur?.held ? ` (${fmt(cur.held)} held for a buyer)` : ''}.`);
    if (type === 'MOVE' && f.rack === f.toRack) return setErr('Pick two different racks.');
    setBusy(true); setErr('');
    try {
      if (type === 'MOVE') {
        const r = await api.transfer({ design: f.design, weightKg: f.weightKg, colour: f.colour, fromRack: f.rack, toRack: f.toRack, qty: n, loggedBy: f.loggedBy });
        toast(`${r.ref}: ${fmt(n)} pcs moved ${f.rack} → ${f.toRack}`);
      } else {
        const r = await api.logMovement({ ...f, type });
        toast(`${r.movement.ref} logged · Rack ${r.movement.rack} now ${fmt(r.onHand)} pcs`);
      }
      if (f.loggedBy) setName(f.loggedBy);
      setF(x => ({ ...x, qty: '', ref: '' }));
      stock.reload(); recent.reload(); refreshMeta();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const undo = async m => {
    try { await api.undoMovement(m._id); toast(`${m.ref} undone`); stock.reload(); recent.reload(); refreshMeta(); }
    catch (x) { toast(x.message, true); }
  };
  const fresh = m => Date.now() - new Date(m.createdAt).getTime() < 15 * 60 * 1000;
  const mode = (t, label, Icon, cls) => (
    <button type="button" className={type === t ? `on ${cls}` : ''} onClick={() => { setType(t); setErr(''); }}><Icon size={15} /> {label}</button>
  );
  const verb = { IN: 'Log stock in', OUT: 'Log dispatch', MOVE: 'Move pieces' }[type];
  const VerbIcon = { IN: ArrowDownToLine, OUT: ArrowUpFromLine, MOVE: ArrowRightLeft }[type];

  if (!lists) return <Skeleton h={320} />;
  return (
    <div className="page">
      <PageHead title="Movements" sub="Log every run into storage, every dispatch out, and every move between racks. Stock updates instantly." />
      <div className="grid g-form">
        <Card title="Log a movement" sub="About 30 seconds per entry">
          <form className="form" onSubmit={submit}>
            <div className="seg three" role="tablist" aria-label="Movement type">
              {mode('IN', 'Stock in', ArrowDownToLine, 'in')}
              {mode('OUT', 'Dispatch', ArrowUpFromLine, 'out')}
              {mode('MOVE', 'Move', ArrowRightLeft, 'move')}
            </div>
            <Select label="Design" value={f.design} onChange={set('design')} options={lists.designs} />
            <div className="row2">
              <Select label="Weight" value={f.weightKg} onChange={set('weightKg')} options={lists.weights.map(kg)} render={x => `${x} kg`} />
              <Select label="Colour" value={f.colour} onChange={set('colour')} options={lists.colours.map(c => c.name)} />
            </div>
            {type === 'MOVE' ? (
              <>
                <div className="split">
                  <Select label="From rack" value={f.rack} onChange={set('rack')} options={lists.racks} render={x => `Rack ${x}${sourceRacks.includes(x) ? '' : ' (none)'}`} />
                  <ArrowRight size={16} className="arrow" />
                  <Select label="To rack" value={f.toRack} onChange={set('toRack')} options={lists.racks} render={x => `Rack ${x}`} />
                </div>
                <Field label="Pieces to move" type="number" min="1" inputMode="numeric" value={f.qty} onChange={e => set('qty')(e.target.value)} placeholder="0" />
              </>
            ) : (
              <div className="row2">
                <Field label="Quantity" type="number" min="1" inputMode="numeric" value={f.qty} onChange={e => set('qty')(e.target.value)} placeholder="0" />
                <Select label="Rack" value={f.rack} onChange={set('rack')} options={lists.racks} render={x => `Rack ${x}`} />
              </div>
            )}
            <Banner tone="info">
              {!stock.data ? 'Checking stock…' : type === 'MOVE'
                ? <>Rack {f.rack} has <b>{fmt(free)} pcs</b> free of this line{n ? <> · after: {f.rack} <b>{fmt(Math.max(have - n, 0))}</b>, {f.toRack} <b>{fmt((dest?.onHand || 0) + n)}</b></> : ''}. Moving keeps the stock's age.</>
                : <>Rack {f.rack} holds <b>{fmt(have)} pcs</b> of this line{cur?.held ? <> ({fmt(cur.held)} held)</> : ''}{n ? <> · after this: <b>{fmt(Math.max(type === 'IN' ? have + n : have - n, 0))} pcs</b></> : ''}.</>}
            </Banner>
            {type !== 'MOVE' ? (
              <div className="row2">
                <Field label="Reference" value={f.ref} onChange={e => set('ref')(e.target.value)} placeholder="Auto" />
                <Field label="Logged by" value={f.loggedBy} onChange={e => set('loggedBy')(e.target.value)} placeholder="Your name" />
              </div>
            ) : <Field label="Logged by" value={f.loggedBy} onChange={e => set('loggedBy')(e.target.value)} placeholder="Your name" />}
            {err && <Banner tone="err">{err}</Banner>}
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? <span className="spin" /> : <VerbIcon size={16} />} {verb}</button>
          </form>
        </Card>

        <Card title="Recent activity" sub="Mistakes can be undone for 15 minutes" body={false}>
          {!recent.data ? <div className="card-body"><Skeleton h={36} n={6} /></div> : recent.data.length === 0 ? <Empty icon={ClipboardList}>Nothing logged yet.</Empty> : (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="dt">
                <thead><tr><th>Type</th><th>Line</th><th>Rack</th><th className="r">Qty</th><th>Ref</th><th className="r">When</th><th></th></tr></thead>
                <tbody>
                  {groupMoves(recent.data).slice(0, 20).map(m => (
                    <tr key={m._id}>
                      <td>{m.kind === 'MOVE' ? <Badge tone="brand">Move</Badge> : m.type === 'IN' ? <Badge tone="green">In</Badge> : <Badge tone="red">Out</Badge>}</td>
                      <td><span className="strong">{m.design}</span><span className="sub">{kg(m.weightKg)} kg · {m.colour}{m.loggedBy ? ` · ${m.loggedBy}` : ''}</span></td>
                      <td style={{ whiteSpace: 'nowrap' }}>{m.kind === 'MOVE' ? <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><span className="rack">{m.from}</span><ArrowRight size={12} className="muted" /><span className="rack">{m.to}</span></span> : <span className="rack">{m.rack}</span>}</td>
                      <td className="r strong tnum">{m.kind === 'MOVE' ? '' : m.type === 'IN' ? '+' : '−'}{fmt(m.qty)}</td>
                      <td className="muted tnum" style={{ whiteSpace: 'nowrap' }}>{m.ref}</td>
                      <td className="r muted" style={{ whiteSpace: 'nowrap' }}>{ago(m.date)}</td>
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
