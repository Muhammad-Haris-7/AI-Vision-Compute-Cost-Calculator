import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Table } from '../charts.jsx';

export default function Users({ me, onError }) {
  const [list, setList] = useState([]);
  const [form, setForm] = useState({ username: '', password: '', role: 'engineer' });
  const [reset, setReset] = useState(null);
  const [message, setMessage] = useState('');
  const load = useCallback(() => api('GET', '/users').then(setList).catch(onError), []);
  useEffect(() => { load(); }, [load]);
  const create = async (e) => {
    e.preventDefault();
    try {
      await api('POST', '/users', { username: form.username, password: form.password, roles: form.role === 'both' ? ['engineer', 'maintainer'] : [form.role] });
      setForm({ username: '', password: '', role: 'engineer' });
      setMessage('Account created.');
      load();
    } catch (err) { onError(err); }
  };
  return (
    <section>
      <h2>Users</h2>
      <form className="row" onSubmit={create}>
        <input placeholder="Username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
        <input type="password" placeholder="Password (10+ characters)" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
        <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="engineer">Engineer</option><option value="maintainer">Maintainer</option><option value="both">Both</option></select>
        <button className="primary">Create account</button>
      </form>
      <p>{message}</p>
      <Table head={['Username', 'Roles', 'State', '', '']} rows={list.map((u) => [
        u.username, u.roles.join(', '), u.disabled ? 'disabled' : 'active',
        <button key="p" onClick={() => setReset({ id: u.id, username: u.username, password: '' })}>Reset password</button>,
        u.id !== me.id && <button key="d" onClick={() => api('POST', `/users/${u.id}/disabled`, { disabled: !u.disabled }).then(load).catch(onError)}>{u.disabled ? 'Enable' : 'Disable'}</button>,
      ])} />
      {reset && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); api('POST', `/users/${reset.id}/password`, { password: reset.password }).then(() => { setMessage(`Password changed for ${reset.username}.`); setReset(null); }).catch(onError); }}>
          New password for {reset.username}: <input type="password" autoComplete="new-password" value={reset.password} onChange={(e) => setReset({ ...reset, password: e.target.value })} required />
          <button className="primary">Change</button><button type="button" onClick={() => setReset(null)}>Cancel</button>
        </form>
      )}
    </section>
  );
}
