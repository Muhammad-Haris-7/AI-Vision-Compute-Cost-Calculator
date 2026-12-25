// All charts are plain SVG. Each has the same numbers as a table ("show data").
import { useState } from 'react';
import { money, num, short } from './format.js';

const W = 900;
const CATEGORY = {
  hardware: ['Hardware', '#0072B2'], installation: ['Installation', '#56B4E9'], power: ['Power', '#F0E442'], maintenance: ['Maintenance', '#009E73'],
  staff: ['Staff', '#E69F00'], cloud: ['Cloud compute', '#CC79A7'], internet: ['Internet', '#D55E00'], storage: ['Storage', '#7A6F9B'], other: ['Other', '#888888'],
};
const VERDICT = { OK: '#009E73', Marginal: '#E69F00', 'Not enough': '#D55E00' };

export function Chart({ code, title, table, children }) {
  const [show, setShow] = useState(false);
  return (
    <figure className="chart" data-chart={code}>
      <figcaption>
        <span>{code} {title}</span>
        <button className="link" onClick={() => setShow(!show)}>{show ? 'Hide data' : 'Show data'}</button>
      </figcaption>
      {children}
      {show && <Table head={table.head} rows={table.rows} />}
    </figure>
  );
}

export const Table = ({ head, rows }) => (
  <table>
    <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
  </table>
);

const Svg = ({ h, children, label }) => (
  <svg viewBox={`0 0 ${W} ${h}`} width="100%" role="img" aria-label={label} fontFamily="Helvetica, Arial, sans-serif" fontSize="12" fill="#1d2430">{children}</svg>
);
const Text = ({ x, y, anchor = 'start', children, ...p }) => <text x={x} y={y} textAnchor={anchor} {...p}>{children}</text>;
const Legend = ({ items, y }) => items.map(([label, colour], i) => (
  <g key={label} transform={`translate(${120 + (i % 4) * 190},${y + Math.floor(i / 4) * 18})`}>
    <rect width="11" height="11" fill={colour} /><Text x={16} y={10}>{label}</Text>
  </g>
));

/** G-01: expected cost per option with its best-to-worst range. */
export function RankingChart({ ranked, view, options, cur, fx }) {
  const max = Math.max(...ranked.map((o) => o.years[view].worst), 1);
  const x = (v) => 170 + (v / max) * 590;
  return (
    <Chart code="G-01" title="Cost ranking" table={{ head: ['Option', 'Best', 'Expected', 'Worst'], rows: ranked.map((o) => [o.name, money(o.years[view].best, cur, fx), money(o.years[view].expected, cur, fx), money(o.years[view].worst, cur, fx)]) }}>
      <Svg h={ranked.length * 34 + 10} label="Cost ranking with ranges">
        {ranked.map((o, i) => {
          const y = i * 34 + 8;
          const v = o.years[view];
          return (
            <g key={o.option}>
              <Text x={160} y={y + 15} anchor="end">{o.name}</Text>
              <rect x={170} y={y} width={x(v.expected) - 170} height={22} fill={options[o.option].colour} />
              <path d={`M${x(v.best)} ${y + 11}H${x(v.worst)}M${x(v.best)} ${y + 5}v12M${x(v.worst)} ${y + 5}v12`} stroke="#1d2430" strokeWidth="1.5" fill="none" />
              <Text x={x(v.worst) + 8} y={y + 15}>{short(cur === 'USD' ? v.expected / fx : v.expected)}</Text>
            </g>
          );
        })}
      </Svg>
    </Chart>
  );
}

/** G-02: cost lines stacked by category. */
export function BreakdownChart({ ranked, view, cur, fx }) {
  const sums = ranked.map((o) => Object.fromEntries(Object.keys(CATEGORY).map((c) => [c, o.lines.filter((l) => l.category === c).reduce((s, l) => s + l.amounts[view], 0)])));
  const used = Object.keys(CATEGORY).filter((c) => sums.some((s) => s[c] > 0));
  const max = Math.max(...ranked.map((o) => o.years[view].worst), 1);
  const h = ranked.length * 34 + 8;
  return (
    <Chart code="G-02" title="Cost breakdown" table={{ head: ['Option', ...used.map((c) => CATEGORY[c][0]), 'Total range'], rows: ranked.map((o, i) => [o.name, ...used.map((c) => money(sums[i][c], cur, fx)), `${money(o.years[view].best, cur, fx)} to ${money(o.years[view].worst, cur, fx)}`]) }}>
      <Svg h={h + 6 + Math.ceil(used.length / 4) * 18} label="Cost breakdown">
        {ranked.map((o, i) => {
          let at = 170;
          return (
            <g key={o.option}>
              <Text x={160} y={i * 34 + 23} anchor="end">{o.name}</Text>
              {used.map((c) => {
                const w = (sums[i][c] / max) * 700;
                const r = <rect key={c} x={at} y={i * 34 + 8} width={w} height={22} fill={CATEGORY[c][1]} stroke="#fff" />;
                at += w;
                return r;
              })}
              <path d={`M${170 + (o.years[view].best / max) * 700} ${i * 34 + 19}H${170 + (o.years[view].worst / max) * 700}m0 -6v12M${170 + (o.years[view].best / max) * 700} ${i * 34 + 13}v12`} stroke="#1d2430" strokeWidth="1.5" fill="none" />
            </g>
          );
        })}
        <Legend items={used.map((c) => CATEGORY[c])} y={h + 6} />
      </Svg>
    </Chart>
  );
}

/** G-03: cumulative expected cost month by month, with crossover points marked. */
export function OverTimeChart({ ranked, options, months, cur, fx }) {
  const n = months;
  const max = Math.max(...ranked.map((o) => o.cumulative[n - 1] ?? 0), 1);
  const x = (i) => 70 + (i / Math.max(n - 1, 1)) * 800;
  const y = (v) => 260 - (v / max) * 240;
  const crosses = [];
  for (let a = 0; a < ranked.length; a++) for (let b = a + 1; b < ranked.length; b++) {
    const p = ranked[a].cumulative;
    const q = ranked[b].cumulative;
    for (let i = 1; i < n; i++) if ((p[i - 1] - q[i - 1]) * (p[i] - q[i]) < 0) crosses.push({ i, v: p[i], text: `month ${i + 1}` });
  }
  const marks = [...new Set([...(n <= 12 ? [0, 5] : []), 11, 23, 35, n - 1])].filter((i) => i < n);
  return (
    <Chart code="G-03" title="Cost over time" table={{ head: ['Month', ...ranked.map((o) => o.name)], rows: marks.map((i) => [i + 1, ...ranked.map((o) => money(o.cumulative[i], cur, fx))]) }}>
      <Svg h={292 + Math.ceil(ranked.length / 4) * 18} label="Cumulative cost over time">
        {[0, 0.25, 0.5, 0.75, 1].map((k) => <g key={k}><path d={`M70 ${y(max * k)}H870`} stroke="#ddd" /><Text x={62} y={y(max * k) + 4} anchor="end">{short(cur === 'USD' ? (max * k) / fx : max * k)}</Text></g>)}
        {marks.map((i) => <Text key={i} x={x(i)} y={276} anchor="middle">month {i + 1}</Text>)}
        {ranked.map((o) => <polyline key={o.option} fill="none" stroke={options[o.option].colour} strokeWidth="2.5" points={o.cumulative.slice(0, n).map((v, i) => `${x(i)},${y(v)}`).join(' ')} />)}
        {crosses.map((c, k) => <g key={k}><circle cx={x(c.i)} cy={y(c.v)} r="4" fill="#fff" stroke="#1d2430" /><Text x={x(c.i) + 6} y={y(c.v) - 6}>{c.text}</Text></g>)}
        <Legend items={ranked.map((o) => [o.name, options[o.option].colour])} y={288} />
      </Svg>
    </Chart>
  );
}

/** G-04: the current plan, then each lever of the cheapest plan applied in turn. */
export function WaterfallChart({ steps, cur, fx }) {
  const max = Math.max(...steps.map((s) => s.total), 1);
  return (
    <Chart code="G-04" title="Savings waterfall" table={{ head: ['Step', 'Total after step'], rows: steps.map((s) => [s.label, money(s.total, cur, fx)]) }}>
      <Svg h={steps.length * 34 + 10} label="Savings waterfall">
        {steps.map((s, i) => {
          const y = i * 34 + 8;
          const prev = i ? steps[i - 1].total : s.total;
          const from = 260 + (s.total / max) * 540;
          return (
            <g key={s.label}>
              <Text x={252} y={y + 15} anchor="end">{s.label}</Text>
              <rect x={260} y={y} width={(s.total / max) * 540} height={22} fill="#0072B2" />
              {prev > s.total && <rect x={from} y={y} width={((prev - s.total) / max) * 540} height={22} fill="#009E73" opacity="0.45" />}
              <Text x={260 + (Math.max(prev, s.total) / max) * 540 + 8} y={y + 15}>{short(cur === 'USD' ? s.total / fx : s.total)}</Text>
            </g>
          );
        })}
      </Svg>
    </Chart>
  );
}

/** G-05: pixels per metre against what each use case needs, one panel per camera role. */
export function QualityChart({ rows, okFactor }) {
  const max = Math.max(400, ...rows.flatMap((r) => r.uses.map((u) => Math.max(u.pxPerM, u.min * okFactor)))) * 1.05;
  const x = (v) => 260 + (v / max) * 500;
  let y = 6;
  const panels = rows.map((r) => {
    const top = y;
    y += 22 + r.uses.length * 22;
    return { r, top };
  });
  return (
    <Chart code="G-05" title="Video quality per camera role" table={{ head: ['Role', 'Use case', 'px/m', 'Range if width unknown', 'Minimum', 'OK from', 'Verdict', 'Fix'], rows: rows.flatMap((r) => r.uses.map((u) => [`${r.group} / ${r.role}`, u.name, num(u.pxPerM, 1), u.range ? `${num(u.range.low, 0)} to ${num(u.range.high, 0)}` : '—', u.min, u.min * okFactor, u.verdict, u.fixes.join(' or ') || '—'])) }}>
      <Svg h={y + 6} label="Video quality per camera role">
        {panels.map(({ r, top }) => (
          <g key={r.group + r.role}>
            <Text x={6} y={top + 14} fontWeight="bold">{r.group} / {r.role}{r.assumedWidth ? ' (width assumed)' : ''}</Text>
            {r.uses.map((u, i) => {
              const yy = top + 20 + i * 22;
              return (
                <g key={u.useCase}>
                  <Text x={252} y={yy + 13} anchor="end">{u.name}</Text>
                  <rect x={x(0)} y={yy} width={x(u.min) - x(0)} height={17} fill="#D55E00" opacity="0.14" />
                  <rect x={x(u.min)} y={yy} width={x(u.min * okFactor) - x(u.min)} height={17} fill="#E69F00" opacity="0.18" />
                  <rect x={x(u.min * okFactor)} y={yy} width={x(max) - x(u.min * okFactor)} height={17} fill="#009E73" opacity="0.12" />
                  <rect x={x(0)} y={yy + 5} width={x(u.pxPerM) - x(0)} height={7} fill={VERDICT[u.verdict]} />
                  {u.range && <path d={`M${x(Math.min(u.range.low, max))} ${yy + 8.5}H${x(Math.min(u.range.high, max))}m0 -5v10M${x(Math.min(u.range.low, max))} ${yy + 3.5}v10`} stroke="#1d2430" fill="none" />}
                  <Text x={768} y={yy + 13}>{num(u.pxPerM, 1)} {u.verdict}</Text>
                </g>
              );
            })}
          </g>
        ))}
      </Svg>
    </Chart>
  );
}

/** G-06: devices at normal and peak hours, and how busy they are. */
export function LoadChart({ ranked }) {
  const rows = ranked.flatMap((o) => {
    const s = o.sizing;
    if (s.instances !== undefined) return [{ label: `${o.name}: cloud instances`, normal: s.instances, peak: s.peakInstances, busy: s.busy }];
    if (s.groups) return s.groups.map((g) => ({ label: `${o.name}: ${g.name} (per store)`, normal: g.perStoreNormal, peak: g.perStorePeak, busy: g.busy }));
    if (s.gpus !== undefined) return [{ label: `${o.name}: GPUs`, normal: s.gpus, peak: s.gpus, busy: s.busy }];
    return [{ label: `${o.name}: units`, normal: s.devices, peak: s.devices, busy: null }];
  });
  const max = Math.max(...rows.map((r) => r.peak), 1);
  return (
    <Chart code="G-06" title="Load and devices" table={{ head: ['Where', 'Normal', 'Peak', 'Busy at peak'], rows: rows.map((r) => [r.label, r.normal, r.peak, r.busy === null ? '—' : `${Math.round(r.busy * 100)}%`]) }}>
      <Svg h={rows.length * 36 + 36} label="Devices at normal and peak">
        {rows.map((r, i) => (
          <g key={r.label}>
            <Text x={292} y={i * 36 + 22} anchor="end">{r.label}</Text>
            <rect x={300} y={i * 36 + 6} width={(r.normal / max) * 450} height={12} fill="#0072B2" />
            <rect x={300} y={i * 36 + 20} width={(r.peak / max) * 450} height={12} fill="#E69F00" />
            <Text x={308 + (r.peak / max) * 450} y={i * 36 + 24}>{r.normal} / {r.peak}{r.busy === null ? '' : `, ${Math.round(r.busy * 100)}% busy`}</Text>
          </g>
        ))}
        <Legend items={[['Normal', '#0072B2'], ['Peak', '#E69F00']]} y={rows.length * 36 + 12} />
      </Svg>
    </Chart>
  );
}

/** G-07: share of each option's cost that rests on quotes and official prices, or on assumptions. */
export function SolidChart({ ranked }) {
  return (
    <Chart code="G-07" title="Solid versus assumed cost" table={{ head: ['Option', 'Solid', 'Assumed', 'Confidence'], rows: ranked.map((o) => [o.name, `${Math.round((1 - o.assumedShare) * 100)}%`, `${Math.round(o.assumedShare * 100)}%`, o.confidence]) }}>
      <Svg h={ranked.length * 34 + 36} label="Solid versus assumed cost">
        {ranked.map((o, i) => (
          <g key={o.option}>
            <Text x={160} y={i * 34 + 23} anchor="end">{o.name}</Text>
            <rect x={170} y={i * 34 + 8} width={(1 - o.assumedShare) * 560} height={22} fill="#0072B2" />
            <rect x={170 + (1 - o.assumedShare) * 560} y={i * 34 + 8} width={o.assumedShare * 560} height={22} fill="#E69F00" />
            <Text x={740} y={i * 34 + 23}>{o.confidence} confidence</Text>
          </g>
        ))}
        <Legend items={[['Quote or official', '#0072B2'], ['Assumed or list', '#E69F00']]} y={ranked.length * 34 + 14} />
      </Svg>
    </Chart>
  );
}

/** G-08: what moves the total when an input changes by 20%. */
export function TornadoChart({ rows, cur, fx }) {
  if (!rows.length) return null;
  const max = Math.max(...rows.flatMap((r) => [Math.abs(r.low), Math.abs(r.high)]), 1);
  return (
    <Chart code="G-08" title="Sensitivity: each input moved by 20%" table={{ head: ['Input', '-20%', '+20%'], rows: rows.map((r) => [r.name, money(r.low, cur, fx), money(r.high, cur, fx)]) }}>
      <Svg h={rows.length * 26 + 36} label="Sensitivity">
        <path d={`M500 0V${rows.length * 26 + 6}`} stroke="#999" />
        {rows.map((r, i) => (
          <g key={r.name}>
            <Text x={170} y={i * 26 + 20} anchor="end">{r.name}</Text>
            {[[r.low, '#56B4E9'], [r.high, '#D55E00']].map(([v, colour], k) => <rect key={k} x={v < 0 ? 500 + (v / max) * 310 : 500} y={i * 26 + 6} width={(Math.abs(v) / max) * 310} height={19} fill={colour} opacity="0.85" />)}
            <Text x={820} y={i * 26 + 20}>{short(cur === 'USD' ? r.swing / fx : r.swing)} swing</Text>
          </g>
        ))}
        <Legend items={[['-20%', '#56B4E9'], ['+20%', '#D55E00']]} y={rows.length * 26 + 14} />
      </Svg>
    </Chart>
  );
}

/** G-09: the chosen option at each video quality preset. */
export function QualityCostChart({ data, view, cur, fx }) {
  const rows = [data.current, ...data.presets];
  const max = Math.max(...rows.map((r) => r.worst || 0), 1);
  const cell = (r, k) => (r.status === 'ok' ? money(r[k], cur, fx) : r.status);
  return (
    <>
      <Chart code="G-09" title="Quality versus cost" table={{ head: ['Setting', 'Bitrate (Mbps)', 'Internet step', 'Internet', 'Storage GB', 'Storage', 'Compute and other', 'Total', 'Difference', 'Verdicts'], rows: rows.map((r) => [r.label, r.bitrates.join(', '), r.steps?.join(', ') || '—', cell(r, 'internet'), r.status === 'ok' ? num(r.storageGB) : '—', cell(r, 'storage'), cell(r, 'compute'), cell(r, 'total'), r.difference === undefined ? '—' : money(r.difference, cur, fx), r.verdicts.map((v) => `${v.name}: ${v.verdict}`).join('; ')]) }}>
        <Svg h={rows.length * 34 + 10} label="Quality versus cost">
          {rows.map((r, i) => {
            const y = i * 34 + 8;
            const worst = r.verdicts.reduce((w, v) => (v.verdict === 'Not enough' || (v.verdict === 'Marginal' && w === 'OK') ? v.verdict : w), 'OK');
            return (
              <g key={r.label}>
                <Text x={90} y={y + 15} anchor="end">{r.label}</Text>
                {r.status === 'ok' ? <rect x={100} y={y} width={(r.total / max) * 580} height={22} fill="#0072B2" /> : null}
                {r.status === 'ok' ? <path d={`M${100 + (r.best / max) * 580} ${y + 11}H${100 + (r.worst / max) * 580}m0 -6v12M${100 + (r.best / max) * 580} ${y + 5}v12`} stroke="#1d2430" strokeWidth="1.5" fill="none" /> : null}
                <Text x={r.status === 'ok' ? 108 + (r.worst / max) * 580 : 108} y={y + 15}>{r.status === 'ok' ? short(cur === 'USD' ? r.total / fx : r.total) : r.status}</Text>
                <circle cx={790} cy={y + 11} r="6" fill={VERDICT[worst]} /><Text x={802} y={y + 15}>{worst}</Text>
              </g>
            );
          })}
        </Svg>
      </Chart>
      {data.insight && <p className="insight">{data.insight}</p>}
      <small>Verdicts use the current view of {view === 'total' ? 'the whole period' : `year ${view}`} for cost. The dot shows the weakest verdict.</small>
    </>
  );
}
