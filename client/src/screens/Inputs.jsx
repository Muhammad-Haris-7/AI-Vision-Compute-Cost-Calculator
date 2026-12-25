// Screen 3: all inputs, in six sections (spec 3 and 13.1).
import { useState } from 'react';
import { OPTION_IDS, RESOLUTIONS, ROLE_KINDS, SIZES, priceOf, indexCatalog, roleSteps } from '../../../engine/src/index.js';
import { Field, Num, Select, Check, markOf } from '../ui.jsx';
import Summary from '../Summary.jsx';
import { newGroup, newRole } from '../newProject.js';
import { num } from '../format.js';

const SECTIONS = ['Stores and camera roles', 'Use cases and face level', 'Video settings', 'Hours, capacity and growth', 'Network and storage', 'Options and costs'];
const WIDTHS = [['', "I don't know"], ['2', 'Door (2 m)'], ['4', 'Counter (4 m)'], ['8', 'Aisle (8 m)'], ['15', 'Wide floor (15 m)'], ['25', 'Outdoor (25 m)'], ['custom', 'Type it']];
const VIEWS = [['unknown', 'Unknown'], ['facing', 'Facing people'], ['side', 'Side'], ['above', 'From above']];
const LEVELS = { 1: ['5'], 2: ['5', '7'], 3: ['5', '6'], 4: ['5', '6', '8a'] };
const LEVEL_NAMES = { 0: 'Level 0: no face features', 1: 'Level 1: face detection (default)', 2: 'Level 2: detection and demographics', 3: 'Level 3: detection and recognition', 4: 'Level 4: detection, recognition and re-identification' };

const clone = (x) => structuredClone(x);
const sub = (o, k) => (o[k] ||= {});

// which section a field name or a "missing" text belongs to
const sectionOfError = (f) => {
  if (/useCases|faceListSize/.test(f)) return 1;
  if (/^fps|^sampling|^faceMode|cameraFps|resolution|bitrate|detector|codec/i.test(f)) return 2;
  if (/openingHours|daysOpen|peakHours|poweredHours|recordedHours|capacity|growth/.test(f)) return 3;
  if (/uploadMbps|upsPrice|backup|ingest|videoKept|retention|storageLocation|events|clip|centralSites/i.test(f)) return 4;
  if (/^projectName|^client|^date|^months|^groups/.test(f)) return 0;
  return 5;
};
const sectionOfMissing = (text) => (/face list/.test(text) ? 1 : /upload|internet|ingest|retention|events per|clip/.test(text) ? 4 : 5);

function missingPerSection(result) {
  const sets = SECTIONS.map(() => new Set());
  for (const e of result?.errors || []) sets[sectionOfError(e.field || '')].add(e.message);
  for (const o of result?.needsInput || []) for (const m of o.missing) sets[sectionOfMissing(m)].add(m);
  return sets.map((x) => x.size);
}

export default function Inputs({ inputs, onChange, catalog, result, savings, view, currency, readOnly }) {
  const [open, setOpen] = useState([0]);
  // every edit works on a copy of the inputs
  const edit = (f) => { if (readOnly) return; const next = clone(inputs); f(next); onChange(next); };
  const group = (i, k, v) => edit((p) => { p.groups[i][k] = v; });
  const role = (i, j, k, v) => edit((p) => { p.groups[i].roles[j][k] = v; });
  const errorFor = (field) => result?.errors?.find((e) => e.field === field)?.message;
  const cat = indexCatalog(catalog);
  const props = { inputs, edit, group, role, cat, catalog, errorFor, result };
  const bodies = [Stores, UseCases, Video, Hours, Network, Costs];
  const missing = missingPerSection(result);
  const toggle = (i) => setOpen(open.includes(i) ? open.filter((x) => x !== i) : [...open, i]);
  return (
    <div className="split">
      <div>
        {SECTIONS.map((name, i) => {
          const Body = bodies[i];
          const isOpen = open.includes(i);
          return (
            <div className={`section${isOpen ? ' open' : ''}`} key={name}>
              <button className="head" aria-expanded={isOpen} onClick={() => toggle(i)}>
                <span className="step">{i + 1}</span>{name}
                <span className={`status ${missing[i] ? 'missing' : 'done'}`}>{missing[i] ? `missing ${missing[i]}` : 'complete'}</span>
              </button>
              {isOpen && (
                <div className="body">
                  <fieldset disabled={readOnly}><Body {...props} /></fieldset>
                  {i < SECTIONS.length - 1 && <div className="row"><button onClick={() => setOpen([...open.filter((x) => x !== i && x !== i + 1), i + 1])}>Next section</button></div>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <Summary result={result} savings={savings} view={view} currency={currency} />
    </div>
  );
}

const hasFace = (cat, r) => r.useCases.some((u) => cat.useCaseMap.get(u)?.face);
const isPaced = (cat, r) => roleSteps(cat, r).some((s) => cat.steps[s].kind !== 'frame');

function Stores({ inputs, edit, group, role, cat, errorFor }) {
  return (
    <>
      <div className="grid">
        <Field label="Project name" error={errorFor('projectName')}><input value={inputs.projectName} onChange={(e) => edit((p) => { p.projectName = e.target.value; })} /></Field>
        <Field label="Client" mark={markOf(inputs.client, 'Client A')}><input value={inputs.client || ''} onChange={(e) => edit((p) => { p.client = e.target.value; })} /></Field>
        <Field label="Calculation date"><input type="date" value={inputs.date} onChange={(e) => edit((p) => { p.date = e.target.value; })} /></Field>
        <Field label="Analysis period (months)" mark={markOf(inputs.months, 36)} error={errorFor('months')}><Num value={inputs.months} step="1" onChange={(v) => edit((p) => { p.months = v; })} /></Field>
      </div>
      {inputs.groups.map((g, i) => (
        <div className="card" key={i}>
          <div className="grid">
            <Field label="Store group name" error={errorFor(`groups.${i}.name`)}><input value={g.name} onChange={(e) => group(i, 'name', e.target.value)} /></Field>
            <Field label="Number of stores" error={errorFor(`groups.${i}.stores`)}><Num value={g.stores} step="1" onChange={(v) => group(i, 'stores', v)} /></Field>
            {inputs.groups.length > 1 && <Field label="Copy camera roles from"><Select value="" options={[['', 'choose…'], ...inputs.groups.map((x, k) => [String(k), x.name]).filter((_, k) => k !== i)]} onChange={(k) => k !== '' && group(i, 'roles', clone(inputs.groups[Number(k)].roles))} /></Field>}
          </div>
          <table className="inputs">
            <thead><tr><th>Camera role</th><th>Kind</th><th>Cameras per store</th><th>Scene width</th><th>Camera view</th><th /></tr></thead>
            <tbody>
              {g.roles.map((r, j) => {
                const preset = r.sceneWidth === null || r.sceneWidth === undefined ? '' : WIDTHS.some(([v]) => v === String(r.sceneWidth)) ? String(r.sceneWidth) : 'custom';
                return (
                  <tr key={j}>
                    <td><input value={r.name} onChange={(e) => role(i, j, 'name', e.target.value)} /><small className="error">{errorFor(`groups.${i}.roles.${j}.name`)}</small></td>
                    <td><Select value={r.kind} options={ROLE_KINDS} onChange={(v) => role(i, j, 'kind', v)} /></td>
                    <td><Num value={r.count} step="1" onChange={(v) => role(i, j, 'count', v)} /></td>
                    <td>
                      <Select value={preset} options={WIDTHS} onChange={(v) => role(i, j, 'sceneWidth', v === '' ? null : v === 'custom' ? 10 : Number(v))} />
                      {preset === 'custom' && <Num value={r.sceneWidth} onChange={(v) => role(i, j, 'sceneWidth', v)} />}
                    </td>
                    <td>{hasFace(cat, r) ? <Select value={r.view || 'unknown'} options={VIEWS} onChange={(v) => role(i, j, 'view', v)} /> : <small>only for face use cases</small>}</td>
                    <td><button disabled={g.roles.length < 2} onClick={() => edit((p) => p.groups[i].roles.splice(j, 1))}>Remove</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="row">
            <button onClick={() => edit((p) => p.groups[i].roles.push(newRole(`Role ${p.groups[i].roles.length + 1}`, 'custom', null)))}>Add camera role</button>
            {inputs.groups.length > 1 && <button onClick={() => edit((p) => p.groups.splice(i, 1))}>Remove this group</button>}
          </div>
        </div>
      ))}
      <button onClick={() => edit((p) => p.groups.push(newGroup(`Group ${p.groups.length + 1}`)))}>Add store group</button>
    </>
  );
}

function UseCases({ inputs, edit, role, catalog, errorFor, result }) {
  const [level, setLevel] = useState('1');
  const [chosen, setChosen] = useState({});
  const face = catalog.useCases.filter((u) => u.face).map((u) => u.id);
  // level 1 goes on every role; higher levels only on the ticked roles, the rest keep level 1
  const apply = () => edit((p) => p.groups.forEach((g, i) => g.roles.forEach((r, j) => {
    const keep = r.useCases.filter((u) => !face.includes(u) && u !== '8a');
    const add = level === '0' ? [] : level === '1' || !chosen[`${i}.${j}`] ? LEVELS[1] : LEVELS[level];
    r.useCases = [...new Set([...keep, ...add])];
    if (!r.useCases.length) r.useCases = ['2'];
  })));
  return (
    <>
      <div className="card">
        <h3>Face level helper</h3>
        <Field label="Level"><Select value={level} options={Object.entries(LEVEL_NAMES)} onChange={setLevel} /></Field>
        {Number(level) > 1 && (
          <div className="row">Roles that get this level:
            {inputs.groups.flatMap((g, i) => g.roles.map((r, j) => <Check key={`${i}.${j}`} label={`${g.name} / ${r.name}`} checked={chosen[`${i}.${j}`]} onChange={(v) => setChosen({ ...chosen, [`${i}.${j}`]: v })} />))}
          </div>
        )}
        <button onClick={apply}>Apply level</button>
      </div>
      {inputs.groups.some((g) => g.roles.some((r) => r.useCases.includes('6'))) && (
        <div className="card">
          <div className="grid"><Field label="Face list size (needed for face recognition)"><Num value={inputs.faceListSize} step="1" onChange={(v) => edit((p) => { p.faceListSize = v; })} /></Field></div>
          {result?.notices?.filter((n) => /face list/i.test(n)).map((n) => <small key={n}>{n}</small>)}
        </div>
      )}
      {inputs.groups.map((g, i) => (
        <div className="card" key={i}>
          <h3>{g.name}</h3>
          {g.roles.map((r, j) => (
            <div key={j} className="usecases">
              <b>{r.name}</b>
              {catalog.useCases.map((u) => (
                <Check key={u.id} label={`${u.id}. ${u.name}`} checked={r.useCases.includes(u.id)} onChange={(v) => role(i, j, 'useCases', v ? [...r.useCases, u.id] : r.useCases.filter((x) => x !== u.id))} />
              ))}
              <small className="error">{errorFor(`groups.${i}.roles.${j}.useCases`)}</small>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

function Video({ inputs, edit, role, cat, errorFor, result }) {
  const [all, setAll] = useState({ resolution: '1080p', codec: 'H.265', detector: 'small' });
  const face = inputs.groups.some((g) => g.roles.some((r) => hasFace(cat, r)));
  const check = (g, r) => {
    const row = result?.quality?.find((q) => q.group === g.name && q.role === r.name);
    if (!row) return null;
    const rank = { OK: 0, Marginal: 1, 'Not enough': 2 };
    const worst = row.uses.reduce((w, u) => (rank[u.verdict] > rank[w.verdict] ? u : w), row.uses[0]);
    if (!worst) return null;
    return (
      <>
        <span className={`pill ${worst.verdict === 'OK' ? 'OK' : worst.verdict === 'Marginal' ? 'Caution' : 'bad'}`}>{worst.verdict}</span>
        {worst.verdict !== 'OK' && <span className="inline-warn">{worst.name}{worst.fixes.length ? `: use ${worst.fixes.join(' or ')}` : ''}</span>}
        {row.belowFloor && <span className="inline-warn">Bitrate is below {row.floor} Mbps</span>}
      </>
    );
  };
  return (
    <>
      <div className="grid">
        <Field label="Analysis FPS (whole project)" mark={markOf(inputs.fps, 5)} error={errorFor('fps')}><Num value={inputs.fps} onChange={(v) => edit((p) => { p.fps = v; })} /></Field>
        <Field label="Face and person sampling every (seconds)" mark={markOf(inputs.sampling, 2)} error={errorFor('sampling')}><Num value={inputs.sampling ?? 2} onChange={(v) => edit((p) => { p.sampling = v; })} /></Field>
        {face && <Field label="Face detection runs on" mark={markOf(inputs.faceMode, 'frame')}><Select value={inputs.faceMode || 'frame'} options={[['frame', 'every analysed frame'], ['crop', 'person crops at the sampling interval']]} onChange={(v) => edit((p) => { p.faceMode = v; })} /></Field>}
      </div>
      <div className="card">
        <h3>Set every camera role at once</h3>
        <div className="row">
          Resolution <Select value={all.resolution} options={RESOLUTIONS} onChange={(v) => setAll({ ...all, resolution: v })} />
          Codec <Select value={all.codec} options={['H.265', 'H.264']} onChange={(v) => setAll({ ...all, codec: v })} />
          Detector <Select value={all.detector} options={SIZES} onChange={(v) => setAll({ ...all, detector: v })} />
          <button onClick={() => edit((p) => p.groups.forEach((g) => g.roles.forEach((r) => Object.assign(r, all))))}>Apply to all roles</button>
        </div>
      </div>
      {inputs.groups.map((g, i) => (
        <div className="card wide" key={i}>
          <h3>{g.name}</h3>
          <table className="inputs">
            <thead><tr><th>Role</th><th>Resolution</th><th>Codec</th><th>Stream Mbps</th><th>Recording stream</th><th>Camera FPS</th><th>Detector size</th><th>Picture check</th></tr></thead>
            <tbody>
              {g.roles.map((r, j) => {
                const usual = cat.a.bitrateDefault[r.resolution]?.[r.codec];
                const own = r.recordingBitrate !== null && r.recordingBitrate !== undefined;
                return (
                  <tr key={j}>
                    <td>{r.name}</td>
                    <td><Select value={r.resolution} options={RESOLUTIONS} onChange={(v) => role(i, j, 'resolution', v)} /></td>
                    <td><Select value={r.codec} options={['H.265', 'H.264']} onChange={(v) => role(i, j, 'codec', v)} /></td>
                    <td><Num value={r.bitrate} placeholder={`${usual}`} onChange={(v) => role(i, j, 'bitrate', v)} />{(r.bitrate === null || r.bitrate === undefined) && <small>assumed</small>}</td>
                    <td>
                      <Check label="different" checked={own} onChange={(v) => role(i, j, 'recordingBitrate', v ? (r.bitrate ?? usual) : null)} />
                      {own && <Num value={r.recordingBitrate} onChange={(v) => role(i, j, 'recordingBitrate', v)} />}
                    </td>
                    <td><Num value={r.cameraFps} onChange={(v) => role(i, j, 'cameraFps', v)} /><small className="error">{errorFor(`groups.${i}.roles.${j}.cameraFps`)}</small></td>
                    <td><Select value={r.detector} options={SIZES} onChange={(v) => role(i, j, 'detector', v)} /></td>
                    <td>{check(g, r)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}

function Hours({ inputs, edit, group, role, cat, errorFor, result }) {
  const [all, setAll] = useState(null);
  return (
    <>
      {result?.peakEqualsNormal && <p className="insight">Peak equals normal for this project, because there are no peak hours or no person-level step.</p>}
      {result?.confirmations?.map((c) => <p key={c} className="warn Caution">Please confirm: {c}</p>)}
      {inputs.groups.some((g) => g.roles.some((r) => isPaced(cat, r))) && (
        <div className="row">Most people in view, for every role <Num value={all} onChange={setAll} /><button disabled={!all} onClick={() => edit((p) => p.groups.forEach((g) => g.roles.forEach((r) => { r.capacity = all; })))}>Apply to all roles</button></div>
      )}
      {inputs.groups.map((g, i) => (
        <div className="card" key={i}>
          <h3>{g.name}</h3>
          <div className="grid">
            <Field label="Opening hours per day" mark={markOf(g.openingHours, 12)} error={errorFor(`groups.${i}.openingHours`)}><Num value={g.openingHours} onChange={(v) => group(i, 'openingHours', v)} /></Field>
            <Field label="Days open per month" mark={markOf(g.daysOpen, 30)} error={errorFor(`groups.${i}.daysOpen`)}><Num value={g.daysOpen} step="1" onChange={(v) => group(i, 'daysOpen', v)} /></Field>
            <Field label="Peak hours per day" mark={markOf(g.peakHours, 0)} error={errorFor(`groups.${i}.peakHours`)}><Num value={g.peakHours} onChange={(v) => group(i, 'peakHours', v)} /></Field>
            <Field label="Device powered hours" hint="empty = opening hours"><Num value={g.poweredHours} onChange={(v) => group(i, 'poweredHours', v)} /></Field>
            <Field label="Video recorded hours" hint="empty = opening hours"><Num value={g.recordedHours} onChange={(v) => group(i, 'recordedHours', v)} /></Field>
          </div>
          {g.roles.some((r) => isPaced(cat, r)) ? (
            <table className="inputs">
              <thead><tr><th>Role</th><th>Most people in view (normal)</th>{g.peakHours > 0 && <th>Most people in view (peak)</th>}</tr></thead>
              <tbody>
                {g.roles.map((r, j) => (isPaced(cat, r) ? (
                  <tr key={j}>
                    <td>{r.name}</td>
                    <td><Num value={r.capacity} placeholder={`${cat.a.assumedCapacity} (assumed)`} onChange={(v) => role(i, j, 'capacity', v)} /></td>
                    {g.peakHours > 0 && <td><Num value={r.capacityPeak} placeholder="same as normal" onChange={(v) => role(i, j, 'capacityPeak', v)} /></td>}
                  </tr>
                ) : null))}
              </tbody>
            </table>
          ) : <p><small>People per camera is not needed: no chosen use case here works person by person.</small></p>}
          <h4>Growth</h4>
          {g.growth.map((x, k) => (
            <div className="row" key={k}>
              From month <Num value={x.month} step="1" onChange={(v) => edit((p) => { p.groups[i].growth[k].month = v; })} />
              add stores <Num value={x.stores} step="1" onChange={(v) => edit((p) => { p.groups[i].growth[k].stores = v ?? 0; })} />
              {g.roles.map((r) => (
                <span key={r.name}>cameras per store in {r.name} <Num value={x.cameras?.[r.name]} step="1" onChange={(v) => edit((p) => { const c = sub(p.groups[i].growth[k], 'cameras'); if (v === null) delete c[r.name]; else c[r.name] = v; })} /></span>
              ))}
              <button onClick={() => edit((p) => p.groups[i].growth.splice(k, 1))}>Remove</button>
            </div>
          ))}
          <button onClick={() => edit((p) => (p.groups[i].growth ||= []).push({ month: 13, stores: 1 }))}>Add growth step</button>
        </div>
      ))}
    </>
  );
}

function Network({ inputs, edit, group, role, cat, result }) {
  const kept = inputs.videoKept !== 'none';
  const central = inputs.options.includes('central') || inputs.options.includes('hybrid');
  // which speed steps the ranked or waiting options actually need, per group
  const needed = (g) => {
    const set = new Set();
    for (const o of result?.ranked || []) for (const n of o.sizing.network || []) if (n.name === g.name && n.step) set.add(n.step);
    for (const o of result?.needsInput || []) for (const m of o.missing) {
      const hit = /^internet price at (\d+) Mbps \((.*)\)$/.exec(m);
      if (hit && hit[2] === g.name) set.add(Number(hit[1]));
    }
    return set;
  };
  const slow = (g) => [...new Set((result?.notPossible || []).flatMap((o) => o.reasons.filter((x) => x.code === 'WN-03' && x.text.startsWith(`${g.name}:`)).map((x) => `${o.name}: ${x.text.slice(g.name.length + 2)} ${x.fix || ''}`)))];
  return (
    <>
      <div className="grid">
        <Field label="Video kept"><Select value={inputs.videoKept} options={[['full', 'All video'], ['events', 'Events only'], ['none', 'No video']]} onChange={(v) => edit((p) => { p.videoKept = v; })} /></Field>
        {kept && <Field label="Retention (days)" error={result?.errors?.find((e) => e.field === 'retentionDays')?.message}><Num value={inputs.retentionDays} step="1" placeholder="required" onChange={(v) => edit((p) => { p.retentionDays = v; })} /></Field>}
        {kept && <Field label="Where video is kept"><Select value={inputs.storageLocation || 'automatic'} options={[['automatic', 'automatic (cheapest)'], ['local', 'in each store'], ['central', 'central site'], ['cloud', 'cloud']]} onChange={(v) => edit((p) => { p.storageLocation = v; })} /></Field>}
        {kept && <Field label="Events per camera per day" hint={inputs.videoKept === 'full' ? 'optional: lets savings try events only' : ''}><Num value={inputs.eventsPerDay} onChange={(v) => edit((p) => { p.eventsPerDay = v; })} /></Field>}
        {kept && <Field label="Clip length (seconds)"><Num value={inputs.clipSeconds} onChange={(v) => edit((p) => { p.clipSeconds = v; })} /></Field>}
        <Field label="How fast must results arrive"><Select value={inputs.delay || 'none'} options={[['none', 'No limit'], ['1min', 'Within 1 minute'], ['10s', 'Within 10 seconds'], ['2s', 'Within 2 seconds']]} onChange={(v) => edit((p) => { p.delay = v; })} /></Field>
        <Field label="Cameras can send RTSP/ONVIF streams"><Select value={inputs.streamsSupport || 'unknown'} options={['yes', 'no', 'unknown']} onChange={(v) => edit((p) => { p.streamsSupport = v; })} /></Field>
        {central && <Field label="Central site ingest capacity (Mbps)"><Num value={inputs.ingestMbps} onChange={(v) => edit((p) => { p.ingestMbps = v; })} /></Field>}
        {central && <Field label="Central site internet price per month (Rs)"><Num value={inputs.ingestMonthly} onChange={(v) => edit((p) => { p.ingestMonthly = v; })} /></Field>}
        {central && <Field label="Number of central sites" mark={markOf(inputs.centralSites, 1)}><Num value={inputs.centralSites ?? 1} step="1" min={1} onChange={(v) => edit((p) => { p.centralSites = v; })} /></Field>}
      </div>
      <Check label="Existing cameras can be reused" checked={inputs.camerasReusable !== false} onChange={(v) => edit((p) => { p.camerasReusable = v; })} />
      {inputs.groups.map((g, i) => (
        <div className="card" key={i}>
          <h3>{g.name}: internet per store</h3>
          <div className="grid">
            <Field label="Fastest upload available (Mbps)"><Num value={g.uploadMbps} onChange={(v) => group(i, 'uploadMbps', v)} /></Field>
            {cat.a.speedSteps.map((s) => <Field key={s} label={`Price per month, ${s} Mbps (Rs)`} hint={needed(g).has(s) ? 'suggested speed for your video' : ''}><Num value={g.internetPrices?.[s]} onChange={(v) => edit((p) => { const x = sub(p.groups[i], 'internetPrices'); if (v === null) delete x[s]; else x[s] = v; })} /></Field>)}
            <Field label="UPS price per store (Rs)"><Num value={g.upsPrice} onChange={(v) => group(i, 'upsPrice', v)} /></Field>
            <Field label="Backup link price per month (Rs)"><Num value={g.backupMonthly} onChange={(v) => group(i, 'backupMonthly', v)} /></Field>
          </div>
          {slow(g).map((t) => <span key={t} className="inline-warn bad">{t}</span>)}
          <div className="row">Events only is allowed for:
            {g.roles.map((r, j) => <Check key={j} label={r.name} checked={r.eventsOnlyAllowed} onChange={(v) => role(i, j, 'eventsOnlyAllowed', v)} />)}
          </div>
        </div>
      ))}
    </>
  );
}

function Costs({ inputs, edit, cat, catalog, result }) {
  const set = (path, v) => edit((p) => {
    const keys = path.split('.');
    const last = keys.pop();
    const at = keys.reduce((o, k) => sub(o, k), p);
    if (v === null) delete at[last]; else at[last] = v;
  });
  const get = (path) => path.split('.').reduce((o, k) => o?.[k], inputs);
  const F = ({ path, label, hint, placeholder }) => <Field label={label} hint={hint}><Num value={get(path)} placeholder={placeholder} onChange={(v) => set(path, v)} /></Field>;
  // percentages are stored as fractions
  const P = ({ path, label }) => <Field label={label}><Num min={-100} value={get(path) === undefined || get(path) === null ? null : Math.round(get(path) * 10000) / 100} placeholder="0" onChange={(v) => set(path, v === null ? null : v / 100)} /></Field>;
  const quotes = inputs.quotes || [];
  const names = catalog.options;
  const vendorOptions = ['aicamera', 'airecorder', 'open'].filter((o) => inputs.options.includes(o));
  const used = [...new Set(inputs.groups.flatMap((g) => g.roles.flatMap((r) => r.useCases)))];
  return (
    <>
      <div className="card">
        <h3>Options to compare</h3>
        <div className="row">{OPTION_IDS.map((o) => <Check key={o} label={names[o].name} checked={inputs.options.includes(o)} onChange={(v) => edit((p) => { p.options = v ? OPTION_IDS.filter((x) => p.options.includes(x) || x === o) : p.options.filter((x) => x !== o); })} />)}</div>
        {inputs.groups.length > 1 && (
          <>
            <h4>Mixed plan (one option per store group, optional)</h4>
            <div className="grid">{inputs.groups.map((g, i) => <Field key={i} label={g.name}><Select value={g.mixedOption || ''} options={[['', 'none'], ...inputs.options.map((o) => [o, names[o].name])]} onChange={(v) => edit((p) => { p.groups[i].mixedOption = v || null; })} /></Field>)}</div>
          </>
        )}
      </div>
      {(inputs.options.includes('instore') || inputs.options.includes('hybrid')) && (
        <div className="card">
          <h3>Device in each store</h3>
          <div className="grid">
            <Field label="Device" mark={markOf(inputs.devices?.instore, 'auto')}><Select value={inputs.devices?.instore || 'auto'} options={[['auto', 'automatic (cheapest that can do the job)'], ...catalog.hardware.filter((h) => h.type === 'edge').map((h) => [h.id, h.name])]} onChange={(v) => set('devices.instore', v)} /></Field>
            {catalog.hardware.filter((h) => h.type === 'edge' && (h.powerW === null || h.powerW === undefined)).map((h) => <div key={h.id}>{F({ path: `overrides.power.${h.id}`, label: `${h.name}: power (W)`, hint: 'needed before it can be offered' })}</div>)}
          </div>
        </div>
      )}
      <div className="card">
        <h3>Site and staff costs (Rs)</h3>
        <div className="grid">
          {F({ path: 'installationPerStore', label: 'Installation per store' })}
          {F({ path: 'staff.technicianSalary', label: 'Technician salary per month' })}
          {F({ path: 'staff.storesPerTechnician', label: 'Stores per technician', placeholder: '20' })}
          {F({ path: 'staff.cloudEngineerSalary', label: 'Cloud engineer salary per month' })}
          {F({ path: 'staff.cloudEngineerCount', label: 'Cloud engineers needed', placeholder: '0.5' })}
          {F({ path: 'electricity', label: 'Electricity per kWh', placeholder: `${priceOf(cat, {}, 'electricity')?.value} (assumed)` })}
          {P({ path: 'tax', label: 'Tax on hardware (%)' })}
          {P({ path: 'serviceTax', label: 'Tax on cloud and services (%)' })}
          {P({ path: 'discount', label: 'Discount on hardware (%)' })}
        </div>
        <h4>Yearly price change (%), for years 2 and 3</h4>
        <div className="grid">{['exchange', 'electricity', 'salaries', 'hardware', 'services'].map((k) => <div key={k}>{P({ path: `priceChange.${k}`, label: k === 'exchange' ? 'Exchange rate' : k[0].toUpperCase() + k.slice(1) })}</div>)}</div>
        <h4>Limits for savings suggestions</h4>
        <div className="grid">
          {F({ path: 'limits.minFps', label: 'Lowest FPS allowed' })}
          {F({ path: 'limits.minRetention', label: 'Lowest retention days allowed' })}
          {F({ path: 'limits.maxBudget', label: 'Maximum budget (Rs)' })}
          <Field label="Smallest detector allowed"><Select value={get('limits.minDetector') || ''} options={[['', 'any'], ...SIZES]} onChange={(v) => set('limits.minDetector', v || null)} /></Field>
        </div>
        <div className="grid">
          <Field label="Lowest stored video quality"><Select value={get('limits.storedQuality') || ''} options={[['', 'any'], ['full', 'full quality only']]} onChange={(v) => set('limits.storedQuality', v || null)} /></Field>
        </div>
        <div className="row">Storage places allowed:
          {[['local', 'in the store'], ['central', 'central site'], ['cloud', 'cloud']].map(([k, label]) => {
            const allowed = inputs.limits?.storageAllowed || ['local', 'central', 'cloud'];
            return <Check key={k} label={label} checked={allowed.includes(k)} onChange={(v) => { const next = v ? [...allowed, k] : allowed.filter((x) => x !== k); set('limits.storageAllowed', next.length === 0 || next.length === 3 ? null : next); }} />;
          })}
        </div>
        <Check label="Spot cloud instances allowed" checked={get('limits.spotAllowed') !== false} onChange={(v) => set('limits.spotAllowed', v)} />
      </div>
      <div className="card">
        <h3>Software and support per option (optional)</h3>
        <table className="inputs">
          <thead><tr><th>Option</th><th>Software, one time (Rs)</th><th>Support per month (Rs)</th></tr></thead>
          <tbody>{inputs.options.map((o) => <tr key={o}><td>{names[o].name}</td><td><Num value={inputs.software?.[o]} onChange={(v) => set(`software.${o}`, v)} /></td><td><Num value={inputs.support?.[o]} onChange={(v) => set(`support.${o}`, v)} /></td></tr>)}</tbody>
        </table>
      </div>
      <div className="card">
        <h3>Your prices (override the catalog, or fill missing ones)</h3>
        <table className="inputs">
          <thead><tr><th>Item</th><th>Catalog value</th><th>Tag and date</th><th>Your value</th></tr></thead>
          <tbody>
            {catalog.prices.map((x) => (
              <tr key={x.id}>
                <td>{x.item}</td>
                <td>{x.value === null ? 'needs price' : `${num(x.value, 3)} ${x.currency || ''}`}</td>
                <td>{x.value === null ? '' : `${x.tag}, ${x.date}`}</td>
                <td><Num value={inputs.overrides?.prices?.[x.id]} onChange={(v) => set(`overrides.prices.${x.id}`, v)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <h4>Vendor quotes</h4>
        {quotes.map((q, i) => (
          <div className="row" key={i}>
            <Select value={q.itemId} options={catalog.prices.filter((x) => x.id !== 'fx').map((x) => [x.id, x.item])} onChange={(v) => edit((p) => { p.quotes[i].itemId = v; })} />
            price <Num value={q.price} onChange={(v) => edit((p) => { p.quotes[i].price = v; })} />
            quantity <Num value={q.quantity} step="1" onChange={(v) => edit((p) => { p.quotes[i].quantity = v; })} />
            date <input type="date" value={q.date || ''} onChange={(e) => edit((p) => { p.quotes[i].date = e.target.value; })} />
            valid until <input type="date" value={q.validUntil || ''} onChange={(e) => edit((p) => { p.quotes[i].validUntil = e.target.value; })} />
            vendor <input value={q.vendor || ''} onChange={(e) => edit((p) => { p.quotes[i].vendor = e.target.value; })} />
            tax included <Select value={q.taxIncluded || 'unknown'} options={['yes', 'no', 'unknown']} onChange={(v) => edit((p) => { p.quotes[i].taxIncluded = v; })} />
            <button onClick={() => edit((p) => p.quotes.splice(i, 1))}>Remove</button>
          </div>
        ))}
        <button onClick={() => edit((p) => (p.quotes ||= []).push({ itemId: 'orin-kit', price: null, date: p.date, taxIncluded: 'unknown' }))}>Add quote</button>
      </div>
      <div className="card">
        <h3>Products you want to compare</h3>
        {inputs.options.includes('central') && <><h4>Central server</h4><div className="grid">{F({ path: 'products.centralServer.price', label: 'GPUs and server price (Rs)', hint: 'price of one GPU with its share of the server' })}{F({ path: 'products.centralServer.gpusPerServer', label: 'GPUs per server' })}{F({ path: 'products.centralServer.hostPrice', label: 'Host price without GPUs (Rs)' })}{F({ path: 'products.centralServer.powerW', label: 'Power (W)' })}</div></>}
        {['aicamera', 'airecorder', 'open'].filter((o) => inputs.options.includes(o)).map((o) => {
          const key = { aicamera: 'aiCamera', airecorder: 'aiRecorder', open: 'openPlatform' }[o];
          return <div key={o}><h4>{names[o].name}</h4><div className="grid">{F({ path: `products.${key}.price`, label: 'Unit price (Rs)' })}{F({ path: `products.${key}.channels`, label: 'Cameras per unit', hint: o === 'aicamera' ? 'one camera = 1' : '' })}{F({ path: `products.${key}.powerW`, label: 'Power (W)' })}{o === 'open' && F({ path: `products.${key}.platformPrice`, label: 'Platform price (Rs)' })}</div></div>;
        })}
        {vendorOptions.length > 0 && used.length > 0 && (
          <>
            <h4>What does the vendor say the product can do?</h4>
            <table className="inputs">
              <thead><tr><th>Use case</th>{vendorOptions.map((o) => <th key={o}>{names[o].name}</th>)}</tr></thead>
              <tbody>{used.map((u) => <tr key={u}><td>{cat.useCaseMap.get(u)?.name}</td>{vendorOptions.map((o) => <td key={o}><Select value={inputs.vendorSpec?.[o]?.[u] || ''} options={[['', 'not checked'], ['Y', 'yes'], ['N', 'no']]} onChange={(v) => set(`vendorSpec.${o}.${u}`, v || null)} /></td>)}</tr>)}</tbody>
            </table>
          </>
        )}
      </div>
      <details className="card">
        <summary>Advanced: sizing assumptions and your own measurements</summary>
        <div className="grid">
          {F({ path: 'overhead', label: 'Processing overhead', placeholder: '1.3' })}
          {F({ path: 'utilisation', label: 'Highest device use', placeholder: '0.7' })}
          {F({ path: 'batching', label: 'Batching factor', placeholder: '1' })}
        </div>
        <h4>Assumptions, for this project only</h4>
        <table className="inputs">
          <thead><tr><th>Assumption</th><th>Catalog value</th><th>Yours</th></tr></thead>
          <tbody>
            {catalog.assumptions.filter((a) => typeof a.value === 'number').map((a) => (
              <tr key={a.id}><td>{a.label || a.id}</td><td>{a.value}</td><td><Num value={inputs.overrides?.assumptions?.[a.id]} onChange={(v) => set(`overrides.assumptions.${a.id}`, v)} /></td></tr>
            ))}
          </tbody>
        </table>
        <h4>Measured times</h4>
        <p>Measured time per frame or item in milliseconds. Leave empty to use the catalog.</p>
        <table className="inputs">
          <thead><tr><th>Step, size, device</th><th>Catalog (ms)</th><th>Yours (ms)</th></tr></thead>
          <tbody>
            {[...new Map(catalog.benchmarks.map((b) => [`${b.step}|${b.step === 'detector' ? b.model : ''}|${b.device}`, b])).entries()].map(([key, b]) => (
              <tr key={key}>
                <td>{b.step} {b.model} on {b.device}</td><td>{b.ms} ({b.tag})</td>
                <td><Num value={inputs.overrides?.benchmarks?.[key]} onChange={(v) => edit((p) => { const x = sub(sub(p, 'overrides'), 'benchmarks'); if (v === null) delete x[key]; else x[key] = v; })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      {result?.needsInput?.length > 0 && <div className="card"><h3>Still missing</h3><ul>{result.needsInput.map((o) => <li key={o.option}><b>{o.name}:</b> {o.missing.join(', ')}</li>)}</ul></div>}
    </>
  );
}
