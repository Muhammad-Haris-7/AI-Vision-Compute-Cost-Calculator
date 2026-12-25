// The only code that touches the database. Every record is { id, ... } in a named collection.
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import path from 'node:path';

export const COLLECTIONS = ['users', 'sessions', 'projects', 'versions', 'plans', 'catalog', 'catalogVersions', 'changelog', 'settings', 'chats'];

const matches = (doc, filter) => Object.entries(filter).every(([k, v]) => doc[k] === v);

/** JSON files, one per collection. Used when no MongoDB address is set, and by the tests. */
export function fileStore(dir) {
  if (dir) mkdirSync(dir, { recursive: true });
  const cache = new Map();
  const load = (name) => {
    if (!cache.has(name)) {
      const file = dir && path.join(dir, `${name}.json`);
      cache.set(name, new Map(file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).map((d) => [d.id, d]) : []));
    }
    return cache.get(name);
  };
  const save = (name) => {
    if (!dir) return;
    const file = path.join(dir, `${name}.json`);
    writeFileSync(`${file}.tmp`, JSON.stringify([...load(name).values()]), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  };
  return {
    kind: 'files',
    async get(name, id) { const d = load(name).get(id); return d ? structuredClone(d) : null; },
    async list(name, filter = {}) { return [...load(name).values()].filter((d) => matches(d, filter)).map((d) => structuredClone(d)); },
    async put(name, doc) { load(name).set(doc.id, structuredClone(doc)); save(name); return doc; },
    async remove(name, id) { load(name).delete(id); save(name); },
    async close() {},
  };
}

/** MongoDB. The record id is stored as _id. */
export async function mongoStore(url, dbName) {
  const { MongoClient } = await import('mongodb');
  const client = new MongoClient(url);
  await client.connect();
  const db = client.db(dbName);
  const out = (d) => { if (!d) return null; const { _id, ...rest } = d; return { id: _id, ...rest }; };
  const safe = (filter) => Object.fromEntries(Object.entries(filter).map(([k, v]) => [k === 'id' ? '_id' : k, { $eq: v }]));
  return {
    kind: 'mongodb',
    async get(name, id) { return out(await db.collection(name).findOne({ _id: { $eq: id } })); },
    async list(name, filter = {}) { return (await db.collection(name).find(safe(filter)).toArray()).map(out); },
    async put(name, doc) { const { id, ...rest } = doc; await db.collection(name).replaceOne({ _id: id }, rest, { upsert: true }); return doc; },
    async remove(name, id) { await db.collection(name).deleteOne({ _id: { $eq: id } }); },
    async close() { await client.close(); },
  };
}
