import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculate, buildPlan, indexCatalog } from '../../engine/src/index.js';
import { createAuth, publicUser, ROLES } from './auth.js';
import { createCatalogs, SECTIONS } from './catalogs.js';
import { refreshFx } from './jobs.js';
import { bomCsv, bomXlsx } from './export.js';
import { ask, httpProvider } from './assistant.js';
import { HttpError, fail, newId, text } from './util.js';

export const MAX_PROJECTS = 1000;
const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp({ store, now = () => Date.now(), secureCookies = false, provider = null, log = () => {}, apiKey = process.env.ASSISTANT_API_KEY }) {
  const auth = createAuth({ store, now });
  const catalogs = createCatalogs({ store, now });
  const stamp = () => new Date(now()).toISOString();
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
    if (secureCookies) res.set('Strict-Transport-Security', 'max-age=31536000');
    res.on('finish', () => { if (req.path.startsWith('/api')) log('activity', `${req.method} ${req.path} ${res.statusCode} ${req.user?.username || '-'}`); });
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  const tokenOf = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
  const cookie = (res, token, maxAge) => res.set('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`);
  const api = express.Router();
  // Changes must come from this app: a custom header cannot be sent by another site without permission.
  api.use((req, res, next) => (req.method !== 'GET' && req.get('x-app') !== 'calc' ? res.status(403).json({ error: 'Request not allowed.' }) : next()));

  api.get('/status', async (req, res) => {
    const user = await auth.userFor(tokenOf(req));
    const settings = await store.get('settings', 'assistant');
    res.json({ needsSetup: !(await store.list('users')).length, user, assistant: !!settings?.enabled });
  });
  api.post('/setup', async (req, res) => {
    if ((await store.list('users')).length) fail(403, 'Setup is already done.');
    res.json(await auth.createUser({ ...req.body, roles: ROLES }));
  });
  api.post('/login', async (req, res) => {
    const { token, user } = await auth.login(req.body || {}, req.ip);
    cookie(res, token, 8 * 3600);
    res.json(user);
  });
  api.post('/logout', async (req, res) => {
    await auth.logout(tokenOf(req));
    cookie(res, '', 0);
    res.json({ ok: true });
  });

  api.use(async (req, res, next) => {
    req.user = await auth.userFor(tokenOf(req));
    if (!req.user) return res.status(401).json({ error: 'Please sign in.' });
    next();
  });
  const maintainer = (req, res, next) => (req.user.roles.includes('maintainer') ? next() : res.status(403).json({ error: 'Only a maintainer can do this.' }));

  // ---- users ----
  api.get('/users', maintainer, async (req, res) => res.json((await store.list('users')).map(publicUser)));
  api.post('/users', maintainer, async (req, res) => res.json(await auth.createUser(req.body || {})));
  api.post('/users/:id/password', maintainer, async (req, res) => { await auth.resetPassword(req.params.id, req.body?.password); res.json({ ok: true }); });
  api.post('/users/:id/disabled', maintainer, async (req, res) => {
    const user = await store.get('users', req.params.id);
    if (!user) fail(404, 'No such user.');
    if (user.id === req.user.id) fail(400, 'You cannot disable your own account.');
    await store.put('users', { ...user, disabled: !!req.body?.disabled });
    res.json({ ok: true });
  });

  // ---- projects ----
  // Engineers see their own projects. A maintainer also reads the ones shared with them.
  async function projectFor(req, id, { write = false } = {}) {
    const p = await store.get('projects', id);
    const own = p && p.ownerId === req.user.id;
    const shared = p?.shared && req.user.roles.includes('maintainer');
    if (!p || (!own && (write || !shared))) fail(404, 'No such project.');
    return p;
  }
  const brief = (p, userId) => ({ id: p.id, name: p.name, shared: p.shared, mine: p.ownerId === userId, updatedAt: p.updatedAt, lastVersion: p.lastVersion, snapshotDate: p.snapshotDate });

  api.get('/projects', async (req, res) => {
    const all = await store.list('projects');
    const seen = all.filter((p) => p.ownerId === req.user.id || (p.shared && req.user.roles.includes('maintainer')));
    res.json(seen.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((p) => brief(p, req.user.id)));
  });
  api.post('/projects', async (req, res) => {
    const name = text(req.body?.name, 'Project name', { max: 120 });
    if ((await store.list('projects', { ownerId: req.user.id })).length >= MAX_PROJECTS) fail(400, `At most ${MAX_PROJECTS} projects.`);
    const project = { id: newId(), ownerId: req.user.id, name, shared: false, draft: req.body?.draft || null, createdAt: stamp(), updatedAt: stamp(), lastVersion: 0, snapshotDate: null };
    await store.put('projects', project);
    res.json(project);
  });
  api.get('/projects/:id', async (req, res) => {
    const p = await projectFor(req, req.params.id);
    const versions = (await store.list('versions', { projectId: p.id })).sort((a, b) => b.n - a.n)
      .map((v) => ({ id: v.id, n: v.n, createdAt: v.createdAt, by: v.by, dataAsOf: v.catalog.dataAsOf, note: v.note }));
    res.json({ ...p, mine: p.ownerId === req.user.id, versions });
  });
  api.put('/projects/:id', async (req, res) => {
    const p = await projectFor(req, req.params.id, { write: true });
    if (req.body?.name !== undefined) p.name = text(req.body.name, 'Project name', { max: 120 });
    if (req.body?.shared !== undefined) p.shared = !!req.body.shared;
    if (req.body?.draft !== undefined) p.draft = req.body.draft;
    p.updatedAt = stamp();
    await store.put('projects', p);
    res.json(brief(p, req.user.id));
  });
  api.post('/projects/:id/copy', async (req, res) => {
    const p = await projectFor(req, req.params.id);
    const name = `${p.name} (copy)`.slice(0, 120);
    const copy = { ...p, id: newId(), ownerId: req.user.id, name, shared: false, draft: p.draft && { ...p.draft, projectName: name }, createdAt: stamp(), updatedAt: stamp(), lastVersion: 0, snapshotDate: null };
    await store.put('projects', copy);
    res.json(copy);
  });

  // A version keeps every input and the whole catalog used, so it always reproduces the same result.
  async function saveVersion(req, p, inputs, note = '', snapshot = null) {
    const catalog = snapshot || await catalogs.current();
    const result = calculate(inputs, catalog);
    if (!result.ran) fail(400, 'The inputs have errors.', result.errors);
    const n = p.lastVersion + 1;
    const version = {
      id: newId(), projectId: p.id, n, note: String(note).slice(0, 200), createdAt: stamp(), by: req.user.username, inputs, catalog,
      totals: result.ranked.map((o) => ({ option: o.option, years: o.years })),
      warnings: [...result.ranked, ...result.needsInput, ...result.notPossible].map((o) => ({ option: o.option, codes: o.warnings.map((w) => w.code) })),
    };
    await store.put('versions', version);
    await store.put('projects', { ...p, draft: inputs, lastVersion: n, snapshotDate: catalog.dataAsOf, updatedAt: stamp() });
    return { version, result };
  }
  api.post('/projects/:id/versions', async (req, res) => {
    const p = await projectFor(req, req.params.id, { write: true });
    const { version } = await saveVersion(req, p, req.body?.inputs, req.body?.note);
    res.json({ id: version.id, n: version.n });
  });
  api.get('/projects/:id/versions/:vid', async (req, res) => {
    const p = await projectFor(req, req.params.id);
    const v = await store.get('versions', req.params.vid);
    if (!v || v.projectId !== p.id) fail(404, 'No such version.');
    res.json(v);
  });

  // ---- build plans ----
  api.get('/projects/:id/plans', async (req, res) => {
    const p = await projectFor(req, req.params.id);
    res.json((await store.list('plans', { projectId: p.id })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  });
  api.post('/projects/:id/plans', async (req, res) => {
    const p = await projectFor(req, req.params.id, { write: true });
    const name = text(req.body?.name, 'Plan name', { max: 120 });
    const { version, result } = await saveVersion(req, p, req.body?.inputs, `Build plan: ${name}`, req.body?.catalog || null);
    if (!result.ranked.some((o) => o.option === req.body?.option)) fail(400, 'A build plan needs a ranked option.');
    const plan = { id: newId(), projectId: p.id, versionId: version.id, versionNo: version.n, name, createdAt: stamp(), content: buildPlan(indexCatalog(version.catalog), result, req.body.option), tracker: [] };
    await store.put('plans', plan);
    res.json(plan);
  });
  async function planFor(req, id, write) {
    const plan = await store.get('plans', id);
    if (!plan) fail(404, 'No such build plan.');
    await projectFor(req, plan.projectId, { write });
    return plan;
  }
  // The tracker only stores records. The plan itself never changes.
  api.put('/plans/:id/tracker', async (req, res) => {
    const plan = await planFor(req, req.params.id, true);
    const lines = new Set(plan.content.bom.map((b) => b.line));
    const num = (v) => (v === null || v === '' || v === undefined ? null : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : fail(400, 'Prices and quantities must be 0 or more.'));
    plan.tracker = (req.body?.rows || []).filter((r) => lines.has(r.line)).map((r) => ({ line: r.line, actualPrice: num(r.actualPrice), actualQty: num(r.actualQty), date: String(r.date || '').slice(0, 10) }));
    await store.put('plans', plan);
    res.json(plan);
  });
  api.get('/plans/:id/bom.csv', async (req, res) => {
    const plan = await planFor(req, req.params.id, false);
    res.attachment('bill-of-materials.csv').type('text/csv').send(bomCsv(plan.content));
  });
  api.get('/plans/:id/bom.xlsx', async (req, res) => {
    const plan = await planFor(req, req.params.id, false);
    res.attachment('bill-of-materials.xlsx').send(await bomXlsx(plan.content));
  });

  // ---- catalogs ----
  api.get('/catalog', async (req, res) => res.json(await catalogs.current()));
  api.get('/catalog/all', maintainer, async (req, res) => res.json(await catalogs.current({ all: true })));
  api.get('/catalog/log', maintainer, async (req, res) => res.json((await store.list('changelog')).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 500)));
  api.get('/catalog/attention', maintainer, async (req, res) => {
    const cat = await catalogs.current();
    const today = now();
    res.json({
      stale: cat.prices.filter((p) => p.value !== null && p.date && (today - Date.parse(p.date)) / 86400000 > p.staleDays),
      assumed: [...cat.prices, ...cat.benchmarks].filter((r) => r.tag === 'A' && (r.value ?? r.ms) !== null),
      needsPrice: cat.prices.filter((p) => p.value === null),
      fx: (await store.get('settings', 'catalog')).fx,
    });
  });
  api.post('/catalog/fx-refresh', maintainer, async (req, res) => res.json({ ok: await refreshFx({ store, catalogs, now }) }));
  api.post('/catalog/import/preview', maintainer, async (req, res) => res.json(await catalogs.preview(req.body?.section, req.body?.csv)));
  api.post('/catalog/import', maintainer, async (req, res) => res.json(await catalogs.importCsv(req.user, req.body?.section, req.body?.csv, req.body?.reason)));
  // Shows how saved projects would move. Nothing is changed.
  api.post('/catalog/impact', maintainer, async (req, res) => {
    const { section, rowId, changes } = req.body || {};
    if (!SECTIONS.includes(section)) fail(404, 'No such catalog.');
    const cat = await catalogs.current();
    const next = { ...cat, [section]: cat[section].map((r) => (String(r.id ?? r.code) === rowId ? catalogs.merge(section, r, changes) : r)) };
    const out = [];
    for (const p of await store.list('projects')) {
      if (!p.lastVersion) continue;
      const [v] = (await store.list('versions', { projectId: p.id })).filter((x) => x.n === p.lastVersion);
      const before = calculate(v.inputs, cat);
      const after = calculate(v.inputs, next);
      if (!before.ran || !after.ran) continue;
      const moves = before.ranked.map((o) => ({ option: o.name, before: o.years['3'].expected, after: after.ranked.find((x) => x.option === o.option)?.years['3'].expected ?? null }))
        .filter((m) => m.before !== m.after);
      if (moves.length) out.push({ project: p.shared || p.ownerId === req.user.id ? p.name : 'A private project', moves });
    }
    res.json(out);
  });
  api.post('/catalog/:section', maintainer, async (req, res) => res.json(await catalogs.create(req.user, req.params.section, req.body?.row || {}, req.body?.reason)));
  api.put('/catalog/:section/:rowId', maintainer, async (req, res) => res.json(await catalogs.edit(req.user, req.params.section, req.params.rowId, req.body?.changes, req.body?.reason)));

  // ---- assistant ----
  api.get('/assistant/settings', maintainer, async (req, res) => res.json({ enabled: false, kind: 'anthropic', model: '', baseUrl: '', ...(await store.get('settings', 'assistant')), keyPresent: !!apiKey }));
  api.put('/assistant/settings', maintainer, async (req, res) => {
    const { enabled, kind, model, baseUrl } = req.body || {};
    if (!['anthropic', 'openai-compatible'].includes(kind)) fail(400, 'Choose a provider.');
    if (baseUrl && !/^https:\/\//.test(baseUrl)) fail(400, 'The provider address must start with https://');
    if (enabled && !(model && (apiKey || provider))) fail(400, 'Set a model, and put ASSISTANT_API_KEY in the server .env file first.');
    await store.put('settings', { id: 'assistant', enabled: !!enabled, kind, model: String(model || ''), baseUrl: String(baseUrl || '') });
    await catalogs.log(req.user, 'assistant', 'settings', null, { enabled: !!enabled, kind, model }, 'Assistant settings changed');
    res.json({ ok: true });
  });
  api.get('/projects/:id/assistant', async (req, res) => {
    const p = await projectFor(req, req.params.id);
    res.json((await store.list('chats', { projectId: p.id })).sort((a, b) => a.at.localeCompare(b.at)));
  });
  api.post('/projects/:id/assistant', async (req, res) => {
    const p = await projectFor(req, req.params.id, { write: true });
    const settings = await store.get('settings', 'assistant');
    if (!settings?.enabled) fail(403, 'The assistant is switched off.');
    const question = text(req.body?.question, 'Question', { max: 1000 });
    const out = await ask({ provider: provider || httpProvider({ ...settings, apiKey }), question, inputs: req.body.inputs, catalog: await catalogs.current() });
    const chat = { id: newId(), projectId: p.id, versionNo: p.lastVersion, at: stamp(), question, answer: out.answer };
    await store.put('chats', chat);
    res.json({ ...chat, blocked: out.blocked, whatIf: out.whatIf });
  });

  api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use('/api', api);

  const dist = path.resolve(here, '../../client/dist');
  if (existsSync(dist)) app.use(express.static(dist));

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error instanceof HttpError ? error.status : error.type === 'entity.too.large' ? 413 : error.status || 500;
    if (status >= 500) log('error', `${req.method} ${req.path}: ${error.stack || error.message}`);
    res.status(status).json({ error: status >= 500 && !(error instanceof HttpError) ? 'Something went wrong on the server.' : error.message, details: error.details });
  });

  return { app, catalogs, auth };
}
