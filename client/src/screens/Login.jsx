import { useState } from 'react';
import { api } from '../api.js';

export default function Login({ needsSetup, onDone }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (needsSetup) {
        if (password !== again) return setError('The two passwords are different.');
        await api('POST', '/setup', { username, password });
      }
      await api('POST', '/login', { username, password });
      onDone();
    } catch (err) { setError(err.message); }
    return undefined;
  };
  return (
    <main className="signin">
      <section className="scene">
        <h1>AI Vision Compute Cost Calculator</h1>
        <p>Work out what it costs to run AI analysis on your CCTV video, compare seven ways of doing it, and see where money can be saved.</p>
        <svg viewBox="0 0 520 190" aria-hidden="true" fill="none" stroke="#00b3c4" strokeWidth="2">
          {[[20, 40, 62, 120], [150, 20, 74, 150], [292, 56, 54, 106], [412, 34, 66, 130]].map(([x, y, w, h]) => (
            <g key={x}>
              <path d={`M${x} ${y + 16}v-16h16M${x + w - 16} ${y}h16v16M${x + w} ${y + h - 16}v16h-16M${x + 16} ${y + h}h-16v-16`} />
              <g stroke="#7f9cb4" strokeWidth="1.5"><circle cx={x + w / 2} cy={y + h * 0.22} r={w * 0.15} /><path d={`M${x + w * 0.2} ${y + h * 0.62}q0 ${-h * 0.24} ${w * 0.3} ${-h * 0.24}t${w * 0.3} ${h * 0.24}M${x + w * 0.38} ${y + h * 0.58}v${h * 0.34}M${x + w * 0.62} ${y + h * 0.58}v${h * 0.34}`} /></g>
            </g>
          ))}
        </svg>
      </section>
      <form onSubmit={submit}>
        <h2>{needsSetup ? 'Create the first account' : 'Sign in'}</h2>
        {needsSetup && <p>This first account is both engineer and maintainer.</p>}
        <label className="field"><span>Username</span><input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required /></label>
        <label className="field"><span>Password</span><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={needsSetup ? 'new-password' : 'current-password'} required /></label>
        {needsSetup && <label className="field"><span>Password again (at least 10 characters)</span><input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required /></label>}
        {error && <p className="error">{error}</p>}
        <button type="submit" className="primary">{needsSetup ? 'Create account' : 'Sign in'}</button>
      </form>
    </main>
  );
}
