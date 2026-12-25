export const num = (n, d = 0) => (n === null || n === undefined || Number.isNaN(n) ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
export const rs = (n) => (n === null || n === undefined ? '—' : `Rs ${num(n)}`);
export const usd = (n, fx) => (n === null || n === undefined ? '—' : `USD ${Number(n / fx).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const money = (n, currency, fx) => (currency === 'USD' ? usd(n, fx) : rs(n));
export const short = (n) => {
  const a = Math.abs(n);
  if (a >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(Math.round(n));
};
export const YEAR_NOTE = 'Estimates for year 2 and year 3 can change, because prices, exchange rate, salaries and electricity change over time.';
export const viewName = (v, months) => (v === 'total' ? `${months} months` : `${v} year${v === '1' ? '' : 's'}`);
