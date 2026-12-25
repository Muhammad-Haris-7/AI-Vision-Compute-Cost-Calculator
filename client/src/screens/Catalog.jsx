// Catalog maintenance (spec 15): rows, versions, CSV import, attention list, change log, impact, assistant switch.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { rs } from '../format.js';
import { Table } from '../charts.jsx';

const SECTIONS = {
  prices: ['id', 'item', 'value', 'low', 'high', 'currency', 'tag', 'date', 'source', 'taxIncluded', 'staleDays', 'status'],
  benchmarks: ['id', 'step', 'model', 'device', 'ms', 'tag', 'date', 'source', 'status'],
  hardware: ['id', 'name', 'type', 'powerW', 'priceId', 'tag', 'date', 'source', 'status'],
  assumptions: ['id', 'label', 'value', 'source', 'date', 'status'],
  useCases: ['id', 'name', 'minPx', 'minFps', 'minDetector', 'maxInterval', 'status'],
  warnings: ['code', 'severity', 'title', 'text'],
  insights: ['id', 'text'],
};
const FIXED = ['id', 'code', 'severity'];
const NUMERIC = ['value', 'low', 'high', 'staleDays', 'ms', 'powerW', 'minPx', 'minFps', 'maxInterval'];
const show = (v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export default function Catalog({ onError, onChanged }) {
  const [tab, setTab] = useState('attention');
  const [data, setData] = useState(null);
  const [extra, setExtra] = useState(null);
  const load = useCallback(async () => {
    try {
      setData(await api('GET', '/catalog/all'));
      setExtra({ attention: await api('GET', '/catalog/attention'), log: await api('GET', '/catalog/log') });
    } catch (e) { onError(e); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const changed = async () => { await load(); await onChanged(); };
  if (!data || !extra) return <p>Loading…</p>;
  const { attention, log } = extra;
  return (
    <section>
      <h2>Catalogs</h2>
      <div className="steps">{['attention', ...Object.keys(SECTIONS), 'import', 'log', 'assistant'].map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === 'attention' && (
        <>
          <h3>Exchange rate</h3>
          <p>{attention.fx ? (attention.fx.failed ? `The last refresh failed (${attention.fx.error}). The last good rate is in use.` : `Last refresh ${attention.fx.at.slice(0, 16).replace('T', ' ')}: Rs ${attention.fx.rate}.`) : 'Not refreshed yet.'}</p>
          <button onClick={() => api('POST', '/catalog/fx-refresh').then(changed).catch(onError)}>Refresh now</button>
          <h3>Old prices ({attention.stale.length})</h3>
          <ul>{attention.stale.map((p) => <li key={p.id}>{p.item}: {p.date}</li>)}</ul>
          <h3>Prices still needed ({attention.needsPrice.length})</h3>
          <ul>{attention.needsPrice.map((p) => <li key={p.id}>{p.item}</li>)}</ul>
          <h3>Assumed values ({attention.assumed.length})</h3>
          <ul>{attention.assumed.map((p) => <li key={p.id}>{p.item || p.id}</li>)}</ul>
        </>
      )}
      {SECTIONS[tab] && <Rows key={tab} section={tab} rows={data[tab]} onError={onError} onChanged={changed} />}
      {tab === 'import' && <Import onError={onError} onChanged={changed} />}
      {tab === 'log' && <Table head={['When', 'Who', 'Catalog', 'Row', 'Before', 'After', 'Reason']} rows={log.map((l) => {
        const keys = Object.keys(l.after || {}).filter((k) => k !== 'version' && show(l.before?.[k]) !== show(l.after[k]));
        const list = (o) => (o && !Array.isArray(l.after) ? keys.map((k) => `${k}: ${show(o[k])}`).join('; ') : show(o));
        return [l.at.slice(0, 16).replace('T', ' '), l.user, l.section, l.rowId, l.before ? list(l.before) : '', list(l.after), l.reason];
      })} />}
      {tab === 'assistant' && <AssistantSettings onError={onError} />}
    </section>
  );
}

function Rows({ section, rows, onError, onChanged }) {
  const columns = SECTIONS[section];
  const [edit, setEdit] = useState(null); // { id, values, isNew }
  const [reason, setReason] = useState('');
  const [impact, setImpact] = useState(null);
  const canAdd = ['prices', 'benchmarks', 'hardware'].includes(section);
  const start = (row) => { setEdit({ id: String(row.id ?? row.code), values: Object.fromEntries(columns.map((c) => [c, show(row[c])])), row, isNew: false }); setReason(''); setImpact(null); };
  const changes = () => {
    const out = {};
    for (const c of columns) {
      if (FIXED.includes(c) && !(edit.isNew && c === 'id')) continue;
      const v = edit.values[c] ?? '';
      if (!edit.isNew && v === show(edit.row[c])) continue;
      const old = edit.row?.[c];
      if (section === 'assumptions' && c === 'value') out[c] = typeof old === 'number' ? Number(v) : typeof old === 'object' ? JSON.parse(v) : v;
      else out[c] = v === '' ? null : NUMERIC.includes(c) ? Number(v) : v;
    }
    return out;
  };
  const submit = async () => {
    try {
      if (edit.isNew) await api('POST', `/catalog/${section}`, { row: changes(), reason });
      else await api('PUT', `/catalog/${section}/${encodeURIComponent(edit.id)}`, { changes: changes(), reason });
      setEdit(null);
      await onChanged();
    } catch (e) { onError(e instanceof SyntaxError ? new Error('The value is not written correctly.') : e); }
  };
  const preview = async () => {
    try { setImpact(await api('POST', '/catalog/impact', { section, rowId: edit.id, changes: changes() })); } catch (e) { onError(e instanceof SyntaxError ? new Error('The value is not written correctly.') : e); }
  };
  return (
    <>
      {canAdd && <button onClick={() => { setEdit({ id: '', values: { status: 'Draft' }, isNew: true }); setReason(''); setImpact(null); }}>Add row</button>}
      {edit && (
        <div className="card">
          <h3>{edit.isNew ? 'New row' : `Change ${edit.id}`}</h3>
          <div className="grid">{columns.filter((c) => !FIXED.includes(c) || (edit.isNew && c === 'id')).map((c) => (
            <label key={c} className="field"><span>{c}</span><input value={edit.values[c] ?? ''} onChange={(e) => setEdit({ ...edit, values: { ...edit.values, [c]: e.target.value } })} /></label>
          ))}</div>
          <label className="field"><span>Reason for the change (required)</span><input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <div className="row">
            <button className="primary" disabled={reason.trim().length < 3} onClick={submit}>Save</button>
            {!edit.isNew && <button onClick={preview}>Which projects would change?</button>}
            <button onClick={() => setEdit(null)}>Cancel</button>
          </div>
          {impact && (impact.length ? <Table head={['Project', 'Option', '3 years before', '3 years after']} rows={impact.flatMap((p) => p.moves.map((m) => [p.project, m.option, rs(m.before), rs(m.after)]))} /> : <p>No saved project total changes.</p>)}
        </div>
      )}
      <div className="wide">
        <Table head={[...columns, '']} rows={rows.map((r) => [...columns.map((c) => show(r[c])), <button key="e" onClick={() => start(r)}>Change</button>])} />
      </div>
    </>
  );
}

function Import({ onError, onChanged }) {
  const [section, setSection] = useState('prices');
  const [csv, setCsv] = useState('');
  const [rows, setRows] = useState(null);
  const [reason, setReason] = useState('');
  const [done, setDone] = useState('');
  return (
    <div className="card">
      <p>The first line names the columns and must include “id”. Rows with problems are never imported.</p>
      <div className="row">
        <select value={section} onChange={(e) => { setSection(e.target.value); setRows(null); }}><option>prices</option><option>benchmarks</option><option>hardware</option></select>
        <input type="file" accept=".csv,text/csv" onChange={async (e) => { if (e.target.files[0]) { setCsv(await e.target.files[0].text()); setRows(null); setDone(''); } }} />
        <button disabled={!csv} onClick={() => api('POST', '/catalog/import/preview', { section, csv }).then(setRows).catch(onError)}>Preview</button>
      </div>
      {rows && (
        <>
          <Table head={['Line', 'id', 'New?', 'Result', 'Problems']} rows={rows.map((r) => [r.line, r.id, r.isNew ? 'new' : 'change', r.ready ? 'ready' : 'rejected', r.errors.join('; ')])} />
          <div className="row">
            <input placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
            <button className="primary" disabled={reason.trim().length < 3 || !rows.some((r) => r.ready)} onClick={() => api('POST', '/catalog/import', { section, csv, reason }).then(async (r) => { setDone(`${r.imported} imported, ${r.rejected} rejected.`); setRows(null); await onChanged(); }).catch(onError)}>Import the ready rows</button>
          </div>
        </>
      )}
      {done && <p>{done}</p>}
    </div>
  );
}

function AssistantSettings({ onError }) {
  const [s, setS] = useState(null);
  const [message, setMessage] = useState('');
  useEffect(() => { api('GET', '/assistant/settings').then(setS).catch(onError); }, []);
  if (!s) return <p>Loading…</p>;
  return (
    <div className="card">
      <p>The assistant is optional and off by default. When it is on, the open project’s inputs and results are sent to the provider you choose.</p>
      <p>API key on the server: {s.keyPresent ? 'found' : 'missing. Put ASSISTANT_API_KEY in server/.env and restart the server.'}</p>
      <div className="grid">
        <label className="field"><span>Provider</span><select value={s.kind} onChange={(e) => setS({ ...s, kind: e.target.value })}><option value="anthropic">Anthropic</option><option value="openai-compatible">OpenAI compatible</option></select></label>
        <label className="field"><span>Model name</span><input value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })} /></label>
        <label className="field"><span>Address (empty = provider’s own)</span><input value={s.baseUrl} onChange={(e) => setS({ ...s, baseUrl: e.target.value })} /></label>
      </div>
      <label className="check"><input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />Assistant on</label>
      <div className="row"><button className="primary" onClick={() => api('PUT', '/assistant/settings', s).then(() => setMessage('Saved. Reload the page to see the change.')).catch(onError)}>Save</button> {message}</div>
    </div>
  );
}
