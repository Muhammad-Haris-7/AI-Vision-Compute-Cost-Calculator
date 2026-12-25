// Screen 8: versions, compare, export, import and the PDF report (spec 13.6 and 13.7).
import { useEffect, useState } from 'react';
import { calculate } from '../../../engine/src/index.js';
import { api, download } from '../api.js';
import { money, viewName } from '../format.js';
import { Diagram } from '../Diagram.jsx';
import { Table, QualityChart, RankingChart, BreakdownChart, OverTimeChart } from '../charts.jsx';
import { reportPdf } from '../pdf.js';

// every input as "path: value", so two versions can be compared
const flat = (v, path = '', out = {}) => {
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) flat(x, path ? `${path}.${k}` : k, out);
  else out[path] = v === null || v === undefined ? '' : String(v);
  return out;
};

export default function Report({ user, project, inputs, catalog, result, savings, view, currency, readOnly, saveVersion, openVersion, importInputs, onError }) {
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState([]);
  const [comparison, setComparison] = useState(null);
  const [busy, setBusy] = useState(false);
  const [chats, setChats] = useState([]);
  const [withChats, setWithChats] = useState(false);
  useEffect(() => { api('GET', `/projects/${project.id}/assistant`).then(setChats).catch(() => {}); }, [project.id]);
  const latest = project.versions[0];
  const ok = result.ran && result.ranked.length > 0;
  const fx = result.ran ? result.fx.value : 1;
  const m = (n) => money(n, currency, fx);

  const compare = async () => {
    try {
      const [a, b] = await Promise.all(picked.map((id) => api('GET', `/projects/${project.id}/versions/${id}`)));
      const [old, next] = [a, b].sort((x, y) => x.n - y.n);
      const before = flat(old.inputs);
      const after = flat(next.inputs);
      const changes = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => before[k] !== after[k]).map((k) => [k, before[k] ?? '', after[k] ?? '']);
      const r1 = calculate(old.inputs, old.catalog, { view });
      const r2 = calculate(next.inputs, next.catalog, { view });
      const prices = next.catalog.prices.flatMap((p) => {
        const was = old.catalog.prices.find((x) => x.id === p.id);
        return was && was.value === p.value && was.date === p.date ? [] : [[p.item, was ? `${was.value ?? 'needs price'} (${was.date ?? '—'})` : 'new', `${p.value ?? 'needs price'} (${p.date ?? '—'})`]];
      });
      const names = [...new Set([...r1.ranked, ...r2.ranked].map((o) => o.name))];
      setComparison({ old, next, changes, prices, totals: names.map((name) => [name, r1.ranked.find((o) => o.name === name)?.years[view].expected, r2.ranked.find((o) => o.name === name)?.years[view].expected]) });
    } catch (e) { onError(e); }
  };

  // WN-13: the last saved version used other prices than today's
  let priceNotice = null;
  if (latest && result.ran) {
    const changed = latest.dataAsOf !== result.dataAsOf;
    if (changed) priceNotice = `WN-13: prices have changed since version ${latest.n} (prices of ${latest.dataAsOf}, now ${result.dataAsOf}). Open that version to see its old figures.`;
  }

  const importFile = async (file) => {
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.groups)) throw new Error('This file is not a project input file.');
      const check = calculate(data, catalog);
      if (!check.ran) throw new Error(`The file has errors: ${check.errors.slice(0, 3).map((e) => e.message).join(' ')}`);
      importInputs(data);
    } catch (e) { onError(new Error(e instanceof SyntaxError ? 'This file is not a project input file.' : e.message)); }
  };

  const makePdf = async () => {
    setBusy(true);
    try { await reportPdf({ project, result, savings: savings.results, catalog, by: user, raw: inputs, chats: withChats ? chats : [] }); } catch (e) { onError(e); }
    setBusy(false);
  };

  return (
    <section>
      <h2>Report</h2>
      <div className="row">
        <button className="primary" disabled={!ok || savings.loading || busy} onClick={makePdf}>{busy ? 'Making the PDF…' : 'Download PDF report'}</button>
        <button onClick={() => download(`${project.name}-inputs.json`, JSON.stringify(inputs, null, 2))}>Export inputs</button>
        {!readOnly && <label className="button">Import inputs<input type="file" accept="application/json,.json" hidden onChange={(e) => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ''; }} /></label>}
      </div>
      {chats.length > 0 && <label className="check"><input type="checkbox" checked={withChats} onChange={(e) => setWithChats(e.target.checked)} />Add the assistant questions and answers to the PDF</label>}
      {priceNotice && (
        <p className="banner">{priceNotice}
          {!readOnly && <button onClick={() => saveVersion('Recalculated with current prices')}>Recalculate with current prices</button>}
        </p>
      )}

      <h3>Saved versions</h3>
      {!readOnly && (
        <div className="row">
          <input placeholder="Note for this version (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button disabled={!result.ran} onClick={() => saveVersion(note).then(() => setNote(''))}>Save version</button>
        </div>
      )}
      {!project.versions.length ? <p>No versions saved yet. A version keeps the inputs and the prices used.</p> : (
        <>
          <Table head={['Compare', 'Version', 'Saved', 'By', 'Prices as of', 'Note', '']} rows={project.versions.map((v) => [
            <input key="c" type="checkbox" checked={picked.includes(v.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, v.id].slice(-2) : picked.filter((x) => x !== v.id))} />,
            v.n, v.createdAt.slice(0, 16).replace('T', ' '), v.by, v.dataAsOf, v.note, <button key="o" onClick={() => openVersion(v.id)}>Open</button>,
          ])} />
          <button disabled={picked.length !== 2} onClick={compare}>Compare the two ticked versions</button>
        </>
      )}
      {comparison && (
        <div className="card">
          <h3>Version {comparison.old.n} and {comparison.next.n}</h3>
          <Table head={['Option', `v${comparison.old.n} (${viewName(view, inputs.months)})`, `v${comparison.next.n}`, 'Difference']} rows={comparison.totals.map(([name, a, b]) => [name, m(a), m(b), a !== undefined && b !== undefined ? m(b - a) : '—'])} />
          {comparison.prices.length ? <Table head={['Price', `v${comparison.old.n}`, `v${comparison.next.n}`]} rows={comparison.prices} /> : <p>The catalog prices are the same.</p>}
          {comparison.changes.length ? <Table head={['Input', `v${comparison.old.n}`, `v${comparison.next.n}`]} rows={comparison.changes} /> : <p>The inputs are the same.</p>}
        </div>
      )}

      {ok && <HiddenCharts result={result} catalog={catalog} view={view} />}
    </section>
  );
}

/** Drawn off screen so the PDF can copy them: three years, rupees. */
function HiddenCharts({ result, catalog, view }) {
  const fx = result.fx.value;
  return (
    <div className="offscreen" aria-hidden="true" id="pdf-charts">
      <RankingChart ranked={result.ranked} view="3" options={catalog.options} cur="PKR" fx={fx} />
      <BreakdownChart ranked={result.ranked} view="3" cur="PKR" fx={fx} />
      <OverTimeChart ranked={result.ranked} options={catalog.options} months={result.input.months} cur="PKR" fx={fx} />
      <QualityChart rows={result.quality} okFactor={catalog.assumptions.find((a) => a.id === 'okFactor').value} />
      {result.ranked.map((o) => <Diagram key={o.option} id={`pdf-diagram-${o.option}`} result={result} option={o} cur="PKR" fx={fx} />)}
    </div>
  );
}
