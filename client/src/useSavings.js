import { useEffect, useState } from 'react';

/** Savings for every ranked option. */
export function useSavings(inputs, catalog, result, view) {
  const [state, setState] = useState({ loading: true, results: [] });
  useEffect(() => {
    if (!result?.ran || !result.ranked.length) { setState({ loading: false, results: [] }); return undefined; }
    setState((s) => ({ ...s, loading: true }));
    let worker;
    const timer = setTimeout(() => {
      worker = new Worker(new URL('./savings.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => setState({ loading: false, results: data.results || [], error: data.error });
      worker.postMessage({ inputs, catalog, view, options: result.ranked.map((o) => ({ option: o.option, years: o.years, choice: o.choice, storageWhere: o.storageWhere, heavyAt: o.heavyAt, sizing: o.sizing })) });
    }, 400);
    return () => { clearTimeout(timer); worker?.terminate(); };
  }, [inputs, catalog, result, view]);
  return state;
}
