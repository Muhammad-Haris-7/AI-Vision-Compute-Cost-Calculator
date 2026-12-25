// Architecture schematic of the entered system for one option (spec 13.5).
import { useState } from 'react';
import { money, num } from './format.js';

const cut = (s, n = 29) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// same default bitrates as the catalog table (spec 18.3)
const DEFAULT_MBPS = { '720p': { 'H.264': 2, 'H.265': 1 }, '1080p': { 'H.264': 4, 'H.265': 2 }, '4MP': { 'H.264': 6, 'H.265': 3 }, '4K': { 'H.264': 12, 'H.265': 6 } };
const catalogMbps = (r) => DEFAULT_MBPS[r.resolution][r.codec];

export function diagramBlocks(result, o, cur, fx) {
  const input = o.input;
  const s = o.sizing;
  const g = input.groups[0];
  const amount = (test) => money(o.lines.filter(test).reduce((t, l) => t + l.amounts['3'], 0), cur, fx);
  const warned = (...codes) => o.warnings.some((w) => codes.includes(w.code) && w.severity !== 'Note');
  const edge = o.option === 'instore' || o.option === 'hybrid' ? [`${s.devices} × ${s.device}`, amount((l) => ['hardware', 'installation'].includes(l.category))]
    : ['aicamera', 'airecorder', 'open'].includes(o.option) ? [`${s.devices} × ${o.name} unit`, amount((l) => ['hardware', 'installation'].includes(l.category))]
      : ['No AI device in the store'];
  const net = (s.network || []).length
    ? s.network.slice(0, 3).map((n) => `${n.name}: ${n.needed.toFixed(1)} of ${n.available} Mbps`).concat([amount((l) => l.category === 'internet')])
    : ['No video leaves the store'];
  const processing = s.instances !== undefined ? [`${s.instances} cloud instances`, `${s.peakInstances} at peak`, amount((l) => l.key === 'compute')]
    : s.gpus !== undefined ? [`${s.gpus} GPUs, ${s.servers} servers`, 'Central site']
      : ['In the store'];
  const storage = o.storageWhere ? [`${num(s.storageGB)} GB`, `${input.retentionDays} days, ${o.storageWhere}`, s.disks ? `${s.disks} disks` : '', amount((l) => l.category === 'storage')].filter(Boolean) : ['No video kept'];
  return [
    { title: 'Cameras', lines: [`${g.name}: ${g.stores} stores`, ...g.roles.slice(0, 4).map((r) => `${r.count} × ${r.name}, ${r.resolution}, ${r.bitrate ?? catalogMbps(r)} Mbps`), ...(input.groups.length > 1 ? [`+ ${input.groups.slice(1).reduce((t, x) => t + x.stores, 0)} stores in other groups`] : [])], warn: warned('WN-06', 'WN-08', 'WN-23') },
    { title: 'Store edge', lines: edge, warn: warned('WN-04', 'WN-09') },
    { title: 'Network', lines: net, warn: warned('WN-03', 'WN-25') },
    { title: 'Processing', lines: processing, warn: warned('WN-05', 'WN-10', 'WN-24') },
    { title: 'Storage', lines: storage, warn: warned('WN-27', 'WN-11') },
    { title: 'Results', lines: ['Dashboards for', input.client], warn: warned('WN-21', 'WN-22') },
  ];
}

export function Diagram({ result, option, cur, fx, id = 'diagram' }) {
  const [open, setOpen] = useState(null);
  const blocks = diagramBlocks(result, option, cur, fx);
  return (
    <div>
      <svg id={id} viewBox="0 0 1120 210" width="100%" role="img" aria-label="Architecture schematic" fontFamily="Helvetica, Arial, sans-serif" fontSize="11" fill="#1d2430">
        <rect width="1120" height="210" fill="#ffffff" />
        <text x="10" y="18" fontSize="13" fontWeight="bold">{option.name}: schematic only. Not a wiring or installation plan.</text>
        {blocks.map((b, i) => (
          <g key={b.title} onClick={() => setOpen(open === i ? null : i)} style={{ cursor: 'pointer' }}>
            <rect x={10 + i * 185} y="34" width="160" height="160" rx="8" fill="#f4f9fb" stroke={b.warn ? '#D55E00' : '#0a5c87'} strokeWidth={b.warn ? 2 : 1} />
            <text x={20 + i * 185} y="55" fontWeight="bold" fontSize="12">{b.title}</text>
            {b.warn && <g><path d={`M${152 + i * 185} 42l10 17h-20z`} fill="#E69F00" /><text x={152 + i * 185} y="57" textAnchor="middle" fontSize="10" fontWeight="bold">!</text></g>}
            {b.lines.slice(0, 7).map((l, j) => <text key={j} x={20 + i * 185} y={78 + j * 17}>{cut(l)}</text>)}
            {i < blocks.length - 1 && <path d={`M${172 + i * 185} 114h16m-6-5l6 5l-6 5`} stroke="#44546a" strokeWidth="2" fill="none" />}
          </g>
        ))}
      </svg>
      {open !== null && <div className="card"><b>{blocks[open].title}</b><ul>{blocks[open].lines.map((l, i) => <li key={i}>{l}</li>)}</ul></div>}
    </div>
  );
}

export function downloadSvgImage(id, name) {
  const svg = document.getElementById(id);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
