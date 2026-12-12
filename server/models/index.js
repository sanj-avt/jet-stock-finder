import mongoose from 'mongoose';
import { DEFAULT_RULE } from '../lib/rules.js';

const { Schema, model } = mongoose;

/** Every piece going into storage (IN) or out of it (OUT). Stock is calculated from these. */
const MovementSchema = new Schema({
  date: { type: Date, required: true, default: Date.now, index: true },
  type: { type: String, enum: ['IN', 'OUT'], required: true },
  design: { type: String, required: true, trim: true },
  weightKg: { type: Number, required: true, min: 0.1, max: 10 },
  colour: { type: String, required: true, trim: true },
  qty: { type: Number, required: true, min: 1 },
  rack: { type: String, required: true, trim: true },
  ref: { type: String, trim: true },
  loggedBy: { type: String, trim: true, default: '' },
  // a move between racks is logged as an OUT and an IN with the same ref; the IN keeps the
  // original first-in date so moving stock does not reset its age
  transfer: { type: Boolean, default: false },
  origDate: { type: Date },
  holdId: { type: Schema.Types.ObjectId }
}, { timestamps: true });
MovementSchema.index({ design: 1, weightKg: 1, colour: 1, rack: 1 });

/** Every buyer request and what the rule found for it. */
const MatchSchema = new Schema({
  rack: String, design: String, weightKg: Number, colour: String, onHand: Number,
  score: Number, d: Number, c: Number, w: Number, q: Number, result: String
}, { _id: false });

const RequestSchema = new Schema({
  date: { type: Date, default: Date.now, index: true },
  buyer: { type: String, trim: true, default: '' },
  design: { type: String, required: true },
  weightKg: { type: Number, required: true },
  colour: { type: String, required: true },
  qty: { type: Number, required: true, min: 1 },
  requestedBy: { type: String, trim: true, default: '' },
  bestScore: Number,
  offerNow: Number,
  alternatives: Number,
  topRack: String,
  matches: [MatchSchema]
}, { timestamps: true });

/** One document: the lists the dropdowns use, and the scoring rule. */
const SettingsSchema = new Schema({
  key: { type: String, default: 'main', unique: true },
  designs: [String],
  colours: [{ _id: false, name: String, family: String }],
  racks: [String],
  weights: [Number],
  rule: {
    agedDays: { type: Number, default: DEFAULT_RULE.agedDays },
    minScore: { type: Number, default: DEFAULT_RULE.minScore },
    offerNow: { type: Number, default: DEFAULT_RULE.offerNow },
    pDesign: { type: Number, default: DEFAULT_RULE.pDesign },
    pColour: { type: Number, default: DEFAULT_RULE.pColour },
    pFamily: { type: Number, default: DEFAULT_RULE.pFamily },
    pW1: { type: Number, default: DEFAULT_RULE.pW1 },
    pW2: { type: Number, default: DEFAULT_RULE.pW2 },
    pQty: { type: Number, default: DEFAULT_RULE.pQty }
  }
}, { timestamps: true });

/** Pieces held for a buyer: they stay on the rack but are not offered to anyone else. */
const HoldSchema = new Schema({
  design: { type: String, required: true },
  weightKg: { type: Number, required: true },
  colour: { type: String, required: true },
  rack: { type: String, required: true },
  qty: { type: Number, required: true, min: 1 },
  buyer: { type: String, trim: true, default: '' },
  heldBy: { type: String, trim: true, default: '' },
  requestId: { type: Schema.Types.ObjectId },
  status: { type: String, enum: ['active', 'released', 'dispatched', 'expired'], default: 'active', index: true },
  expiresAt: { type: Date, required: true },
  closedAt: { type: Date },
  ref: { type: String }
}, { timestamps: true });

export const Movement = model('Movement', MovementSchema);
export const BuyerRequest = model('Request', RequestSchema);
export const Settings = model('Settings', SettingsSchema);
export const Hold = model('Hold', HoldSchema);
