// Read-only helpers over the catalog rows. Only Active rows are used (spec 15.3).

export const TAGS = {
  // benchmarks
  P: { margin: 1.3, range: 0.1 }, V: { margin: 1.5, range: 0.2 }, U: { margin: 2, range: 0.3 },
  D: { margin: 3, range: 0.4 }, A: { margin: 3, range: 0.4 }, user: { margin: 1, range: 0 },
};
export const PRICE_RANGE = { Q: 0.1, R: 0.2, L: 0.3, A: 0.4, O: 0, user: 0, D: 0.4 };
export const SIZES = ['nano', 'small', 'medium', 'large', 'xlarge'];

const active = (rows) => rows.filter((r) => (r.status || 'Active') === 'Active');
const byId = (rows) => new Map(active(rows).map((r) => [r.id, r]));

export function indexCatalog(catalog) {
  const prices = byId(catalog.prices);
  const hardware = byId(catalog.hardware);
  const useCases = byId(catalog.useCases);
  const a = Object.fromEntries(active(catalog.assumptions).map((r) => [r.id, r.value]));
  const bench = new Map();
  for (const b of active(catalog.benchmarks)) {
    const key = `${b.step}|${b.step === 'detector' ? b.model : ''}|${b.device}`;
    // H3: when several speeds exist for the same step and device, the slowest is used
    if (!bench.has(key) || bench.get(key).ms < b.ms) bench.set(key, b);
  }
  return { ...catalog, priceMap: prices, hardwareMap: hardware, useCaseMap: useCases, a, bench };
}

/**
 * A price for one project: a user override (tag user) or vendor quote (tag Q) replaces the catalog row.
 * Returns null when the value is "needs price".
 */
export function priceOf(cat, input, id) {
  const row = cat.priceMap.get(id);
  const override = input.overrides?.prices?.[id];
  if (isNum(override)) return { ...row, id, value: override, low: null, high: null, tag: 'user', date: input.date, source: 'Typed for this project' };
  const quote = (input.quotes || []).find((q) => q.itemId === id && (!q.validUntil || q.validUntil >= input.date));
  if (quote && isNum(quote.price)) {
    return { ...row, id, value: quote.price, low: null, high: null, tag: 'Q', date: quote.date, source: `Quote: ${quote.vendor || 'vendor'}`, taxIncluded: quote.taxIncluded };
  }
  if (!row || !isNum(row.value)) return null;
  return row;
}

/** Price in one scenario. PR1: the range is the wider of the tag range and the real low-high spread. */
export function priceValue(p, scenario) {
  const r = PRICE_RANGE[p.tag] ?? 0.4;
  if (scenario === 'best') return Math.min(p.value * (1 - r), p.low ?? Infinity);
  if (scenario === 'worst') return Math.max(p.value * (1 + r), p.high ?? -Infinity);
  return p.value;
}

/** Money factor of a tag in one scenario. */
export function factor(tag, scenario) {
  const r = PRICE_RANGE[tag] ?? 0;
  return scenario === 'best' ? 1 - r : scenario === 'worst' ? 1 + r : 1;
}

/** Time of one step on one device in ms for a scenario (spec 7.3), or null. */
export function stepTime(cat, input, step, size, device, scenario) {
  const dev = cat.hardwareMap.get(device)?.benchmarkDevice || device;
  const own = input.overrides?.benchmarks?.[`${step}|${step === 'detector' ? size : ''}|${dev}`];
  if (isNum(own)) return { ms: own, tag: 'user', anyDevice: false };
  const key = (d) => `${step}|${step === 'detector' ? size : ''}|${d}`;
  const row = cat.bench.get(key(dev)) || cat.bench.get(key('any'));
  if (!row) return null;
  const t = TAGS[row.tag] || TAGS.A;
  const ms = scenario === 'best' ? row.ms * (1 - t.range)
    : scenario === 'worst' ? row.ms * (1 + t.range) * t.margin
      : row.ms * t.margin;
  return { ms, tag: row.tag, anyDevice: row.device === 'any' };
}

export function isNum(x) {
  return typeof x === 'number' && Number.isFinite(x);
}
