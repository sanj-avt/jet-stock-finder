// Holds, moves between racks, racks and designs: the features modelled on Odoo, inFlow, Sortly and Zoho.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app.js';
import { seed } from '../seed.js';
import { Hold } from '../models/index.js';

const URI = (process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/jet_test') + '_ops';
let app;
const B3 = { design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', rack: 'B-3' };
const demo = { design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', qty: 500 };
const line = async l => (await request(app).get('/api/stock').expect(200)).body
  .find(x => x.design === l.design && x.weightKg === l.weightKg && x.colour === l.colour && x.rack === l.rack);

before(async () => {
  await mongoose.connect(URI);
  await mongoose.connection.dropDatabase();
  await seed();
  delete process.env.ACCESS_CODE;
  app = createApp();
});
after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

test('racks and designs summaries add up to the stock total', async () => {
  const racks = (await request(app).get('/api/racks').expect(200)).body;
  const designs = (await request(app).get('/api/designs').expect(200)).body;
  assert.equal(racks.length, 6);
  assert.equal(racks.reduce((a, r) => a + r.pieces, 0), 8895);
  assert.equal(designs.reduce((a, d) => a + d.pieces, 0), 8895);
  const fr = designs.find(d => d.design === 'Floral Rose');
  assert.equal(fr.variants, 15);
  assert.ok(fr.racks.includes('B-3'));
  assert.equal(racks.find(r => r.rack === 'B-3').held, 0);
});

test('a hold makes pieces unavailable to the next buyer, and release frees them', async () => {
  const h = (await request(app).post('/api/holds').send({ ...B3, qty: 500, buyer: 'Sharma Traders', days: 3 }).expect(201)).body.hold;
  let l = await line(B3);
  assert.equal(l.onHand, 640); assert.equal(l.held, 500); assert.equal(l.available, 140);
  // the same request again: B-3 no longer has enough free pieces, so it loses the quantity point
  const m = (await request(app).post('/api/match').send(demo).expect(200)).body.matches.find(x => x.rack === 'B-3');
  assert.equal(m.score, 9);
  // cannot hold or dispatch more than is free
  await request(app).post('/api/holds').send({ ...B3, qty: 200 }).expect(400);
  const out = await request(app).post('/api/movements').send({ ...B3, type: 'OUT', qty: 200 }).expect(400);
  assert.match(out.body.error, /held for a buyer/);
  const meta = (await request(app).get('/api/meta').expect(200)).body.summary;
  assert.equal(meta.held, 500); assert.equal(meta.activeHolds, 1);
  await request(app).post(`/api/holds/${h._id}/release`).expect(200);
  l = await line(B3);
  assert.equal(l.available, 640);
  await request(app).post(`/api/holds/${h._id}/release`).expect(404);
});

test('dispatching a hold logs an OUT, and undo puts the hold back', async () => {
  const h = (await request(app).post('/api/holds').send({ ...B3, qty: 100, buyer: 'Mehta & Sons' }).expect(201)).body.hold;
  const r = (await request(app).post(`/api/holds/${h._id}/dispatch`).send({ loggedBy: 'Test' }).expect(200)).body;
  assert.equal(r.movement.type, 'OUT'); assert.equal(r.movement.qty, 100); assert.equal(r.hold.status, 'dispatched');
  assert.equal((await line(B3)).onHand, 540);
  await request(app).delete(`/api/movements/${r.movement._id}`).expect(200);
  assert.equal((await line(B3)).onHand, 640);
  assert.equal((await Hold.findById(h._id)).status, 'active');
  await request(app).post(`/api/holds/${h._id}/release`).expect(200);
});

test('expired holds stop counting', async () => {
  await Hold.create({ ...B3, qty: 50, expiresAt: new Date(Date.now() - 1000) });
  assert.equal((await line(B3)).held, 0);
  assert.equal((await request(app).get('/api/holds?status=expired').expect(200)).body.length, 1);
});

test('moving stock between racks keeps the total and the age', async () => {
  const before = await line(B3);
  const r = (await request(app).post('/api/transfers').send({ design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', fromRack: 'B-3', toRack: 'C-1', qty: 40 }).expect(201)).body;
  assert.match(r.ref, /^TRF-/);
  const src = await line(B3), dst = await line({ ...B3, rack: 'C-1' });
  assert.equal(src.onHand, before.onHand - 40);
  assert.equal(dst.onHand, 40);
  // the new line in C-1 keeps B-3's first-in date, so it is just as old
  assert.equal(new Date(dst.firstIn).getTime(), new Date(before.firstIn).getTime());
  assert.equal(dst.days, before.days); assert.equal(dst.aged, true);
  const meta = (await request(app).get('/api/meta').expect(200)).body.summary;
  assert.equal(meta.pieces, 8895);
  const r2 = (await request(app).post('/api/transfers').send({ design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', fromRack: 'B-3', toRack: 'A-1', qty: 10 }).expect(201)).body;
  // moves are not counted as production or dispatch in the weekly flow
  const ins = (await request(app).get('/api/insights').expect(200)).body;
  assert.equal(ins.weekly.reduce((a, w) => a + w.in, 0), (await request(app).get('/api/movements?type=IN&limit=500').expect(200)).body.filter(m => !m.transfer).reduce((a, m) => a + m.qty, 0));
  // undo removes both halves
  const undo = (await request(app).delete(`/api/movements/${r2.movements[0]._id}`).expect(200)).body;
  assert.equal(undo.removed, 2);
  // refusals
  await request(app).post('/api/transfers').send({ design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', fromRack: 'B-3', toRack: 'B-3', qty: 1 }).expect(400);
  await request(app).post('/api/transfers').send({ design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', fromRack: 'B-3', toRack: 'C-1', qty: 99999 }).expect(400);
});

test('movement history filters by design and rack', async () => {
  const r = (await request(app).get('/api/movements?design=Floral%20Rose&rack=B-3&limit=100').expect(200)).body;
  assert.ok(r.length > 0);
  assert.ok(r.every(m => m.design === 'Floral Rose' && m.rack === 'B-3'));
});

test('reset puts the clean demo data back', async () => {
  await request(app).post('/api/holds').send({ ...B3, qty: 10, buyer: 'Test' }).expect(201);
  await request(app).post('/api/match').send({ ...demo, buyer: 'Test' });
  await request(app).put('/api/settings').send({ ...(await request(app).get('/api/meta')).body.lists, rule: { ...(await request(app).get('/api/meta')).body.rule, pDesign: 1 } });
  const r = (await request(app).post('/api/demo/reset').expect(200)).body;
  assert.equal(r.movements, 84);
  const meta = (await request(app).get('/api/meta').expect(200)).body;
  assert.equal(meta.summary.pieces, 8895); assert.equal(meta.summary.held, 0); assert.equal(meta.rule.pDesign, 4);
  assert.equal((await request(app).get('/api/requests').expect(200)).body.length, 0);
  const m = (await request(app).post('/api/match').send(demo).expect(200)).body.matches;
  assert.equal(m[0].rack, 'B-3'); assert.equal(m[0].score, 10);
});
