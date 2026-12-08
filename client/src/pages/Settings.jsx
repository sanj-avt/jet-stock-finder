import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Icon, toast, Skeleton } from '../components/ui.jsx';

const RULE_FIELDS = [
  ['agedDays', 'Aged after (days in storage)'], ['minScore', 'Lowest score to show'], ['offerNow', '"Offer now" from score'],
  ['pDesign', 'Points: same design'], ['pColour', 'Points: same colour'], ['pFamily', 'Points: same colour family'],
  ['pW1', 'Points: weight within 0.1 kg'], ['pW2', 'Points: weight within 0.25 kg'], ['pQty', 'Points: enough pieces']
];

function ListEditor({ title, items, onChange, placeholder, render = x => x, parse = x => x }) {
  const [v, setV] = useState('');
  const add = () => { const x = v.trim(); if (!x) return; onChange([...items, parse(x)]); setV(''); };
  return (
    <section className="card">
      <h3>{title}</h3>
      <div className="tags">
        {items.map((it, i) => (
          <span className="tag edit" key={i}>{render(it)}
            <button onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Remove ${render(it)}`}><Icon name="x" size={13} /></button>
          </span>
        ))}
      </div>
      <div className="add-row">
        <input value={v} onChange={e => setV(e.target.value)} placeholder={placeholder} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button className="btn ghost sm" onClick={add}><Icon name="plus" size={16} /> Add</button>
      </div>
    </section>
  );
}

export default function Settings({ meta, refreshMeta }) {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (meta) setS({ ...meta.lists, rule: { ...meta.rule } }); }, [meta]);
  if (!s) return <Skeleton h={200} n={2} />;

  const save = async () => {
    setBusy(true);
    try { await api.saveSettings(s); toast('Settings saved. Every score now uses them.'); refreshMeta(); }
    catch (x) { toast(x.message, true); } finally { setBusy(false); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Settings</h1><p className="muted">The manager's controls: the lists in every dropdown, and the scoring rule.</p></div>
        <div className="actions"><button className="btn" onClick={save} disabled={busy}>{busy ? <span className="spin" /> : <Icon name="check" size={18} />} Save changes</button></div>
      </div>
      <section className="card">
        <h3>Scoring rule</h3>
        <p className="muted small">Group 8 assumptions, to be tuned with the manager.</p>
        <div className="rule-grid">
          {RULE_FIELDS.map(([k, label]) => (
            <label className="field" key={k}><span>{label}</span>
              <input type="number" min="0" max="365" value={s.rule[k]} onChange={e => setS(x => ({ ...x, rule: { ...x.rule, [k]: e.target.value } }))} />
            </label>
          ))}
        </div>
      </section>
      <div className="grid2">
        <ListEditor title="Designs" items={s.designs} onChange={v => setS(x => ({ ...x, designs: v }))} placeholder="New design name" />
        <ListEditor title="Racks" items={s.racks} onChange={v => setS(x => ({ ...x, racks: v }))} placeholder="e.g. D-1" />
        <ListEditor title="Colours (name : family)" items={s.colours} onChange={v => setS(x => ({ ...x, colours: v }))}
          placeholder="e.g. Olive : Green" render={c => `${c.name} · ${c.family}`}
          parse={t => { const [name, family] = t.split(':').map(y => y.trim()); return { name, family: family || name }; }} />
        <ListEditor title="Weights (kg)" items={s.weights} onChange={v => setS(x => ({ ...x, weights: v }))} placeholder="e.g. 3.5"
          render={w => `${Number(w).toFixed(1)} kg`} parse={Number} />
      </div>
    </div>
  );
}
