// Inputs of the reference projects in spec section 19.
const role = (name, kind, count, o = {}) => ({ name, kind, count, useCases: ['2'], ...o });
export const s1Roles = () => [
  role('Entrance', 'entrance', 1, { sceneWidth: 2 }), role('Counter', 'counter', 1, { sceneWidth: 4 }),
  role('Aisle', 'aisle', 2, { sceneWidth: 6 }), role('Outdoor', 'outdoor', 1, { sceneWidth: 6 }),
];
export const s1 = () => ({
  projectName: 'S1 Baseline', date: '2026-12-14', videoKept: 'none', options: ['instore', 'cloud'], streamsSupport: 'yes',
  installationPerStore: 10000, staff: { technicianSalary: 80000, cloudEngineerSalary: 150000 },
  groups: [{ name: 'Stores', stores: 40, uploadMbps: 20, internetPrices: { 20: 3549 }, roles: s1Roles() }],
});
export const s2 = () => {
  const p = s1();
  p.projectName = 'S2 Faces';
  p.faceListSize = 5000;
  p.groups[0].roles.slice(0, 2).forEach((r) => Object.assign(r, { useCases: ['2', '5', '6'], view: 'facing', capacity: 6 }));
  return p;
};
export const s3 = () => {
  const p = s1();
  Object.assign(p, { projectName: 'S3', options: ['instore', 'cloud', 'central'], videoKept: 'full', installationPerStore: null, staff: {} });
  p.groups[0].internetPrices = {};
  return p;
};
export const s3b = () => {
  const p = s3();
  Object.assign(p, { installationPerStore: 10000, staff: { technicianSalary: 80000 }, retentionDays: 30 });
  return p;
};
export const s4 = () => { const p = s1(); p.groups[0].uploadMbps = 10; return p; };
export const s5 = () => {
  const p = s1();
  const [, counter, aisle, outdoor] = p.groups[0].roles;
  Object.assign(aisle, { resolution: '720p', codec: 'H.264', bitrate: 2, sceneWidth: 15 });
  Object.assign(outdoor, { resolution: '720p', codec: 'H.264', bitrate: 0.3, sceneWidth: 25 });
  counter.sceneWidth = null;
  return p;
};
export const s5b = () => {
  const p = s1();
  p.groups[0].roles.slice(0, 2).forEach((r) => Object.assign(r, { useCases: ['2', '5', '7'], view: 'facing', capacity: 6 }));
  p.groups[0].internetPrices = { 10: 2000, 20: 3549 };
  return p;
};

// S6. HS entrance/counter capacity and the Kiosk 10 Mbps price are needed to reproduce the spec numbers.
const uses = ['2', '3', '5', '7'];
const r6 = (name, kind, count, sceneWidth, capacity, capacityPeak, o = {}) => ({ name, kind, count, sceneWidth, capacity, capacityPeak, useCases: uses, view: 'unknown', ...o });
export const s6 = () => ({
  projectName: 'S6 Complex', date: '2026-12-14', videoKept: 'full', retentionDays: 30, storageLocation: 'automatic',
  installationPerStore: 10000, staff: { technicianSalary: 80000, cloudEngineerSalary: 150000 }, tax: 0.18, serviceTax: 0.05,
  priceChange: { exchange: 0.05, electricity: 0.05, salaries: 0.05, hardware: 0.05, services: 0.05 },
  overrides: { prices: { 'orin-kit': 110000 } }, streamsSupport: 'yes',
  groups: [
    {
      name: 'Mall', stores: 12, openingHours: 14, daysOpen: 30, peakHours: 4, recordedHours: 14, uploadMbps: 50,
      internetPrices: { 50: 7500 }, upsPrice: 40000, backupMonthly: 15000,
      roles: [r6('Entrance', 'entrance', 2, 2, 6, 12, { recordingBitrate: 4 }), r6('Counter', 'counter', 2, 4, 6, 12, { recordingBitrate: 4 }), r6('Aisle', 'aisle', 4, 6, 4, 8, { recordingBitrate: 4 })],
    },
    {
      name: 'High street', stores: 20, openingHours: 12, daysOpen: 26, peakHours: 3, recordedHours: 24, uploadMbps: 20,
      internetPrices: { 20: 3549 }, growth: [{ month: 13, stores: 10 }],
      roles: [r6('Entrance', 'entrance', 1, 2, 6, 12), r6('Counter', 'counter', 1, 4, 6, 12), r6('Aisle', 'aisle', 1, 6, 4, 8), r6('Outdoor', 'outdoor', 1, 6, 4, 8)],
    },
    {
      name: 'Kiosks', stores: 8, openingHours: 10, daysOpen: 30, recordedHours: 10, uploadMbps: 20,
      internetPrices: { 10: 3549, 20: 3549 },
      roles: [r6('Entrance', 'entrance', 1, 2, 6, 6), r6('Counter', 'counter', 1, 4, 6, 6)],
    },
  ],
});
