// A "plan" is the set of choices a savings lever can change. basePlan() changes nothing.
import { SIZES } from './catalog.js';
import { roleSteps } from './sizing.js';

export function basePlan() {
  return {
    spot: false, reserved: false, samplingAdd: 0, peakSamplingAdd: 0, detectorDown: 0, fps: null,
    h265: false, substream: false, cheapestDevice: false, storageWhere: null, retentionDays: null,
    eventsOnly: false, tier: 'full', rolesEventsOnly: false,
  };
}

const roleLimit = (cat, input, role) => {
  const sizes = role.useCases.map((u) => SIZES.indexOf(cat.useCaseMap.get(u)?.minDetector ?? 'small'));
  if (input.limits.minDetector) sizes.push(SIZES.indexOf(input.limits.minDetector));
  return Math.max(0, ...sizes);
};

export function detectorFloorSteps(cat, input) {
  let most = 0;
  for (const g of input.groups) for (const r of g.roles) most = Math.max(most, SIZES.indexOf(r.detector) - roleLimit(cat, input, r));
  return Math.max(0, most);
}

export function minFps(cat, input) {
  let floor = input.limits.minFps || 1;
  for (const g of input.groups) for (const r of g.roles) for (const u of r.useCases) floor = Math.max(floor, cat.useCaseMap.get(u)?.minFps ?? 5);
  return floor;
}

export function maxInterval(cat, input) {
  let max = Infinity;
  let any = false;
  for (const g of input.groups) for (const r of g.roles) {
    if (!roleSteps(cat, r).some((s) => cat.steps[s].kind !== 'frame')) continue;
    for (const u of r.useCases) {
      const m = cat.useCaseMap.get(u)?.maxInterval;
      if (m) { max = Math.min(max, m); any = true; }
    }
  }
  return any ? max : null;
}

/** The input as it looks after a plan's changes. The original is never modified. */
export function applyPlan(cat, input, plan) {
  const groups = input.groups.map((g) => ({
    ...g,
    roles: g.roles.map((r) => {
      const out = { ...r };
      if (plan.detectorDown) {
        const floor = roleLimit(cat, input, r);
        const at = SIZES.indexOf(r.detector);
        out.detector = SIZES[Math.max(Math.min(at, floor), at - plan.detectorDown)];
      }
      if (plan.h265 && r.codec === 'H.264') {
        out.codec = 'H.265';
        out.bitrate = null;
        out.recordingBitrate = null;
      }
      if (plan.substream) {
        const full = r.bitrate ?? cat.a.bitrateDefault[r.resolution][r.codec];
        out.recordingBitrate = r.recordingBitrate ?? full;
        out.bitrate = Math.min(cat.a.subStream.mbps, full);
        out.streamWidth = cat.a.subStream.width;
      }
      return out;
    }),
  }));
  return {
    ...input,
    groups,
    fps: plan.fps ?? input.fps,
    retentionDays: plan.retentionDays ?? input.retentionDays,
    videoKept: plan.eventsOnly ? 'events' : input.videoKept,
    storageLocation: plan.storageWhere ?? input.storageLocation,
  };
}
