// Sizing and cost lines of one option (spec sections 4, 7, 8, 9).
import { priceOf, stepTime, factor, PRICE_RANGE, isNum } from './catalog.js';
import {
  cameraLoad, devicesFor, busyShare, roleSteps, heavyRate, uplinkNeeded, speedStep,
  analysisMbps, storeGB,
} from './sizing.js';

const YEARS = [1, 2, 3];
const ASSUMED_TAGS = new Set(['L', 'A', 'D']);
const FIXED_UNITS = { aicamera: 'aiCamera', airecorder: 'aiRecorder', open: 'openPlatform' };
const PRODUCT_NAMES = { aicamera: 'AI camera', airecorder: 'AI recorder', open: 'open platform' };
const rank = (tag) => PRICE_RANGE[tag] ?? 0;
const weakest = (...tags) => tags.reduce((a, b) => (rank(b) > rank(a) ? b : a));

/** Store groups as they are in month m, after growth. */
const groupCache = new WeakMap(); // input -> month list, so groups that have not changed are not rebuilt
function groupsAt(input, m) {
  const last = Math.max(0, ...input.groups.flatMap((g) => g.growth.map((x) => x.month)));
  if (!groupCache.has(input)) groupCache.set(input, new Map());
  const cache = groupCache.get(input);
  const key = Math.min(m, Math.max(last, 1));
  if (!cache.has(key)) cache.set(key, buildGroups(input, key));
  return cache.get(key);
}
function buildGroups(input, m) {
  return input.groups.map((g) => {
    const added = g.growth.filter((x) => x.month <= m);
    return {
      ...g,
      stores: g.stores + added.reduce((s, x) => s + (x.stores || 0), 0),
      roles: g.roles.map((r) => ({ ...r, count: r.count + added.reduce((s, x) => s + (x.cameras?.[r.name] || 0), 0) })),
    };
  });
}

/** Ledger of cost lines; each line is one number per month. */
function ledger(months) {
  const lines = new Map();
  return {
    lines,
    add(key, label, category, tag, month, amount, spread) {
      let l = lines.get(key);
      if (!l) {
        l = { key, label, category, tag, spread: spread || null, months: new Array(months).fill(0) };
        lines.set(key, l);
      }
      l.tag = weakest(l.tag, tag);
      l.months[month - 1] += amount;
    },
  };
}

const missingOnce = (ctx, field) => { if (!ctx.missing.includes(field)) ctx.missing.push(field); };
const blockOnce = (ctx, code, text, fix = '') => {
  if (!ctx.blockers.some((b) => b.text === text)) ctx.blockers.push({ code, text, fix });
};
const noteOnce = (ctx, code, detail) => {
  if (!ctx.notes.has(code)) ctx.notes.set(code, new Set());
  if (detail) ctx.notes.get(code).add(detail);
};

function checkMatrix(cat, input, optionId, ctx) {
  const used = new Set(input.groups.flatMap((g) => g.roles.flatMap((r) => r.useCases)));
  for (const u of used) {
    const name = cat.useCaseMap.get(u)?.name || u;
    const own = input.vendorSpec?.[optionId]?.[u];
    const value = own || cat.matrix[u]?.[optionId] || 'N';
    if (value === 'N') blockOnce(ctx, 'WN-02', `${name} is not possible on this option.`);
    else if (value === 'P*') noteOnce(ctx, 'WN-05', `${name}: P, not verified`);
    else if (value === 'P') noteOnce(ctx, 'WN-05', `${name}: partly supported (clips must leave the store)`);
  }
}

/** Devices the in-store option may use (DL-A). */
export function edgeDevices(cat, input) {
  const list = [];
  for (const hw of cat.hardware.filter((h) => h.type === 'edge' && (h.status || 'Active') === 'Active')) {
    const price = priceOf(cat, input, hw.priceId);
    const power = input.overrides?.power?.[hw.id] ?? hw.powerW;
    const missing = [];
    if (!price) missing.push('price');
    if (!isNum(power)) missing.push('power figure');
    for (const g of input.groups) for (const r of g.roles) for (const s of roleSteps(cat, r)) {
      if (!stepTime(cat, input, s, r.detector, hw.id, 'expected')) missing.push(`${cat.steps[s].name.toLowerCase()} time`);
    }
    list.push({ id: hw.id, name: hw.name, price, power, maxStreams: hw.maxStreams, missing: [...new Set(missing)] });
  }
  return list;
}

const streamScale = (cat, resolution) => cat.a.widths[resolution] ** 2 / cat.a.widths['1080p'] ** 2;

/** Per-store devices of a group on a fixed or edge device. */
function perStoreDevices(cat, input, g, device, scenario, plan, stage, ctx) {
  const interval = input.sampling + plan.samplingAdd;
  const peakInterval = interval + plan.peakSamplingAdd;
  const loadOf = (peak) => g.roles.reduce((sum, r) => {
    const l = cameraLoad(cat, input, r, { device: device.id, scenario, peak, interval: peak ? peakInterval : interval, stage });
    for (const x of l.missing) blockOnce(ctx, 'WN-04', `No benchmark: ${x} on ${device.name || device.id}.`);
    for (const t of l.tags) {
      if (t.anyDevice) noteOnce(ctx, 'WN-15', 'some step times are not device-specific');
      if (t.tag === 'A' || t.tag === 'D') noteOnce(ctx, 'WN-15', 'some step times are assumed or derived');
    }
    return sum + l.load * r.count;
  }, 0);
  const normalLoad = loadOf(false);
  const peakLoad = g.peakHours > 0 ? Math.max(loadOf(true), 0) : normalLoad;
  let normal = devicesFor(input, normalLoad);
  let peak = devicesFor(input, peakLoad);
  const streams = g.roles.reduce((s, r) => s + r.count * streamScale(cat, r.resolution), 0);
  if (stage !== 'heavy') {
    if (!device.maxStreams) noteOnce(ctx, 'WN-20', device.name);
    else {
      const byStreams = Math.ceil(streams / device.maxStreams);
      if (byStreams > peak) { noteOnce(ctx, 'WN-09', g.name); peak = byStreams; }
      normal = Math.max(normal, byStreams);
    }
  }
  return { normal, peak, normalLoad, peakLoad };
}

/** Pooled load per group for elastic (cloud) or central sizing (rule 9, X6). */
function pooled(cat, input, groups, scenario, plan, stage, ctx, device = 't4') {
  const interval = input.sampling + plan.samplingAdd;
  const peakInterval = interval + plan.peakSamplingAdd;
  const rows = groups.map((g) => {
    const loadOf = (peak) => g.roles.reduce((sum, r) => {
      const l = cameraLoad(cat, input, r, { device, scenario, peak, interval: peak ? peakInterval : interval, stage });
      for (const x of l.missing) blockOnce(ctx, 'WN-04', `No benchmark: ${x} on the T4.`);
      for (const t of l.tags) {
        if (t.anyDevice) noteOnce(ctx, 'WN-15', 'some step times are not device-specific');
        if (t.tag === 'A' || t.tag === 'D') noteOnce(ctx, 'WN-15', 'some step times are assumed or derived');
      }
      return sum + l.load * r.count;
    }, 0) * g.stores;
    const normal = loadOf(false);
    return { g, normal, peak: g.peakHours > 0 ? loadOf(true) : normal };
  });
  const totalNormal = rows.reduce((s, r) => s + r.normal, 0);
  const totalPeak = rows.reduce((s, r) => s + r.peak, 0);
  const n = devicesFor(input, totalNormal);
  const pk = devicesFor(input, totalPeak);
  let hours = 0;
  for (const r of rows) {
    const sNormal = totalNormal ? r.normal / totalNormal : 0;
    const sPeak = totalPeak ? r.peak / totalPeak : 0;
    hours += (n * sNormal * (r.g.openingHours - r.g.peakHours) + pk * sPeak * r.g.peakHours) * r.g.daysOpen;
  }
  return { n, pk, hours, totalNormal, totalPeak };
}

/** Kept video per month, and where it goes. */
function storageNeeds(cat, input, groups, plan) {
  const eventRolesOf = (g) => (plan.rolesEventsOnly ? g.roles.filter((r) => r.eventsOnlyAllowed).map((r) => r.name) : []);
  return groups.map((g) => ({
    g,
    gb: storeGB(cat, input, g, g.roles, { kept: input.videoKept, days: input.retentionDays, tier: plan.tier, eventRoles: eventRolesOf(g) }),
  }));
}

function storageRequired(input, ctx, plan) {
  if (input.videoKept === 'none') return false;
  if (!input.retentionDays) { missingOnce(ctx, 'retention days'); return false; }
  const needsEvents = input.videoKept === 'events' || (plan.rolesEventsOnly && input.groups.some((g) => g.roles.some((r) => r.eventsOnlyAllowed)));
  if (needsEvents) {
    if (!isNum(input.eventsPerDay)) { missingOnce(ctx, 'events per camera per day'); return false; }
    if (!isNum(input.clipSeconds)) { missingOnce(ctx, 'clip length'); return false; }
  }
  return true;
}

/** Internet price of a group for the needed speed. A missing price makes the option "Needs input". */
function internetPrice(cat, input, g, mbpsWithMargin, ctx) {
  const step = speedStep(cat, mbpsWithMargin);
  if (step === null) {
    blockOnce(ctx, 'WN-03', `${g.name}: needs more than the largest speed step (${Math.round(mbpsWithMargin)} Mbps).`, 'Use the sub-stream or split the site.');
    return { step: null, price: null };
  }
  const price = g.internetPrices[step] ?? input.internetPrices[step];
  if (!isNum(price)) { missingOnce(ctx, `internet price at ${step} Mbps (${g.name})`); return { step, price: null }; }
  return { step, price };
}

function checkUplink(cat, g, mbps, ctx, what = 'video') {
  if (!isNum(g.uploadMbps)) { missingOnce(ctx, `upload per store (${g.name})`); return false; }
  const need = mbps * 1.3;
  if (need > g.uploadMbps + 1e-9) {
    const step = speedStep(cat, need);
    blockOnce(ctx, 'WN-03', `${g.name}: ${what} needs ${need.toFixed(1)} Mbps upload, ${g.uploadMbps} Mbps is available.`,
      step ? `Use the sub-stream, or upgrade to ${step} Mbps.` : 'Use the sub-stream.');
    return false;
  }
  return true;
}

/**
 * Simulate one option month by month in one scenario (best, expected, worst).
 * where: 'local' | 'central' | 'cloud' | null. heavyAt (hybrid): 'cloud' | 'central'.
 */
function simulate(cat, input, optionId, plan, { scenario, where, heavyAt, horizon }) {
  const ctx = { missing: [], blockers: [], notes: new Map() };
  const book = ledger(horizon);
  const a = cat.a;
  const y = (m) => Math.floor((m - 1) / 12);
  const up = (rate, m) => (1 + rate) ** y(m);
  const pc = input.priceChange;
  const fx = priceOf(cat, input, 'fx');
  const taxed = (1 - input.discount) * (1 + input.tax);
  const serviceTax = 1 + input.serviceTax;
  const owned = new Map(); // item -> units owned
  const bought = []; // purchases, for replacement and maintenance
  const bom = new Map();
  let maintBase = 0; // price paid for equipment owned
  let maintTag = 'A';
  let diskOwned = new Map();
  let storesBefore = 0;
  let storesBeforeByGroup = new Map();
  let edgeList = null;
  const sizedCache = new Map(); // sizing only changes when growth changes the groups
  const stats = { months: [] };

  const addBom = (key, row) => {
    const have = bom.get(key);
    if (have) have.qty += row.qty; else bom.set(key, { ...row });
  };

  // Buy equipment up to `need` units (plus spares); pay maintenance on what was paid.
  const buyFixed = (key, label, need, unitPrice, m, { accessories = 1, spares = true, priceRow }) => {
    const want = need + (spares ? Math.ceil(a.spares * need - 1e-9) : 0);
    const have = owned.get(key) || 0;
    const delta = Math.max(0, want - have);
    const tag = accessories !== 1 ? weakest(priceRow.tag, 'A') : priceRow.tag;
    const spread = priceRow.low != null ? { low: priceRow.low / priceRow.value, high: priceRow.high / priceRow.value } : null;
    if (delta > 0) {
      owned.set(key, want);
      const paid = unitPrice * (1 - input.discount) * up(pc.hardware, m);
      bought.push({ key, label, qty: delta, unit: paid, accessories, month: m, tag, spread });
      book.add(key, label, 'hardware', tag, m, delta * unitPrice * accessories * taxed * up(pc.hardware, m), spread);
      maintBase += delta * paid;
      maintTag = weakest(maintTag, priceRow.tag);
      if (m === 1) {
        addBom(key, {
          item: label, qty: delta, unitPrice: Math.round(unitPrice * accessories * taxed), tag: priceRow.tag, date: priceRow.date,
          derivation: spares ? `${delta} = ${need} in use + ${delta - need} spare${delta - need === 1 ? '' : 's'}` : `${delta} needed`,
          priceId: priceRow.id,
        });
      }
    }
  };

  for (let m = 1; m <= horizon; m++) {
    const groups = groupsAt(input, m);
    const stores = groups.reduce((s, g) => s + g.stores, 0);
    const cameras = groups.reduce((s, g) => s + g.stores * g.roles.reduce((t, r) => t + r.count, 0), 0);
    const kept = storageRequired(input, ctx, plan);
    const snapshot = { stores, cameras };

    // ---- processing ----
    let elasticHours = 0;
    let fixedUnits = 0; // powered on-site compute units
    const staffNeeded = { technician: false, cloud: false };

    const perStoreStage = (stage) => {
      const wanted = input.devices.instore;
      const all = (edgeList ||= edgeDevices(cat, input));
      let usable = all.filter((d) => !d.missing.length);
      if (wanted && wanted !== 'auto' && !plan.cheapestDevice) usable = usable.filter((d) => d.id === wanted);
      if (!usable.length) {
        for (const d of all) for (const x of d.missing) blockOnce(ctx, 'WN-04', `${d.name} not offered: missing ${x}.`);
        return;
      }
      // automatic = lowest purchase cost among the offered devices
      const sized = usable.map((d) => {
        const rows = groups.map((g) => {
          if (!sizedCache.has(g)) sizedCache.set(g, new Map());
          const byDevice = sizedCache.get(g);
          if (!byDevice.has(d.id)) byDevice.set(d.id, perStoreDevices(cat, input, g, d, scenario, plan, stage, ctx));
          return { g, ...byDevice.get(d.id) };
        });
        const count = rows.reduce((s, r) => s + r.peak * r.g.stores, 0);
        return { d, rows, count, cost: count * d.price.value };
      }).sort((p, q) => p.cost - q.cost);
      const best = sized[0];
      const { d } = best;
      snapshot.notOffered = all.filter((x) => x.missing.length).map((x) => ({ name: x.name, missing: x.missing }));
      fixedUnits += best.count;
      buyFixed('hardware', d.name, best.count, d.price.value, m, { accessories: a.accessories, priceRow: d.price });
      const elec = isNum(input.electricity)
        ? { value: input.electricity, tag: 'user' } : priceOf(cat, input, 'electricity');
      let kwh = 0;
      for (const r of best.rows) kwh += (r.peak * r.g.stores * d.power * (r.g.poweredHours ?? r.g.openingHours) * r.g.daysOpen) / 1000;
      book.add('power', 'Power', 'power', weakest(elec.tag, 'user'), m, kwh * elec.value * up(pc.electricity, m));
      staffNeeded.technician = true;
      snapshot.device = d.name;
      snapshot.devices = best.count;
      snapshot.groups = best.rows.map((r) => ({
        name: r.g.name, stores: r.g.stores, perStoreNormal: r.normal, perStorePeak: r.peak,
        raw: (r.peakLoad * input.overhead) / (1000 * input.utilisation * input.batching),
        busy: busyShare(input, r.peakLoad, r.peak), idleOffPeak: (r.peak - r.normal) * r.g.stores,
      }));
    };

    const cloudStage = (stage) => {
      const p = pooled(cat, input, groups, scenario, plan, stage, ctx);
      const id = plan.spot ? 'aws-spot' : plan.reserved ? 'aws-reserved' : 'aws-ondemand';
      const price = priceOf(cat, input, id);
      if (!price) { missingOnce(ctx, `price of ${id}`); return; }
      const usesPeak = groups.some((g) => g.peakHours > 0);
      // reserved instances are paid for all hours of the month
      elasticHours = plan.reserved ? (usesPeak ? p.pk : p.n) * 24 * 30 : p.hours;
      book.add('compute', 'Cloud compute', 'cloud', weakest(price.tag, fx.tag), m,
        elasticHours * price.value * fx.value * serviceTax * up(pc.exchange, m));
      if (plan.spot) noteOnce(ctx, 'WN-10');
      if (p.n) staffNeeded.cloud = true;
      snapshot.instances = p.n;
      snapshot.peakInstances = p.pk;
      snapshot.instanceHours = elasticHours;
      snapshot.busy = busyShare(input, p.totalPeak, p.pk);
      snapshot.raw = (p.totalPeak * input.overhead) / (1000 * input.utilisation * input.batching);
      if (m === 1 && p.n) {
        addBom('compute', {
          item: 'AWS g4dn.xlarge (T4) instances', qty: p.pk, unitPrice: null, tag: price.tag, date: price.date,
          derivation: `${p.n} in normal hours, ${p.pk} at peak; rented by the hour`, priceId: price.id,
        });
      }
    };

    const centralStage = (stage) => {
      const server = input.products.centralServer || {};
      staffNeeded.technician = true;
      if (!isNum(server.price)) { missingOnce(ctx, 'central server price'); return; }
      for (const [k, label] of [['gpusPerServer', 'GPUs per server'], ['hostPrice', 'server host price'], ['powerW', 'server power (W)']]) {
        if (!isNum(server[k])) missingOnce(ctx, label);
      }
      if (ctx.missing.length && !isNum(server.gpusPerServer)) return;
      const p = pooled(cat, input, groups, scenario, plan, stage, ctx);
      // each central site rounds up on its own
      const sites = input.centralSites;
      const gpus = sites * devicesFor(input, p.totalPeak / sites);
      const servers = sites * Math.ceil(gpus / sites / (server.gpusPerServer || 1));
      const row = { id: 'central-server', tag: 'user', date: input.date, value: server.price, low: null };
      buyFixed('gpus', 'Central server GPUs', gpus, server.price, m, { accessories: a.accessories, priceRow: row });
      buyFixed('hosts', 'Central server hosts', servers, server.hostPrice || 0, m, { accessories: 1, priceRow: row });
      const elec = isNum(input.electricity) ? { value: input.electricity, tag: 'user' } : priceOf(cat, input, 'electricity');
      // a server room runs all the time it is powered: the longest opening hours of the groups
      const hrs = Math.max(...groups.map((g) => g.poweredHours ?? g.openingHours));
      const days = Math.max(...groups.map((g) => g.daysOpen));
      book.add('power', 'Power', 'power', elec.tag, m, ((servers * (server.powerW || 0) * hrs * days) / 1000) * elec.value * up(pc.electricity, m));
      snapshot.servers = servers;
      snapshot.gpus = gpus;
      snapshot.sites = sites;
      snapshot.busy = busyShare(input, p.totalPeak, gpus);
      snapshot.raw = (p.totalPeak * input.overhead) / (1000 * input.utilisation * input.batching);
    };

    const productStage = () => {
      const key = FIXED_UNITS[optionId];
      const prod = input.products[key] || {};
      const name = PRODUCT_NAMES[optionId];
      if (!isNum(prod.price)) missingOnce(ctx, `${name} price`);
      if (!isNum(prod.channels) || prod.channels < 1) missingOnce(ctx, `${name} channels per unit`);
      if (!isNum(prod.powerW)) missingOnce(ctx, `${name} power (W)`);
      if (optionId === 'open' && !isNum(prod.platformPrice)) missingOnce(ctx, 'open platform price');
      if (!isNum(prod.channels) || !isNum(prod.price)) return;
      const rows = groups.map((g) => ({ g, per: Math.ceil(g.roles.reduce((s, r) => s + r.count, 0) / prod.channels) }));
      const units = rows.reduce((s, r) => s + r.per * r.g.stores, 0);
      fixedUnits += units;
      const row = { id: key, tag: 'user', date: input.date, value: prod.price, low: null };
      buyFixed('hardware', `${name} units`, units, prod.price, m, { priceRow: row });
      if (optionId === 'open' && m === 1 && isNum(prod.platformPrice)) {
        book.add('platform', 'Platform licence', 'hardware', 'user', 1, prod.platformPrice);
      }
      const elec = isNum(input.electricity) ? { value: input.electricity, tag: 'user' } : priceOf(cat, input, 'electricity');
      let kwh = 0;
      for (const r of rows) kwh += (r.per * r.g.stores * (prod.powerW || 0) * (r.g.poweredHours ?? r.g.openingHours) * r.g.daysOpen) / 1000;
      book.add('power', 'Power', 'power', elec.tag, m, kwh * elec.value * up(pc.electricity, m));
      staffNeeded.technician = true;
      snapshot.devices = units;
    };

    if (optionId === 'instore') perStoreStage('all');
    else if (optionId === 'cloud') cloudStage('all');
    else if (optionId === 'central') centralStage('all');
    else if (optionId === 'hybrid') {
      perStoreStage('light');
      const anyHeavy = groups.some((g) => g.roles.some((r) => roleSteps(cat, r).some((s) => cat.steps[s].heavy)));
      if (anyHeavy) (heavyAt === 'central' ? centralStage : cloudStage)('heavy');
    } else productStage();

    // ---- network: what leaves each store ----
    const sendsAll = optionId === 'cloud' || optionId === 'central';
    const links = new Map(); // group -> Mbps including the 1.1 factor
    for (const g of groups) {
      let mbps = 0;
      let what = 'video';
      if (sendsAll) mbps = uplinkNeeded(cat, g.roles);
      else if (optionId === 'hybrid') {
        const crops = g.roles.reduce((s, r) => s + r.count * heavyRate(cat, r, { peak: true, interval: input.sampling + plan.samplingAdd }), 0);
        mbps = ((crops * a.cropKB * 8) / 1000) * 1.1;
        what = 'face and person crops';
      }
      if (where === 'cloud' || where === 'central') {
        if (!sendsAll) {
          // the recording stream travels as well as any crops
          mbps += uplinkNeeded(cat, g.roles.map((r) => ({ ...r, bitrate: r.recordingBitrate ?? analysisMbps(cat, r) })));
          what = 'recorded video';
        }
      }
      if (mbps > 0) links.set(g, { mbps, what });
    }
    snapshot.network = [];
    for (const [g, { mbps, what }] of links) {
      const fits = checkUplink(cat, g, mbps, ctx, what);
      const { step, price } = internetPrice(cat, input, g, mbps * 1.3, ctx);
      snapshot.network.push({ name: g.name, needed: mbps, available: g.uploadMbps, step, price, fits });
      if (price !== null) book.add('internet', 'Internet', 'internet', 'user', m, price * g.stores * serviceTax * up(pc.services, m));
    }
    if (optionId === 'central' || heavyAt === 'central') {
      const ingest = groups.reduce((s, g) => s + g.stores * uplinkNeeded(cat, g.roles), 0);
      if (optionId === 'central') {
        if (!isNum(input.ingestMbps)) missingOnce(ctx, 'ingest capacity at the central site');
        else if (ingest > input.ingestMbps) blockOnce(ctx, 'WN-03', `The central site needs ${ingest.toFixed(0)} Mbps ingest, ${input.ingestMbps} Mbps is available.`, 'Raise the ingest capacity or use the sub-stream.');
        if (isNum(input.ingestMonthly)) book.add('ingest', 'Central ingest link', 'internet', 'user', m, input.ingestMonthly * serviceTax * up(pc.services, m));
      }
      snapshot.ingestMbps = ingest;
    }

    // ---- storage ----
    if (kept && where) {
      const needs = storageNeeds(cat, input, groups, plan);
      const totalGB = needs.reduce((s, n) => s + n.gb * n.g.stores, 0);
      snapshot.storageGB = totalGB;
      snapshot.storageByGroup = needs.map((n) => ({ name: n.g.name, gbPerStore: n.gb, stores: n.g.stores }));
      if (where === 'cloud') {
        const s3 = priceOf(cat, input, 's3');
        book.add('storage', 'Cloud storage', 'storage', weakest(s3.tag, fx.tag), m, totalGB * s3.value * fx.value * serviceTax * up(pc.exchange, m));
      } else {
        const disk = priceOf(cat, input, 'disk-4tb');
        const spread = disk.low != null ? { low: disk.low / disk.value, high: disk.high / disk.value } : null;
        const wanted = where === 'local'
          ? needs.map((n) => [n.g.name, Math.ceil(n.gb / a.diskGB - 1e-9) * n.g.stores])
          : [['central', Math.ceil(totalGB / a.diskGB - 1e-9)]];
        for (const [key, count] of wanted) {
          const delta = count - (diskOwned.get(key) || 0);
          if (delta > 0) {
            diskOwned.set(key, count);
            book.add('disks', 'Disks', 'storage', disk.tag, m, delta * disk.value * taxed * up(pc.hardware, m), spread);
            bought.push({ key: 'disks', label: 'Disks', qty: delta, unit: disk.value, month: m, tag: disk.tag, spread, disk: true });
            if (m === 1) addBom('disks', { item: '4 TB surveillance disk', qty: delta, unitPrice: Math.round(disk.value * taxed), tag: disk.tag, date: disk.date, derivation: where === 'local' ? 'whole disks per store' : 'whole disks at the central site', priceId: 'disk-4tb' });
          }
        }
        snapshot.disks = [...diskOwned.values()].reduce((s, x) => s + x, 0);
        if (where === 'local') noteOnce(ctx, 'WN-27');
      }
    }

    // ---- replacement at end of life ----
    for (const p of bought.filter((b) => b.month + a.lifetimeYears * 12 === m)) {
      book.add(p.key, p.label, p.disk ? 'storage' : 'hardware', p.tag, m, p.qty * p.unit * (p.accessories || 1) * (1 + input.tax) * up(pc.hardware, m), p.spread);
      bought.push({ ...p, month: m });
    }
    if (maintBase > 0) book.add('maintenance', 'Maintenance', 'maintenance', weakest('A', maintTag), m, (maintBase * a.maintenance) / 12);

    // ---- staff ----
    if (staffNeeded.technician) {
      if (!isNum(input.staff.technicianSalary)) missingOnce(ctx, 'technician salary');
      else book.add('staff', 'Staff', 'staff', 'user', m, Math.ceil(stores / input.staff.storesPerTechnician) * input.staff.technicianSalary * up(pc.salaries, m));
    }
    if (staffNeeded.cloud || optionId === 'cloud') {
      if (!isNum(input.staff.cloudEngineerSalary)) missingOnce(ctx, 'cloud engineer salary');
      else book.add('cloudStaff', 'Cloud engineer', 'staff', 'user', m, input.staff.cloudEngineerCount * input.staff.cloudEngineerSalary * up(pc.salaries, m));
    }

    // ---- site items and optional lines ----
    const newStores = stores - storesBefore;
    if (['instore', 'hybrid', 'aicamera', 'airecorder', 'open'].includes(optionId) && newStores > 0) {
      if (!isNum(input.installationPerStore)) missingOnce(ctx, 'installation per store');
      else book.add('installation', 'Installation', 'installation', 'user', m, newStores * input.installationPerStore * up(pc.hardware, m));
    }
    for (const g of groups) {
      const before = storesBeforeByGroup.get(g.name) ?? 0;
      if (isNum(g.upsPrice) && g.upsPrice > 0 && g.stores > before) {
        book.add('ups', 'UPS', 'hardware', 'user', m, (g.stores - before) * g.upsPrice * taxed * up(pc.hardware, m));
        if (m === 1) addBom('ups', { item: 'UPS per store', qty: g.stores, unitPrice: Math.round(g.upsPrice * taxed), tag: 'user', date: input.date, derivation: `one per store in ${g.name}` });
      }
      if (isNum(g.backupMonthly) && g.backupMonthly > 0) {
        book.add('backup', 'Backup internet link', 'internet', 'user', m, g.stores * g.backupMonthly * up(pc.services, m));
      }
    }
    storesBefore = stores;
    storesBeforeByGroup = new Map(groups.map((g) => [g.name, g.stores]));
    if (isNum(input.software[optionId]) && m === 1) book.add('software', 'Software and integration', 'other', 'user', 1, input.software[optionId] * serviceTax);
    if (isNum(input.support[optionId])) book.add('support', 'Support contract', 'other', 'user', m, input.support[optionId] * serviceTax * up(pc.services, m));

    stats.months.push(snapshot);
  }

  return { ctx, book, bom: [...bom.values()], months: stats.months };
}

/** Money per line for each year view in one scenario, rounded per line (rule E1). */
function rollUp(run, scenario, views) {
  const out = [];
  for (const l of run.book.lines.values()) {
    let k = factor(l.tag, scenario);
    if (l.spread && scenario === 'best') k = Math.min(k, l.spread.low);
    if (l.spread && scenario === 'worst') k = Math.max(k, l.spread.high);
    const amounts = {};
    for (const [name, months] of views) {
      let sum = 0;
      for (let i = 0; i < months; i++) sum += l.months[i];
      amounts[name] = Math.round(sum * k + 1e-6);
    }
    out.push({ key: l.key, label: l.label, category: l.category, tag: l.tag, amounts, factor: k, months: l.months });
  }
  return out;
}

export { simulate, rollUp, checkMatrix, YEARS, ASSUMED_TAGS, weakest };
