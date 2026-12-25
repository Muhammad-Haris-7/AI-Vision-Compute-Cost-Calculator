// Fills defaults and checks every input (spec section 3, limits from 17.2).
import { isNum, SIZES } from './catalog.js';

export const OPTION_IDS = ['instore', 'central', 'cloud', 'hybrid', 'aicamera', 'airecorder', 'open'];
export const RESOLUTIONS = ['720p', '1080p', '4MP', '4K'];
export const VIEWS = ['facing', 'side', 'above', 'unknown'];
export const ROLE_KINDS = ['entrance', 'exit', 'counter', 'aisle', 'outdoor', 'custom'];

export const PROJECT_DEFAULTS = {
  client: 'Client A', months: 36, fps: 5, videoKept: 'full', retentionDays: null, storageLocation: 'automatic',
  eventsPerDay: null, clipSeconds: null, faceListSize: null, sampling: 2, faceMode: 'frame', centralSites: 1,
  options: OPTION_IDS, streamsSupport: 'unknown', camerasReusable: true, delay: 'none',
  ingestMbps: null, installationPerStore: null, electricity: null, tax: 0, discount: 0, serviceTax: 0,
  overhead: 1.3, utilisation: 0.7, batching: 1,
};
export const GROUP_DEFAULTS = {
  stores: 1, openingHours: 12, daysOpen: 30, peakHours: 0, poweredHours: null, recordedHours: null,
  uploadMbps: null, upsPrice: null, backupMonthly: null, mixedOption: null,
};
export const ROLE_DEFAULTS = {
  kind: 'custom', count: 1, useCases: ['2'], capacity: null, capacityPeak: null, resolution: '1080p', codec: 'H.265',
  bitrate: null, recordingBitrate: null, cameraFps: 25, sceneWidth: null, view: 'unknown', detector: 'small', eventsOnlyAllowed: false,
};

const fill = (defaults, given) => {
  const out = { ...defaults };
  for (const [k, v] of Object.entries(given || {})) if (v !== undefined && v !== '') out[k] = v;
  return out;
};

export function normalise(raw) {
  const input = fill(PROJECT_DEFAULTS, raw);
  input.staff = fill({ technicianSalary: null, storesPerTechnician: 20, cloudEngineerSalary: null, cloudEngineerCount: 0.5 }, raw.staff);
  input.priceChange = fill({ exchange: 0, electricity: 0, salaries: 0, hardware: 0, services: 0 }, raw.priceChange);
  input.limits = fill({ spotAllowed: true, minFps: null, minDetector: null, minRetention: null, storedQuality: null, storageAllowed: null, maxBudget: null }, raw.limits);
  for (const k of ['software', 'support', 'products', 'overrides', 'vendorSpec', 'devices', 'internetPrices']) input[k] = raw[k] || {};
  input.quotes = raw.quotes || [];
  input.groups = (raw.groups || []).map((g) => {
    const group = fill(GROUP_DEFAULTS, g);
    group.internetPrices = g.internetPrices || {};
    group.growth = g.growth || [];
    group.roles = (g.roles || []).map((r) => fill(ROLE_DEFAULTS, r));
    return group;
  });
  return input;
}

export function validate(input) {
  const errors = [];
  const bad = (field, message) => errors.push({ field, message });
  const nonNeg = (v, field, label) => { if (v !== null && v !== undefined && (!isNum(v) || v < 0)) bad(field, `${label} must be a number of 0 or more.`); };
  const whole = (v, field, label, min = 1) => { if (!Number.isInteger(v) || v < min) bad(field, `${label} must be a whole number of ${min} or more.`); };

  if (typeof input.projectName !== 'string' || !input.projectName.trim()) bad('projectName', 'Project name is required.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date || '')) bad('date', 'Calculation date is required.');
  if (!Number.isInteger(input.months) || input.months < 1 || input.months > 120) bad('months', 'The analysis period must be 1 to 120 months.');
  if (!isNum(input.fps) || input.fps <= 0 || input.fps > 60) bad('fps', 'Analysis FPS must be above 0 and at most 60.');
  if (!['full', 'events', 'none'].includes(input.videoKept)) bad('videoKept', 'Video kept must be full, events only or none.');
  if (!['automatic', 'local', 'central', 'cloud'].includes(input.storageLocation)) bad('storageLocation', 'Unknown storage location.');
  if (input.retentionDays !== null && (!Number.isInteger(input.retentionDays) || input.retentionDays < 1 || input.retentionDays > 3650)) bad('retentionDays', 'Retention days must be a whole number from 1 to 3650.');
  if (!isNum(input.sampling) || input.sampling <= 0) bad('sampling', 'The sampling interval must be above 0 seconds.');
  if (!['frame', 'crop'].includes(input.faceMode)) bad('faceMode', 'Face detection runs on every frame or on person crops.');
  if (!Number.isInteger(input.centralSites) || input.centralSites < 1 || input.centralSites > 50) bad('centralSites', 'Central sites must be a whole number from 1 to 50.');
  for (const [k, x] of Object.entries(input.overrides?.assumptions || {})) nonNeg(x, `overrides.assumptions.${k}`, k);
  if (!isNum(input.overhead) || input.overhead < 1) bad('overhead', 'Overhead must be 1 or more.');
  if (!isNum(input.utilisation) || input.utilisation <= 0 || input.utilisation > 1) bad('utilisation', 'Utilization must be above 0 and at most 1.');
  if (!isNum(input.batching) || input.batching < 1) bad('batching', 'Batching must be 1 or more.');
  for (const [k, label] of [['installationPerStore', 'Installation per store'], ['electricity', 'Electricity price'], ['tax', 'Tax'], ['discount', 'Discount'], ['serviceTax', 'Extra tax'], ['ingestMbps', 'Ingest capacity'], ['faceListSize', 'Face list size'], ['eventsPerDay', 'Events per day'], ['clipSeconds', 'Clip length']]) nonNeg(input[k], k, label);
  if (input.discount > 1) bad('discount', 'Discount is a share from 0 to 1.');
  for (const k of ['technicianSalary', 'cloudEngineerSalary', 'cloudEngineerCount']) nonNeg(input.staff[k], `staff.${k}`, { technicianSalary: 'Technician salary', cloudEngineerSalary: 'Cloud engineer salary', cloudEngineerCount: 'Number of cloud engineers' }[k]);
  if (!(input.staff.storesPerTechnician >= 1)) bad('staff.storesPerTechnician', 'Stores per technician must be 1 or more.');
  if (!Array.isArray(input.options) || !input.options.length || input.options.some((o) => !OPTION_IDS.includes(o))) bad('options', 'Choose at least one option.');

  if (!input.groups.length) bad('groups', 'Add at least one store group.');
  if (input.groups.length > 50) bad('groups', 'At most 50 store groups.');
  let stores = 0;
  const names = new Set();
  input.groups.forEach((g, i) => {
    const at = `groups.${i}`;
    const label = g.name || `Group ${i + 1}`;
    if (!g.name) bad(`${at}.name`, `Store group ${i + 1} needs a name.`);
    if (names.has(g.name)) bad(`${at}.name`, `Two store groups are called "${g.name}".`);
    names.add(g.name);
    whole(g.stores, `${at}.stores`, `${label}: stores`);
    stores += (g.stores || 0) + g.growth.reduce((s, x) => s + (x.stores || 0), 0);
    if (!isNum(g.openingHours) || g.openingHours < 1 || g.openingHours > 24) bad(`${at}.openingHours`, `${label}: opening hours must be 1 to 24.`);
    if (!Number.isInteger(g.daysOpen) || g.daysOpen < 1 || g.daysOpen > 30) bad(`${at}.daysOpen`, `${label}: days open must be 1 to 30.`);
    if (!isNum(g.peakHours) || g.peakHours < 0 || g.peakHours > g.openingHours) bad(`${at}.peakHours`, `${label}: peak hours must be 0 up to the opening hours.`);
    for (const k of ['poweredHours', 'recordedHours']) if (g[k] !== null && (!isNum(g[k]) || g[k] < 0 || g[k] > 24)) bad(`${at}.${k}`, `${label}: ${k === 'poweredHours' ? 'device powered hours' : 'video recorded hours'} must be 0 to 24.`);
    for (const k of ['uploadMbps', 'upsPrice', 'backupMonthly']) nonNeg(g[k], `${at}.${k}`, `${label}: ${{ uploadMbps: 'upload speed', upsPrice: 'UPS price', backupMonthly: 'backup link price' }[k]}`);
    for (const x of g.growth) {
      whole(x.month, `${at}.growth`, `${label}: growth month`, 2);
      if (x.stores !== undefined) whole(x.stores, `${at}.growth`, `${label}: stores added`, 0);
      for (const n of Object.values(x.cameras || {})) whole(n, `${at}.growth`, `${label}: cameras added`, 0);
    }
    if (!g.roles.length) bad(`${at}.roles`, `${label}: add at least one camera role.`);
    if (g.roles.length > 20) bad(`${at}.roles`, `${label}: at most 20 camera roles.`);
    g.roles.forEach((r, j) => {
      const rat = `${at}.roles.${j}`;
      const rl = `${label} / ${r.name || j + 1}`;
      if (!r.name) bad(`${rat}.name`, `${rl}: the role needs a name.`);
      if (!ROLE_KINDS.includes(r.kind)) bad(`${rat}.kind`, `${rl}: unknown role kind.`);
      whole(r.count, `${rat}.count`, `${rl}: cameras`);
      if (!Array.isArray(r.useCases) || !r.useCases.length) bad(`${rat}.useCases`, `${rl}: choose at least one use case.`);
      if (!RESOLUTIONS.includes(r.resolution)) bad(`${rat}.resolution`, `${rl}: unknown resolution.`);
      if (!['H.264', 'H.265'].includes(r.codec)) bad(`${rat}.codec`, `${rl}: codec must be H.264 or H.265.`);
      if (!SIZES.includes(r.detector)) bad(`${rat}.detector`, `${rl}: unknown detector size.`);
      if (!VIEWS.includes(r.view)) bad(`${rat}.view`, `${rl}: unknown camera view.`);
      if (isNum(input.fps) && input.fps > r.cameraFps) bad(`${rat}.cameraFps`, `${rl}: analysis FPS cannot exceed camera FPS.`);
      for (const k of ['capacity', 'capacityPeak', 'bitrate', 'recordingBitrate', 'sceneWidth']) if (r[k] !== null && (!isNum(r[k]) || r[k] <= 0)) bad(`${rat}.${k}`, `${rl}: ${{ capacity: 'people per camera', capacityPeak: 'people per camera at peak', bitrate: 'stream bitrate', recordingBitrate: 'recording bitrate', sceneWidth: 'scene width' }[k]} must be above 0.`);
    });
  });
  if (stores > 200) bad('groups', 'At most 200 stores per project.');
  return errors;
}

/** Spec 3.11 rule 4: unusual values that the user must confirm. */
export function confirmations(input) {
  const list = [];
  for (const g of input.groups) for (const r of g.roles) {
    if (r.capacity > 100 || r.capacityPeak > 100) list.push(`${g.name} / ${r.name}: capacity above 100 people per camera.`);
    if (r.sceneWidth > 200) list.push(`${g.name} / ${r.name}: scene width above 200 m.`);
  }
  return list;
}
