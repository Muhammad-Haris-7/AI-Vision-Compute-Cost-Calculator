// Turns facts into warnings. Codes, severities and triggers are fixed here (spec 12); texts are catalog data.
import { priceOf } from './catalog.js';
import { roleSteps } from './sizing.js';

const ORDER = { Blocking: 0, Caution: 1, Note: 2 };
const days = (from, to) => Math.floor((Date.parse(to) - Date.parse(from)) / 86400000);

export function warning(cat, code, details = [], extra = '') {
  const w = cat.warnings.find((x) => x.code === code);
  return { code, severity: w.severity, title: w.title, text: extra || w.text, details, count: details.length };
}

export const sortWarnings = (list) => list.sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || a.code.localeCompare(b.code));

function pricesUsed(cat, input, result) {
  const ids = [];
  for (const l of result.lines) {
    if (l.key === 'compute') ids.push('aws-ondemand', 'fx');
    if (l.key === 'power') ids.push('electricity');
    if (l.key === 'disks') ids.push('disk-4tb');
    if (l.key === 'storage') ids.push('s3', 'fx');
  }
  for (const b of result.bom) if (b.priceId) ids.push(b.priceId);
  const used = [...new Set(ids)].map((id) => priceOf(cat, input, id)).filter(Boolean);
  return used;
}

export function optionWarnings(cat, input, result, qualityRows) {
  const out = [];
  const add = (code, details, text) => out.push(warning(cat, code, details, text));
  const optionId = result.option;
  const roles = input.groups.flatMap((g) => g.roles.map((r) => ({ g, r })));
  const uses = new Set(roles.flatMap((x) => x.r.useCases));
  const steps = new Set(roles.flatMap((x) => roleSteps(cat, x.r)));

  for (const notes of [result.matrixNotes, result.notes]) {
    for (const [code, set] of notes) add(code, [...set]);
  }

  const weak = qualityRows.filter((q) => q.uses.some((u) => u.verdict !== 'OK'));
  if (weak.length) add('WN-06', weak.map((q) => `${q.group} / ${q.role}: ${q.uses.filter((u) => u.verdict !== 'OK').map((u) => `${u.name} ${u.verdict} (${u.pxPerM.toFixed(1)} px/m, OK from ${u.min * cat.a.okFactor}${u.fixes.length ? `. Fix: ${u.fixes.join(' or ')}` : ''})`).join('; ')}`));
  const guessed = qualityRows.filter((q) => q.assumedWidth || q.uses.some((u) => u.viewLimited));
  if (guessed.length) add('WN-07', guessed.map((q) => `${q.group} / ${q.role}: ${q.assumedWidth ? `scene width assumed ${q.sceneWidth} m` : `camera view ${q.view}`}${q.uses.filter((u) => u.ifWider).slice(0, 2).map((u) => `. ${u.name} would be ${u.ifWider.verdict} if the real scene is ${u.ifWider.width} m`).join('')}`));
  const low = qualityRows.filter((q) => q.belowFloor);
  if (low.length) add('WN-08', low.map((q) => `${q.group} / ${q.role}: ${q.bitrate} Mbps, floor ${q.floor} Mbps`));

  const stale = pricesUsed(cat, input, result).filter((p) => p.tag !== 'user' && p.date && days(p.date, input.date) > p.staleDays);
  if (stale.length) add('WN-11', stale.map((p) => `${p.item}: dated ${p.date}`));
  if (cat.fxRefreshFailed && result.lines.some((l) => ['compute', 'storage'].includes(l.key))) add('WN-12', []);
  const taxUnknown = pricesUsed(cat, input, result).filter((p) => p.taxIncluded === 'unknown');
  if (taxUnknown.length) add('WN-26', taxUnknown.map((p) => p.item));

  const paced = roles.filter((x) => roleSteps(cat, x.r).some((s) => cat.steps[s].kind !== 'frame'));
  const assumed = paced.filter((x) => x.r.capacity === null || (x.g.peakHours > 0 && x.r.capacityPeak === null));
  if (assumed.length) add('WN-14', assumed.map((x) => `${x.g.name} / ${x.r.name}`));

  const none = [];
  if (!input.groups.some((g) => g.upsPrice > 0)) none.push('UPS');
  if (!input.groups.some((g) => g.backupMonthly > 0)) none.push('Backup internet link');
  if (!(input.software[optionId] > 0)) none.push('Software and integration');
  if (!(input.support[optionId] > 0)) none.push('Support contract');
  if (!input.serviceTax && ['cloud', 'central', 'hybrid'].includes(optionId)) none.push('Extra tax on cloud and services');
  if (result.lines.some((l) => l.key === 'storage')) none.push('Cloud storage request and retrieval fees');
  if (none.length) add('WN-16', none);

  add('WN-18', []);
  if (steps.has('detector') || steps.has('faceRecognizer')) add('WN-21', []);
  if (['6', '7', '8a', '8b'].some((u) => uses.has(u))) add('WN-22', []);
  if (input.streamsSupport !== 'yes' && optionId !== 'aicamera') add('WN-23', [`Cameras can send streams: ${input.streamsSupport}`]);
  if (['10s', '2s'].includes(input.delay) && ['cloud', 'central'].includes(optionId)) add('WN-24', []);
  const outage = [];
  if (['cloud', 'central'].includes(optionId) && input.groups.some((g) => !(g.backupMonthly > 0))) outage.push('No backup internet link: analysis stops when the store internet is down.');
  if (input.groups.some((g) => !(g.upsPrice > 0))) outage.push('No UPS: analysis stops in a power cut.');
  if (outage.length) add('WN-25', outage);
  return sortWarnings(out);
}
