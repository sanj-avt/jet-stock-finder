import { useEffect, useState } from 'react';
import { ScanSearch, Copy, MessageCircle, Sparkles, History, PackageX, BookmarkPlus, BookmarkCheck } from 'lucide-react';
import { api, fmt, kg, ago } from '../api.js';
import { useAsync, Select, Field, toast, Empty, Skeleton, PageHead, Card, Score, Breakdown, Badge, Banner } from '../components/ui.jsx';
import { HoldDialog } from '../components/stockops.jsx';

function shareText(q, buyer, matches) {
  const head = `Stock check${buyer ? ` for ${buyer}` : ''}: ${q.design}, ${kg(q.weightKg)} kg, ${q.colour}, ${fmt(q.qty)} pcs`;
  if (!matches.length) return `${head}\nNot in stock. Book a production order.`;
  return [head, ...matches.map(m => `• ${m.result}: Rack ${m.rack} – ${m.design} ${kg(m.weightKg)} kg ${m.colour}, ${fmt(m.available ?? m.onHand)} pcs (score ${m.score}/10)`)].join('\n');
}

export default function Match({ meta, refreshMeta, params = {} }) {
  const lists = meta?.lists;
  const [f, setF] = useState({ buyer: '', design: params.design || 'Floral Rose', weightKg: params.weightKg ? String(Number(params.weightKg)) : '2.5',
                               colour: params.colour || 'Maroon', qty: '500' });
  const [hold, setHold] = useState(null);
  const [held, setHeld] = useState({});
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const hist = useAsync(() => api.requests(), []);

  useEffect(() => {
    if (lists && !lists.designs.includes(f.design)) setF(x => ({ ...x, design: lists.designs[0], colour: lists.colours[0]?.name }));
  }, [lists]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = k => v => setF(x => ({ ...x, [k]: v }));
  const submit = async e => {
    e.preventDefault();
    if (!(Number(f.weightKg) > 0) || !(Number(f.qty) > 0)) return toast('Add the weight and the quantity', true);
    setBusy(true);
    try {
      const r = await api.saveRequest(f);
      setRes({ ...r, q: { ...f, weightKg: Number(f.weightKg), qty: Number(f.qty) }, buyer: f.buyer }); setHeld({});
      hist.reload(); refreshMeta();
    } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };

  const text = res ? shareText(res.q, res.buyer, res.matches) : '';
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); } catch { toast('Could not copy on this device', true); } };
  const now = res?.matches.filter(m => m.result === 'Offer now').length || 0;
  const rule = meta?.rule;

  if (!lists) return <Skeleton h={320} />;
  return (
    <div className="page">
      <PageHead title="Buyer requests" sub="Find the racks that best match what a buyer wants. Every stock line is scored out of 10." />

      <div className="grid g-form">
        <Card title="New request" sub="Saved to the request history">
          <form className="form" onSubmit={submit}>
            <Field label="Buyer" value={f.buyer} onChange={e => set('buyer')(e.target.value)} placeholder="e.g. Sharma Traders (optional)" />
            <Select label="Design" value={f.design} onChange={set('design')} options={lists.designs} />
            <div className="row2">
              <Field label="Weight (kg)" type="number" step="0.1" min="0.5" max="10" inputMode="decimal" value={f.weightKg} onChange={e => set('weightKg')(e.target.value)} />
              <Select label="Colour" value={f.colour} onChange={set('colour')} options={lists.colours.map(c => c.name)} />
            </div>
            <Field label="Quantity needed" type="number" min="1" inputMode="numeric" value={f.qty} onChange={e => set('qty')(e.target.value)} hint="Pieces" />
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? <span className="spin" /> : <ScanSearch size={16} />} Find matching racks</button>
          </form>
        </Card>

        {!res ? (
          <Card title="How racks are scored" sub="Tune these in Settings">
            <table className="rule-table"><tbody>
              <tr><td>Same design</td><td>{rule.pDesign}</td></tr>
              <tr><td>Same colour <span className="muted">(same colour family: {rule.pFamily})</span></td><td>{rule.pColour}</td></tr>
              <tr><td>Weight within 0.1 kg <span className="muted">(within 0.25 kg: {rule.pW2})</span></td><td>{rule.pW1}</td></tr>
              <tr><td>Enough pieces on hand</td><td>{rule.pQty}</td></tr>
            </tbody></table>
            <div className="legend-bands">
              <Badge tone="green">{rule.offerNow}–10 offer now</Badge>
              <Badge tone="amber">{rule.minScore}–{rule.offerNow - 1} alternative</Badge>
              <Badge tone="gray">below {rule.minScore} hidden</Badge>
            </div>
          </Card>
        ) : (
          <section className="card">
            <div className="card-head" style={{ paddingBottom: 14 }}>
              <div><h3>{res.buyer ? `${res.buyer}: ` : ''}{res.q.design} · {kg(res.q.weightKg)} kg · {res.q.colour}</h3><p>{fmt(res.q.qty)} pcs requested</p></div>
              <div className="actions">
                <button className="btn btn-secondary btn-sm" onClick={copy}><Copy size={14} /> Copy</button>
                <a className="btn btn-wa btn-sm" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>
              </div>
            </div>
            <div className="summary" style={{ borderTop: '1px solid var(--border)' }}>
              <div><b style={{ color: 'var(--green)' }}>{now}</b><span>Offer now</span></div>
              <div><b style={{ color: 'var(--amber)' }}>{res.matches.length - now}</b><span>Alternatives</span></div>
              <div><b>{fmt(res.matches.reduce((a, m) => a + (m.available ?? m.onHand), 0))}</b><span>Pieces free to offer</span></div>
            </div>
            {res.matches.length === 0 ? (
              <div className="card-body"><Banner tone="warn">No rack scores {res.rule.minScore} or more. Book a production order.</Banner></div>
            ) : (
              <div className="results">
                {res.matches.map((m, i) => (
                  <div className="result" key={m.rack + m.design + m.weightKg + m.colour}>
                    <Score value={m.score} top={i === 0 && m.result === 'Offer now'} />
                    <div>
                      <div className="title">Rack {m.rack} · {m.design}
                        {m.result === 'Offer now' ? <Badge tone="green">Offer now</Badge> : <Badge tone="amber">Alternative</Badge>}
                        {m.aged && <Badge tone="red">Aged {m.days}d</Badge>}
                      </div>
                      <div className="meta">{kg(m.weightKg)} kg · {m.colour}</div>
                      <Breakdown m={m} rule={res.rule} />
                    </div>
                    <div className="pcs">
                      <b>{fmt(m.available ?? m.onHand)}</b><small>pcs free{m.held ? ` · ${fmt(m.held)} held` : ''}</small>
                      {held[m.rack + m.weightKg + m.colour]
                        ? <span className="hold-btn badge brand" style={{ display: 'inline-flex', marginTop: 8 }}><BookmarkCheck size={12} /> Held</span>
                        : (m.available ?? m.onHand) > 0 && <button className="btn btn-secondary btn-sm hold-btn" onClick={() => setHold(m)}><BookmarkPlus size={14} /> Hold</button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {hold && <HoldDialog line={hold} buyer={res?.buyer || ''} qty={res?.q.qty} onClose={() => setHold(null)}
        onDone={r => {
          setHeld(x => ({ ...x, [hold.rack + hold.weightKg + hold.colour]: true }));
          setRes(x => ({ ...x, matches: x.matches.map(m => m === hold ? { ...m, available: r.available, held: (m.held || 0) + r.hold.qty } : m) }));
          refreshMeta();
        }} />}

      <Card title="Request history" sub="Every buyer request and what the rule found" body={false}
            action={<History size={16} className="muted" />}>
        {!hist.data ? <div className="card-body"><Skeleton h={32} n={3} /></div> : hist.data.length === 0 ? <Empty icon={Sparkles}>No requests yet. Your first one will show here.</Empty> : (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="dt">
              <thead><tr><th>Buyer</th><th>Request</th><th className="r">Qty</th><th>Best match</th><th>Result</th><th className="r">When</th></tr></thead>
              <tbody>
                {hist.data.slice(0, 10).map(r => (
                  <tr key={r._id}>
                    <td className="strong">{r.buyer || '—'}</td>
                    <td>{r.design}<span className="sub">{kg(r.weightKg)} kg · {r.colour}</span></td>
                    <td className="r tnum">{fmt(r.qty)}</td>
                    <td>{r.topRack ? <><span className="rack">{r.topRack}</span> <span className="muted tnum">{r.bestScore}/10</span></> : <span className="muted">—</span>}</td>
                    <td>{r.offerNow ? <Badge tone="green">{r.offerNow} to offer</Badge> : r.alternatives ? <Badge tone="amber">{r.alternatives} alternatives</Badge> : <Badge tone="gray"><PackageX size={12} /> No stock</Badge>}</td>
                    <td className="r muted">{ago(r.date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
