// Exchange-rate refresh (spec 15.7) and daily backup kept 30 days (17.5).
import { mkdirSync, readdirSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import path from 'node:path';
import { COLLECTIONS } from './store.js';

export const FX_URL = 'https://api.frankfurter.dev/v2/rate/USD/PKR?providers=SBP';

/** Keeps the last good rate and marks the failure when the source cannot be read. */
export async function refreshFx({ store, catalogs, now, fetchImpl = fetch }) {
  const meta = await store.get('settings', 'catalog');
  try {
    const res = await fetchImpl(FX_URL, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rate = Number(data.rate);
    const entry = await store.get('catalog', 'prices:fx');
    const old = entry.row.value;
    if (!(rate > 0) || rate > old * 1.5 || rate < old / 1.5) throw new Error('the rate looks wrong');
    if (rate !== old || data.date !== entry.row.date) {
      await catalogs.edit({ username: 'system' }, 'prices', 'fx', { value: rate, date: data.date, source: 'State Bank of Pakistan daily average via Frankfurter' }, 'Automatic exchange rate refresh');
    }
    await store.put('settings', { ...(await store.get('settings', 'catalog')), fx: { at: new Date(now()).toISOString(), failed: false, rate } });
    return true;
  } catch (error) {
    await store.put('settings', { ...meta, fx: { at: new Date(now()).toISOString(), failed: true, error: error.message } });
    return false;
  }
}

export async function backup({ store, dir, now, keep = 30 }) {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `backup-${new Date(now()).toISOString().slice(0, 10)}.json`);
  if (existsSync(file)) return null;
  const data = {};
  for (const name of COLLECTIONS.filter((c) => c !== 'sessions')) data[name] = await store.list(name);
  writeFileSync(file, JSON.stringify(data), { mode: 0o600 });
  const old = readdirSync(dir).filter((f) => /^backup-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -keep);
  for (const f of old) unlinkSync(path.join(dir, f));
  return file;
}
