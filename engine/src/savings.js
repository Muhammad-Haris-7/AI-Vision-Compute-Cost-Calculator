// Savings levers L1-L18 (spec section 11). Each plan is recalculated as a whole.
import { priceOf, isNum } from './catalog.js';
import { basePlan, applyPlan, detectorFloorSteps, minFps, maxInterval } from './plan.js';
import { evaluate } from './evaluate.js';
import { quality, qualityWorse } from './quality.js';
import { prepare } from './calculate.js';
import { roleSteps } from './sizing.js';

const CONFLICTS = [['L1', 'L2'], ['L5', 'L10'], ['L11', 'L12'], ['L11', 'L16'], ['L12', 'L16'], ['L13', 'L15'], ['L13', 'L18'], ['L15', 'L18'], ['L14', 'L17']];
const conflicts = (ids) => CONFLICTS.some(([a, b]) => ids.includes(a) && ids.includes(b));
// Ties: the lower ID wins, except that L10 (peak only) is a smaller change than L5 (all day).
const tieRank = (id) => (id === 'L10' ? 4.9 : Number(id.slice(1)));
const MAX_EXHAUSTIVE = 100000;

/** The values each lever can take for this option, or the reason it is not offered. */
export function leverChoices(cat, input, base) {
  const option = base.option;
  const out = [];
  const lever = (id, values) => out.push({ id, values });
  const skip = (id, reason, kind = 'not_suggested') => out.push({ id, values: [], reason, kind });
  const roles = input.groups.flatMap((g) => g.roles);
  const elastic = option === 'cloud' || (option === 'hybrid' && base.heavyAt === 'cloud');
  const computes = ['instore', 'central', 'cloud', 'hybrid'].includes(option);
  const where = base.storageWhere;
  const kept = input.videoKept;
  const sendsVideo = option === 'cloud' || option === 'central' || where === 'cloud' || where === 'central';
  const paced = roles.some((r) => roleSteps(cat, r).some((s) => cat.steps[s].kind !== 'frame'));

  if (!elastic) skip('L1', 'no cloud compute on this option');
  else if (!input.limits.spotAllowed) skip('L1', 'spot instances are not allowed', 'blocked');
  else if (!priceOf(cat, input, 'aws-spot')) skip('L1', 'no spot price');
  else lever('L1', [{ spot: true, label: 'spot' }]);

  if (!elastic) skip('L2', 'no cloud compute on this option');
  else {
    const reserved = priceOf(cat, input, 'aws-reserved');
    const onDemand = priceOf(cat, input, 'aws-ondemand');
    const hours = input.groups.reduce((s, g) => s + g.openingHours, 0) / input.groups.length;
    if (reserved && onDemand && reserved.value * 24 * 30 < onDemand.value * hours * 30) lever('L2', [{ reserved: true, label: 'reserved' }]);
    else skip('L2', 'not worth it at your hours');
  }

  const down = detectorFloorSteps(cat, input);
  if (!computes) skip('L3', 'the product has its own model');
  else if (!roles.some((r) => r.detector !== 'nano' && roleSteps(cat, r).includes('detector'))) skip('L3', 'no role uses a larger detector');
  else if (!down) skip('L3', 'every role is already at its minimum detector size', 'blocked');
  else lever('L3', Array.from({ length: down }, (_, i) => ({ detectorDown: i + 1, label: `${i + 1} size${i ? 's' : ''} smaller` })));

  const floor = minFps(cat, input);
  if (!computes) skip('L4', 'the product sets its own frame rate');
  else if (input.fps - 1 < floor) skip('L4', `the minimum analysis FPS for your use cases is ${floor}`, 'blocked');
  else {
    const values = [];
    for (let f = input.fps - 1; f >= floor; f--) values.push({ fps: f, label: `${f} FPS` });
    lever('L4', values);
  }

  const max = maxInterval(cat, input);
  const room = max === null ? 0 : Math.floor(max - input.sampling);
  const steps = (key) => Array.from({ length: room }, (_, i) => ({ [key]: i + 1, label: `${input.sampling + i + 1} s` }));
  if (!computes || !paced) { skip('L5', 'no person-level step is selected'); skip('L10', 'no person-level step is selected'); }
  else if (room < 1) { skip('L5', 'already at the maximum interval', 'blocked'); skip('L10', 'already at the maximum interval', 'blocked'); }
  else {
    lever('L5', steps('samplingAdd'));
    if (input.groups.some((g) => g.peakHours > 0)) lever('L10', steps('peakSamplingAdd'));
    else skip('L10', 'there are no peak hours');
  }

  if (sendsVideo && roles.some((r) => r.codec === 'H.264')) lever('L6', [{ h265: true, label: 'H.265' }]);
  else skip('L6', sendsVideo ? 'video is already H.265' : 'no video leaves the store');

  if (sendsVideo) lever('L7', [{ substream: true, label: 'sub-stream' }]);
  else skip('L7', 'no video leaves the store');

  skip('L8', 'the catalog has no cheaper region');

  const fixedDevice = input.devices.instore && input.devices.instore !== 'auto';
  if (fixedDevice && (option === 'instore' || option === 'hybrid')) lever('L9', [{ cheapestDevice: true, label: 'cheapest device' }]);
  else skip('L9', 'the device is already automatic');

  const storageLevers = ['L11', 'L12', 'L13', 'L14', 'L15', 'L16', 'L17', 'L18'];
  if (kept === 'none') { for (const id of storageLevers) skip(id, 'this project keeps no video'); return out; }
  const allowed = (w) => !input.limits.storageAllowed?.length || input.limits.storageAllowed.includes(w);

  if (where === 'local') skip('L11', 'video is already stored in the store');
  else if (!allowed('local')) skip('L11', 'local storage is not allowed', 'blocked');
  else lever('L11', [{ storageWhere: 'local', label: 'local disks' }]);

  const hasCentral = option === 'central' || (option === 'hybrid' && base.heavyAt === 'central');
  if (!hasCentral) skip('L12', 'this option has no central site');
  else if (where === 'central') skip('L12', 'video is already stored centrally');
  else if (!allowed('central')) skip('L12', 'central storage is not allowed', 'blocked');
  else lever('L12', [{ storageWhere: 'central', label: 'central storage' }]);

  const minRet = input.limits.minRetention || 1;
  const retSteps = cat.a.retentionSteps.filter((d) => d < input.retentionDays && d >= minRet);
  if (retSteps.length) lever('L13', retSteps.map((d) => ({ retentionDays: d, label: `${d} days` })));
  else skip('L13', 'already at the minimum retention', 'blocked');

  const hasEvents = isNum(input.eventsPerDay) && isNum(input.clipSeconds);
  if (kept === 'events') skip('L14', 'already keeping events only');
  else if (!hasEvents) skip('L14', 'needs events per camera per day and clip length');
  else lever('L14', [{ eventsOnly: true, label: 'events only' }]);

  const qualityLocked = input.limits.storedQuality === 'full';
  if (kept !== 'full') { skip('L15', 'only events are kept'); skip('L18', 'only events are kept'); }
  else {
    if (qualityLocked) { skip('L15', 'your minimum stored quality is full', 'blocked'); skip('L18', 'your minimum stored quality is full', 'blocked'); }
    else {
      if (input.retentionDays > cat.a.twoTierDays) lever('L15', [{ tier: 'two', label: `full for ${cat.a.twoTierDays} days` }]);
      else skip('L15', `retention is ${cat.a.twoTierDays} days or less`);
      lever('L18', [{ tier: 'sub', label: 'sub-stream quality' }]);
    }
  }
  skip('L16', where === 'cloud' ? 'the catalog has no cheaper storage class price' : 'no cloud storage is used');

  if (!roles.some((r) => r.eventsOnlyAllowed)) skip('L17', 'no role is marked for events only');
  else if (!hasEvents) skip('L17', 'needs events per camera per day and clip length');
  else lever('L17', [{ rolesEventsOnly: true, label: 'events only on marked roles' }]);
  return out;
}

const planOf = (picks) => picks.reduce((p, x) => ({ ...p, ...Object.fromEntries(Object.entries(x.value).filter(([k]) => k !== 'label')) }), basePlan());

function compare(a, b) {
  if (a.total !== b.total) return a.total - b.total;
  if (a.picks.length !== b.picks.length) return a.picks.length - b.picks.length;
  const ra = a.picks.map((p) => tieRank(p.id)).sort((x, y) => x - y);
  const rb = b.picks.map((p) => tieRank(p.id)).sort((x, y) => x - y);
  for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
  return a.picks.reduce((s, p) => s + p.step, 0) - b.picks.reduce((s, p) => s + p.step, 0);
}

/**
 * Savings for one option.
 * `base` is the ranked result of that option. `timeLimitMs` stops the combination search (NF: 10 s).
 */
export function savingsFor(rawInput, catalog, base, { view = '3', timeLimitMs = 9000 } = {}) {
  const { cat, input } = prepare(rawInput, catalog);
  const started = Date.now();
  const option = base.option;
  const baseTotal = base.years[view].expected;
  const fixed = base.choice;
  const baseQuality = quality(cat, input);
  const meta = new Map(cat.levers.map((l) => [l.id, l]));
  const accuracy = (id) => (id === 'L3' ? 'Published mAP: YOLO11 nano 39.5, small 47.0.' : 'accuracy effect not measured');

  const run = (picks, full = false) => {
    const plan = planOf(picks);
    const at = { where: plan.storageWhere ?? fixed.where, heavyAt: fixed.heavyAt };
    return evaluate(cat, input, option, plan, { full, view, fixed: at });
  };

  const describe = (r, picks) => ({
    picks, total: r.years[view].expected, saving: baseTotal - r.years[view].expected,
    share: baseTotal ? (baseTotal - r.years[view].expected) / baseTotal : 0,
    instances: r.sizing.instances ?? null, devices: r.sizing.devices ?? null,
  });

  const singles = [];
  const blocked = [];
  const notSuggested = [];
  const usable = [];
  for (const choice of leverChoices(cat, input, base)) {
    const info = meta.get(choice.id);
    const entry = { id: choice.id, name: info.name, risk: info.risk, tradeOff: info.tradeOff };
    if (!choice.values.length) {
      (choice.kind === 'blocked' ? blocked : notSuggested).push({ ...entry, reason: choice.reason });
      continue;
    }
    const values = [];
    const seen = new Set();
    let reason = null;
    choice.values.forEach((value, i) => {
      const picks = [{ id: choice.id, value, step: i + 1 }];
      const r = run(picks);
      if (r.status !== 'ranked') {
        reason = r.missing?.length ? `needs price: ${r.missing.join(', ')}` : r.reasons.map((x) => x.text).join(' ');
        return;
      }
      const worse = qualityWorse(baseQuality, quality(cat, applyPlan(cat, input, planOf(picks))));
      if (worse) { blocked.push({ ...entry, value: value.label, reason: `blocked by quality: ${worse}` }); return; }
      values.push(picks[0]);
      const d = describe(r, picks);
      if (d.saving > 0 && !seen.has(d.total)) {
        seen.add(d.total);
        singles.push({ ...entry, value: value.label, ...d, small: d.share < cat.a.smallSaving, accuracy: accuracy(choice.id) });
      }
    });
    if (values.length) usable.push({ id: choice.id, values });
    if (!seen.size && values.length) notSuggested.push({ ...entry, reason: 'does not save on its own' });
    else if (!values.length && reason) notSuggested.push({ ...entry, reason });
    // a role already at its floor is reported as blocked even when other roles can go down
    if (choice.id === 'L3') {
      const held = input.groups.flatMap((g) => g.roles).filter((r) => r.useCases.some((u) => cat.useCaseMap.get(u).face)).map((r) => r.name);
      if (held.length && values.length) blocked.push({ ...entry, reason: `not applied to ${[...new Set(held)].join(', ')}: face use cases need the small detector` });
    }
  }

  // ---- combinations ----
  const combos = [];
  let stoppedEarly = false;
  const tried = new Map();
  const tryPicks = (picks) => {
    const key = picks.map((p) => `${p.id}:${p.step}`).join('+');
    if (tried.has(key)) return tried.get(key);
    let result = null;
    const worse = picks.length > 1 && qualityWorse(baseQuality, quality(cat, applyPlan(cat, input, planOf(picks))));
    if (!worse) {
      const r = run(picks);
      if (r.status === 'ranked') { result = describe(r, picks); combos.push(result); }
    }
    tried.set(key, result);
    return result;
  };
  const size = usable.reduce((n, l) => n * (l.values.length + 1), 1);
  const late = () => Date.now() - started > timeLimitMs;
  const greedy = () => {
    let current = [];
    let best = baseTotal;
    for (;;) {
      let next = null;
      for (const l of usable) {
        if (current.some((p) => p.id === l.id) || conflicts([...current.map((p) => p.id), l.id])) continue;
        for (const v of l.values) {
          const r = tryPicks([...current, v]);
          if (r && (!next || compare(r, next) < 0)) next = r;
        }
      }
      if (!next || next.total >= best || late()) return;
      current = next.picks;
      best = next.total;
    }
  };
  greedy(); // a good plan first, so an early stop still has one
  if (size <= MAX_EXHAUSTIVE) {
    const walk = (i, picks) => {
      if (stoppedEarly) return;
      if (late()) { stoppedEarly = true; return; }
      if (i === usable.length) { if (picks.length) tryPicks(picks); return; }
      walk(i + 1, picks);
      for (const v of usable[i].values) if (!conflicts([...picks.map((p) => p.id), v.id])) walk(i + 1, [...picks, v]);
    };
    walk(0, []);
  }

  const saving = combos.filter((c) => c.saving > 0).sort(compare);
  const withDetail = (c) => {
    if (!c) return null;
    const r = run(c.picks, true);
    return {
      ...c,
      levers: c.picks.map((p) => ({ id: p.id, name: meta.get(p.id).name, value: p.value.label, risk: meta.get(p.id).risk, tradeOff: meta.get(p.id).tradeOff, accuracy: accuracy(p.id) })),
      years: r.years,
      spot: c.picks.some((p) => p.id === 'L1'),
      withinBudget: !input.limits.maxBudget || c.total <= input.limits.maxBudget,
    };
  };
  const cheapest = withDetail(saving[0]);
  const lowRisk = withDetail(saving.find((c) => c.picks.every((p) => meta.get(p.id).risk === 'Low')));
  const sets = new Set(cheapest ? [cheapest.picks.map((p) => p.id).join()] : []);
  const alternatives = [];
  for (const c of saving) {
    const key = c.picks.map((p) => p.id).join();
    if (sets.has(key)) continue;
    sets.add(key);
    alternatives.push(withDetail(c));
    if (alternatives.length === 3) break;
  }

  // G-04: apply the levers of the cheapest plan one after another
  const waterfall = [{ label: 'Current plan', total: baseTotal }];
  if (cheapest) {
    for (let i = 1; i <= cheapest.picks.length; i++) {
      const r = run(cheapest.picks.slice(0, i));
      if (r.status === 'ranked') waterfall.push({ label: `${cheapest.picks[i - 1].id} ${meta.get(cheapest.picks[i - 1].id).name}`, total: r.years[view].expected });
    }
  }

  const peak = base.sizing.peakInstances > base.sizing.instances
    || base.sizing.groups?.some((g) => g.perStorePeak > g.perStoreNormal);

  return {
    option,
    base: baseTotal,
    singles: singles.sort((a, b) => b.saving - a.saving),
    combinations: saving.slice(0, 10).map((c) => ({ ...c, ids: c.picks.map((p) => `${p.id} ${p.value.label}`) })),
    headline: lowRisk || cheapest,
    lowRisk,
    cheapest,
    noLowRisk: !lowRisk,
    alternatives,
    blocked,
    notSuggested,
    waterfall,
    stoppedEarly,
    peakAdvice: peak ? 'Cloud pays for the peak only while it lasts. Fixed devices are bought for the peak. L10 (longer interval at peak only) avoids buying peak devices.' : null,
    note: 'Estimate. Verify with a one-store pilot before buying.',
  };
}
