// Screen 5: one option in full.
import { money, viewName, rs, YEAR_NOTE } from '../format.js';
import { Warnings } from '../ui.jsx';
import { Table, QualityChart } from '../charts.jsx';
import { Diagram, downloadSvgImage } from '../Diagram.jsx';

const sizingRows = (o) => {
  const s = o.sizing;
  const at = (x) => (x ? x.devices ?? x.instances ?? x.gpus : undefined);
  const range = at(o.sizingBest) !== undefined && at(o.sizingWorst) !== undefined ? [['Devices with best and worst step times', `${at(o.sizingBest)} to ${at(o.sizingWorst)}`]] : [];
  return [...base(s), ...range];
};
const base = (s) => {
  if (s.instances !== undefined) return [['Cloud instances', s.instances], ['Before rounding, at peak', s.raw.toFixed(2)], ['At peak', s.peakInstances], ['Instance hours per month', Math.round(s.instanceHours)], ['Busy at peak', `${Math.round(s.busy * 100)}%`]];
  if (s.groups) return [['Device', s.device], ['Devices in total', s.devices], ...s.groups.flatMap((g) => [[`${g.name}: devices per store (normal / peak)`, `${g.perStoreNormal} / ${g.perStorePeak}`], [`${g.name}: before rounding`, `${g.raw.toFixed(2)} → ${g.perStorePeak}`], [`${g.name}: busy at peak`, `${Math.round(g.busy * 100)}%`], ...(g.idleOffPeak ? [[`${g.name}: devices idle outside peak hours`, g.idleOffPeak]] : [])])];
  if (s.gpus !== undefined) return [['GPUs', s.gpus], ['Before rounding', s.raw.toFixed(2)], ['Servers', s.servers], ['Central sites', s.sites], ['Busy at peak', `${Math.round(s.busy * 100)}%`]];
  return [['Units', s.devices]];
};

export default function OptionDetail({ result, catalog, view, currency, optionId, setOptionId, go }) {
  if (!result.ran || !result.ranked.length) return <p>No ranked option to show.</p>;
  const o = result.ranked.find((x) => x.option === optionId) || result.ranked[0];
  const fx = result.fx.value;
  const m = (n) => money(n, currency, fx);
  const { months } = result.input;
  const views = months === 36 ? ['1', '2', '3'] : ['1', '2', '3', 'total'];
  return (
    <section>
      <div className="row">
        <label>Option <select value={o.option} onChange={(e) => setOptionId(e.target.value)}>{result.ranked.map((x) => <option key={x.option} value={x.option}>{x.name}</option>)}</select></label>
        <span className="grow" />
        <button className="primary" onClick={() => { setOptionId(o.option); go('plan'); }}>Create build plan</button>
      </div>
      <h2>{o.name}: {m(o.years[view].expected)} over {viewName(view, months)}</h2>
      <p>Best {m(o.years[view].best)}, worst {m(o.years[view].worst)}. {o.confidence} confidence ({Math.round(o.assumedShare * 100)}% of the cost rests on assumed or list values). One-time cost {m(o.oneTime)}.</p>
      {result.peakEqualsNormal && <p className="insight">Peak equals normal for this project.</p>}
      <Warnings list={o.warnings} />

      <h3>Cost lines</h3>
      <Table head={['Line', 'Price tag', ...views.map((v) => viewName(v, months)), 'Best', 'Worst']}
        rows={[
          ...o.lines.map((l) => [l.label, l.tag, ...views.map((v) => m(l.amounts[v])), m(l.best[view]), m(l.worst[view])]),
          [<b key="t">Total</b>, '', ...views.map((v) => <b key={v}>{m(o.years[v].expected)}</b>), m(o.years[view].best), m(o.years[view].worst)],
        ]} />
      <small>Tags: Q quote, R retail, L list, A assumed, O official, user = typed by you. {YEAR_NOTE}</small>

      <h3>Sizing</h3>
      <Table head={['What', 'Value']} rows={sizingRows(o)} />
      {o.sizing.notOffered?.length > 0 && <ul>{o.sizing.notOffered.map((d) => <li key={d.name}><small>{d.name} not offered: missing {d.missing.join(', ')}</small></li>)}</ul>}
      {o.sizing.network?.length > 0 && (
        <>
          <h3>Network per store</h3>
          <Table head={['Group', 'Needed Mbps', 'Available Mbps', 'Link step', 'Price per month', 'Fits']} rows={o.sizing.network.map((n) => [n.name, n.needed.toFixed(1), n.available ?? '—', n.step ?? '—', rs(n.price), n.fits === false ? 'No' : 'Yes'])} />
        </>
      )}
      {o.storageWhere && <p>Video is kept {o.storageWhere}: {Math.round(o.sizing.storageGB).toLocaleString('en-US')} GB{o.sizing.disks ? `, ${o.sizing.disks} disks` : ''}.</p>}
      {o.storageTable?.length > 1 && (
        <>
          <h3>Where to keep the video</h3>
          <Table head={['Storage place', 'Heavy stage at', 'Total', 'Result']} rows={o.storageTable.map((r) => [r.where, r.heavyAt || '—', r.total === null || r.total === undefined ? '—' : m(r.total), r.why?.length ? [...new Set(r.why)].join('; ') : r.status])} />
        </>
      )}

      <h3>Video quality</h3>
      <QualityChart rows={result.quality} okFactor={catalog.assumptions.find((a) => a.id === 'okFactor').value} />

      <h3>Architecture</h3>
      <Diagram result={result} option={o} cur={currency} fx={fx} />
      <button onClick={() => downloadSvgImage('diagram', `diagram-${o.option}.svg`)}>Download diagram image</button>
    </section>
  );
}
