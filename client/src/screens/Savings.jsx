// Screen 6: savings (spec 11).
import { useState } from 'react';
import { money } from '../format.js';
import { Table, WaterfallChart } from '../charts.jsx';

const share = (x) => `${Math.round(x * 1000) / 10}%`;

function Plan({ title, plan, m }) {
  if (!plan) return null;
  return (
    <div className="card">
      <h3>{title}</h3>
      <p><b>{m(plan.total)}</b>, saves {m(plan.saving)} ({share(plan.share)}){plan.withinBudget === false && ' — still above your maximum budget'}{plan.spot && ' — uses spot instances, which can be taken back'}</p>
      <Table head={['Change', 'To', 'Risk', 'Trade-off', 'Accuracy']} rows={plan.levers.map((l) => [`${l.id} ${l.name}`, l.value, l.risk, l.tradeOff, l.accuracy || 'no effect'])} />
    </div>
  );
}

// spec 11.3 rule 13: the saving of L10 shown as devices not bought
const devicesAvoided = (o, s) => {
  const l10 = s.singles.filter((x) => x.id === 'L10' && x.devices !== null);
  return l10.length && o.sizing.devices ? o.sizing.devices - Math.min(...l10.map((x) => x.devices)) : 0;
};

export default function Savings({ result, savings, view, currency, optionId, setOptionId }) {
  const [more, setMore] = useState(false);
  if (!result.ran || !result.ranked.length) return <p>Savings are shown once an option is ranked.</p>;
  const o = result.ranked.find((x) => x.option === optionId) || result.ranked[0];
  const s = savings.results.find((x) => x.option === o.option);
  const fx = result.fx.value;
  const m = (n) => money(n, currency, fx);
  return (
    <section>
      <label>Option <select value={o.option} onChange={(e) => setOptionId(e.target.value)}>{result.ranked.map((x) => <option key={x.option} value={x.option}>{x.name}</option>)}</select></label>
      {savings.error && <p className="error">{savings.error}</p>}
      {!s || savings.loading ? <p>Searching for savings…</p> : (
        <>
          <h2>{o.name}: now {m(s.base)}</h2>
          {s.stoppedEarly && <p className="banner">Search stopped early. A cheaper combination may exist.</p>}
          {s.peakAdvice && <p className="insight">{s.peakAdvice}{devicesAvoided(o, s) > 0 ? ` Here L10 avoids buying ${devicesAvoided(o, s)} devices.` : ''}</p>}
          {!s.cheapest && <p>No saving was found that keeps every quality verdict and your limits.</p>}
          {s.noLowRisk && s.cheapest && <p className="banner">No low-risk saving found. The cheapest plan below carries the risks listed with it.</p>}
          <Plan title="Low-risk plan" plan={s.lowRisk} m={m} />
          <Plan title="Cheapest plan" plan={s.cheapest} m={m} />
          {s.alternatives.map((a, i) => <Plan key={i} title={`Alternative ${i + 1}`} plan={a} m={m} />)}
          {s.waterfall?.length > 1 && <WaterfallChart steps={s.waterfall} cur={currency} fx={fx} />}
          <h3>Each change on its own</h3>
          <Table head={['Change', 'To', 'Total', 'Saves', 'Risk', 'Trade-off']} rows={s.singles.filter((x) => more || !x.small).map((x) => [`${x.id} ${x.name}`, x.value, m(x.total), `${m(x.saving)} (${share(x.share)})`, x.risk, x.tradeOff])} />
          {s.singles.some((x) => x.small) && <button className="link" onClick={() => setMore(!more)}>{more ? 'Hide' : 'Show'} small savings</button>}
          {s.blocked.length > 0 && <details className="card"><summary>Blocked by quality or your limits ({s.blocked.length})</summary><ul>{s.blocked.map((x, i) => <li key={i}>{x.id} {x.name}{x.value ? ` (${x.value})` : ''}: {x.reason}</li>)}</ul></details>}
          {s.notSuggested.length > 0 && <details className="card"><summary>Not suggested ({s.notSuggested.length})</summary><ul>{s.notSuggested.map((x, i) => <li key={i}>{x.id} {x.name}: {x.reason}</li>)}</ul></details>}
          <p><small>{s.note}</small></p>
        </>
      )}
    </section>
  );
}
