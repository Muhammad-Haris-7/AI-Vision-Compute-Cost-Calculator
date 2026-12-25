// Load, devices, storage and network quantities (spec sections 7 and 8).
import { stepTime, isNum, SIZES } from './catalog.js';

/** Steps a role needs. Shared steps are counted once (spec 4.3 rule 1). */
export function roleSteps(cat, role) {
  const set = new Set();
  for (const u of role.useCases) for (const s of cat.useCaseMap.get(u)?.steps || []) set.add(s);
  return [...set];
}

export function capacityOf(cat, role, peak) {
  const normal = role.capacity ?? cat.a.assumedCapacity;
  return peak ? (role.capacityPeak ?? normal) : normal;
}

/**
 * ms of work per second for one camera of a role on one device.
 * stage: 'all', 'light' (hybrid store part) or 'heavy' (hybrid central part).
 */
export function cameraLoad(cat, input, role, { device, scenario, peak, interval, stage = 'all' }) {
  let load = 0;
  const missing = [];
  const tags = [];
  for (const name of roleSteps(cat, role)) {
    const step = cat.steps[name];
    if (stage === 'light' && step.heavy) continue;
    if (stage === 'heavy' && !step.heavy) continue;
    const t = stepTime(cat, input, name, role.detector, device, scenario);
    if (!t) { missing.push(name === 'detector' ? `${role.detector} detector time` : `${step.name.toLowerCase()} time`); continue; }
    tags.push({ tag: t.tag, anyDevice: t.anyDevice });
    // spec 7.2 rule 3: face detection can run on person crops at the sampling interval instead of on every frame
    const onCrops = name === 'faceDetector' && input.faceMode === 'crop';
    const rate = step.kind === 'frame' && !onCrops ? input.fps : capacityOf(cat, role, peak) / interval;
    load += rate * t.ms;
  }
  return { load, missing, tags };
}

/** People-paced work per second on one camera (faces, persons or clips). */
export function heavyRate(cat, role, { peak, interval }) {
  const kinds = new Set(roleSteps(cat, role).map((s) => cat.steps[s]).filter((s) => s.heavy).map((s) => s.kind));
  return kinds.size * capacityOf(cat, role, peak) / interval;
}

export function hasPersonSteps(cat, role) {
  return roleSteps(cat, role).some((s) => cat.steps[s].kind !== 'frame');
}

export function devicesFor(input, load) {
  if (load <= 0) return 0;
  return Math.ceil((load * input.overhead) / (1000 * input.utilisation * input.batching) - 1e-9);
}

export function busyShare(input, load, devices) {
  return devices ? (load * input.overhead) / (1000 * devices) : 0;
}

export function analysisMbps(cat, role) {
  return role.bitrate ?? cat.a.bitrateDefault[role.resolution][role.codec];
}

export function recordingMbps(cat, role) {
  return role.recordingBitrate ?? analysisMbps(cat, role);
}

export function uplinkNeeded(cat, roles) {
  return roles.reduce((s, r) => s + r.count * analysisMbps(cat, r), 0) * 1.1;
}

export function speedStep(cat, mbpsWithMargin) {
  return cat.a.speedSteps.find((s) => s >= mbpsWithMargin - 1e-9) ?? null;
}

/**
 * GB kept for one store (spec 8.1). tier: 'full', 'two' (L15) or 'sub' (L18).
 * eventRoles: names of roles that keep events only (L17).
 */
export function storeGB(cat, input, group, roles, { kept, days, tier = 'full', eventRoles = [] }) {
  if (kept === 'none' || !days) return 0;
  const hours = group.recordedHours ?? group.openingHours;
  let gb = 0;
  for (const r of roles) {
    const full = recordingMbps(cat, r);
    const sub = Math.min(cat.a.subStream.mbps, full);
    if (kept === 'events' || eventRoles.includes(r.name)) {
      gb += input.eventsPerDay * input.clipSeconds * full * 0.000125 * days * r.count * 1.2;
      continue;
    }
    const perDay = (mbps) => mbps * 10.8 * (hours / 24);
    let daysGB;
    if (tier === 'sub') daysGB = perDay(sub) * days;
    else if (tier === 'two') daysGB = perDay(full) * Math.min(days, cat.a.twoTierDays) + perDay(sub) * Math.max(0, days - cat.a.twoTierDays);
    else daysGB = perDay(full) * days;
    gb += daysGB * r.count * 1.2;
  }
  return gb;
}

export function sizeIndex(s) {
  return SIZES.indexOf(s);
}

export { isNum };
