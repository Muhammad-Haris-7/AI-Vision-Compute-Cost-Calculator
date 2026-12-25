import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { calculate } from '../../engine/src/index.js';
import { api } from './api.js';
import { viewName } from './format.js';
import Login from './screens/Login.jsx';
import Projects from './screens/Projects.jsx';
import Inputs from './screens/Inputs.jsx';
import Results from './screens/Results.jsx';
import OptionDetail from './screens/OptionDetail.jsx';
import Savings from './screens/Savings.jsx';
import BuildPlan from './screens/BuildPlan.jsx';
import Report from './screens/Report.jsx';
import Catalog from './screens/Catalog.jsx';
import Users from './screens/Users.jsx';
import Assistant from './screens/Assistant.jsx';
import { useSavings } from './useSavings.js';

const TABS = [['inputs', 'Inputs'], ['results', 'Results'], ['detail', 'Option detail'], ['savings', 'Savings'], ['plan', 'Build plan'], ['report', 'Report'], ['assistant', 'Assistant']];

export default function App() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [screen, setScreen] = useState('projects');
  const [project, setProject] = useState(null);
  const [inputs, setInputs] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [oldVersion, setOldVersion] = useState(null);
  const [save, setSave] = useState('saved');
  const [view, setView] = useState('3');
  const [currency, setCurrency] = useState('PKR');
  const [optionId, setOptionId] = useState(null);
  const timer = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const s = await api('GET', '/status');
      setStatus(s);
      if (s.user) setCatalog(await api('GET', '/catalog'));
      setError('');
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    const warn = (e) => { if (save !== 'saved') { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [save]);

  const readOnly = !!oldVersion || (project && !project.mine);
  const activeCatalog = oldVersion?.catalog || catalog;
  const activeInputs = oldVersion?.inputs || inputs;
  const slowInputs = useDeferredValue(activeInputs);
  const result = useMemo(() => {
    if (!slowInputs || !activeCatalog) return null;
    try { return calculate(slowInputs, activeCatalog, { view }); } catch (e) { return { ran: false, errors: [{ field: '', message: `The calculation failed: ${e.message}` }] }; }
  }, [slowInputs, activeCatalog, view]);
  const savings = useSavings(slowInputs, activeCatalog, result, view);

  const failure = (e) => { if (e.status === 401) refresh(); setError(e.message); };

  // Autosave: the draft is stored a second after the last change.
  const change = useCallback((next) => {
    setInputs(next);
    if (next.projectName?.trim()) setProject((p) => ({ ...p, name: next.projectName.trim() }));
    setSave('unsaved');
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        await api('PUT', `/projects/${project.id}`, { draft: next, name: next.projectName?.trim() || project.name });
        setSave('saved');
      } catch (e) { setSave('failed'); setError(`Not saved: ${e.message}`); if (e.status === 401) refresh(); }
    }, 1000);
  }, [project, refresh]);

  const openProject = async (id, to = 'inputs') => {
    try {
      const p = await api('GET', `/projects/${id}`);
      setCatalog(await api('GET', '/catalog'));
      setProject(p);
      setInputs(p.draft);
      setOldVersion(null);
      setSave('saved');
      setScreen(to);
      setOptionId(null);
      setError('');
    } catch (e) { failure(e); }
  };
  const reload = async () => { const p = await api('GET', `/projects/${project.id}`); setProject(p); };
  const openVersion = async (vid) => {
    try { setOldVersion(await api('GET', `/projects/${project.id}/versions/${vid}`)); setScreen('results'); } catch (e) { failure(e); }
  };
  const saveVersion = async (note) => {
    try {
      await api('POST', `/projects/${project.id}/versions`, { inputs, note });
      await reload();
      setError('');
    } catch (e) { failure(e); }
  };

  if (!status) return <main className="center">{error || 'Loading…'}</main>;
  if (!status.user) return <Login needsSetup={status.needsSetup} onDone={refresh} />;
  const maintainer = status.user.roles.includes('maintainer');
  const inProject = project && !['projects', 'catalog', 'users'].includes(screen);
  const logo = <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M1 7V1h6M15 1h6v6M21 15v6h-6M7 21H1v-6" fill="none" stroke="#00b3c4" strokeWidth="2" /><circle cx="11" cy="11" r="3.5" fill="#00b3c4" /></svg>;
  const shared = { user: status.user.username, inputs: activeInputs, catalog: activeCatalog, result, savings, view, currency, readOnly, project, optionId, setOptionId, go: setScreen, maintainer, onError: failure };

  return (
    <>
      <header className="top">
        <span className="brand">{logo}AI Vision Compute Cost Calculator</span>
        <nav>
          <button className={screen === 'projects' ? 'on' : ''} onClick={() => setScreen('projects')}>Projects</button>
          {maintainer && <button className={screen === 'catalog' ? 'on' : ''} onClick={() => setScreen('catalog')}>Catalogs</button>}
          {maintainer && <button className={screen === 'users' ? 'on' : ''} onClick={() => setScreen('users')}>Users</button>}
        </nav>
        <span>{status.user.username}</span>
        <button className="link" onClick={async () => { await api('POST', '/logout').catch(() => {}); setProject(null); setInputs(null); setError(''); setScreen('projects'); setStatus((s) => ({ ...s, user: null })); refresh(); }}>Sign out</button>
      </header>
      <div className={`frame${inProject ? ' project' : ''}`}>
        {inProject && (
          <nav className="rail" aria-label="Project screens">
            <div className="name">{project.name}</div>
            {TABS.filter(([k]) => k !== 'assistant' || status.assistant).map(([k, label]) => <button key={k} className={screen === k ? 'on' : ''} onClick={() => setScreen(k)}>{label}</button>)}
          </nav>
        )}
        <div>
          {inProject && (
            <div className="toolbar">
              <label>Period <select value={view} onChange={(e) => setView(e.target.value)}>{['1', '2', '3', 'total'].map((v) => <option key={v} value={v}>{viewName(v, activeInputs?.months || 36)}</option>)}</select></label>
              <label>Money <select value={currency} onChange={(e) => setCurrency(e.target.value)}><option>PKR</option><option>USD</option></select></label>
              <span className="grow" />
              <span className={`save ${save}`}>{readOnly ? 'Read only' : save === 'saved' ? 'Saved' : save === 'failed' ? 'Not saved' : 'Saving…'}</span>
            </div>
          )}
          {error && <div className="banner error">{error} <button className="link" onClick={() => setError('')}>Close</button></div>}
          {inProject && oldVersion && (
            <div className="banner">
              Version {oldVersion.n} of {oldVersion.createdAt.slice(0, 10)}, with the prices of that day.
              <button onClick={() => setOldVersion(null)}>Back to the draft</button>
              {project.mine && <button onClick={() => { change(oldVersion.inputs); setOldVersion(null); }}>Use these inputs with current prices</button>}
            </div>
          )}
          <main>
            {screen === 'projects' && <Projects open={openProject} onError={failure} maintainer={maintainer} />}
            {screen === 'catalog' && maintainer && <Catalog onError={failure} onChanged={async () => setCatalog(await api('GET', '/catalog'))} />}
            {screen === 'users' && maintainer && <Users me={status.user} onError={failure} />}
            {inProject && !activeInputs && <p>This project has no inputs yet.</p>}
            {inProject && activeInputs && result && (
              <>
                {screen === 'inputs' && <Inputs {...shared} onChange={change} />}
                {screen === 'results' && <Results {...shared} />}
                {screen === 'detail' && <OptionDetail {...shared} />}
                {screen === 'savings' && <Savings {...shared} />}
                {screen === 'plan' && <BuildPlan {...shared} />}
                {screen === 'report' && <Report {...shared} saveVersion={saveVersion} openVersion={openVersion} importInputs={change} oldVersion={oldVersion} />}
                {screen === 'assistant' && <Assistant {...shared} />}
              </>
            )}
          </main>
        </div>
      </div>
    </>
  );
}
