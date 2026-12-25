// Screen 7: build plan and tracker (spec 14).
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { money, rs, usd } from '../format.js';
import { Num } from '../ui.jsx';
import { Table } from '../charts.jsx';
import { planPdf } from '../pdf.js';

export default function BuildPlan({ project, inputs, catalog, result, readOnly, optionId, onError }) {
  const [plans, setPlans] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [name, setName] = useState('Build plan');
  const [option, setOption] = useState(optionId || '');
  const load = useCallback(() => api('GET', `/projects/${project.id}/plans`).then(setPlans).catch(onError), [project.id]);
  useEffect(() => { load(); }, [load]);
  const ranked = result.ran ? result.ranked : [];
  const chosen = ranked.find((o) => o.option === option)?.option || ranked[0]?.option;
  const create = async () => {
    try {
      const plan = await api('POST', `/projects/${project.id}/plans`, { inputs, option: chosen, name });
      await load();
      setOpenId(plan.id);
    } catch (e) { onError(e); }
  };
  const plan = plans.find((p) => p.id === openId);
  return (
    <section>
      <h2>Build plans</h2>
      <p>A build plan freezes the inputs, the prices and the chosen option as they are now.</p>
      {!readOnly && ranked.length > 0 && (
        <div className="row">
          <input value={name} onChange={(e) => setName(e.target.value)} />
          <select value={chosen} onChange={(e) => setOption(e.target.value)}>{ranked.map((o) => <option key={o.option} value={o.option}>{o.name}</option>)}</select>
          <button className="primary" onClick={create}>Create build plan</button>
        </div>
      )}
      {!ranked.length && <p>An option must be ranked before a build plan can be made.</p>}
      <ul>{plans.map((p) => <li key={p.id}><button className="link" onClick={() => setOpenId(p.id)}>{p.name}</button>: {p.content.optionName}, {p.createdAt.slice(0, 10)}, version {p.versionNo}</li>)}</ul>
      {plan && <Plan key={plan.id} plan={plan} project={project} readOnly={readOnly} onSaved={load} onError={onError} catalog={catalog} />}
    </section>
  );
}

function Plan({ plan, project, readOnly, onSaved, onError }) {
  const c = plan.content;
  const [rows, setRows] = useState(() => Object.fromEntries(plan.tracker.map((r) => [r.line, r])));
  const [message, setMessage] = useState('');
  const set = (line, k, v) => { setRows({ ...rows, [line]: { ...rows[line], line, [k]: v } }); setMessage('Not saved'); };
  const save = async () => {
    try { await api('PUT', `/plans/${plan.id}/tracker`, { rows: Object.values(rows) }); setMessage('Saved'); onSaved(); } catch (e) { onError(e); }
  };
  const diff = (b) => {
    const r = rows[b.line];
    if (r?.actualPrice === null || r?.actualPrice === undefined || r.actualQty === null || r.actualQty === undefined) return null;
    return r.actualPrice * r.actualQty - b.total;
  };
  const totals = c.bom.map(diff).filter((d) => d !== null);
  const sumDiff = totals.reduce((a, b) => a + b, 0);
  const estimated = c.bom.filter((b) => diff(b) !== null).reduce((a, b) => a + b.total, 0);
  return (
    <div className="card">
      <h3>{plan.name}: {c.optionName}</h3>
      <div className="row">
        <button onClick={() => planPdf(plan, project)}>Full plan (PDF)</button>
        <a className="button" href={`/api/plans/${plan.id}/bom.csv`}>Bill of materials (CSV)</a>
        <a className="button" href={`/api/plans/${plan.id}/bom.xlsx`}>Bill of materials (Excel)</a>
      </div>
      <h4>Summary</h4>
      <Table head={['Period', 'Best', 'Expected', 'Worst', 'Expected in USD']} rows={['1', '2', '3'].map((y) => [`${y} year${y === '1' ? '' : 's'}`, rs(c.summary.years[y].best), rs(c.summary.years[y].expected), rs(c.summary.years[y].worst), usd(c.summary.years[y].expected, c.fx)])} />
      <p>{c.summary.confidence} confidence.</p>
      <ul>{c.summary.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
      <h4>Bill of materials and tracker</h4>
      <div className="wide">
        <table className="inputs">
          <thead><tr><th>#</th><th>Item</th><th>Qty</th><th>Unit price</th><th>Total</th><th>Price date</th><th>Why this quantity</th><th>Actual price</th><th>Actual qty</th><th>Date bought</th><th>Difference</th></tr></thead>
          <tbody>
            {c.bom.map((b) => {
              const d = diff(b);
              return (
                <tr key={b.line}>
                  <td>{b.line}</td><td>{b.item}{b.flags.map((f) => <span key={f} className="pill Caution">{f}</span>)}</td><td>{b.qty}</td><td>{rs(b.unitPrice)}</td><td>{rs(b.total)}</td><td>{b.tag}, {b.date}</td><td>{b.derivation}</td>
                  <td><Num disabled={readOnly} value={rows[b.line]?.actualPrice} onChange={(v) => set(b.line, 'actualPrice', v)} /></td>
                  <td><Num disabled={readOnly} value={rows[b.line]?.actualQty} onChange={(v) => set(b.line, 'actualQty', v)} /></td>
                  <td><input disabled={readOnly} type="date" value={rows[b.line]?.date || ''} onChange={(e) => set(b.line, 'date', e.target.value)} /></td>
                  <td>{d === null ? '—' : <>{money(d, 'PKR', c.fx)}<br />{usd(d, c.fx)}</>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {totals.length > 0 && (
        <Table head={['Bought lines', 'Rs', 'USD']} rows={[['Estimated', estimated], ['Actual', estimated + sumDiff], ['Difference', sumDiff]].map(([k, v]) => [k, rs(v), usd(v, c.fx)])} />
      )}
      {!readOnly && <div className="row"><button onClick={save}>Save tracker</button> {message}</div>}
      <h4>Why this option</h4>
      <p>{c.why.chosen} {c.why.device}</p>
      <Table head={['Alternative', 'Extra over 3 years', 'Speed', 'Risk']} rows={c.why.alternatives.map((a) => [a.name, rs(a.difference), a.speed, a.risk])} />
      <h4>Configuration sheet</h4>
      <Table head={['Setting', 'Value']} rows={c.configuration.settings} />
      {c.configuration.roles.length > 0 && <Table head={Object.keys(c.configuration.roles[0])} rows={c.configuration.roles.map((r) => Object.values(r).map((v) => (Array.isArray(v) ? v.join(', ') : String(v))))} />}
      <h4>Pilot plan</h4>
      <ol>{c.pilot.map((x) => <li key={x}>{x}</li>)}</ol>
      <h4>Deployment checklist</h4>
      <ul>{c.checklist.map((x) => <li key={x}>☐ {x}</li>)}</ul>
      <p><b>{c.note}</b></p>
    </div>
  );
}
