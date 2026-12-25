// Optional assistant (spec 16). The engine is the only source of numbers.
import { calculate, savingsFor, sensitivity } from '../../engine/src/index.js';
import { fail } from './util.js';

const RULES = `You explain the results of a CCTV AI cost calculator in plain, short words.
Use only the numbers in DATA. Copy them exactly as written there, never round, convert or calculate, and never write lakh, crore, million or thousand.
If DATA cannot answer, say so. Say when a value is an assumption or when a pilot is needed.
Never judge legal or privacy questions and never say a warning can be ignored. You cannot change the inputs; you may suggest a change.
For a "what if" question answer with only this JSON: {"whatif":{...}} using any of the keys
storesAdd (number, per store group), fps, retentionDays, sampling, videoKept ("full","events","none"), resolution ("720p","1080p","4MP","4K"), codec ("H.264","H.265").`;

export function applyWhatIf(inputs, w) {
  const p = structuredClone(inputs);
  if (Number.isFinite(w.storesAdd)) p.groups.forEach((g) => { g.stores = Math.max(1, g.stores + Math.round(w.storesAdd)); });
  for (const k of ['fps', 'retentionDays', 'sampling']) if (Number.isFinite(w[k]) && w[k] > 0) p[k] = w[k];
  if (['full', 'events', 'none'].includes(w.videoKept)) p.videoKept = w.videoKept;
  for (const g of p.groups) for (const r of g.roles) {
    if (['720p', '1080p', '4MP', '4K'].includes(w.resolution)) { r.resolution = w.resolution; r.bitrate = null; r.recordingBitrate = null; }
    if (['H.264', 'H.265'].includes(w.codec)) { r.codec = w.codec; r.bitrate = null; r.recordingBitrate = null; }
  }
  return p;
}

/** The engine output the assistant may quote. Only this project's inputs and results. */
export function context(inputs, catalog) {
  const r = calculate(inputs, catalog);
  if (!r.ran) return { inputs, errors: r.errors };
  const option = (o) => ({
    option: o.name, status: o.status, rank: o.rank, years: o.years, confidence: o.confidence,
    missing: o.missing, reasons: o.reasons?.map((x) => x.text),
    lines: o.lines?.map((l) => ({ line: l.label, amounts: l.amounts, shareOfThreeYearsPercent: Math.round((l.amounts['3'] / o.years['3'].expected) * 100) })),
    instances: o.sizing?.instances, devices: o.sizing?.devices,
    warnings: o.warnings.map((w) => ({ code: w.code, title: w.title, text: w.text, details: w.details })),
  });
  const top = r.ranked[0];
  return {
    inputs, currency: 'PKR', exchangeRate: r.fx.value,
    options: [...r.ranked, ...r.needsInput, ...r.notPossible].map(option),
    quality: r.quality,
    cheapestOptionSensitivity: top ? sensitivity(inputs, catalog, top.option).slice(0, 6) : [],
    cheapestOptionSavings: top ? savingsFor(inputs, catalog, top).cheapest : null,
  };
}

/** Every number in the answer must be a number of the engine output of this turn. */
export function unknownNumbers(answer, data, question = '') {
  const known = new Set();
  const add = (n) => { if (Number.isFinite(n)) { known.add(Math.abs(n)); for (const d of [0, 1, 2]) known.add(Number(Math.abs(n).toFixed(d))); } };
  const collect = (v, key = '') => {
    if (typeof v === 'number') add(v);
    else if (typeof v === 'string') for (const m of v.match(/\d[\d,]*(\.\d+)?/g) || []) add(Number(m.replaceAll(',', '')));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { for (const m of k.match(/\d+/g) || []) add(Number(m)); collect(x, k); }
  };
  collect(data);
  collect(question);
  const bad = [];
  for (const m of answer.matchAll(/(\d[\d,]*(?:\.\d+)?)(\s*(?:lakh|lac|crore|million|billion|thousand|[kKmM]\b))?/g)) {
    const n = Number(m[1].replace(/,+$/, '').replaceAll(',', ''));
    if (m[2] || !known.has(n)) bad.push(m[0].trim());
  }
  return bad;
}

/** HTTP providers. The key never leaves the server. */
export function httpProvider({ kind, model, baseUrl, apiKey, fetchImpl = fetch }) {
  return async (system, user) => {
    const anthropic = kind === 'anthropic';
    const url = `${(baseUrl || (anthropic ? 'https://api.anthropic.com' : 'https://api.openai.com')).replace(/\/$/, '')}${anthropic ? '/v1/messages' : '/v1/chat/completions'}`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(anthropic ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' } : { authorization: `Bearer ${apiKey}` }) },
      body: JSON.stringify(anthropic ? { model, max_tokens: 1000, system, messages: [{ role: 'user', content: user }] }
        : { model, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) fail(502, `The assistant provider answered with an error (${res.status}).`);
    const body = await res.json();
    return anthropic ? body.content.map((c) => c.text || '').join('') : body.choices[0].message.content;
  };
}

export async function ask({ provider, question, inputs, catalog }) {
  let data = context(inputs, catalog);
  const prompt = () => `DATA:\n${JSON.stringify(data)}\n\nQUESTION: ${question}`;
  let answer = await provider(RULES, prompt());
  let whatIf = null;
  const json = /\{\s*"whatif"[\s\S]*\}/.exec(answer);
  if (json) {
    try { whatIf = JSON.parse(json[0]).whatif; } catch { fail(502, 'The assistant sent a what-if request that could not be read.'); }
    data = { before: data.options?.map((o) => ({ option: o.option, years: o.years })), change: whatIf, after: context(applyWhatIf(inputs, whatIf), catalog) };
    answer = await provider(`${RULES}\nDATA now holds the what-if result. Answer in words. Do not send JSON.`, prompt());
  }
  let bad = unknownNumbers(answer, data, question);
  if (bad.length) {
    answer = await provider(RULES, `${prompt()}\n\nYour last answer used numbers that are not in DATA (${bad.join(', ')}). Answer again using only numbers copied from DATA.`);
    bad = unknownNumbers(answer, data, question);
  }
  if (bad.length || /"whatif"/.test(answer)) return { answer: 'I could not give an answer whose numbers all match the calculator. Please check the result tables, or ask in a simpler way.', blocked: true, whatIf };
  return { answer, blocked: false, whatIf };
}
