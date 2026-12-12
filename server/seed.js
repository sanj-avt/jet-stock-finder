// Loads the lists, the rule and the 84 synthetic movements (the same data as the Google Sheet version).
// Runs automatically on first start when the database is empty; `npm run seed` resets it.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import mongoose from 'mongoose';
import { Movement, BuyerRequest, Settings, Hold } from './models/index.js';
import { DEFAULT_RULE } from './lib/rules.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export const SEED_SETTINGS = {
  key: 'main',
  designs: ['Floral Rose', 'Floral Lily', 'Paisley Royal', 'Tiger Print', 'Classic Check', 'Peacock',
            'Mandala', 'Leaf Trail', 'Geometric', 'Kids Stars', 'Plain Velvet', 'Zebra Stripe'],
  colours: [{ name: 'Maroon', family: 'Red' }, { name: 'Red', family: 'Red' }, { name: 'Navy', family: 'Blue' },
            { name: 'Beige', family: 'Neutral' }, { name: 'Grey', family: 'Neutral' }],
  racks: ['A-1', 'A-2', 'B-3', 'B-4', 'C-1', 'C-2'],
  weights: [2.0, 2.5, 3.0],
  rule: DEFAULT_RULE
};

export function seedMovements() {
  const rows = JSON.parse(readFileSync(path.join(here, 'data', 'movements.json'), 'utf8'));
  return rows.map(r => { const date = new Date(r.date + 'T00:00:00Z'); return { ...r, date, createdAt: date, updatedAt: date }; });
}

/** Seed only what is missing, unless reset is true. */
export async function seed({ reset = false } = {}) {
  if (reset) {
    await Promise.all([Movement.deleteMany({}), BuyerRequest.deleteMany({}), Settings.deleteMany({}), Hold.deleteMany({})]);
  }
  let made = false;
  if (!(await Settings.exists({ key: 'main' }))) { await Settings.create(SEED_SETTINGS); made = true; }
  if ((await Movement.estimatedDocumentCount()) === 0) { await Movement.insertMany(seedMovements(), { timestamps: false }); made = true; }
  return made;
}

// `node server/seed.js --reset`
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { default: dotenv } = await import('dotenv');
  dotenv.config();
  await mongoose.connect(process.env.MONGODB_URI);
  await seed({ reset: process.argv.includes('--reset') });
  console.log('Seeded:', await Movement.countDocuments(), 'movements');
  await mongoose.disconnect();
}
