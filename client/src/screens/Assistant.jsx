import { useEffect, useState } from 'react';
import { api } from '../api.js';

export default function Assistant({ project, inputs, readOnly, onError }) {
  const [chat, setChat] = useState([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('GET', `/projects/${project.id}/assistant`).then(setChat).catch(onError); }, [project.id]);
  const ask = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const out = await api('POST', `/projects/${project.id}/assistant`, { question, inputs });
      setChat((c) => [...c, out]);
      setQuestion('');
    } catch (err) { onError(err); }
    setBusy(false);
  };
  return (
    <section>
      <h2>Assistant</h2>
      <p>It explains this project’s results. Every number comes from the calculator. It cannot change your inputs.</p>
      {chat.map((c) => (
        <div key={c.id} className="card">
          <p><b>{c.question}</b></p>
          <p style={{ whiteSpace: 'pre-wrap' }}>{c.answer}</p>
          {c.whatIf && <small>What-if run on a copy: {JSON.stringify(c.whatIf)}</small>}
          <small> {c.at.slice(0, 16).replace('T', ' ')}</small>
        </div>
      ))}
      {!readOnly && (
        <form className="row" onSubmit={ask}>
          <input className="grow" value={question} maxLength={1000} onChange={(e) => setQuestion(e.target.value)} placeholder="Why is this option the cheapest?" required />
          <button className="primary" disabled={busy}>{busy ? 'Thinking…' : 'Ask'}</button>
        </form>
      )}
    </section>
  );
}
