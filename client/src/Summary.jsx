// The live panel beside the inputs and results (spec 13.2).
import { money, viewName, YEAR_NOTE } from './format.js';

export default function Summary({ result, savings, view, currency }) {
  if (!result) return null;
  if (!result.ran) {
    return (
      <aside className="card summary">
        <i className="corners" />
        <h3>Fix these first</h3>
        <ul>{result.errors.map((e, i) => <li key={i} className="error">{e.message}</li>)}</ul>
      </aside>
    );
  }
  const [a, b] = result.ranked;
  const m = (n) => money(n, currency, result.fx.value);
  const best = savings.results.find((s) => s.option === a?.option);
  return (
    <aside className="card summary">
      <i className="corners" />
      <h3>Live summary</h3>
      {!a ? <p>No option can be ranked yet. See “Needs input”.</p> : (
        <>
          <span className="tag">Lowest cost: {a.name}</span>
          <p className="big">{m(a.years[view].expected)}</p>
          <p>over {viewName(view, result.input.months)} ({m(a.years[view].best)} to {m(a.years[view].worst)})</p>
          <p>One-time cost: <b>{m(a.oneTime)}</b></p>
          {b && <p>Next: {b.name}, {m(b.years[view].expected - a.years[view].expected)} more</p>}
          <p>Cheapest savings plan: {savings.loading ? 'searching…' : best?.cheapest ? <><b>{m(best.cheapest.total)}</b> ({Math.round(best.cheapest.share * 100)}% less)</> : 'no saving found'}</p>
          {view !== '1' && <p><small>{YEAR_NOTE}</small></p>}
          <p>{['Blocking', 'Caution', 'Note'].map((s) => `${a.warnings.filter((w) => w.severity === s).length} ${s.toLowerCase()}`).join(', ')}</p>
          <ul>{[...result.projectWarnings, ...a.warnings.filter((w) => w.severity !== 'Note' && w.code !== 'WN-19')].slice(0, 5).map((w) => <li key={w.code} className={`warn ${w.severity}`}>{w.title}</li>)}</ul>
        </>
      )}
      {result.needsInput.length > 0 && <p>{result.needsInput.length} option(s) need input.</p>}
      {result.confirmations.map((c) => <p key={c} className="warn Caution">Please confirm: {c}</p>)}
      <small>Prices as of {result.dataAsOf}. 1 USD = Rs {result.fx.value}.</small>
    </aside>
  );
}
