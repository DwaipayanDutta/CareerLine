import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { STATUSES, type Job } from './store-types';
declare const window: any;
const cl = (n: string, ...a: unknown[]) => window.cl(n, ...a);
import { AiSettings } from './ai-settings';
import { CvPanel } from './cv-panel';
const blank = { title: '', company: '', url: '', description: '' };

function App() {
  const [profiles, setProfiles] = useState<{ id: number; name: string }[]>([]);
  const [pid, setPid] = useState(0);
  const [jobs, setJobs] = useState<(Job & { match: any })[]>([]);
  const [form, setForm] = useState(blank);
  const [name, setName] = useState('');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>) => {
    try { setMsg(''); setBusy(true); await f(); } catch (e: any) { setMsg(e.message.replace(/^.*Error: /, '')); } finally { setBusy(false); }
  };
  const load = async (id = pid) => setJobs(id ? await cl('ranked', id) : []);
  useEffect(() => { run(async () => { const p = await cl('profiles'); setProfiles(p); if (p[0]) setPid(p[0].id); }); }, []);
  useEffect(() => { run(() => load(pid)); }, [pid]);
  const count = (s: string) => jobs.filter(j => j.status === s).length;
  const shown = jobs.filter(j => `${j.title} ${j.company}`.toLowerCase().includes(q.toLowerCase()));

  return <main>
    <header>
      <b>CareerLine</b>
      <select aria-label="Profile" value={pid} onChange={e => setPid(+e.target.value)}>
        {!pid && <option value={0}>No profile yet</option>}
        {profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <input aria-label="New profile name" placeholder="New profile name" value={name} onChange={e => setName(e.target.value)} />
      <button onClick={() => run(async () => { const id = await cl('addProfile', name); setProfiles(await cl('profiles')); setPid(id); setName(''); })}>Add profile</button>
    </header>
    <h1>Your next move<br />starts here.</h1>
    <p role="alert">{msg}</p>
    {busy && <p role="status">Working. A local model can take a few minutes.</p>}
    <AiSettings setModel={setModel} busy={busy} run={run} />
    <CvPanel key={pid} pid={pid} model={model} busy={busy} run={run} changed={() => load()} />
    <section className="stats">
      {[['Discovered','#FFD91A'],['Shortlisted','#8964FF'],['Ready to Apply','#49D83E'],['Interview','#FF4F91']].map(([s, c]) =>
        <div key={s} className="card" style={{ background: c }}><strong>{count(s)}</strong>{s}</div>)}
    </section>
    <div className="cols">
      <form className="card" onSubmit={e => { e.preventDefault(); run(async () => { await cl('addJob', pid, form); setForm(blank); await load(); }); }}>
        <h2>Add a job</h2>
        {(['title','company','url'] as const).map(k =>
          <label key={k}>{({ title: 'Job title', company: 'Company', url: 'Job link (optional)' })[k]}
            <input value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>)}
        <label>Job description<textarea rows={5} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
        <button disabled={!pid}>Save job</button>
      </form>
      <section>
        <input aria-label="Search saved jobs" placeholder="Search roles or companies" value={q} onChange={e => setQ(e.target.value)} />
        {!shown.length && <p className="card">{jobs.length ? 'No saved job matches that search.' : 'Add a profile, then paste your first job.'}</p>}
        {shown.map(j => <article key={j.id} className="card">
          <h3>{j.title}</h3><p>{j.company}</p>
          {j.match ? <details>
            <summary>CV match {j.match.stars}/5, {j.match.score}/100: {j.match.recommendation}</summary>
            <p>{j.match.explanation}</p>
            <ul>{j.match.items.map((r: any, i: number) => <li key={i}>{r.met ? 'Matched' : 'Missing'} {r.mandatory ? 'required' : 'preferred'}: {r.name}{r.evidence && ` (CV: “${r.evidence}”)`}</li>)}</ul>
          </details> : <p><b>Not yet evaluated</b></p>}
          <button disabled={busy} onClick={() => run(async () => { await cl('evaluate', pid, j.id, model); await load(); })}>Evaluate against CV</button>
          <select aria-label={`Status of ${j.title}`} value={j.status} onChange={e => run(async () => { await cl('setStatus', pid, j.id, e.target.value); await load(); })}>
            {STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
          {j.url && <button onClick={() => run(() => cl('open', j.url))}>Open job page</button>}
        </article>)}
      </section>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
