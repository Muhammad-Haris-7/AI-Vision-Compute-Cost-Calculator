import { useState } from 'react';

export function Field({ label, hint, error, mark, children }) {
  return (
    <label className="field">
      <span>{label}{mark && <em className={`mark ${mark}`}>{mark}</em>}</span>
      {children}
      {hint && <small>{hint}</small>}
      {error && <small className="error">{error}</small>}
    </label>
  );
}

/** A number box. Empty means "not typed" (null), never zero. */
export function Num({ value, onChange, placeholder, step = 'any', min = 0, ...rest }) {
  return (
    <input type="number" step={step} min={min} value={value ?? ''} placeholder={placeholder}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} {...rest} />
  );
}

export function Select({ value, onChange, options, ...rest }) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest}>
      {options.map((o) => {
        const [v, label] = Array.isArray(o) ? o : [o, o];
        return <option key={v} value={v}>{label}</option>;
      })}
    </select>
  );
}

export function Check({ label, checked, onChange }) {
  return (
    <label className="check">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Warnings({ list, collapseNotes = true }) {
  const [open, setOpen] = useState(!collapseNotes);
  const main = list.filter((w) => w.severity !== 'Note');
  const notes = list.filter((w) => w.severity === 'Note');
  const item = (w) => (
    <li key={w.code + w.text} className={`warn ${w.severity}`}>
      <b>{w.code} {w.severity}: {w.title}{w.count > 1 ? ` (${w.count})` : ''}</b>
      <div>{w.text}</div>
      {w.details.length > 0 && w.details.length <= 3 && <ul>{w.details.map((d, i) => <li key={i}>{d}</li>)}</ul>}
      {w.details.length > 3 && <details><summary>Show all {w.details.length}</summary><ul>{w.details.map((d, i) => <li key={i}>{d}</li>)}</ul></details>}
    </li>
  );
  return (
    <div>
      <ul className="warnings">{main.map(item)}</ul>
      {notes.length > 0 && <button className="link" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} {notes.length} note{notes.length > 1 ? 's' : ''}</button>}
      {open && <ul className="warnings">{notes.map(item)}</ul>}
    </div>
  );
}

export const counts = (warnings) => ['Blocking', 'Caution', 'Note']
  .map((s) => [s, warnings.filter((w) => w.severity === s).length]).filter(([, n]) => n)
  .map(([s, n]) => <span key={s} className={`pill ${s}`}>{n} {s}</span>);

/** "default" or "user": whether a prefilled value was changed (spec 3). */
export const markOf = (value, fallback) => (value === undefined || value === null || value === fallback ? 'default' : 'user');
