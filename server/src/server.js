import { readFileSync, appendFileSync, mkdirSync } from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { fileStore, mongoStore } from './store.js';
import { backup, refreshFx } from './jobs.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
const dataDir = env.DATA_DIR || path.join(root, 'data');
const port = Number(env.PORT || 4000);
const host = env.HOST || '127.0.0.1';
const tls = env.TLS_CERT && env.TLS_KEY;
const local = ['127.0.0.1', 'localhost', '::1'].includes(host);
if (!local && !tls && env.TRUST_PROXY !== '1') {
  console.error('To open the server to other computers, set TLS_CERT and TLS_KEY (HTTPS), or TRUST_PROXY=1 behind an HTTPS proxy.');
  process.exit(1);
}

mkdirSync(path.join(dataDir, 'logs'), { recursive: true });
const log = (kind, message) => appendFileSync(path.join(dataDir, 'logs', `${kind}.log`), `${new Date().toISOString()} ${message}\n`);

const store = env.MONGO_URL ? await mongoStore(env.MONGO_URL, env.MONGO_DB || 'vision_cost') : fileStore(path.join(dataDir, 'db'));
const { app, catalogs } = createApp({ store, secureCookies: !!tls || env.TRUST_PROXY === '1', log });
if (env.TRUST_PROXY === '1') app.set('trust proxy', 1);
await catalogs.seed();

const daily = async () => {
  try {
    if (env.FX_REFRESH !== '0') await refreshFx({ store, catalogs, now: Date.now });
    await backup({ store, dir: path.join(dataDir, 'backups'), now: Date.now });
  } catch (error) { log('error', `daily job: ${error.message}`); }
};
daily();
setInterval(daily, 6 * 3600000).unref();

const server = tls ? https.createServer({ cert: readFileSync(env.TLS_CERT), key: readFileSync(env.TLS_KEY) }, app) : app;
server.listen(port, host, () => {
  console.log(`Server on ${tls ? 'https' : 'http'}://${local ? 'localhost' : host}:${port}`);
  console.log(`Database: ${store.kind === 'mongodb' ? 'MongoDB' : `local files in ${path.join(dataDir, 'db')} (set MONGO_URL to use MongoDB)`}`);
});
