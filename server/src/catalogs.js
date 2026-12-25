// Catalog rows, versions, change log and CSV import (spec 15).
import { readFileSync } from 'node:fs';
import { fail, newId, text } from './util.js';

export const SECTIONS = ['benchmarks', 'hardware', 'prices', 'assumptions', 'useCases', 'warnings', 'insights'];
const STATUSES = ['Draft', 'Active', 'Retired'];
const TAGS = { benchmarks: ['P', 'V', 'U', 'D', 'A'], prices: ['Q', 'R', 'L', 'A', 'O'] };
const EDITABLE = {
  benchmarks: ['step', 'model', 'device', 'ms', 'tag', 'source', 'date', 'status'],
  hardware: ['name', 'type', 'powerW', 'memoryGB', 'maxStreams', 'channels', 'priceId', 'source', 'date', 'tag', 'status'],
  prices: ['item', 'currency', 'value', 'low', 'high', 'unit', 'tag', 'source', 'date', 'taxIncluded', 'staleDays', 'status'],
  assumptions: ['label', 'value', 'unit', 'source', 'date', 'status'],
  useCases: ['minPx', 'minFps', 'minDetector', 'maxInterval', 'source', 'date', 'tag', 'status'],
  warnings: ['title', 'text'],
  insights: ['text'],
};
const NUMERIC = ['ms', 'powerW', 'memoryGB', 'maxStreams', 'channels', 'value', 'low', 'high', 'staleDays', 'minPx', 'minFps', 'maxInterval'];

export const shippedCatalog = () => JSON.parse(readFileSync(new URL('../../engine/data/catalog.json', import.meta.url), 'utf8'));
const rowKey = (section, row) => `${section}:${row.id ?? row.code}`;

export function createCatalogs({ store, now }) {
  const stamp = () => new Date(now()).toISOString();

  async function seed() {
    const shipped = shippedCatalog();
    for (const section of SECTIONS) {
      for (const [order, row] of shipped[section].entries()) {
        const id = rowKey(section, row);
        if (!(await store.get('catalog', id))) await store.put('catalog', { id, section, order, row: { status: 'Active', version: 1, ...row } });
      }
    }
    if (!(await store.get('settings', 'catalog'))) await store.put('settings', { id: 'catalog', dataAsOf: shipped.dataAsOf, fx: null });
  }

  /** The catalog the engine uses now. `all` also returns Draft and Retired rows. */
  async function current({ all = false } = {}) {
    const shipped = shippedCatalog();
    const meta = await store.get('settings', 'catalog');
    const rows = (await store.list('catalog')).sort((a, b) => a.order - b.order);
    const out = { steps: shipped.steps, matrix: shipped.matrix, options: shipped.options, levers: shipped.levers, dataAsOf: meta.dataAsOf, fxRefreshFailed: !!meta.fx?.failed };
    for (const section of SECTIONS) {
      out[section] = rows.filter((r) => r.section === section && (all || (r.row.status || 'Active') === 'Active')).map((r) => r.row);
    }
    return out;
  }

  function check(section, row) {
    const errors = [];
    const bad = (m) => errors.push(m);
    for (const f of NUMERIC) {
      if (row[f] !== undefined && row[f] !== null && section !== 'assumptions' && !(typeof row[f] === 'number' && Number.isFinite(row[f]) && row[f] >= 0)) bad(`${f} must be a number of 0 or more`);
    }
    if (row.status && !STATUSES.includes(row.status)) bad('unknown status');
    if (TAGS[section] && !TAGS[section].includes(row.tag)) bad(`unknown tag (use ${TAGS[section].join(', ')})`);
    if (section === 'benchmarks') {
      for (const f of ['step', 'model', 'device']) if (!row[f]) bad(`missing ${f}`);
      if (!(row.ms > 0)) bad('time must be above 0');
      if (!row.source || !row.date) bad('a benchmark needs a source and a date');
    }
    if (section === 'prices') {
      if (!row.item) bad('missing item');
      if (row.value !== null && row.value !== undefined) {
        if (!row.source || !row.date) bad('a price needs a source and a date');
        if (row.low != null && row.low > row.value) bad('low is above the value');
        if (row.high != null && row.high < row.value) bad('high is below the value');
      }
    }
    if (section === 'assumptions' && typeof row.value === 'number' && !(row.value >= 0)) bad('value must be 0 or more');
    if (row.date && !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) bad('date must be YYYY-MM-DD');
    return errors;
  }

  function merge(section, old, changes) {
    const allowed = EDITABLE[section];
    const out = { ...old };
    for (const [k, v] of Object.entries(changes || {})) {
      if (!allowed.includes(k)) fail(400, `"${k}" cannot be changed. It is fixed in the software.`);
      out[k] = v === '' ? null : v;
    }
    if (section === 'assumptions' && typeof old.value !== typeof out.value) fail(400, 'The value must keep the same kind (number, list or table).');
    return out;
  }

  async function log(user, section, rowId, before, after, reason) {
    await store.put('changelog', { id: newId(), at: stamp(), user: user.username, section, rowId, before, after, reason });
  }

  async function edit(user, section, rowId, changes, reason) {
    if (!SECTIONS.includes(section)) fail(404, 'No such catalog.');
    const why = text(reason, 'A reason', { max: 300, min: 3 });
    const entry = await store.get('catalog', `${section}:${rowId}`);
    if (!entry) fail(404, 'No such row.');
    const next = merge(section, entry.row, changes);
    const errors = check(section, next);
    if (errors.length) fail(400, errors.join('; '));
    next.version = (entry.row.version || 1) + 1;
    await store.put('catalogVersions', { id: `${entry.id}@${entry.row.version || 1}`, rowId: entry.id, row: entry.row });
    await store.put('catalog', { ...entry, row: next });
    await log(user, section, rowId, entry.row, next, why);
    await touch();
    return next;
  }

  async function create(user, section, row, reason) {
    if (!['benchmarks', 'hardware', 'prices'].includes(section)) fail(400, 'Rows cannot be added to this catalog.');
    const why = text(reason, 'A reason', { max: 300, min: 3 });
    const rowId = text(row.id, 'Row id', { max: 80 });
    const id = `${section}:${rowId}`;
    if (await store.get('catalog', id)) fail(400, 'A row with that id already exists.');
    const clean = { id: rowId, version: 1, status: row.status || 'Draft' };
    for (const k of EDITABLE[section]) if (row[k] !== undefined) clean[k] = row[k] === '' ? null : row[k];
    const errors = check(section, clean);
    if (errors.length) fail(400, errors.join('; '));
    await store.put('catalog', { id, section, order: now(), row: clean });
    await log(user, section, rowId, null, clean, why);
    await touch();
    return clean;
  }

  async function touch() {
    const meta = await store.get('settings', 'catalog');
    await store.put('settings', { ...meta, dataAsOf: stamp().slice(0, 10) });
  }

  // ---- CSV import ----
  function parseCsv(source) {
    const rows = [];
    let row = [''];
    let quoted = false;
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (quoted) {
        if (c === '"' && source[i + 1] === '"') { row[row.length - 1] += '"'; i++; }
        else if (c === '"') quoted = false;
        else row[row.length - 1] += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') row.push('');
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && source[i + 1] === '\n') i++;
        rows.push(row);
        row = [''];
      } else row[row.length - 1] += c;
    }
    rows.push(row);
    return rows.filter((r) => r.some((x) => x.trim() !== ''));
  }

  /** Check every row of a CSV without changing anything. */
  async function preview(section, csv) {
    if (!['benchmarks', 'hardware', 'prices'].includes(section)) fail(400, 'CSV import works for benchmarks, hardware and prices.');
    const [header, ...body] = parseCsv(String(csv || '').replace(/^\uFEFF/, ''));
    if (!header || !header.includes('id')) fail(400, 'The first line must name the columns, including "id".');
    if (body.length > 2000) fail(400, 'At most 2,000 rows per file.');
    const rows = [];
    const seen = new Set();
    for (const [n, cells] of body.entries()) {
      const given = Object.fromEntries(header.map((h, i) => [h.trim(), (cells[i] ?? '').trim()]));
      const errors = [];
      const unknown = Object.keys(given).filter((k) => k !== 'id' && !EDITABLE[section].includes(k));
      if (unknown.length) errors.push(`unknown column ${unknown.join(', ')}`);
      if (!given.id) errors.push('missing id');
      if (seen.has(given.id)) errors.push('this id appears twice in the file');
      seen.add(given.id);
      const changes = {};
      for (const [k, v] of Object.entries(given)) {
        if (k === 'id' || v === '' || !EDITABLE[section].includes(k)) continue;
        changes[k] = NUMERIC.includes(k) ? Number(v) : v;
        if (NUMERIC.includes(k) && !Number.isFinite(changes[k])) errors.push(`${k} is not a number`);
      }
      const entry = given.id ? await store.get('catalog', `${section}:${given.id}`) : null;
      const next = { ...(entry?.row || { id: given.id, status: 'Active' }), ...changes };
      errors.push(...check(section, next));
      for (const k of ['value', 'ms']) {
        const old = entry?.row[k];
        if (old > 0 && typeof next[k] === 'number' && (next[k] > old * 10 || next[k] < old / 10)) errors.push(`${k} is out of range (more than 10 times different from ${old})`);
      }
      rows.push({ line: n + 2, id: given.id, isNew: !entry, changes, ready: !errors.length, errors });
    }
    return rows;
  }

  async function importCsv(user, section, csv, reason) {
    const why = text(reason, 'A reason', { max: 300, min: 3 });
    const rows = await preview(section, csv);
    const done = [];
    for (const r of rows.filter((x) => x.ready)) {
      const id = `${section}:${r.id}`;
      const entry = await store.get('catalog', id);
      if (entry) {
        await store.put('catalogVersions', { id: `${id}@${entry.row.version || 1}`, rowId: id, row: entry.row });
        await store.put('catalog', { ...entry, row: { ...entry.row, ...r.changes, version: (entry.row.version || 1) + 1 } });
      } else await store.put('catalog', { id, section, order: now(), row: { id: r.id, version: 1, status: 'Active', ...r.changes } });
      done.push(r.id);
    }
    if (done.length) { await log(user, section, `${done.length} rows`, null, done, why); await touch(); }
    return { imported: done.length, rejected: rows.length - done.length };
  }

  return { seed, current, edit, create, preview, importCsv, merge, check, log, touch };
}
