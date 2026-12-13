import { useEffect, useState } from 'react';
import { Plus, X, Save, RotateCcw } from 'lucide-react';
import { api } from '../api.js';
import { toast, Skeleton, PageHead, Banner } from '../components/ui.jsx';
import { Sheet } from '../components/stockops.jsx';

const RULE_FIELDS = [
  ['agedDays', 'Aged after', 'days in storage'], ['minScore', 'Lowest score shown', 'out of 10'], ['offerNow', '"Offer now" from', 'out of 10'],
  ['pDesign', 'Same design', 'points'], ['pColour', 'Same colour', 'points'], ['pFamily', 'Same colour family', 'points'],
  ['pW1', 'Weight within 0.1 kg', 'points'], ['pW2', 'Weight within 0.25 kg', 'points'], ['pQty', 'Enough pieces', 'points']
];

function ListEditor({ items, onChange, placeholder, render = x => x, parse = x => x }) {
  const [v, setV] = useState('');
  const add = () => { const x = v.trim(); if (!x) return; onChange([...items, parse(x)]); setV(''); };
  return (
    <div>
      <div className="tags">
        {items.map((it, i) => (
          <span className="tag" key={i}>{render(it)}
            <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Remove ${render(it)}`}><X size={13} /></button>
          </span>
        ))}
      </div>
      <div className="add-row">
        <input value={v} onChange={e => setV(e.target.value)} placeholder={placeholder} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button type="button" className="btn btn-secondary" onClick={add}><Plus size={15} /> Add</button>
      </div>
    </div>
  );
}

export default function Settings({ meta, refreshMeta }) {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const reset = async () => {
    setBusy(true);
    try { await api.resetDemo(); toast('Demo data reset: 84 movements, no requests or holds'); setConfirm(false); refreshMeta(); }
    catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  useEffect(() => { if (meta) setS({ ...meta.lists, rule: { ...meta.rule } }); }, [meta]);
  if (!s) return <Skeleton h={300} />;
  const save = async () => {
    setBusy(true);
    try { await api.saveSettings(s); toast('Settings saved'); refreshMeta(); }
    catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };
  const sections = [
    ['Scoring rule', 'How buyer requests are matched to racks. Group 8 assumptions, to be tuned with the manager.',
      <div className="rule-grid">{RULE_FIELDS.map(([k, label, unit]) => (
        <label className="field" key={k}><span>{label}</span>
          <input type="number" min="0" max="365" value={s.rule[k]} onChange={e => setS(x => ({ ...x, rule: { ...x.rule, [k]: e.target.value } }))} />
          <small>{unit}</small>
        </label>))}</div>],
    ['Designs', 'Every design the factory makes. These fill the dropdowns.',
      <ListEditor items={s.designs} onChange={v => setS(x => ({ ...x, designs: v }))} placeholder="New design name" />],
    ['Colours', 'Colours and their family. Same-family colours earn partial points. Type "Olive : Green".',
      <ListEditor items={s.colours} onChange={v => setS(x => ({ ...x, colours: v }))} placeholder="Name : family"
        render={c => `${c.name} · ${c.family}`} parse={t => { const [name, family] = t.split(':').map(y => y.trim()); return { name, family: family || name }; }} />],
    ['Racks', 'Storage locations.', <ListEditor items={s.racks} onChange={v => setS(x => ({ ...x, racks: v }))} placeholder="e.g. D-1" />],
    ['Weights', 'Blanket weights in kg.', <ListEditor items={s.weights} onChange={v => setS(x => ({ ...x, weights: v }))} placeholder="e.g. 3.5" render={w => `${Number(w).toFixed(1)} kg`} parse={Number} />]
  ];
  return (
    <div className="page">
      <PageHead title="Settings" sub="The manager's controls. Changes apply to every score and dropdown right away.">
        <button className="btn btn-secondary" onClick={() => setConfirm(true)} disabled={busy}><RotateCcw size={15} /> Reset demo data</button>
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? <span className="spin" /> : <Save size={15} />} Save changes</button>
      </PageHead>
      <section className="card">
        {sections.map(([t, d, body]) => (
          <div className="settings-section" key={t}><div><h3>{t}</h3><p>{d}</p></div><div>{body}</div></div>
        ))}
      </section>
      {confirm && (
        <Sheet title="Reset the demo data?" sub="For the prototype only" onClose={() => setConfirm(false)}>
          <Banner tone="warn">This puts back the 84 synthetic movements and the default rule, lists and racks. Every buyer request, hold and movement logged since is deleted. It cannot be undone.</Banner>
          <div className="actions">
            <button className="btn btn-secondary" onClick={() => setConfirm(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={reset} disabled={busy}>{busy ? <span className="spin" /> : <RotateCcw size={15} />} Reset demo data</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
