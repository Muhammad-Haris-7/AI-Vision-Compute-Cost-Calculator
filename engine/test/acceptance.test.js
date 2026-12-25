// Spec section 19. A difference of Rs 1 is a failure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculate, savingsFor } from '../src/index.js';
import * as P from './projects.js';

const cat = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url)));
const run = (name) => calculate(P[name](), cat);
const opt = (r, id) => r.ranked.find((o) => o.option === id);
const lineTotals = (o) => Object.fromEntries(o.lines.map((l) => [l.key, l.amounts['3']]));
const totals = (o, s) => ['1', '2', '3'].map((y) => o.years[y][s]);
const codes = (o) => o.warnings.map((w) => w.code);
const saved = (name, option) => savingsFor(P[name](), cat, opt(run(name), option));
const single = (s, id, value) => s.singles.find((x) => x.id === id && x.value === value)?.total;
const plan = (s) => s.cheapest.levers.map((l) => `${l.id} ${l.value}`).sort();
const range = (s) => [s.cheapest.years['3'].best, s.cheapest.years['3'].worst];

test('S1 in-store lines, years and ranges', () => {
  const o = opt(run('s1'), 'instore');
  assert.deepEqual(lineTotals(o), { hardware: 6562500, installation: 400000, power: 648000, maintenance: 1575000, staff: 5760000 });
  assert.deepEqual(totals(o, 'expected'), [9623500, 12284500, 14945500]);
  assert.deepEqual(totals(o, 'best'), [6702100, 9066700, 11431300]);
  assert.deepEqual(totals(o, 'worst'), [12544900, 15502300, 18459700]);
});

test('S1 cloud, ranking, quality and warnings', () => {
  const r = run('s1');
  const o = opt(r, 'cloud');
  assert.deepEqual(lineTotals(o), { compute: 26953043, cloudStaff: 2700000, internet: 5110560 });
  assert.deepEqual(totals(o, 'expected'), [11587868, 23175735, 34763603]);
  assert.deepEqual(totals(o, 'best'), [6059038, 12118077, 18177115]);
  assert.deepEqual(totals(o, 'worst'), [14352282, 28704565, 43056847]);
  assert.deepEqual([o.sizingBest.instances, o.sizing.instances, o.sizingWorst.instances], [5, 13, 17]);
  assert.equal(r.ranked[0].option, 'instore');
  assert.ok(r.projectWarnings.some((w) => w.code === 'WN-19'));
  assert.deepEqual(r.quality.map((q) => q.uses[0].verdict), ['OK', 'OK', 'OK', 'OK']);
  assert.deepEqual(r.quality.map((q) => Math.round(q.uses[0].pxPerM * 10) / 10), [320, 160, 106.7, 106.7]);
  // Cautions expected from the trigger table: licence (WN-21) and no UPS (WN-25)
  assert.deepEqual(opt(r, 'instore').warnings.filter((w) => w.severity !== 'Note').map((w) => w.code), ['WN-21', 'WN-25']);
});

test('S1 savings', () => {
  assert.equal(saved('s1', 'instore').cheapest, null);
  const s = saved('s1', 'cloud');
  assert.equal(single(s, 'L1', 'spot'), 17525759);
  assert.equal(single(s, 'L3', '1 size smaller'), 28543670);
  assert.equal(single(s, 'L4', '4 FPS'), 30616981);
  assert.equal(single(s, 'L4', '3 FPS'), 24397048);
  assert.equal(s.noLowRisk, true);
  assert.equal(s.cheapest.total, 12294498);
  assert.deepEqual(range(s), [10052529, 13789144]);
  assert.match(s.notSuggested.find((x) => x.id === 'L7').reason, /10 Mbps/);
});

test('S2 faces: sizing and totals', () => {
  const r = run('s2');
  const i = opt(r, 'instore');
  const c = opt(r, 'cloud');
  assert.deepEqual([i.years['3'].best, i.years['3'].expected, i.years['3'].worst], [11431300, 14945500, 30759400]);
  assert.deepEqual([c.years['3'].best, c.years['3'].expected, c.years['3'].worst], [26470359, 59643335, 76229823]);
  assert.equal(c.sizing.instances, 25);
  assert.ok(codes(i).includes('WN-06') && codes(i).includes('WN-22'));
});

test('S2 savings', () => {
  assert.equal(saved('s2', 'instore').cheapest, null);
  const s = saved('s2', 'cloud');
  assert.equal(single(s, 'L1', 'spot'), 26493634);
  assert.equal(single(s, 'L5', '4 s'), 53423402);
  assert.equal(single(s, 'L3', '1 size smaller'), 55496713);
  assert.ok(s.blocked.some((b) => b.id === 'L4'));
  assert.equal(s.cheapest.total, 22757020);
  assert.deepEqual(range(s), [13041821, 27240957]);
});

test('S3 incomplete inputs are not ranked', () => {
  const r = run('s3');
  assert.equal(r.ranked.length, 0);
  const missing = Object.fromEntries(r.needsInput.map((o) => [o.option, [...o.missing].sort()]));
  assert.deepEqual(missing.instore, ['installation per store', 'retention days', 'technician salary']);
  assert.deepEqual(missing.cloud, ['cloud engineer salary', 'internet price at 20 Mbps (Stores)', 'retention days']);
  assert.deepEqual(missing.central, ['central server price', 'ingest capacity at the central site', 'internet price at 20 Mbps (Stores)', 'retention days', 'technician salary']);
});

test('S3b in-store can be ranked once filled', () => {
  const r = run('s3b');
  const o = opt(r, 'instore');
  assert.deepEqual([o.years['3'].best, o.years['3'].expected, o.years['3'].worst], [12531300, 16485500, 20659700]);
  assert.equal(o.storageWhere, 'local');
  assert.ok(codes(o).includes('WN-11'));
  assert.deepEqual(r.needsInput.map((x) => x.option).sort(), ['central', 'cloud']);
});

test('S4 slow uplink', () => {
  const r = run('s4');
  assert.equal(opt(r, 'instore').years['3'].expected, 14945500);
  const cloud = r.notPossible.find((o) => o.option === 'cloud');
  assert.equal(cloud.reasons[0].code, 'WN-03');
  assert.match(cloud.reasons[0].fix, /20 Mbps/);
});

test('S5 weak quality', () => {
  const r = run('s5');
  assert.equal(opt(r, 'instore').years['3'].expected, 14945500);
  assert.equal(opt(r, 'cloud').years['3'].expected, 34763603);
  assert.deepEqual(r.quality.map((q) => q.uses[0].verdict), ['OK', 'OK', 'Not enough', 'Not enough']);
  assert.deepEqual(r.quality[1].uses[0].range, { low: 80, high: 320 });
  assert.equal(r.quality[3].belowFloor, true);
  assert.equal(opt(r, 'cloud').sizing.network[0].needed * 1.3 < 20, true);
  for (const code of ['WN-06', 'WN-07', 'WN-08']) assert.ok(codes(opt(r, 'instore')).includes(code), code);
});

test('S5b sub-stream is blocked by quality', () => {
  const s = saved('s5b', 'cloud');
  assert.match(s.blocked.find((b) => b.id === 'L7').reason, /Counter: Demographics/);
});

test('S6 in-store', () => {
  const r = run('s6');
  const o = opt(r, 'instore');
  assert.deepEqual(lineTotals(o), { hardware: 18017863, ups: 566400, installation: 505000, disks: 2839375, power: 1620099, maintenance: 3422100, staff: 8119200, backup: 6809400 });
  assert.deepEqual(totals(o, 'expected'), [23278010, 34521968, 41899437]);
  assert.deepEqual([o.years['3'].best, o.years['3'].worst], [24673856, 52340337]);
  assert.equal(r.ranked[0].option, 'instore');
});

test('S6 cloud (pooled) and other options', () => {
  const r = run('s6');
  const o = opt(r, 'cloud');
  assert.deepEqual(lineTotals(o), { compute: 83438946, disks: 2839375, ups: 566400, cloudStaff: 2837250, internet: 8484682, backup: 6809400 });
  assert.deepEqual(totals(o, 'best'), [15994768, 32520692, 49515151]);
  assert.deepEqual(totals(o, 'expected'), [32188005, 67938694, 104976053]);
  assert.deepEqual(totals(o, 'worst'), [40222639, 85627021, 132586100]);
  assert.deepEqual([o.sizing.instances, o.sizing.peakInstances, o.sizingLast.instances, o.sizingLast.peakInstances], [31, 36, 37, 43]);
  assert.deepEqual(r.notPossible.map((x) => x.option), ['aicamera']);
  assert.deepEqual(r.needsInput.map((x) => x.option).sort(), ['airecorder', 'central', 'hybrid', 'open']);
});

test('S6 savings', () => {
  const i = saved('s6', 'instore');
  assert.equal(single(i, 'L10', '3 s'), 32692172);
  assert.equal(single(i, 'L13', '15 days'), 41354277);
  assert.deepEqual(plan(i), ['L10 3 s', 'L13 15 days']);
  assert.equal(i.cheapest.total, 32147012);
  assert.deepEqual(range(i), [24284456, 51561537]);
  const c = saved('s6', 'cloud');
  for (const [id, value, total] of [['L1', 'spot', 51612596], ['L5', '4 s', 96479952], ['L5', '3 s', 99186929], ['L10', '4 s', 101440176], ['L10', '3 s', 102494348], ['L13', '15 days', 104430893]]) {
    assert.equal(single(c, id, value), total, `${id} ${value}`);
  }
  assert.deepEqual(plan(c), ['L1 spot', 'L13 15 days', 'L5 4 s']);
  assert.equal(c.cheapest.total, 48005024);
  assert.deepEqual(range(c), [29883470, 57096973]);
  assert.match(c.notSuggested.find((x) => x.id === 'L7').reason, /needs price/);
});

test('deterministic', () => {
  assert.equal(JSON.stringify(run('s6').ranked), JSON.stringify(run('s6').ranked));
});
