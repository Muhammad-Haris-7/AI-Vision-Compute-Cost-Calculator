// Sensitivity (G-08), quality versus cost (G-09) and rule-based insights (spec 10.5, 13.3, 13.4).
import { priceOf, isNum } from './catalog.js';
import { basePlan } from './plan.js';
import { evaluate } from './evaluate.js';
import { quality, VERDICT_RANK } from './quality.js';
import { prepare } from './calculate.js';
import { RESOLUTIONS } from './validate.js';

const clone = (x) => structuredClone(x);
const rs = (n) => `Rs ${Math.round(n).toLocaleString('en-US')}`;

/** Each input is moved by -20% and +20% and the engine is run again. */
export function sensitivity(rawInput, catalog, option, { view = '3' } = {}) {
  const { cat, input } = prepare(rawInput, catalog);
  const eachRole = (p, f) => p.groups.forEach((g) => g.roles.forEach(f));
  const scalePrice = (id) => (p, k) => {
    const row = priceOf(cat, input, id);
    if (!row) return false;
    p.overrides = { ...p.overrides, prices: { ...p.overrides.prices, [id]: row.value * k } };
    return true;
  };

  const field = (get, key) => (p, k) => {
    const obj = get(p);
    if (!obj || !isNum(obj[key])) return false;
    obj[key] *= k;
    return true;
  };
  const changes = {
    'Number of stores': (p, k) => { p.groups.forEach((g) => { g.stores = Math.max(1, Math.round(g.stores * k)); }); return true; },
    'Cameras per role': (p, k) => { eachRole(p, (r) => { r.count = Math.max(1, Math.round(r.count * k)); }); return true; },
    'Analysis FPS': (p, k) => { p.fps *= k; return true; },
    'Video bitrate': (p, k) => {
      eachRole(p, (r) => {
        const b = r.bitrate ?? cat.a.bitrateDefault[r.resolution][r.codec];
        r.bitrate = b * k;
        if (r.recordingBitrate) r.recordingBitrate *= k;
      });
      return true;
    },
    'Retention days': (p, k) => { if (!p.retentionDays || p.videoKept === 'none') return false; p.retentionDays = Math.max(1, Math.round(p.retentionDays * k)); return true; },
    'Technician salary': field((p) => p.staff, 'technicianSalary'),
    'Cloud engineer salary': field((p) => p.staff, 'cloudEngineerSalary'),
    'Installation per store': field((p) => p, 'installationPerStore'),
    'Internet price': (p, k) => {
      let any = false;
      for (const prices of [p.internetPrices, ...p.groups.map((g) => g.internetPrices)]) for (const s of Object.keys(prices)) { prices[s] *= k; any = true; }
      return any;
    },
    'Device price': scalePrice('orin-kit'),
    'Cloud hourly price': scalePrice('aws-ondemand'),
    'Exchange rate': scalePrice('fx'),
    'Electricity price': scalePrice('electricity'),
    'Disk price': scalePrice('disk-4tb'),
  };

  const total = (p) => {
    const r = evaluate(cat, p, option, basePlan(), { full: false, view });
    return r.status === 'ranked' ? r.years[view].expected : null;
  };
  const base = total(input);
  if (base === null) return [];
  const rows = [];
  for (const [name, change] of Object.entries(changes)) {
    const results = [0.8, 1.2].map((k) => { const p = clone(input); return change(p, k) ? total(p) : null; });
    const [low, high] = results.map((t) => (t === null ? 0 : t - base));
    if (low || high) rows.push({ name, low, high, swing: Math.abs(high - low) });
  }
  return rows.sort((a, b) => b.swing - a.swing);
}

/** The chosen option re-run at 720p, 1080p, 4 MP and 4K with the default bitrate of each. */
export function qualityVsCost(rawInput, catalog, option, { view = '3' } = {}) {
  const { cat, input } = prepare(rawInput, catalog);
  const one = (p, label) => {
    const r = evaluate(cat, p, option, basePlan(), { view });
    const uses = new Map();
    for (const row of quality(cat, p)) for (const u of row.uses) {
      if (!uses.has(u.name) || VERDICT_RANK[u.verdict] > VERDICT_RANK[uses.get(u.name)]) uses.set(u.name, u.verdict);
    }
    const bitrates = [...new Set(p.groups.flatMap((g) => g.roles.map((x) => x.bitrate ?? cat.a.bitrateDefault[x.resolution][x.codec])))];
    const verdicts = [...uses].map(([name, verdict]) => ({ name, verdict }));
    if (r.status !== 'ranked') {
      return { label, bitrates, verdicts, status: r.missing?.length ? 'needs price' : 'not possible', why: r.missing?.length ? r.missing : r.reasons.map((x) => x.text) };
    }
    const amount = (test) => r.lines.filter(test).reduce((s, l) => s + l.amounts[view], 0);
    return {
      label, bitrates, verdicts, status: 'ok',
      steps: [...new Set((r.sizing.network || []).map((n) => n.step).filter(Boolean))],
      internet: amount((l) => l.key === 'internet'),
      storageGB: r.sizing.storageGB || 0,
      storage: amount((l) => l.category === 'storage'),
      compute: amount((l) => !['internet', 'storage'].includes(l.category) && l.key !== 'disks'),
      total: r.years[view].expected,
      best: r.years[view].best,
      worst: r.years[view].worst,
    };
  };
  const current = one(input, 'Current');
  const presets = RESOLUTIONS.map((res) => {
    const p = clone(input);
    p.groups.forEach((g) => g.roles.forEach((r) => { r.resolution = res; r.bitrate = null; r.recordingBitrate = null; }));
    const row = one(p, res);
    if (row.status === 'ok' && current.status === 'ok') row.difference = row.total - current.total;
    return row;
  });
  let insight = null;
  const hi = presets[3];
  const mid = presets[1];
  if (hi.status === 'ok' && mid.status === 'ok') {
    const d = hi.total - mid.total;
    const moved = hi.verdicts.filter((v, i) => v.verdict !== mid.verdicts[i].verdict).map((v, _) => `${v.name} moves to ${v.verdict}`);
    insight = `Going from 1080p to 4K ${d >= 0 ? 'adds' : 'saves'} ${rs(Math.abs(d))}: internet ${rs(hi.internet - mid.internet)}, storage ${rs(hi.storage - mid.storage)}, everything else ${rs(hi.compute - mid.compute)}. ${moved.length ? `${moved.join('; ')}.` : 'No quality verdict changes.'}`;
  }
  return { current, presets, insight };
}

const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');

/** Short sentences filled with engine numbers, largest effect first. */
export function insights(catalog, result, { view = result.view } = {}) {
  const { cat } = prepare({}, catalog);
  const t = Object.fromEntries((cat.insights || []).map((i) => [i.id, i.text]));
  const out = [];
  const add = (id, effect, values) => { if (t[id]) out.push({ effect, text: fill(t[id], values) }); };
  const ranked = [...result.ranked].sort((a, b) => a.years[view].expected - b.years[view].expected);
  const years = view === 'total' ? `${result.input.months} months` : `${view} year${view === '1' ? '' : 's'}`;
  if (ranked.length > 1) {
    const [a, b] = ranked;
    const gap = b.years[view].expected - a.years[view].expected;
    add('gap', gap, { a: a.name, b: b.name, gap: rs(gap), years });
    for (const x of ranked) for (const y of ranked) {
      if (x === y) continue;
      const month = x.cumulative.findIndex((v, i) => v > y.cumulative[i]);
      if (month > 0 && x.cumulative[0] < y.cumulative[0]) add('crossover', Math.abs(x.years[view].expected - y.years[view].expected), { a: x.name, b: y.name, month });
    }
  }
  for (const o of ranked.slice(0, 2)) {
    const lines = [...o.lines].sort((a, b) => b.amounts[view] - a.amounts[view]);
    const top = lines[0];
    if (top) add('largest', top.amounts[view] / 2, { line: top.label, share: Math.round((top.amounts[view] / o.years[view].expected) * 100), option: o.name });
    const widest = [...o.lines].filter((l) => ['L', 'A', 'D', 'R', 'Q'].includes(l.tag))
      .sort((a, b) => (b.worst[view] - b.best[view]) - (a.worst[view] - a.best[view]))[0];
    if (widest && o.assumedShare > 0) add('assumed', (widest.worst[view] - widest.best[view]) / 2, { share: Math.round(o.assumedShare * 100), option: o.name, line: widest.label });
    const s = o.sizing;
    if (s.peakInstances > s.instances) add('peak', 1, { option: o.name, peak: `${s.peakInstances} instances`, normal: s.instances });
  }
  const poor = result.quality.reduce((n, q) => n + q.uses.filter((u) => u.verdict === 'Not enough').length, 0);
  if (poor) add('quality', Infinity, { count: poor });
  return out.sort((a, b) => b.effect - a.effect).map((x) => x.text);
}
