// Writes data/catalog.json, the shipped catalog rows (spec sections 4, 5, 6, 11, 12, 18).
// Run again only when the shipped defaults change: node build-catalog.js
import { writeFileSync } from 'node:fs';

const row = (o) => ({ status: 'Active', version: 1, ...o });
const SRS = 'SRS Appendix B (YOLO11 and YOLO26 tests)';

const bench = (step, model, device, ms, tag, source = SRS, date = '2026-12-01') =>
  row({ id: `${step}-${model}-${device}`, step, model, device, ms, tag, source, date });

const benchmarks = [];
const det = {
  nano: { cpu: 56.1, t4: 1.5, pi5: 67.0, orin: 4.6 },
  small: { cpu: 90.0, t4: 2.5, pi5: 172.9, orin: 7.2 },
  medium: { cpu: 183.2, t4: 4.7 },
  large: { cpu: 238.6, t4: 6.2 },
  xlarge: { cpu: 462.8, t4: 11.3 },
};
for (const [model, devs] of Object.entries(det)) {
  for (const [device, ms] of Object.entries(devs)) benchmarks.push(bench('detector', model, device, ms, 'V'));
}
benchmarks.push(
  bench('tracker', 'bytetrack', 'any', 1, 'A', 'Placeholder'),
  bench('faceDetector', 'scrfd-0.5g', 'any', 3.6, 'U', 'SCRFD 0.5G, unverified'),
  bench('faceRecognizer', 'arcface-r50', 'any', 5, 'A', 'Placeholder'),
  bench('ageGender', 'head', 'any', 2, 'A', 'Placeholder'),
);

const hw = (id, name, type, o) => row({
  id, name, type, powerW: null, memoryGB: null, maxStreams: null, channels: null,
  priceId: null, source: 'Spec 5.5', date: '2026-12-01', tag: 'A', ...o,
});
const hardware = [
  hw('orin', 'Jetson Orin Nano Super', 'edge', { powerW: 25, memoryGB: 8, priceId: 'orin-kit' }),
  hw('t4', 'T4 cloud instance (g4dn.xlarge)', 'cloud', { memoryGB: 16, priceId: 'aws-ondemand' }),
  hw('t4server', 'T4 GPU server', 'server', { memoryGB: 16, priceId: 't4-server', benchmarkDevice: 't4' }),
  hw('cpu', 'CPU server', 'edge', { priceId: 'cpu-server' }),
  hw('pi5', 'Raspberry Pi 5 (8 GB)', 'edge', { memoryGB: 8, priceId: 'pi5-kit' }),
];

const price = (id, item, value, unit, tag, source, date, o = {}) =>
  row({ id, item, currency: 'PKR', value, low: null, high: null, unit, tag, source, date, taxIncluded: 'not recorded', staleDays: 90, hardware: false, ...o });

const prices = [
  price('fx', 'Exchange rate', 276.3, 'PKR per USD', 'O', 'State Bank of Pakistan (SRS Appendix C)', '2026-12-01'),
  price('orin-kit', 'Jetson Orin Nano Super kit', 125000, 'per unit', 'R', 'tejar.pk and mreeco, average', '2026-12-01', { low: 115199, high: 135000, hardware: true, staleDays: 60 }),
  price('aws-ondemand', 'AWS g4dn.xlarge on-demand, Mumbai', 0.579, 'USD per hour', 'O', 'AWS price list', '2026-12-01', { currency: 'USD' }),
  price('aws-spot', 'AWS g4dn.xlarge spot', 0.2087, 'USD per hour', 'O', 'AWS "as low as"', '2026-12-01', { currency: 'USD' }),
  price('aws-reserved', 'AWS g4dn.xlarge reserved, 1 year', 0.40, 'USD per hour', 'O', 'AWS, about', '2026-12-01', { currency: 'USD' }),
  price('electricity', 'Electricity', 50, 'PKR per kWh', 'A', 'Tariff about Rs 45.43 plus adjustments', '2026-12-01'),
  price('s3', 'AWS S3 storage', 0.025, 'USD per GB-month', 'O', 'AWS', '2026-12-01', { currency: 'USD' }),
  price('disk-4tb', '4 TB surveillance disk', 38500, 'per disk', 'R', 'Three Pakistani shops, average', '2026-06-24', { low: 27500, high: 55000, hardware: true, staleDays: 60 }),
  price('t4-server', 'T4 GPU server', null, 'per server', 'A', 'Needs a vendor quote', null, { hardware: true }),
  price('cpu-server', 'CPU server', null, 'per unit', 'A', 'Needs a vendor quote', null, { hardware: true }),
  price('pi5-kit', 'Raspberry Pi 5 (8 GB)', null, 'per unit', 'A', 'Needs a vendor quote', null, { hardware: true }),
  price('ups', 'UPS per store', null, 'per store', 'A', 'Needs a vendor quote', null, { hardware: true }),
];

const assume = (id, label, value, unit = '') =>
  row({ id, label, value, unit, tag: 'A', source: 'Spec 18.3 placeholder', date: '2026-12-01' });
const assumptions = [
  assume('spares', 'Spare units share', 0.05), assume('lifetimeYears', 'Hardware lifetime', 5, 'years'),
  assume('accessories', 'Accessories factor', 1.25), assume('maintenance', 'Maintenance per year', 0.10),
  assume('overhead', 'Overhead factor O', 1.3), assume('utilisation', 'Target utilisation U', 0.7),
  assume('batching', 'Batching', 1), assume('sampling', 'Sampling interval', 2, 's'),
  assume('personHeight', 'Person height', 1.7, 'm'), assume('faceWidth', 'Face width', 0.16, 'm'),
  assume('okFactor', 'OK verdict at this multiple of the minimum', 1.5),
  assume('confidenceHigh', 'High confidence below this assumed share', 0.25),
  assume('confidenceLow', 'Low confidence above this assumed share', 0.5),
  assume('typicalWidth', 'Typical scene widths (m)', { entrance: 2, exit: 2, counter: 4, aisle: 6, outdoor: 10, custom: 6 }),
  assume('bitrateFloor', 'Bitrate floors (Mbps)', { '720p': { 'H.264': 1, 'H.265': 0.6 }, '1080p': { 'H.264': 2, 'H.265': 1.2 }, '4MP': { 'H.264': 3, 'H.265': 1.8 }, '4K': { 'H.264': 6, 'H.265': 3.5 } }),
  assume('bitrateDefault', 'Default bitrates (Mbps)', { '720p': { 'H.264': 2, 'H.265': 1 }, '1080p': { 'H.264': 4, 'H.265': 2 }, '4MP': { 'H.264': 6, 'H.265': 3 }, '4K': { 'H.264': 12, 'H.265': 6 } }),
  assume('widths', 'Stream widths (px)', { '720p': 1280, '1080p': 1920, '4MP': 2560, '4K': 3840 }),
  assume('subStream', 'Sub-stream', { mbps: 0.5, width: 640 }),
  assume('detectorInput', 'Detector input width (px)', 640),
  assume('retentionSteps', 'Retention steps (days)', [90, 60, 45, 30, 21, 15, 10, 7, 5, 3, 2, 1]),
  assume('speedSteps', 'Internet speed steps (Mbps)', [10, 20, 50, 100, 200]),
  assume('diskGB', 'Disk size (GB)', 4000), assume('smallSaving', 'Small saving cut', 0.03),
  assume('cropKB', 'Hybrid crop size', 30, 'KB'), assume('twoTierDays', 'Full quality days in two-tier storage', 3),
  assume('assumedCapacity', 'Design capacity used when none is typed', 5, 'people'),
  assume('capacityShown', 'Capacities shown side by side when none is typed', [2, 5, 10]),
];

const uc = (id, name, steps, minPx, basis, o = {}) => row({
  id, name, steps, minPx, basis, minFps: 5, minDetector: 'small', maxInterval: null, face: false,
  source: 'Spec 4.1, 10.4, 11.3', date: '2026-12-01', tag: 'A', ...o,
});
const useCases = [
  uc('1', 'Presence', ['detector'], 25, 'detector', { minFps: 1, minDetector: 'nano' }),
  uc('2', 'Counting', ['detector', 'tracker'], 63, 'detector', { minFps: 3, minDetector: 'nano' }),
  uc('3', 'Queue and dwell time', ['detector', 'tracker'], 63, 'detector', { minFps: 3 }),
  uc('4', 'Heatmaps and paths', ['detector', 'tracker'], 63, 'detector', { minFps: 3 }),
  uc('5', 'Face detection', ['faceDetector'], 125, 'detector', { face: true }),
  uc('6', 'Face recognition', ['faceDetector', 'faceRecognizer'], 300, 'crop', { face: true, maxInterval: 4 }),
  uc('7', 'Demographics', ['faceDetector', 'ageGender'], 200, 'crop', { face: true, maxInterval: 4 }),
  uc('8a', 'Re-identification within a store', ['detector', 'tracker', 'reid'], 125, 'crop', { maxInterval: 4 }),
  uc('8b', 'Re-identification across stores', ['detector', 'tracker', 'reid'], 125, 'crop', { maxInterval: 4 }),
  uc('9a', 'Behaviour, pose-based', ['pose', 'skeleton'], 63, 'crop'),
  uc('9b', 'Behaviour, video-clip', ['clip'], 63, 'detector'),
  uc('10', 'Pose', ['pose'], 63, 'detector'),
  uc('11', 'Staff or uniform', ['detector', 'uniform'], 63, 'crop'),
];

// kind: frame = every analysed frame, face/person/clip = paced by the sampling interval
const steps = {
  detector: { name: 'Detector', kind: 'frame', heavy: false, model: null },
  tracker: { name: 'Tracker', kind: 'frame', heavy: false, model: 'bytetrack' },
  faceDetector: { name: 'Face detector', kind: 'frame', heavy: false, model: 'scrfd-0.5g' },
  faceRecognizer: { name: 'Face recognizer', kind: 'face', heavy: true, model: 'arcface-r50' },
  ageGender: { name: 'Age/gender head', kind: 'face', heavy: true, model: 'head' },
  reid: { name: 'Re-ID model', kind: 'person', heavy: true, model: null },
  pose: { name: 'Pose model', kind: 'frame', heavy: false, model: null },
  skeleton: { name: 'Skeleton classifier', kind: 'person', heavy: true, model: null },
  clip: { name: 'Clip model', kind: 'clip', heavy: true, model: null },
  uniform: { name: 'Uniform classifier', kind: 'person', heavy: false, model: null },
};

const OPTS = ['instore', 'central', 'cloud', 'hybrid', 'aicamera', 'airecorder', 'open'];
const m = (s) => Object.fromEntries(s.split(' ').map((v, i) => [OPTS[i], v]));
const matrix = {
  1: m('Y Y Y Y Y P* P*'), 2: m('Y Y Y Y P* P* P*'), 3: m('Y Y Y Y P* P* P*'),
  4: m('Y Y Y Y N P* P*'), 5: m('Y Y Y Y N P* P*'), 6: m('Y Y Y Y N P* P*'), 7: m('Y Y Y Y N P* P*'),
  '8a': m('Y Y Y Y N N P*'), '8b': m('N Y Y Y N N N'), '9a': m('Y Y Y Y N N P*'),
  '9b': m('Y Y Y P N N P*'), 10: m('Y Y Y Y N N P*'), 11: m('Y Y Y Y N P* P*'),
};
const options = {
  instore: { name: 'On-premises per store', colour: '#0072B2' },
  central: { name: 'Centralized', colour: '#E69F00' },
  cloud: { name: 'Cloud', colour: '#009E73' },
  hybrid: { name: 'Hybrid', colour: '#CC79A7' },
  aicamera: { name: 'AI camera', colour: '#56B4E9' },
  airecorder: { name: 'AI recorder', colour: '#D55E00' },
  open: { name: 'Open platform', colour: '#7A6F9B' },
};

const lever = (id, name, risk, tradeOff) => ({ id, name, risk, tradeOff });
const levers = [
  lever('L1', 'Spot instances', 'Medium', 'The provider may take instances back (about 15 to 20% interruption rating for g4dn). Spare capacity is not in the saving.'),
  lever('L2', 'Reserved instances', 'Medium', 'One-year commitment.'),
  lever('L3', 'Smaller detector', 'Medium', 'Lower accuracy.'),
  lever('L4', 'Lower analysis FPS', 'Medium', 'Fast events may be missed.'),
  lever('L5', 'Longer sampling interval', 'Medium', 'Slower reaction. A person who passes quickly may be missed.'),
  lever('L6', 'H.265 instead of H.264', 'Low', 'Needs camera support and a settings change.'),
  lever('L7', 'Send the sub-stream', 'Medium', 'Smaller pictures lower accuracy, especially for faces.'),
  lever('L8', 'Cheaper cloud region', 'Medium', 'Network delay is not measured.'),
  lever('L9', 'Cheaper device', 'Medium', 'Different speed, support and warranty.'),
  lever('L10', 'Longer interval at peak only', 'Medium', 'Slower results for people during peak hours only.'),
  lever('L11', 'Store video in the store', 'Medium', 'Disks must be bought and kept working. Footage can be lost.'),
  lever('L12', 'Store video at a central site', 'Medium', 'Needs a server room and enough uplink.'),
  lever('L13', 'Shorter retention', 'Medium', 'Older video is no longer available.'),
  lever('L14', 'Record events only', 'Medium', 'Video between events is lost.'),
  lever('L15', 'Two-tier quality', 'Medium', 'Older video has lower quality.'),
  lever('L16', 'Cheaper cloud storage class', 'Medium', 'Getting old video back costs extra and is slow.'),
  lever('L17', 'Full video on selected roles only', 'Medium', 'No full replay on those cameras.'),
  lever('L18', 'Store sub-stream quality', 'Medium', 'Smaller pictures lower accuracy, especially for faces.'),
];

const w = (code, severity, title, text) => ({ code, severity, title, text });
const warnings = [
  w('WN-01', 'Blocking', 'Required input missing', 'Enter the missing fields to rank this option.'),
  w('WN-02', 'Blocking', 'Use case not possible on this option', 'This option cannot do a selected use case.'),
  w('WN-03', 'Blocking', 'Uplink too slow', 'The store upload is too slow. Use the sub-stream or upgrade to the suggested speed.'),
  w('WN-04', 'Blocking', 'No benchmark time', 'No device has a time for a required step.'),
  w('WN-05', 'Caution', 'Use case only partly supported', 'Check the product specification before relying on it.'),
  w('WN-06', 'Caution', 'Video quality Marginal or Not enough', 'Use a higher resolution, a narrower scene or a bigger detector input.'),
  w('WN-07', 'Caution', 'Quality uses an assumed distance or view', 'Enter the real scene width and camera view.'),
  w('WN-08', 'Caution', 'Bitrate below the floor', 'Compression may blur detail.'),
  w('WN-09', 'Caution', 'Decode streams exceed the device limit', 'Devices were added to pass the check.'),
  w('WN-10', 'Caution', 'Spot price can be interrupted', 'Instances can be taken back by the provider.'),
  w('WN-11', 'Caution', 'Price is stale', 'Get a new price.'),
  w('WN-12', 'Caution', 'Exchange rate refresh failed', 'The last good rate stays in use.'),
  w('WN-13', 'Caution', 'Old price snapshot', 'Recalculate with current prices.'),
  w('WN-14', 'Note', 'Peak or capacity assumed', 'Enter the design capacity for each camera.'),
  w('WN-15', 'Note', 'Benchmark derived, assumed or not device-specific', 'Verify the speed in a pilot.'),
  w('WN-16', 'Note', 'Items not included', 'These items are set to none.'),
  w('WN-17', 'Note', 'Savings estimate', 'Estimate. Verify with a one-store pilot before buying.'),
  w('WN-18', 'Note', 'Final accuracy needs a pilot', 'Lighting, motion, angle and weather are not modelled.'),
  w('WN-19', 'Note', 'Ranges overlap', 'The cheapest option in the worst case can cost more than the next one in the best case.'),
  w('WN-20', 'Note', 'Stream limit unknown', 'The device has no maximum decode streams value, so no check was made.'),
  w('WN-21', 'Caution', 'Licence', 'Ultralytics YOLO is AGPL-3.0 (an Enterprise licence is needed for closed commercial use). InsightFace pretrained models are for research unless licensed. Licence fees are not included.'),
  w('WN-22', 'Caution', 'Privacy', 'Check the legal and privacy rules separately. The calculator does not judge them.'),
  w('WN-23', 'Caution', 'Camera streaming', 'Cameras or recorders must be able to send streams (RTSP or ONVIF).'),
  w('WN-24', 'Caution', 'Delay', 'Delay is not measured. Test it in the pilot.'),
  w('WN-25', 'Caution', 'Outages', 'Analysis stops in an internet or power cut without a backup link or UPS.'),
  w('WN-26', 'Caution', 'Tax unknown', 'A price may leave out sales tax or import duty.'),
  w('WN-27', 'Caution', 'Local storage risk', 'Footage can be lost to theft, fire or disk failure. Failed disks must be replaced.'),
];

const insight = (id, text) => ({ id, text });
const insights = [
  insight('crossover', '{a} costs less than {b} only up to month {month}.'),
  insight('gap', '{a} is the cheapest option: {gap} less than {b} over {years}.'),
  insight('largest', '{line} is {share}% of the {option} total, the largest single line.'),
  insight('assumed', '{share}% of the {option} cost rests on assumed or list values. A real quote for {line} would narrow the range most.'),
  insight('quality', 'Video quality is not enough for {count} camera role and use case pair(s).'),
  insight('peak', '{option} needs {peak} at peak against {normal} in normal hours.'),
];

const catalog = { insights, dataAsOf: '2026-12-01', benchmarks, hardware, prices, assumptions, useCases, steps, matrix, options, levers, warnings };
writeFileSync(new URL('./data/catalog.json', import.meta.url), JSON.stringify(catalog, null, 1));
console.log('catalog written');
