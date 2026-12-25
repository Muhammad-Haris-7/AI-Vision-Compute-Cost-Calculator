// Screen 4: ranking, lists, charts and insights (spec 13.3 and 13.4).
import { useMemo, useState } from 'react';
import { calculate, insights, qualityVsCost, sensitivity, indexCatalog, roleSteps, rankBy } from '../../../engine/src/index.js';
import { money, rs, usd, viewName, YEAR_NOTE } from '../format.js';
import { Warnings, counts } from '../ui.jsx';
import { RankingChart, BreakdownChart, OverTimeChart, QualityChart, LoadChart, SolidChart, TornadoChart, QualityCostChart } from '../charts.jsx';
import Summary from '../Summary.jsx';

export default function Results({ inputs, catalog, result, savings, view, currency, go, setOptionId, optionId }) {
  const [all, setAll] = useState(false);
  const cat = useMemo(() => indexCatalog(catalog), [catalog]);
  const chosen = result.ran ? (result.ranked.find((o) => o.option === optionId) || result.ranked[0])?.option : null;
  const tornado = useMemo(() => (chosen ? sensitivity(inputs, catalog, chosen, { view }) : []), [inputs, catalog, chosen, view]);
  const quality = useMemo(() => (chosen ? qualityVsCost(inputs, catalog, chosen, { view }) : null), [inputs, catalog, chosen, view]);
  // spec 3.3: when no capacity is typed, the three usual values are shown side by side
  const capacities = useMemo(() => {
    if (!result.ran) return null;
    const open = inputs.groups.some((g) => g.roles.some((r) => !r.capacity && roleSteps(cat, r).some((s) => cat.steps[s].kind !== 'frame')));
    if (!open) return null;
    return cat.a.capacityShown.map((c) => {
      const p = structuredClone(inputs);
      p.groups.forEach((g) => g.roles.forEach((r) => { if (!r.capacity) r.capacity = c; }));
      return { capacity: c, ranked: calculate(p, catalog, { view }).ranked || [] };
    });
  }, [inputs, catalog, result.ran, view, cat]);

  if (!result.ran) return <Summary result={result} savings={savings} view={view} currency={currency} />;
  const fx = result.fx.value;
  const m = (n) => money(n, currency, fx);
  const { ranked } = result;
  const { months } = result.input;
  const lines = insights(catalog, result, { view });
  const years = months === 36 ? ['1', '2', '3'] : ['1', '2', '3', 'total'];
  const withSavings = ranked
    .map((o) => ({ o, s: savings.results.find((s) => s.option === o.option) }))
    .map(({ o, s }) => ({ o, total: s?.cheapest ? s.cheapest.total : o.years[view].expected, levers: s?.cheapest?.levers || [] }))
    .sort((a, b) => a.total - b.total);

  return (
    <div className="split">
      <div>
        {result.projectWarnings.length > 0 && <Warnings list={result.projectWarnings} />}
        {result.notices.map((n) => <p key={n} className="banner">{n}</p>)}
        <h2>Ranking ({viewName(view, months)}, lowest expected cost first)</h2>
        {!ranked.length ? <p>No option can be ranked yet. Fill the values listed under “Needs input”.</p> : (
          <div className="wide">
            <table className="ranking">
              <thead><tr><th>#</th><th>Option</th>{years.map((y) => <th key={y}>{viewName(y, months)}: best / expected / worst</th>)}<th>Per month</th></tr></thead>
              <tbody>
                {ranked.map((o) => (
                  <tr key={o.option}>
                    <td>{o.rank}</td>
                    <td className="option">
                      <button className="link" onClick={() => { setOptionId(o.option); go('detail'); }}>{o.name}</button>
                      <small>{o.confidence} confidence</small>
                      <div>{counts(o.warnings)}</div>
                    </td>
                    {years.map((y) => (
                      <td key={y} className="money">
                        <b>{rs(o.years[y].expected)}</b><br />{usd(o.years[y].expected, fx)}<br />
                        <small>{rs(o.years[y].best)} to {rs(o.years[y].worst)}</small>
                      </td>
                    ))}
                    <td className="money">{m(o.perStorePerMonth)}<br /><small>per store</small><br />{m(o.perCameraPerMonth)}<br /><small>per camera</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {result.peakEqualsNormal && <p className="insight">Peak equals normal for this project, because there are no peak hours or no person-level step.</p>}
        <small>{YEAR_NOTE} Prices as of {result.dataAsOf}. 1 USD = Rs {fx}.</small>

        {capacities && ranked.length > 0 && (
          <div className="card">
            <h3>Capacity not typed: three values side by side</h3>
            <p>Some roles have no “people per camera”. The ranking above assumes {cat.a.assumedCapacity}. Here is {viewName(view, months)}, expected:</p>
            <table>
              <thead><tr><th>Option</th>{capacities.map((c) => <th key={c.capacity}>{c.capacity} people</th>)}</tr></thead>
              <tbody>
                {rankBy(ranked, view).map((o) => <tr key={o.option}><td>{o.name}</td>{capacities.map((c) => <td key={c.capacity}>{m(c.ranked.find((x) => x.option === o.option)?.years[view].expected)}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        )}

        {ranked.length > 0 && (
          <div className="card">
            <h3>Ranking with each option’s cheapest savings plan</h3>
            {savings.loading ? <p>Searching…</p> : (
              <table>
                <thead><tr><th>Option</th><th>Total</th><th>Changes needed</th></tr></thead>
                <tbody>{withSavings.map(({ o, total, levers }) => <tr key={o.option}><td>{o.name}</td><td>{m(total)}</td><td>{levers.map((l) => `${l.name} (${l.value})`).join('; ') || 'none'}</td></tr>)}</tbody>
              </table>
            )}
          </div>
        )}

        {result.mixed && (
          <div className="card">
            <h3>Your mixed plan</h3>
            {result.mixed.status === 'ranked' ? (
              <>
                <p><b>{m(result.mixed.years[view].expected)}</b> ({m(result.mixed.years[view].best)} to {m(result.mixed.years[view].worst)})</p>
                <ul>{result.mixed.parts.map((p) => <li key={p.option}>{p.groups.join(', ')}: {p.name}, {m(p.years[view].expected)}</li>)}</ul>
              </>
            ) : <p>Needs input: {result.mixed.missing.join(', ')}</p>}
          </div>
        )}

        {result.needsInput.length > 0 && (
          <div className="card">
            <h3>Needs input</h3>
            <ul>{result.needsInput.map((o) => <li key={o.option}><b>{o.name}:</b> {o.missing.join(', ')}</li>)}</ul>
            <button onClick={() => go('inputs')}>Go to inputs</button>
          </div>
        )}
        {result.notPossible.length > 0 && (
          <div className="card">
            <h3>Not possible</h3>
            {result.notPossible.map((o) => <div key={o.option}><b>{o.name}</b><ul>{o.reasons.map((r) => <li key={r.text}>{r.text}{r.fix ? ` Fix: ${r.fix}` : ''}</li>)}</ul></div>)}
          </div>
        )}

        {lines.length > 0 && (
          <div className="card">
            <h3>Insights</h3>
            <ul className="insights">{(all ? lines : lines.slice(0, 5)).map((t) => <li key={t}>{t}</li>)}</ul>
            {lines.length > 5 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show top five' : 'Show all'}</button>}
          </div>
        )}

        {ranked.length > 0 && (
          <>
            <RankingChart ranked={ranked} view={view} options={catalog.options} cur={currency} fx={fx} />
            <BreakdownChart ranked={ranked} view={view} cur={currency} fx={fx} />
            <OverTimeChart ranked={ranked} options={catalog.options} months={months} cur={currency} fx={fx} />
          </>
        )}
        <QualityChart rows={result.quality} okFactor={cat.a.okFactor} />
        {ranked.length > 0 && (
          <>
            <LoadChart ranked={ranked} />
            <SolidChart ranked={ranked} />
            <p>Sensitivity and quality versus cost are shown for: <select value={chosen} onChange={(e) => setOptionId(e.target.value)}>{ranked.map((o) => <option key={o.option} value={o.option}>{o.name}</option>)}</select></p>
            <TornadoChart rows={tornado} cur={currency} fx={fx} />
            {quality && <QualityCostChart data={quality} view={view} cur={currency} fx={fx} />}
          </>
        )}
      </div>
      <Summary result={result} savings={savings} view={view} currency={currency} />
    </div>
  );
}
