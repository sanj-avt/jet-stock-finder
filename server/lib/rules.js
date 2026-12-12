// The Stock Finder rule. Pure functions, no database: the same logic as the Google Sheet
// and the Apps Script version, so all three give the same scores.

export const DEFAULT_RULE = {
  agedDays: 60,      // over this many days in storage = aged surplus
  minScore: 6,       // lowest score that is shown / offered
  offerNow: 9,       // score from which a rack is "Offer now"
  pDesign: 4,        // same design
  pColour: 3,        // same colour
  pFamily: 1,        // different colour, same colour family
  pW1: 2,            // weight within 0.1 kg
  pW2: 1,            // weight within 0.25 kg
  pQty: 1            // enough pieces on hand for the order
};

const startOfDay = d => { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; };

/** Add days-in-storage and the aged flag to stock lines from the aggregation. */
export function enrichStock(lines, rule, today = new Date()) {
  const t0 = startOfDay(today);
  return lines.map(l => {
    const days = l.onHand > 0 && l.firstIn ? Math.round((t0 - startOfDay(l.firstIn)) / 86400000) : null;
    return { ...l, days, aged: days != null && days > rule.agedDays };
  });
}

/** Score one stock line against a buyer request {design, weightKg, colour, qty}. */
export function scoreLine(line, q, families, rule) {
  const zero = { score: 0, d: 0, c: 0, w: 0, q: 0 };
  const have = line.available ?? line.onHand;   // pieces held for another buyer are not offered again
  if (!q.design || have <= 0) return zero;
  const d = line.design === q.design ? rule.pDesign : 0;
  let c = 0;
  if (q.colour) {
    if (line.colour === q.colour) c = rule.pColour;
    else if (families[line.colour] && families[line.colour] === families[q.colour]) c = rule.pFamily;
  }
  let w = 0;
  if (q.weightKg !== '' && q.weightKg != null && !Number.isNaN(Number(q.weightKg))) {
    const diff = Math.round(Math.abs(line.weightKg - Number(q.weightKg)) * 100) / 100;
    w = diff <= 0.1 ? rule.pW1 : diff <= 0.25 ? rule.pW2 : 0;
  }
  const qq = q.qty && have >= Number(q.qty) ? rule.pQty : 0;
  return { score: d + c + w + qq, d, c, w, q: qq };
}

/** Racks at or above the minimum score, best first. */
export function rankMatches(stock, q, families, rule) {
  return stock
    .map(l => ({ ...l, ...scoreLine(l, q, families, rule) }))
    .filter(m => m.score >= rule.minScore)
    .map(m => ({ ...m, result: m.score >= rule.offerNow ? 'Offer now' : 'Alternative' }))
    .sort((a, b) => b.score - a.score || (b.available ?? b.onHand) - (a.available ?? a.onHand));
}

/** Check a movement before it is saved. Returns an error message or ''. */
export function validateMovement(m, lists, stock) {
  if (!['IN', 'OUT'].includes(m.type)) return 'Type must be IN or OUT.';
  if (!lists.designs.includes(m.design)) return 'Unknown design: add it in Settings first.';
  if (!lists.colours.some(c => c.name === m.colour)) return 'Unknown colour: add it in Settings first.';
  if (!lists.racks.includes(m.rack)) return 'Unknown rack: add it in Settings first.';
  if (!(Number(m.weightKg) > 0 && Number(m.weightKg) <= 10)) return 'Weight must be a number of kg, e.g. 2.5.';
  if (!(Number(m.qty) > 0) || !Number.isInteger(Number(m.qty))) return 'Quantity must be a whole number above 0.';
  if (m.type === 'OUT') {
    const line = stock.find(l => l.design === m.design && l.weightKg === Number(m.weightKg) && l.colour === m.colour && l.rack === m.rack);
    const have = line ? (line.available ?? line.onHand) : 0;
    const held = line ? (line.held || 0) : 0;
    if (Number(m.qty) > have) return held
      ? `Only ${have} pcs of that line are free in rack ${m.rack} (${held} are held for a buyer). Dispatch the hold instead, or release it first.`
      : `Only ${have} pcs of that line are in rack ${m.rack}. Check the rack or the quantity.`;
  }
  return '';
}

export function familyMap(colours) {
  return Object.fromEntries(colours.map(c => [c.name, c.family]));
}

export const lineKey = l => `${l.design}|${Number(l.weightKg).toFixed(2)}|${l.colour}|${l.rack}`;
