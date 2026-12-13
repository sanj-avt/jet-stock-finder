import { Router } from 'express';
import crypto from 'node:crypto';
import { Movement, BuyerRequest, Settings, Hold } from '../models/index.js';
import { enrichStock, rankMatches, validateMovement, familyMap, lineKey, DEFAULT_RULE } from '../lib/rules.js';
import { seed } from '../seed.js';

const router = Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

/* ---------- access code (optional: set ACCESS_CODE on the server) ---------- */
function codeOk(given) {
  const want = process.env.ACCESS_CODE || '';
  if (!want) return true;
  const a = Buffer.from(String(given || '')), b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
router.get('/health', (req, res) => res.json({ ok: true }));
router.get('/auth', (req, res) => res.json({ required: !!process.env.ACCESS_CODE }));
router.post('/auth', (req, res) => codeOk(req.body?.code) ? res.json({ ok: true }) : bad(res, 'Wrong access code.', 401));
router.use((req, res, next) => codeOk(req.get('x-access-code')) ? next() : bad(res, 'Access code needed.', 401));

/* ---------- helpers ---------- */
async function getSettings() {
  const s = await Settings.findOne({ key: 'main' }).lean();
  if (!s) throw Object.assign(new Error('Database not seeded yet.'), { status: 503 });
  s.rule = { ...DEFAULT_RULE, ...(s.rule || {}) };
  return s;
}

/** Stock on hand per design + weight + colour + rack, calculated in MongoDB from the movements. */
async function stockLines(rule, { includeEmpty = false } = {}) {
  const rows = await Movement.aggregate([
    { $group: {
        _id: { design: '$design', weightKg: '$weightKg', colour: '$colour', rack: '$rack' },
        onHand: { $sum: { $cond: [{ $eq: ['$type', 'IN'] }, '$qty', { $multiply: ['$qty', -1] }] } },
        firstIn: { $min: { $cond: [{ $eq: ['$type', 'IN'] }, { $ifNull: ['$origDate', '$date'] }, null] } },
        lastMove: { $max: '$date' },
        moves: { $sum: 1 } } },
    { $project: { _id: 0, design: '$_id.design', weightKg: '$_id.weightKg', colour: '$_id.colour', rack: '$_id.rack',
                  onHand: 1, firstIn: 1, lastMove: 1, moves: 1 } },
    ...(includeEmpty ? [] : [{ $match: { onHand: { $ne: 0 } } }]),
    { $sort: { design: 1, weightKg: 1, colour: 1, rack: 1 } }
  ]);
  const held = await heldByLine();
  return enrichStock(rows, rule).map(l => {
    const h = Math.min(held[lineKey(l)] || 0, Math.max(l.onHand, 0));
    return { ...l, held: h, available: l.onHand - h };
  });
}

/** Holds past their date stop counting; then sum what is still held per stock line. */
async function expireHolds() {
  await Hold.updateMany({ status: 'active', expiresAt: { $lt: new Date() } }, { $set: { status: 'expired', closedAt: new Date() } });
}
async function heldByLine() {
  await expireHolds();
  const rows = await Hold.find({ status: 'active' }).lean();
  return rows.reduce((m, h) => ((m[lineKey(h)] = (m[lineKey(h)] || 0) + h.qty), m), {});
}
const sameLine = (a, b) => a.design === b.design && Number(a.weightKg) === Number(b.weightKg) && a.colour === b.colour && a.rack === b.rack;
const nextRef = async prefix => `${prefix}-${1001 + await Movement.countDocuments()}`;

function cleanQuery(b = {}) {
  return { design: String(b.design || '').trim(), weightKg: b.weightKg === '' || b.weightKg == null ? '' : Number(b.weightKg),
           colour: String(b.colour || '').trim(), qty: Number(b.qty) || 0 };
}

/* ---------- read ---------- */
router.get('/meta', wrap(async (req, res) => {
  const s = await getSettings();
  const stock = await stockLines(s.rule);
  const live = stock.filter(l => l.onHand > 0);
  const [movements, requests] = await Promise.all([Movement.estimatedDocumentCount(), BuyerRequest.estimatedDocumentCount()]);
  const activeHolds = await Hold.countDocuments({ status: 'active' });
  res.json({
    lists: { designs: s.designs, colours: s.colours, racks: s.racks, weights: s.weights },
    rule: s.rule,
    summary: { pieces: live.reduce((a, l) => a + l.onHand, 0), lines: live.length,
               held: live.reduce((a, l) => a + l.held, 0), available: live.reduce((a, l) => a + l.available, 0), activeHolds,
               aged: live.filter(l => l.aged).length, negative: stock.filter(l => l.onHand < 0).length,
               movements, requests }
  });
}));

router.get('/stock', wrap(async (req, res) => {
  const s = await getSettings();
  res.json(await stockLines(s.rule, { includeEmpty: req.query.all === '1' }));
}));

router.get('/stock.csv', wrap(async (req, res) => {
  const s = await getSettings();
  const rows = await stockLines(s.rule);
  const esc = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
  const lines = [['design', 'weight_kg', 'colour', 'rack', 'on_hand', 'first_in', 'days_in_storage', 'aged'].join(',')]
    .concat(rows.map(l => [l.design, l.weightKg.toFixed(1), l.colour, l.rack, l.onHand,
      l.firstIn ? new Date(l.firstIn).toISOString().slice(0, 10) : '', l.days ?? '', l.aged ? 'AGED' : ''].map(esc).join(',')));
  res.type('text/csv').attachment('jet-stock.csv').send(lines.join('\n'));
}));

router.get('/aged', wrap(async (req, res) => {
  const s = await getSettings();
  res.json((await stockLines(s.rule)).filter(l => l.aged).sort((a, b) => b.days - a.days));
}));

router.get('/insights', wrap(async (req, res) => {
  const s = await getSettings();
  const stock = (await stockLines(s.rule)).filter(l => l.onHand > 0);
  const sumBy = key => Object.entries(stock.reduce((m, l) => ((m[l[key]] = (m[l[key]] || 0) + l.onHand), m), {}))
    .map(([name, pieces]) => ({ name, pieces })).sort((a, b) => b.pieces - a.pieces);
  const weekly = await Movement.aggregate([
    { $match: { transfer: { $ne: true } } },
    { $group: { _id: { week: { $dateTrunc: { date: '$date', unit: 'week' } }, type: '$type' }, qty: { $sum: '$qty' } } },
    { $group: { _id: '$_id.week', items: { $push: { k: '$_id.type', v: '$qty' } } } },
    { $project: { _id: 0, week: '$_id', flow: { $arrayToObject: '$items' } } },
    { $sort: { week: 1 } }
  ]);
  const ageBands = [['0–30 days', 0, 30], ['31–60 days', 31, s.rule.agedDays], [`Over ${s.rule.agedDays} days`, s.rule.agedDays + 1, 1e9]]
    .map(([name, lo, hi]) => ({ name, pieces: stock.filter(l => l.days >= lo && l.days <= hi).reduce((a, l) => a + l.onHand, 0) }));
  const DAY = 86400000, now = Date.now();
  const flow = await Movement.aggregate([
    { $match: { date: { $gte: new Date(now - 14 * DAY) }, transfer: { $ne: true } } },
    { $group: { _id: { recent: { $gte: ['$date', new Date(now - 7 * DAY)] }, type: '$type' }, qty: { $sum: '$qty' }, n: { $sum: 1 } } }
  ]);
  const pick = (recent, type) => flow.find(f => f._id.recent === recent && f._id.type === type)?.qty || 0;
  const [req7, reqPrev] = await Promise.all([
    BuyerRequest.countDocuments({ date: { $gte: new Date(now - 7 * DAY) } }),
    BuyerRequest.countDocuments({ date: { $gte: new Date(now - 14 * DAY), $lt: new Date(now - 7 * DAY) } })
  ]);
  res.json({
    last7: { in: pick(true, 'IN'), out: pick(true, 'OUT'), requests: req7 },
    prev7: { in: pick(false, 'IN'), out: pick(false, 'OUT'), requests: reqPrev },
    byRack: sumBy('rack'), byDesign: sumBy('design'), ageBands,
    weekly: weekly.map(w => ({ week: w.week, in: w.flow.IN || 0, out: w.flow.OUT || 0 }))
  });
}));

router.get('/movements', wrap(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 500);
  const f = {};
  for (const k of ['design', 'colour', 'rack']) if (req.query[k]) f[k] = String(req.query[k]);
  if (req.query.weightKg) f.weightKg = Number(req.query.weightKg);
  if (['IN', 'OUT'].includes(req.query.type)) f.type = req.query.type;
  res.json(await Movement.find(f).sort({ date: -1, createdAt: -1 }).limit(limit).lean());
}));

/* ---------- racks and designs (Sortly-style locations, Zoho-style item groups) ---------- */
router.get('/racks', wrap(async (req, res) => {
  const s = await getSettings();
  const live = (await stockLines(s.rule)).filter(l => l.onHand > 0);
  const last = await Movement.aggregate([{ $group: { _id: '$rack', lastMove: { $max: '$date' } } }]);
  res.json(s.racks.map(rack => {
    const ls = live.filter(l => l.rack === rack);
    return { rack, pieces: ls.reduce((a, l) => a + l.onHand, 0), available: ls.reduce((a, l) => a + l.available, 0),
             held: ls.reduce((a, l) => a + l.held, 0), lines: ls.length, aged: ls.filter(l => l.aged).length,
             agedPieces: ls.filter(l => l.aged).reduce((a, l) => a + l.onHand, 0),
             designs: [...new Set(ls.map(l => l.design))].length,
             oldest: ls.reduce((m, l) => Math.max(m, l.days ?? 0), 0),
             lastMove: last.find(x => x._id === rack)?.lastMove || null };
  }));
}));

router.get('/designs', wrap(async (req, res) => {
  const s = await getSettings();
  const live = (await stockLines(s.rule)).filter(l => l.onHand > 0);
  const variants = s.weights.length * s.colours.length;
  res.json(s.designs.map(design => {
    const ls = live.filter(l => l.design === design);
    const inStock = new Set(ls.map(l => `${l.weightKg}|${l.colour}`)).size;
    return { design, pieces: ls.reduce((a, l) => a + l.onHand, 0), available: ls.reduce((a, l) => a + l.available, 0),
             held: ls.reduce((a, l) => a + l.held, 0), lines: ls.length, variantsInStock: inStock, variants,
             racks: [...new Set(ls.map(l => l.rack))].sort(), aged: ls.filter(l => l.aged).length,
             colours: [...new Set(ls.map(l => l.colour))] };
  }).sort((a, b) => b.pieces - a.pieces));
}));

/* ---------- holds: on hand, held for a buyer, and free to offer (Odoo / NetSuite "available") ---------- */
router.get('/holds', wrap(async (req, res) => {
  await expireHolds();
  const f = req.query.status === 'all' ? {} : { status: req.query.status || 'active' };
  res.json(await Hold.find(f).sort({ status: 1, createdAt: -1 }).limit(200).lean());
}));

router.post('/holds', wrap(async (req, res) => {
  const s = await getSettings();
  const b = req.body || {};
  const h = { design: String(b.design || ''), weightKg: Number(b.weightKg), colour: String(b.colour || ''), rack: String(b.rack || ''),
              qty: Number(b.qty), buyer: String(b.buyer || '').trim(), heldBy: String(b.heldBy || '').trim() };
  if (!(h.qty > 0) || !Number.isInteger(h.qty)) return bad(res, 'Hold a whole number of pieces above 0.');
  const line = (await stockLines(s.rule)).find(l => sameLine(l, h));
  if (!line) return bad(res, 'That stock line is not in storage.');
  if (h.qty > line.available) return bad(res, `Only ${line.available} pcs of that line are free to hold in rack ${h.rack}.`);
  const days = Math.min(Math.max(Number(b.days) || 3, 1), 30);
  const doc = await Hold.create({ ...h, requestId: b.requestId || undefined, expiresAt: new Date(Date.now() + days * 86400000),
                                  ref: `HLD-${1001 + await Hold.countDocuments()}` });
  res.status(201).json({ hold: doc, available: line.available - h.qty });
}));

router.post('/holds/:id/release', wrap(async (req, res) => {
  const doc = await Hold.findOneAndUpdate({ _id: req.params.id, status: 'active' }, { $set: { status: 'released', closedAt: new Date() } }, { new: true }).catch(() => null);
  if (!doc) return bad(res, 'Hold not found, or no longer active.', 404);
  res.json({ hold: doc });
}));

/** The buyer said yes: the held pieces leave storage as a dispatch. */
router.post('/holds/:id/dispatch', wrap(async (req, res) => {
  const s = await getSettings();
  const hold = await Hold.findOne({ _id: req.params.id, status: 'active' }).catch(() => null);
  if (!hold) return bad(res, 'Hold not found, or no longer active.', 404);
  const line = (await stockLines(s.rule)).find(l => sameLine(l, hold));
  if (!line || line.onHand < hold.qty) return bad(res, 'Fewer pieces are on the rack than the hold. Recount the rack.', 409);
  const mv = await Movement.create({ type: 'OUT', design: hold.design, weightKg: hold.weightKg, colour: hold.colour, rack: hold.rack,
    qty: hold.qty, ref: await nextRef('ORD'), loggedBy: String(req.body?.loggedBy || '').trim(), holdId: hold._id, date: new Date() });
  hold.status = 'dispatched'; hold.closedAt = new Date(); await hold.save();
  res.json({ hold, movement: mv });
}));

/* ---------- move stock between racks (inFlow-style transfer) ---------- */
router.post('/transfers', wrap(async (req, res) => {
  const s = await getSettings();
  const b = req.body || {};
  const t = { design: String(b.design || ''), weightKg: Number(b.weightKg), colour: String(b.colour || ''),
              from: String(b.fromRack || ''), to: String(b.toRack || ''), qty: Number(b.qty), loggedBy: String(b.loggedBy || '').trim() };
  if (!s.racks.includes(t.from) || !s.racks.includes(t.to)) return bad(res, 'Pick both racks from the list.');
  if (t.from === t.to) return bad(res, 'Pick two different racks.');
  if (!(t.qty > 0) || !Number.isInteger(t.qty)) return bad(res, 'Quantity must be a whole number above 0.');
  const stock = await stockLines(s.rule);
  const src = stock.find(l => sameLine(l, { ...t, rack: t.from }));
  if (!src || src.available < t.qty) return bad(res, `Only ${src?.available || 0} pcs of that line are free to move from rack ${t.from}.`);
  const ref = await nextRef('TRF');
  const base = { design: t.design, weightKg: t.weightKg, colour: t.colour, qty: t.qty, ref, loggedBy: t.loggedBy, transfer: true, date: new Date() };
  const [out, inn] = await Movement.insertMany([{ ...base, type: 'OUT', rack: t.from }, { ...base, type: 'IN', rack: t.to, origDate: src.firstIn }]);
  res.status(201).json({ ref, movements: [out, inn] });
}));

router.get('/requests', wrap(async (req, res) => {
  res.json(await BuyerRequest.find().sort({ date: -1 }).limit(Math.min(Number(req.query.limit) || 30, 200)).lean());
}));

/* ---------- match + request ---------- */
router.post('/match', wrap(async (req, res) => {
  const s = await getSettings();
  const q = cleanQuery(req.body);
  if (!q.design) return bad(res, 'Pick a design.');
  res.json({ query: q, matches: rankMatches(await stockLines(s.rule), q, familyMap(s.colours), s.rule), rule: s.rule });
}));

router.post('/requests', wrap(async (req, res) => {
  const s = await getSettings();
  const q = cleanQuery(req.body);
  if (!q.design) return bad(res, 'Pick a design.');
  if (!(q.qty > 0)) return bad(res, 'Enter the quantity the buyer needs.');
  if (!(q.weightKg > 0)) return bad(res, 'Enter the weight in kg.');
  const matches = rankMatches(await stockLines(s.rule), q, familyMap(s.colours), s.rule);
  const doc = await BuyerRequest.create({
    buyer: String(req.body.buyer || '').trim(), requestedBy: String(req.body.requestedBy || '').trim(), ...q,
    bestScore: matches[0]?.score || 0, offerNow: matches.filter(m => m.result === 'Offer now').length,
    alternatives: matches.filter(m => m.result === 'Alternative').length, topRack: matches[0]?.rack || '',
    matches: matches.map(({ rack, design, weightKg, colour, onHand, available, score, d, c, w, q: qq, result }) =>
      ({ rack, design, weightKg, colour, onHand, available, score, d, c, w, q: qq, result }))
  });
  res.status(201).json({ request: doc, matches, rule: s.rule });
}));

/* ---------- log a movement ---------- */
router.post('/movements', wrap(async (req, res) => {
  const s = await getSettings();
  const b = req.body || {};
  const m = { type: String(b.type || '').toUpperCase(), design: String(b.design || '').trim(), weightKg: Number(b.weightKg),
              colour: String(b.colour || '').trim(), qty: Number(b.qty), rack: String(b.rack || '').trim(),
              ref: String(b.ref || '').trim(), loggedBy: String(b.loggedBy || '').trim() };
  const lists = { designs: s.designs, colours: s.colours, racks: s.racks };
  const before = await stockLines(s.rule);
  const err = validateMovement(m, lists, before);
  if (err) return bad(res, err);
  if (!m.ref) m.ref = await nextRef(m.type === 'IN' ? 'RUN' : 'ORD');
  const doc = await Movement.create({ ...m, date: new Date() });
  const after = await stockLines(s.rule, { includeEmpty: true });
  const line = after.find(l => l.design === m.design && l.weightKg === m.weightKg && l.colour === m.colour && l.rack === m.rack);
  res.status(201).json({ movement: doc, onHand: line ? line.onHand : 0 });
}));

/** Undo a mistake: only the most recent movements, within 15 minutes of logging. */
router.delete('/movements/:id', wrap(async (req, res) => {
  const doc = await Movement.findById(req.params.id).catch(() => null);
  if (!doc) return bad(res, 'Movement not found.', 404);
  if (Date.now() - doc.createdAt.getTime() > 15 * 60 * 1000) return bad(res, 'Only movements logged in the last 15 minutes can be undone.', 409);
  const group = doc.transfer ? await Movement.find({ ref: doc.ref, transfer: true }) : [doc];
  const s = await getSettings();
  const stock = await stockLines(s.rule, { includeEmpty: true });
  for (const m of group.filter(x => x.type === 'IN')) {
    const line = stock.find(l => sameLine(l, m));
    if (line && line.onHand - m.qty < 0) return bad(res, 'Some of these pieces were already dispatched or moved, so this cannot be undone.', 409);
  }
  await Movement.deleteMany({ _id: { $in: group.map(x => x._id) } });
  if (doc.holdId) await Hold.updateOne({ _id: doc.holdId, status: 'dispatched' }, { $set: { status: 'active' }, $unset: { closedAt: 1 } });
  res.json({ ok: true, removed: group.length });
}));

/* ---------- settings ---------- */
/** Prototype only: put back the 84 synthetic movements and default settings, and clear requests and holds. */
let resetting = false;
router.post('/demo/reset', wrap(async (req, res) => {
  if (resetting) return bad(res, 'A reset is already running. Try again in a few seconds.', 409);
  resetting = true;
  try { await seed({ reset: true }); } finally { resetting = false; }
  res.json({ ok: true, movements: await Movement.countDocuments() });
}));

router.put('/settings', wrap(async (req, res) => {
  const b = req.body || {};
  const update = {};
  const strList = v => Array.isArray(v) ? [...new Set(v.map(x => String(x).trim()).filter(Boolean))] : null;
  if (b.designs) { const v = strList(b.designs); if (!v?.length) return bad(res, 'Keep at least one design.'); update.designs = v; }
  if (b.racks) { const v = strList(b.racks); if (!v?.length) return bad(res, 'Keep at least one rack.'); update.racks = v; }
  if (b.weights) {
    const v = [...new Set(b.weights.map(Number))].filter(n => n > 0 && n <= 10).sort((x, y) => x - y);
    if (!v.length) return bad(res, 'Keep at least one weight.'); update.weights = v;
  }
  if (b.colours) {
    const v = b.colours.map(c => ({ name: String(c.name || '').trim(), family: String(c.family || '').trim() })).filter(c => c.name);
    if (!v.length) return bad(res, 'Keep at least one colour.'); update.colours = v;
  }
  if (b.rule) {
    const r = {};
    for (const k of Object.keys(DEFAULT_RULE)) {
      if (b.rule[k] == null) continue;
      const n = Number(b.rule[k]);
      if (!Number.isFinite(n) || n < 0 || n > 365) return bad(res, `Rule value ${k} must be a number from 0 to 365.`);
      r[k] = n;
    }
    for (const [k, v] of Object.entries(r)) update[`rule.${k}`] = v;
  }
  await Settings.updateOne({ key: 'main' }, { $set: update });
  res.json(await getSettings());
}));

/* ---------- errors ---------- */
router.use((err, req, res, next) => {
  if (err.name === 'ValidationError' || err.name === 'CastError') return bad(res, err.message);
  console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Something went wrong on the server.' });
});

export default router;
