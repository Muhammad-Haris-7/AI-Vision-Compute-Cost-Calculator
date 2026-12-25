// Build plan: the six parts of spec 14.2, made from one ranked option. It is frozen by the server.
const roleRows = (input, cat) => input.groups.flatMap((g) => g.roles.map((r) => ({
  group: g.name, role: r.name, cameras: r.count, resolution: r.resolution, codec: r.codec,
  bitrate: r.bitrate ?? cat.a.bitrateDefault[r.resolution][r.codec], detector: r.detector,
  useCases: r.useCases.map((u) => cat.useCaseMap.get(u)?.name || u),
})));

export function buildPlan(cat, result, optionId) {
  const o = result.ranked.find((x) => x.option === optionId);
  if (!o) throw new Error('A build plan needs a ranked option.');
  const input = o.input;
  const s = o.sizing;
  const line = (key) => o.lines.find((l) => l.key === key)?.amounts['3'];

  const bom = o.bom.map((b) => ({
    ...b, total: b.unitPrice === null ? line('compute') ?? null : b.unitPrice * b.qty, flags: [],
  }));
  for (const row of bom) {
    const price = row.priceId && cat.priceMap.get(row.priceId);
    if (price?.date && (Date.parse(input.date) - Date.parse(price.date)) / 86400000 > price.staleDays && row.tag !== 'user') row.flags.push('stale price');
  }
  const service = (item, qty, unitPrice, total, derivation, tag = 'user') => bom.push({ item, qty, unitPrice, total, tag, date: input.date, derivation, flags: [] });
  if (line('installation')) service('Installation', s.stores, input.installationPerStore, input.installationPerStore * s.stores, 'one per store at the start');
  for (const n of s.network || []) if (n.price !== null) {
    const stores = input.groups.find((g) => g.name === n.name).stores;
    service(`Internet ${n.step} Mbps, ${n.name} (monthly)`, stores, n.price, n.price * stores, 'one link per store, price per month');
  }
  for (const g of input.groups) if (g.backupMonthly > 0) service(`Backup internet link, ${g.name} (monthly)`, g.stores, g.backupMonthly, g.backupMonthly * g.stores, 'one per store, price per month');
  bom.forEach((row, i) => { row.line = i + 1; });

  const others = result.ranked.filter((x) => x.option !== optionId).slice(0, 2);
  const risk = (x) => `${x.confidence} confidence, ${x.warnings.filter((w) => w.severity === 'Caution').length} cautions`;
  const why = {
    chosen: o.rank === 1
      ? `${o.name} has the lowest expected 3-year cost of the options that can be ranked.`
      : `${o.name} was chosen by the user. It ranks ${o.rank} on expected 3-year cost.`,
    device: s.device ? `${s.device} has a price, a power figure and a benchmark time for every step, and has the lowest purchase cost among such devices.`
      : s.instances !== undefined ? 'The T4 cloud instance is the cloud device in the catalog with benchmark times and a price.' : '',
    alternatives: others.map((x) => ({
      name: x.name, difference: x.years['3'].expected - o.years['3'].expected,
      speed: x.sizing.busy !== undefined ? `${Math.round(x.sizing.busy * 100)}% busy at peak` : 'see its sizing table',
      risk: risk(x),
    })),
  };

  const network = s.network || [];
  const busy = s.busy ?? s.groups?.[0]?.busy;
  const config = [
    ['Option', o.name], ['Detector model', 'Ultralytics YOLO11 (size per camera role below)'], ['Analysis FPS', String(input.fps)], ['Sampling interval', `${input.sampling} s`],
    ['Retention', input.videoKept === 'none' ? 'No video kept' : `${input.retentionDays} days (${input.videoKept})`],
    ['Storage place', o.storageWhere || 'none'],
    ...(network.length ? network.map((n) => [`Upload per store, ${n.name}`, `${n.needed.toFixed(1)} Mbps needed, ${n.step} Mbps link`]) : [['Upload', 'No video leaves the store']]),
  ];
  const pilot = [
    'Install one store with the items below for one store, using the configuration sheet.',
    'Run it for at least two weeks, covering the busiest days.',
    ...(s.groups ? s.groups.map((g) => `${g.name}: expected load on one device about ${Math.round(g.busy * 100)}% with ${g.perStorePeak} device(s) per store.`)
      : busy !== undefined ? [`Expected load on one instance about ${Math.round(busy * 100)}% at peak.`] : []),
    `Expected frames analysed per second per camera: ${input.fps}.`,
    ...network.map((n) => `${n.name}: expected upload about ${n.needed.toFixed(1)} Mbps per store.`),
    'Check detection quality on real footage for every camera role before buying the rest.',
  ];
  const checklist = [
    'Get written quotes for every line of the bill of materials.',
    'Confirm the cameras can send RTSP or ONVIF streams.',
    'Confirm the software licences (YOLO, and InsightFace if faces are used).',
    'Confirm the internet speed and price at each store.',
    'Confirm power, mounting space and cooling for on-site devices.',
    'Decide on a UPS and a backup internet link.',
    'Check legal and privacy rules for the chosen use cases.',
  ];

  return {
    option: optionId, optionName: o.name, date: input.date, currency: 'PKR', fx: result.fx.value,
    summary: { years: o.years, confidence: o.confidence, warnings: o.warnings.filter((w) => w.severity !== 'Note').map((w) => `${w.title}: ${w.text}`) },
    bom, why, configuration: { settings: config, roles: roleRows(input, cat) }, pilot, checklist,
    note: `Estimate, not a quote. Verify with a one-store pilot.${input.groups.some((g) => g.growth.length) ? ' The bill of materials covers the start only. Stores and cameras added later are not in it.' : ''}`,
  };
}
