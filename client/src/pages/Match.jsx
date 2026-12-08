import { useEffect, useState } from 'react';
import { api, fmt, kg, ago } from '../api.js';
import { useAsync, Select, Field, Icon, ScoreRing, Points, toast, Empty, Skeleton } from '../components/ui.jsx';

function shareText(q, buyer, matches) {
  const head = `Stock for ${buyer ? buyer + ': ' : ''}${q.design} ${kg(q.weightKg)} kg ${q.colour} x ${q.qty} pcs`;
  if (!matches.length) return `${head}\nNot in stock. Book a production order.`;
  return [head, ...matches.map(m => `${m.score}/10 ${m.result.toUpperCase()}: Rack ${m.rack}, ${m.design} ${kg(m.weightKg)} kg ${m.colour}, ${m.onHand} pcs`)].join('\n');
}

export default function Match({ meta, refreshMeta }) {
  const lists = meta?.lists;
  const [f, setF] = useState({ buyer: '', design: 'Floral Rose', weightKg: '2.5', colour: 'Maroon', qty: '500' });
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
      setRes({ ...r, q: { ...f, weightKg: Number(f.weightKg), qty: Number(f.qty) } });
      hist.reload(); refreshMeta();
      setTimeout(() => document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    } catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };

  const text = res ? shareText(res.q, f.buyer, res.matches) : '';
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in WhatsApp or email.'); } catch { toast('Could not copy on this device', true); } };
  const now = res?.matches.filter(m => m.result === 'Offer now').length || 0;

  if (!lists) return <Skeleton h={300} n={1} />;
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Buyer request</h1><p className="muted">Every stock line is scored out of 10: design, colour, weight and quantity.</p></div>
      </div>

      <div className="grid-form">
        <form className="card form" onSubmit={submit}>
          <Field label="Buyer (optional)" value={f.buyer} onChange={e => set('buyer')(e.target.value)} placeholder="e.g. Sharma Traders" />
          <Select label="Design" value={f.design} onChange={set('design')} options={lists.designs} />
          <div className="two">
            <Field label="Weight (kg)" type="number" step="0.1" min="0.5" max="10" inputMode="decimal" value={f.weightKg} onChange={e => set('weightKg')(e.target.value)} />
            <Select label="Colour" value={f.colour} onChange={set('colour')} options={lists.colours.map(c => c.name)} />
          </div>
          <Field label="Quantity needed (pcs)" type="number" min="1" inputMode="numeric" value={f.qty} onChange={e => set('qty')(e.target.value)} />
          <button className="btn" disabled={busy}>{busy ? <span className="spin" /> : <Icon name="search" size={18} />} Find matching racks</button>
          <p className="muted small">Saved to the request history so sales and the manager can see what buyers ask for.</p>
        </form>

        <div id="results">
          {!res ? (
            <div className="card hint-card">
              <h3>How a rack is scored</h3>
              <ul className="rule-list">
                <li><b>{meta.rule.pDesign}</b> same design</li>
                <li><b>{meta.rule.pColour}</b> same colour <span className="muted">({meta.rule.pFamily} if same colour family)</span></li>
                <li><b>{meta.rule.pW1}</b> weight within 0.1 kg <span className="muted">({meta.rule.pW2} within 0.25 kg)</span></li>
                <li><b>{meta.rule.pQty}</b> enough pieces on hand</li>
              </ul>
              <p className="muted small">{meta.rule.offerNow}–10 offer now · {meta.rule.minScore}–{meta.rule.offerNow - 1} offer as an alternative · below {meta.rule.minScore} not shown</p>
            </div>
          ) : (
            <>
              <div className={`banner ${res.matches.length ? 'ok' : 'bad'}`}>
                {res.matches.length ? `${now} to offer now · ${res.matches.length - now} alternatives` : `No rack scores ${res.rule.minScore} or more. Book a production order.`}
              </div>
              <div className="share">
                <a className="btn wa" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><Icon name="whatsapp" size={18} /> Send on WhatsApp</a>
                <button className="btn ghost" onClick={copy}><Icon name="copy" size={18} /> Copy</button>
              </div>
              {res.matches.map(m => (
                <div className="card match" key={m.rack + m.design + m.weightKg + m.colour}>
                  <ScoreRing score={m.score} now={m.result === 'Offer now'} />
                  <div className="grow">
                    <div className={`res ${m.result === 'Offer now' ? '' : 'alt'}`}>{m.result}</div>
                    <b>Rack {m.rack} · {m.design}</b>
                    <small>{kg(m.weightKg)} kg · {m.colour} · {fmt(m.onHand)} pcs{m.aged && <span className="tag aged">AGED</span>}</small>
                    <Points m={m} rule={res.rule} />
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      <section className="card">
        <h3>Request history</h3>
        {!hist.data ? <Skeleton h={48} n={2} /> : hist.data.length === 0 ? <Empty>No requests yet.</Empty> : (
          <div className="history">
            {hist.data.slice(0, 10).map(r => (
              <div className="line" key={r._id}>
                <div className={`pill ${r.offerNow ? 'ok' : r.alternatives ? 'alt' : 'no'}`}>{r.bestScore || 0}</div>
                <div className="grow"><b>{r.buyer || 'Buyer'}: {r.design} {kg(r.weightKg)} kg {r.colour}</b><small>{fmt(r.qty)} pcs · {r.offerNow} to offer · {r.alternatives} alternatives · {ago(r.date)}</small></div>
                <div className="num"><small>{r.topRack ? `Rack ${r.topRack}` : 'None'}</small></div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
