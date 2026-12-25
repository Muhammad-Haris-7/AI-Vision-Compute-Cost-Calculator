import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { fileStore } from '../src/store.js';
import { refreshFx } from '../src/jobs.js';
import { unknownNumbers } from '../src/assistant.js';
import { s1, s6 } from '../../engine/test/projects.js';

// test-only values; no real account uses them
const PASSWORD = 'test-password-123';

async function start(extra = {}) {
  const store = fileStore(null);
  let clock = Date.parse('2026-12-14T09:00:00Z');
  const { app, catalogs } = createApp({ store, now: () => clock, ...extra });
  await catalogs.seed();
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const client = () => {
    let cookie = '';
    return async (method, url, body, headers = { 'x-app': 'calc' }) => {
      const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', cookie, ...headers }, body: body && JSON.stringify(body) });
      cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie;
      const type = res.headers.get('content-type') || '';
      return { status: res.status, body: type.includes('json') ? await res.json() : await res.arrayBuffer() };
    };
  };
  return { store, catalogs, client, server, tick: (ms) => { clock += ms; }, now: () => clock };
}

const signIn = async (t, name = 'admin') => {
  const call = t.client();
  await call('POST', '/setup', { username: name, password: PASSWORD });
  assert.equal((await call('POST', '/login', { username: name, password: PASSWORD })).status, 200);
  return call;
};

test('setup, login, lockout, idle timeout and roles', async (context) => {
  const t = await start();
  context.after(() => t.server.close());
  const admin = await signIn(t);
  assert.equal((await t.client()('POST', '/setup', { username: 'x', password: PASSWORD })).status, 403);
  assert.equal((await t.client()('GET', '/projects')).status, 401);
  assert.equal((await admin('POST', '/projects', { name: 'x' }, {})).status, 403, 'a request without the app header is refused');
  assert.equal((await admin('POST', '/users', { username: 'eng', password: 'short', roles: ['engineer'] })).status, 400);
  await admin('POST', '/users', { username: 'eng', password: PASSWORD, roles: ['engineer'] });
  const eng = t.client();
  for (let i = 0; i < 5; i++) assert.equal((await eng('POST', '/login', { username: 'eng', password: 'wrong-password-1' })).status, 401);
  assert.equal((await eng('POST', '/login', { username: 'eng', password: PASSWORD })).status, 423);
  t.tick(16 * 60000);
  assert.equal((await eng('POST', '/login', { username: 'eng', password: PASSWORD })).status, 200);
  assert.equal((await eng('GET', '/users')).status, 403);
  t.tick(31 * 60000);
  assert.equal((await eng('GET', '/projects')).status, 401, 'session ends after 30 idle minutes');
  const stored = await t.store.list('users');
  assert.ok(!JSON.stringify(stored).includes(PASSWORD));
});

test('projects, versions, sharing, build plan, tracker and exports', async (context) => {
  const t = await start();
  context.after(() => t.server.close());
  const admin = await signIn(t);
  await admin('POST', '/users', { username: 'eng', password: PASSWORD, roles: ['engineer'] });
  const eng = t.client();
  await eng('POST', '/login', { username: 'eng', password: PASSWORD });
  const { body: p } = await eng('POST', '/projects', { name: 'Client A', draft: s1() });
  assert.equal((await admin('GET', `/projects/${p.id}`)).status, 404, 'not shared yet');
  await eng('PUT', `/projects/${p.id}`, { shared: true });
  assert.equal((await admin('GET', `/projects/${p.id}`)).status, 200);
  assert.equal((await admin('PUT', `/projects/${p.id}`, { name: 'x' })).status, 404, 'shared access is read only');
  const v = await eng('POST', `/projects/${p.id}/versions`, { inputs: s1() });
  assert.equal(v.body.n, 1);
  const version = (await eng('GET', `/projects/${p.id}/versions/${v.body.id}`)).body;
  assert.equal(version.totals[0].years['3'].expected, 14945500);
  assert.ok(version.catalog.prices.length, 'the price snapshot is saved');
  const plan = (await eng('POST', `/projects/${p.id}/plans`, { inputs: s1(), option: 'instore', name: 'Pilot' })).body;
  assert.equal(plan.content.bom[0].qty, 42);
  const tracked = (await eng('PUT', `/plans/${plan.id}/tracker`, { rows: [{ line: 1, actualPrice: 150000, actualQty: 42, date: '2026-12-20' }] })).body;
  assert.equal(tracked.tracker.length, 1);
  assert.equal((await eng('GET', `/plans/${plan.id}/bom.csv`)).status, 200);
  assert.ok((await eng('GET', `/plans/${plan.id}/bom.xlsx`)).body.byteLength > 1000);
});

test('catalog edits are versioned, logged and validated; CSV preview; impact; exchange rate', async (context) => {
  const t = await start();
  context.after(() => t.server.close());
  const admin = await signIn(t);
  const { body: p } = await admin('POST', '/projects', { name: 'S6', draft: s6() });
  await admin('POST', `/projects/${p.id}/versions`, { inputs: s6() });
  assert.equal((await admin('PUT', '/catalog/prices/disk-4tb', { changes: { value: 40000 } })).status, 400, 'a reason is required');
  assert.equal((await admin('PUT', '/catalog/warnings/WN-02', { changes: { severity: 'Note' }, reason: 'try to hide' })).status, 400);
  const impact = (await admin('POST', '/catalog/impact', { section: 'prices', rowId: 'disk-4tb', changes: { value: 45000 } })).body;
  assert.equal(impact.length, 1);
  assert.equal((await admin('PUT', '/catalog/prices/disk-4tb', { changes: { value: 40000 }, reason: 'new quote' })).body.version, 2);
  assert.equal((await admin('GET', '/catalog/log')).body.length, 1);
  const csv = 'id,value,tag,source,date\nups,45000,Q,"Vendor, Lahore",2026-12-10\norin-kit,1,R,shop,2026-12-10\nnew-item,abc,Z,,';
  const preview = (await admin('POST', '/catalog/import/preview', { section: 'prices', csv })).body;
  assert.deepEqual(preview.map((r) => r.ready), [true, false, false]);
  assert.deepEqual((await admin('POST', '/catalog/import', { section: 'prices', csv, reason: 'quotes' })).body, { imported: 1, rejected: 2 });
  const failed = await refreshFx({ store: t.store, catalogs: t.catalogs, now: t.now, fetchImpl: async () => ({ ok: false, status: 500 }) });
  assert.equal(failed, false);
  assert.equal((await t.catalogs.current()).fxRefreshFailed, true);
  await refreshFx({ store: t.store, catalogs: t.catalogs, now: t.now, fetchImpl: async () => ({ ok: true, json: async () => ({ rate: 280, date: '2026-12-13' }) }) });
  const cat = await t.catalogs.current();
  assert.equal(cat.prices.find((x) => x.id === 'fx').value, 280);
  assert.equal(cat.fxRefreshFailed, false);
});

test('assistant: off by default, what-if runs the engine, invented numbers are blocked', async (context) => {
  let replies = [];
  const t = await start({ provider: async () => replies.shift() });
  context.after(() => t.server.close());
  const admin = await signIn(t);
  const { body: p } = await admin('POST', '/projects', { name: 'S1', draft: s1() });
  assert.equal((await admin('POST', `/projects/${p.id}/assistant`, { question: 'why?', inputs: s1() })).status, 403);
  await admin('PUT', '/assistant/settings', { enabled: true, kind: 'anthropic', model: 'test' });
  replies = ['In-store costs Rs 14,945,500 over 3 years.'];
  assert.equal((await admin('POST', `/projects/${p.id}/assistant`, { question: 'cost?', inputs: s1() })).body.blocked, false);
  replies = ['It costs about Rs 1.5 crore.', 'It costs Rs 15,000,000.'];
  assert.equal((await admin('POST', `/projects/${p.id}/assistant`, { question: 'cost?', inputs: s1() })).body.blocked, true);
  replies = ['{"whatif":{"storesAdd":-10}}', 'With the change, in-store is listed in the what-if result.'];
  const whatIf = (await admin('POST', `/projects/${p.id}/assistant`, { question: 'what if 10 stores less?', inputs: s1() })).body;
  assert.deepEqual(whatIf.whatIf, { storesAdd: -10 });
  assert.equal((await admin('GET', `/projects/${p.id}`)).body.draft.groups[0].stores, 40, 'inputs are not changed');
  assert.deepEqual(unknownNumbers('cost is 999', { a: 1 }), ['999']);
});
