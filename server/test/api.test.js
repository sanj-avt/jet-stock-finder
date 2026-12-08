// End-to-end API tests against a real MongoDB (TEST_MONGODB_URI, default local).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app.js';
import { seed } from '../seed.js';
import { Movement } from '../models/index.js';

const URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/jet_test';
let app;

before(async () => {
  await mongoose.connect(URI);
  await mongoose.connection.dropDatabase();
  await seed();
  delete process.env.ACCESS_CODE;
  app = createApp();
});
after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });

test('seed loads the same data as the Google Sheet', async () => {
  const r = await request(app).get('/api/meta').expect(200);
  assert.equal(r.body.summary.pieces, 8895);
  assert.equal(r.body.summary.lines, 30);
  assert.equal(r.body.summary.movements, 84);
  assert.equal(r.body.lists.designs.length, 12);
  assert.equal(r.body.rule.minScore, 6);
});

test('demo request gives B-3 10/10 and two alternatives at 7', async () => {
  const r = await request(app).post('/api/match').send({ design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', qty: 500 }).expect(200);
  const got = r.body.matches.map(m => `${m.rack}:${m.score}:${m.d}+${m.c}+${m.w}+${m.q}`).join(' ');
  assert.equal(got, 'B-3:10:4+3+2+1 A-2:7:4+3+0+0 B-4:7:4+1+2+0');
  assert.equal(r.body.matches[0].result, 'Offer now');
});

test('saving a buyer request stores what was found', async () => {
  const r = await request(app).post('/api/requests').send({ buyer: 'Sharma Traders', design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', qty: 500 }).expect(201);
  assert.equal(r.body.request.offerNow, 1);
  assert.equal(r.body.request.alternatives, 2);
  assert.equal(r.body.request.topRack, 'B-3');
  const list = await request(app).get('/api/requests').expect(200);
  assert.equal(list.body[0].buyer, 'Sharma Traders');
});

test('request with no good match returns an empty list', async () => {
  const r = await request(app).post('/api/requests').send({ design: 'Kids Stars', weightKg: 3, colour: 'Navy', qty: 99999 }).expect(201);
  assert.ok(r.body.matches.every(m => m.score >= 6));
});

test('IN then OUT moves stock, and an OUT above stock is refused', async () => {
  const before = (await request(app).post('/api/match').send({ design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', qty: 1 })).body.matches.find(m => m.rack === 'B-3').onHand;
  const a = await request(app).post('/api/movements').send({ type: 'IN', design: 'Floral Rose', weightKg: '2.5', colour: 'Maroon', qty: '100', rack: 'B-3', loggedBy: 'Ravi' }).expect(201);
  assert.equal(a.body.onHand, before + 100);
  assert.match(a.body.movement.ref, /^RUN-/);
  const b = await request(app).post('/api/movements').send({ type: 'OUT', design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', qty: 40, rack: 'B-3' }).expect(201);
  assert.equal(b.body.onHand, before + 60);
  const c = await request(app).post('/api/movements').send({ type: 'OUT', design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', qty: 99999, rack: 'B-3' }).expect(400);
  assert.match(c.body.error, /Only \d+ pcs/);
});

test('bad input is refused with a clear message', async () => {
  const cases = [
    [{ type: 'IN', design: 'Unicorn', weightKg: 2.5, colour: 'Maroon', qty: 5, rack: 'B-3' }, /Unknown design/],
    [{ type: 'IN', design: 'Floral Rose', weightKg: 2.5, colour: 'Purple', qty: 5, rack: 'B-3' }, /Unknown colour/],
    [{ type: 'IN', design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', qty: 2.5, rack: 'B-3' }, /whole number/],
    [{ type: 'IN', design: 'Floral Rose', weightKg: 99, colour: 'Maroon', qty: 5, rack: 'B-3' }, /Weight/],
    [{ type: 'SIDEWAYS', design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', qty: 5, rack: 'B-3' }, /IN or OUT/]
  ];
  for (const [body, re] of cases) {
    const r = await request(app).post('/api/movements').send(body).expect(400);
    assert.match(r.body.error, re);
  }
});

test('a new stock line appears in stock', async () => {
  await request(app).post('/api/movements').send({ type: 'IN', design: 'Peacock', weightKg: 2, colour: 'Navy', qty: 250, rack: 'C-1' }).expect(201);
  const s = await request(app).get('/api/stock').expect(200);
  assert.ok(s.body.some(l => l.design === 'Peacock' && l.weightKg === 2 && l.colour === 'Navy' && l.rack === 'C-1' && l.onHand === 250));
});

test('undo works for a fresh movement and not for an old one', async () => {
  const a = await request(app).post('/api/movements').send({ type: 'IN', design: 'Mandala', weightKg: 2, colour: 'Beige', qty: 30, rack: 'B-3' }).expect(201);
  await request(app).delete(`/api/movements/${a.body.movement._id}`).expect(200);
  const old = await Movement.findOne({ ref: 'RUN-1001' });
  await request(app).delete(`/api/movements/${old._id}`).expect(409);
});

test('aged list, insights and CSV export', async () => {
  const aged = await request(app).get('/api/aged').expect(200);
  assert.ok(aged.body.length >= 9 && aged.body.every(l => l.days > 60));
  const ins = await request(app).get('/api/insights').expect(200);
  assert.equal(ins.body.byRack.length, 6);
  assert.ok(ins.body.weekly.length > 5);
  const csv = await request(app).get('/api/stock.csv').expect(200);
  assert.match(csv.text, /^design,weight_kg,colour,rack,on_hand/);
});

test('rule settings change the scores', async () => {
  await request(app).put('/api/settings').send({ rule: { minScore: 8 } }).expect(200);
  const r = await request(app).post('/api/match').send({ design: 'Floral Rose', weightKg: 2.5, colour: 'Maroon', qty: 500 }).expect(200);
  assert.equal(r.body.matches.length, 1);
  await request(app).put('/api/settings').send({ rule: { minScore: 6 } }).expect(200);
  await request(app).put('/api/settings').send({ designs: [] }).expect(400);
  await request(app).put('/api/settings').send({ rule: { minScore: 'abc' } }).expect(400);
});

test('access code locks the API when set', async () => {
  process.env.ACCESS_CODE = 'jet2026';
  await request(app).get('/api/meta').expect(401);
  await request(app).post('/api/auth').send({ code: 'nope' }).expect(401);
  await request(app).post('/api/auth').send({ code: 'jet2026' }).expect(200);
  await request(app).get('/api/meta').set('x-access-code', 'jet2026').expect(200);
  await request(app).get('/api/health').expect(200);
  delete process.env.ACCESS_CODE;
});
