// Runs one option for one plan: chooses storage place (and hybrid location), then three scenarios.
import { simulate, rollUp, checkMatrix, ASSUMED_TAGS } from './option.js';
import { applyPlan } from './plan.js';

export const VIEW_MONTHS = (months) => [['1', 12], ['2', 24], ['3', 36], ['total', months]];
const sum = (lines, view) => lines.reduce((s, l) => s + l.amounts[view], 0);

function candidates(input, optionId) {
  const central = optionId === 'central' || optionId === 'hybrid';
  const all = optionId === 'cloud' ? ['local', 'cloud'] : central ? ['local', 'central', 'cloud'] : ['local', 'cloud'];
  let where = input.videoKept === 'none' ? [null] : input.storageLocation === 'automatic' ? all : [input.storageLocation];
  if (input.videoKept !== 'none' && input.limits.storageAllowed?.length) where = where.filter((w) => input.limits.storageAllowed.includes(w));
  const heavy = optionId === 'hybrid' ? ['cloud', 'central'] : [null];
  const list = [];
  for (const w of where) for (const h of heavy) {
    if (optionId === 'hybrid' && w === 'central' && h !== 'central') continue; // no central site without one
    list.push({ where: w, heavyAt: h });
  }
  return list;
}

/**
 * Evaluate an option. `full` = false skips the best and worst scenarios (used by the savings search).
 * Result status: ranked, needs_input or not_possible.
 */
export function evaluate(cat, rawInput, optionId, plan, { full = true, view = '3', fixed = null } = {}) {
  const input = applyPlan(cat, rawInput, plan);
  const matrixCtx = { missing: [], blockers: [], notes: new Map() };
  checkMatrix(cat, input, optionId, matrixCtx);
  const horizon = Math.max(36, input.months);
  const views = VIEW_MONTHS(input.months);
  const list = fixed ? [fixed] : candidates(input, optionId);

  const runs = list.map((c) => {
    const run = simulate(cat, input, optionId, plan, { scenario: 'expected', horizon, ...c });
    if (input.faceListSize === null && input.groups.some((g) => g.roles.some((r) => r.useCases.includes('6')))) run.ctx.missing.push('face list size');
    const lines = rollUp(run, 'expected', views);
    const complete = !run.ctx.missing.length && !run.ctx.blockers.length && !matrixCtx.blockers.length;
    return { c, run, lines, complete, total: sum(lines, view) };
  });
  const complete = runs.filter((r) => r.complete).sort((p, q) => p.total - q.total);
  const table = runs.map((r) => ({
    where: r.c.where, heavyAt: r.c.heavyAt, total: r.complete ? r.total : null,
    status: r.complete ? 'ok' : r.run.ctx.blockers.length ? 'not possible' : 'needs input',
    why: [...r.run.ctx.blockers.map((b) => b.text), ...r.run.ctx.missing],
  }));

  if (!complete.length) {
    // report the simplest candidate that only lacks inputs, else the first one
    const pick = runs.find((r) => !r.run.ctx.blockers.length) || runs[0];
    const blockers = [...matrixCtx.blockers, ...(pick ? pick.run.ctx.blockers : [])];
    if (!pick) blockers.push({ code: 'WN-02', text: 'No allowed storage place works for this option.', fix: 'Allow another storage location.' });
    return {
      option: optionId,
      status: blockers.length ? 'not_possible' : 'needs_input',
      missing: blockers.length ? [] : pick.run.ctx.missing,
      reasons: blockers,
      storageTable: table,
      input,
    };
  }

  const chosen = complete[0];
  const scen = { expected: chosen };
  for (const s of full ? ['best', 'worst'] : []) {
    const run = simulate(cat, input, optionId, plan, { scenario: s, horizon, ...chosen.c });
    scen[s] = { run, lines: rollUp(run, s, views) };
  }

  const years = {};
  for (const [name] of views) {
    years[name] = { expected: sum(chosen.lines, name) };
    if (full) { years[name].best = sum(scen.best.lines, name); years[name].worst = sum(scen.worst.lines, name); }
  }
  const lines = chosen.lines.map((l) => ({
    key: l.key, label: l.label, category: l.category, tag: l.tag, amounts: l.amounts,
    best: full ? scen.best.lines.find((x) => x.key === l.key)?.amounts : undefined,
    worst: full ? scen.worst.lines.find((x) => x.key === l.key)?.amounts : undefined,
    months: l.months,
  }));
  const assumed = chosen.lines.filter((l) => ASSUMED_TAGS.has(l.tag)).reduce((s, l) => s + l.amounts[view], 0);
  const share = years[view].expected ? assumed / years[view].expected : 0;
  const cumulative = [];
  let acc = 0;
  for (let m = 0; m < horizon; m++) { acc += chosen.lines.reduce((s, l) => s + l.months[m], 0); cumulative.push(Math.round(acc)); }

  return {
    option: optionId,
    status: 'ranked',
    years,
    lines,
    cumulative,
    oneTime: Math.round(chosen.lines.reduce((s, l) => s + (['hardware', 'installation'].includes(l.category) || l.key === 'disks' || l.key === 'software' ? l.months[0] : 0), 0)),
    assumedShare: share,
    confidence: share < cat.a.confidenceHigh ? 'High' : share <= cat.a.confidenceLow ? 'Medium' : 'Low',
    storageWhere: chosen.c.where,
    heavyAt: chosen.c.heavyAt,
    choice: chosen.c,
    storageTable: table,
    sizing: chosen.run.months[0],
    sizingLast: chosen.run.months[chosen.run.months.length - 1],
    sizingBest: full ? scen.best.run.months[0] : undefined,
    sizingWorst: full ? scen.worst.run.months[0] : undefined,
    bom: chosen.run.bom,
    notes: chosen.run.ctx.notes,
    matrixNotes: matrixCtx.notes,
    input,
  };
}
