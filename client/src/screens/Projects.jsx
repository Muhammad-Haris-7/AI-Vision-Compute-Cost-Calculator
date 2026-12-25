import { useCallback, useEffect, useState } from 'react';
import { api, download } from '../api.js';
import { newProject } from '../newProject.js';

export default function Projects({ open, onError }) {
  const [list, setList] = useState(null);
  const [name, setName] = useState('');
  const load = useCallback(() => api('GET', '/projects').then(setList).catch(onError), []);
  useEffect(() => { load(); }, [load]);
  const create = async (e) => {
    e.preventDefault();
    try {
      const p = await api('POST', '/projects', { name, draft: newProject(name.trim()) });
      open(p.id);
    } catch (err) { onError(err); }
  };
  const importFile = async (file) => {
    try {
      let data;
      try { data = JSON.parse(await file.text()); } catch { throw new Error('This file is not a project input file.'); }
      if (!data || !Array.isArray(data.groups)) throw new Error('This file is not a project input file.');
      const title = String(data.projectName || 'Imported project').slice(0, 120);
      const made = await api('POST', '/projects', { name: title, draft: { ...data, projectName: title } });
      open(made.id);
    } catch (err) { onError(err); }
  };
  const exportInputs = async (id) => {
    try {
      const full = await api('GET', `/projects/${id}`);
      download(`${full.name}-inputs.json`, JSON.stringify(full.draft, null, 2));
    } catch (err) { onError(err); }
  };
  return (
    <section>
      <h2>Projects</h2>
      <div className="card">
      <form className="row" onSubmit={create}>
        <input placeholder="New project name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        <button className="primary">Create project</button>
      </form>
      <label className="button">Import a project from an inputs file<input type="file" accept="application/json,.json" hidden onChange={(e) => { if (e.target.files[0]) importFile(e.target.files[0]); e.target.value = ''; }} /></label>
      </div>
      {!list ? <p>Loading…</p> : !list.length ? <p>No projects yet.</p> : (
        <table>
          <thead><tr><th>Name</th><th>Last changed</th><th>Versions</th><th>Prices as of</th><th>Sharing</th><th /></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td><button className="link" onClick={() => open(p.id)}>{p.name}</button>{!p.mine && ' (shared with you, read only)'}</td>
                <td>{p.updatedAt.slice(0, 16).replace('T', ' ')}</td>
                <td>{p.lastVersion ? <button className="link" onClick={() => open(p.id, 'report')}>{p.lastVersion} saved, open older</button> : 'none yet'}</td>
                <td>{p.snapshotDate || '—'}</td>
                <td>{p.mine && <label className="check"><input type="checkbox" checked={p.shared} onChange={(e) => api('PUT', `/projects/${p.id}`, { shared: e.target.checked }).then(load).catch(onError)} />Share with maintainers</label>}</td>
                <td><div className="row"><button onClick={() => open(p.id)}>Open</button><button onClick={() => api('POST', `/projects/${p.id}/copy`).then(load).catch(onError)}>Copy</button><button onClick={() => exportInputs(p.id)}>Export</button></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
