// Usage: node cli.js project.json [catalog.json]
import { readFileSync } from 'node:fs';
import { calculate } from './src/index.js';

const [, , projectFile, catalogFile] = process.argv;
if (!projectFile) { console.error('Usage: node cli.js project.json [catalog.json]'); process.exit(1); }
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const project = read(projectFile);
const result = calculate(project.inputs || project, read(catalogFile || new URL('./data/catalog.json', import.meta.url)));
if (!result.ran) { for (const e of result.errors) console.error(`${e.field}: ${e.message}`); process.exit(2); }
for (const o of result.ranked) console.log(`${o.rank}. ${o.name}: Rs ${o.years['3'].expected.toLocaleString('en-US')} over 3 years (${o.years['3'].best.toLocaleString('en-US')} to ${o.years['3'].worst.toLocaleString('en-US')}), ${o.confidence} confidence`);
for (const o of result.needsInput) console.log(`Needs input, ${o.name}: ${o.missing.join(', ')}`);
for (const o of result.notPossible) console.log(`Not possible, ${o.name}: ${o.reasons.map((r) => r.text).join(' ')}`);
