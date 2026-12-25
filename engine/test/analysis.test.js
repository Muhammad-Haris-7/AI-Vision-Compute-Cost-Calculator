import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculate, sensitivity, qualityVsCost, insights, buildPlan, indexCatalog, savingsFor } from '../src/index.js';
import * as P from './projects.js';

const cat = JSON.parse(readFileSync(new URL('../data/catalog.json', import.meta.url)));

test('sensitivity, quality versus cost, insights and build plan', () => {
  const r = calculate(P.s6(), cat);
  assert.ok(sensitivity(P.s6(), cat, 'instore').length > 3);
  const q = qualityVsCost(P.s6(), cat, 'cloud');
  assert.equal(q.presets.length, 4);
  assert.ok(q.presets.some((p) => p.status === 'needs price'), 'a preset without an internet price says so');
  assert.ok(insights(cat, r).length >= 3);
  const plan = buildPlan(indexCatalog(cat), r, 'instore');
  assert.ok(plan.bom.length >= 4 && plan.checklist.length && plan.pilot.length);
});

test('invalid inputs do not run', () => {
  const p = P.s1();
  p.groups[0].stores = 0;
  p.fps = 40;
  const r = calculate(p, cat);
  assert.equal(r.ran, false);
  assert.ok(r.errors.length >= 2);
});

test('growth, five-year replacement, mixed plan, events only and limits', () => {
  const p = P.s1();
  p.months = 72;
  const long = calculate(p, cat).ranked.find((o) => o.option === 'instore');
  const hw = long.lines.find((l) => l.key === 'hardware');
  assert.equal(hw.amounts.total, hw.amounts['3'] * 2, 'hardware is bought again after 5 years');

  const m = P.s1();
  m.groups = [{ ...m.groups[0], name: 'A', stores: 20, mixedOption: 'instore' }, { ...m.groups[0], name: 'B', stores: 20, mixedOption: 'cloud' }];
  assert.equal(calculate(m, cat).mixed.status, 'ranked');

  const e = P.s3b();
  Object.assign(e, { videoKept: 'events', eventsPerDay: 50, clipSeconds: 10 });
  assert.equal(calculate(e, cat).ranked[0].option, 'instore');

  const l = P.s1();
  l.limits = { spotAllowed: false, minFps: 5, minDetector: 'small' };
  const cloud = calculate(l, cat).ranked.find((o) => o.option === 'cloud');
  assert.equal(savingsFor(l, cat, cloud).cheapest, null);
});

test('a central server with a typed price can be ranked, and so can an AI recorder', () => {
  const p = P.s1();
  p.options = ['central', 'airecorder', 'hybrid', 'open'];
  p.ingestMbps = 1000;
  const product = { price: 100000, channels: 8, powerW: 60 };
  p.products = { centralServer: { price: 600000, gpusPerServer: 4, hostPrice: 900000, powerW: 600 }, aiRecorder: product, openPlatform: { ...product, platformPrice: 500000 } };
  const r = calculate(p, cat);
  assert.deepEqual(r.ranked.map((o) => o.option).sort(), ['airecorder', 'central', 'hybrid', 'open']);
});
