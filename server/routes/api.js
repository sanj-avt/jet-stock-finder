import { Router } from 'express';
import crypto from 'node:crypto';
import { Movement, BuyerRequest, Settings } from '../models/index.js';
import { enrichStock, rankMatches, validateMovement, familyMap, DEFAULT_RULE } from '../lib/rules.js';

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
        firstIn: { $min: { $cond: [{ $eq: ['$type', 'IN'] }, '$date', null] } },
        lastMove: { $max: '$date' },
        moves: { $sum: 1 } } },
    { $project: { _id: 0, design: '$_id.design', weightKg: '$_id.weightKg', colour: '$_id.colour', rack: '$_id.rack',
                  onHand: 1, firstIn: 1, lastMove: 1, moves: 1 } },
    ...(includeEmpty ? [] : [{ $match: { onHand: { $ne: 0 } } }]),
    { $sort: { design: 1, weightKg: 1, colour: 1, rack: 1 } }
  ]);
  return enrichStock(rows, rule);
}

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
  res.json({
    lists: { designs: s.designs, colours: s.colours, racks: s.racks, weights: s.weights },
    rule: s.rule,
    summary: { pieces: live.reduce((a, l) => a + l.onHand, 0), lines: live.length,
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
    { $group: { _id: { week: { $dateTrunc: { date: '$date', unit: 'week' } }, type: '$type' }, qty: { $sum: '$qty' } } },
    { $group: { _id: '$_id.week', items: { $push: { k: '$_id.type', v: '$qty' } } } },
    { $project: { _id: 0, week: '$_id', flow: { $arrayToObject: '$items' } } },
    { $sort: { week: 1 } }
  ]);
  const ageBands = [['0–30 days', 0, 30], ['31–60 days', 31, s.rule.agedDays], [`Over ${s.rule.agedDays} days`, s.rule.agedDays + 1, 1e9]]
    .map(([name, lo, hi]) => ({ name, pieces: stock.filter(l => l.days >= lo && l.days <= hi).reduce((a, l) => a + l.onHand, 0) }));
  const DAY = 86400000, now = Date.now();
  const flow = await Movement.aggregate([
    { $match: { date: { $gte: new Date(now - 14 * DAY) } } },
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
  res.json(await Movement.find().sort({ date: -1, createdAt: -1 }).limit(limit).lean());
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
    matches: matches.map(({ rack, design, weightKg, colour, onHand, score, d, c, w, q: qq, result }) =>
      ({ rack, design, weightKg, colour, onHand, score, d, c, w, q: qq, result }))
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
  if (!m.ref) m.ref = (m.type === 'IN' ? 'RUN-' : 'ORD-') + (1001 + await Movement.countDocuments());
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
  if (doc.type === 'IN') {
    const s = await getSettings();
    const line = (await stockLines(s.rule, { includeEmpty: true }))
      .find(l => l.design === doc.design && l.weightKg === doc.weightKg && l.colour === doc.colour && l.rack === doc.rack);
    if (line && line.onHand - doc.qty < 0) return bad(res, 'Some of these pieces were already dispatched, so this IN cannot be undone.', 409);
  }
  await doc.deleteOne();
  res.json({ ok: true });
}));

/* ---------- settings ---------- */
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
