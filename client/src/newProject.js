import { ROLE_DEFAULTS } from '../../engine/src/index.js';

export const newRole = (name = 'Entrance', kind = 'entrance', sceneWidth = 2) => ({ ...ROLE_DEFAULTS, name, kind, count: 1, useCases: ['2', '5'], sceneWidth });
export const newGroup = (name) => ({ name, stores: 1, openingHours: 12, daysOpen: 30, peakHours: 0, uploadMbps: null, internetPrices: {}, growth: [], roles: [newRole()] });
export const newProject = (projectName) => ({
  projectName, client: 'Client A', date: new Date().toLocaleDateString('en-CA'), months: 36, fps: 5, videoKept: 'full', retentionDays: 30,
  storageLocation: 'automatic', options: ['instore', 'central', 'cloud', 'hybrid', 'aicamera', 'airecorder', 'open'], streamsSupport: 'unknown',
  staff: {}, priceChange: {}, limits: {}, software: {}, support: {}, products: {}, overrides: {}, vendorSpec: {}, quotes: [],
  groups: [newGroup('Stores')],
});
