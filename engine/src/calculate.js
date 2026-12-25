// The whole project: inputs + catalog -> ranking, needs-input list, not-possible list, warnings.
import { indexCatalog, priceOf } from './catalog.js';
import { normalise, validate, confirmations, OPTION_IDS } from './validate.js';
import { basePlan } from './plan.js';
import { evaluate } from './evaluate.js';
import { quality } from './quality.js';
import { optionWarnings, warning, sortWarnings } from './warnings.js';
import { roleSteps } from './sizing.js';

export function prepare(rawInput, catalog) {
  let cat = catalog.priceMap ? catalog : indexCatalog(catalog);
  const input = normalise(rawInput);
  // spec 3.10: any assumption can be changed for this project only
  const own = Object.entries(input.overrides?.assumptions || {}).filter(([k, v]) => typeof cat.a[k] === 'number' && Number.isFinite(v));
  if (own.length) cat = { ...cat, a: { ...cat.a, ...Object.fromEntries(own) } };
  return { cat, input };
}

export function rankBy(ranked, view) {
  return [...ranked].sort((a, b) => a.years[view].expected - b.years[view].expected || OPTION_IDS.indexOf(a.option) - OPTION_IDS.indexOf(b.option));
}

export function overlap(cat, ranked, view) {
  if (ranked.length < 2) return null;
  const [a, b] = ranked;
  if (a.years[view].worst > b.years[view].best) {
    return warning(cat, 'WN-19', [`${cat.options[a.option].name} and ${cat.options[b.option].name}`]);
  }
  return null;
}

function finish(cat, input, r, qualityRows) {
  r.name = cat.options[r.option].name;
  if (r.status === 'ranked') {
    r.warnings = optionWarnings(cat, r.input, r, qualityRows);
    const s = r.sizing;
    r.perStorePerMonth = r.years.total.expected / s.stores / input.months;
    r.perCameraPerMonth = r.years.total.expected / s.cameras / input.months;
    delete r.notes;
    delete r.matrixNotes;
  } else {
    r.warnings = r.status === 'needs_input'
      ? [warning(cat, 'WN-01', r.missing)]
      : sortWarnings(r.reasons.map((x) => warning(cat, x.code, x.fix ? [x.text, x.fix] : [x.text])));
  }
  return r;
}

/** Project made of one option per store group (spec 3.7). Pooled options pool only their own groups. */
function mixedPlan(cat, input, view) {
  const chosen = input.groups.filter((g) => g.mixedOption);
  if (!chosen.length) return null;
  if (chosen.length !== input.groups.length) return { status: 'needs_input', missing: ['an option for every store group'] };
  const parts = [...new Set(chosen.map((g) => g.mixedOption))].map((option) => {
    const groups = input.groups.filter((g) => g.mixedOption === option);
    const r = evaluate(cat, { ...input, groups }, option, basePlan(), { view });
    return { option, name: cat.options[option].name, groups: groups.map((g) => g.name), status: r.status, years: r.years, missing: r.missing, reasons: r.reasons };
  });
  if (parts.some((p) => p.status !== 'ranked')) return { status: 'needs_input', parts, missing: parts.flatMap((p) => p.missing || []) };
  const years = {};
  for (const k of Object.keys(parts[0].years)) {
    years[k] = {};
    for (const s of ['best', 'expected', 'worst']) years[k][s] = parts.reduce((t, p) => t + p.years[k][s], 0);
  }
  return { status: 'ranked', parts, years };
}

export function calculate(rawInput, catalog, { view = '3' } = {}) {
  const { cat, input } = prepare(rawInput, catalog);
  const errors = validate(input);
  if (errors.length) return { ran: false, errors, input };

  const qualityRows = quality(cat, input);
  const all = input.options.map((o) => finish(cat, input, evaluate(cat, input, o, basePlan(), { view }), qualityRows));
  const ranked = rankBy(all.filter((r) => r.status === 'ranked'), view);
  ranked.forEach((r, i) => { r.rank = i + 1; });

  const projectWarnings = [];
  const wn19 = overlap(cat, ranked, view);
  if (wn19) {
    projectWarnings.push(wn19);
    for (const r of ranked.slice(0, 2)) r.warnings = sortWarnings([...r.warnings, wn19]);
  }
  const notices = [];
  if (input.faceListSize > 100000) notices.push('Caution: face lists above 100,000 are not costed.');
  if (input.faceListSize > 0) notices.push('The face list size is recorded. It does not change the cost.');
  if (input.camerasReusable === false) notices.push('Existing cameras cannot be reused. The cost of new cameras is not included.');
  const anyHeavy = input.groups.some((g) => g.roles.some((r) => roleSteps(cat, r).some((s) => cat.steps[s].heavy)));
  if (!anyHeavy && ranked.some((r) => r.option === 'hybrid')) notices.push('Hybrid is the same as on-premises here, because no chosen use case has a heavy step to send away.');
  const paced = input.groups.some((g) => g.roles.some((r) => roleSteps(cat, r).some((s) => cat.steps[s].kind !== 'frame')));
  const peakEqualsNormal = !paced || input.groups.every((g) => !g.peakHours);

  return {
    ran: true,
    errors: [],
    input,
    view,
    fx: priceOf(cat, input, 'fx'),
    dataAsOf: cat.dataAsOf,
    ranked,
    needsInput: all.filter((r) => r.status === 'needs_input'),
    notPossible: all.filter((r) => r.status === 'not_possible'),
    mixed: mixedPlan(cat, input, view),
    quality: qualityRows,
    projectWarnings,
    notices,
    confirmations: confirmations(input),
    peakEqualsNormal,
  };
}
