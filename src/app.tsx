import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { STATUSES, type Job } from './store-types';
declare const window: any;
const cl = (n: string, ...a: unknown[]) => window.cl(n, ...a);
import { AiSettings } from './ai-settings';
import { ScanPanel, Documents, Insights } from './job-tools';
import { CvPanel } from './cv-panel';
import { PlatformPanel } from './platform-panel';
import { PLATFORMS, jobLink } from './platforms';
const blank = { title: '', company: '', location: '', url: '', description: '' };

function App() {
  const [profiles, setProfiles] = useState<{ id: number; name: string }[]>([]);
  const [pid, setPid] = useState(0);
  const [jobs, setJobs] = useState<(Job & { match: any; signals: string[] })[]>([]);
  const [filter, setFilter] = useState('');
  const [checks, setChecks] = useState<Record<number, string>>({});
  const [progress, setProgress] = useState('');
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState(blank);
  const [name, setName] = useState('');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>) => {
    try { setMsg(''); setBusy(true); await f(); } catch (e: any) { setMsg(e.message.replace(/^.*Error: /, '')); } finally { setBusy(false); }
  };
  const load = async (id = pid) => { setJobs(id ? await cl('ranked', id) : []); setVersion(v => v + 1); };
  useEffect(() => { run(async () => { const p = await cl('profiles'); setProfiles(p); if (p[0]) setPid(p[0].id); }); }, []);
  useEffect(() => { run(() => load(pid)); }, [pid]);
  const count = (s: string) => jobs.filter(j => j.status === s).length;
  const shown = jobs.filter(j => (!filter || j.status === filter) && `${j.title} ${j.company} ${j.location}`.toLowerCase().includes(q.toLowerCase()));
  const pending = shown.filter(j => !j.match && j.description);
  const evaluateAll = () => run(async () => {
    let failed = 0, last = '';
    for (const [i, j] of pending.entries()) {
      setProgress(`Evaluating ${i + 1} of ${pending.length}: ${j.title}`);
      try { await cl('evaluate', pid, j.id); } catch (e: any) { failed++; last = e.message; if (failed === i + 1 && failed >= 3) break; }
    }
    setProgress('');
    await load();
    if (failed) throw new Error(`${failed} could not be evaluated. ${last.replace(/^.*Error: /, '')}`);
  });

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
    {busy && <p role="status">{progress || 'Working. A local model can take a few minutes.'}</p>}
    <AiSettings setModel={setModel} busy={busy} run={run} />
    <CvPanel key={pid} pid={pid} model={model} busy={busy} run={run} changed={() => load()} />
    <ScanPanel pid={pid} busy={busy} run={run} changed={() => load()} />
    <PlatformPanel pid={pid} busy={busy} run={run} changed={() => load()} />
    <Insights pid={pid} version={version} busy={busy} run={run} />
    <section className="stats">
      {[['Discovered','#FFD91A'],['Shortlisted','#8964FF'],['Ready to Apply','#49D83E'],['Interview','#FF4F91']].map(([s, c]) =>
        <div key={s} className="card" style={{ background: c }}><strong>{count(s)}</strong>{s}</div>)}
    </section>
    <div className="cols">
      <form className="card" onSubmit={e => { e.preventDefault(); run(async () => { await cl('addJob', pid, form); setForm(blank); await load(); }); }}>
        <h2>Add a job</h2>
        {(['title','company','location','url'] as const).map(k =>
          <label key={k}>{({ title: 'Job title', company: 'Company', location: 'Location (optional)', url: 'Job link (optional)' })[k]}
            <input value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>)}
        <label>Job description<textarea rows={5} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
        <button disabled={!pid}>Save job</button>
      </form>
      <section>
        <input aria-label="Search saved jobs" placeholder="Search roles or companies" value={q} onChange={e => setQ(e.target.value)} />
        <select aria-label="Filter by status" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">All statuses</option>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
        <button disabled={busy || !model || !pending.length} onClick={evaluateAll}>Evaluate all unscored ({pending.length})</button>
        {!shown.length && <p className="card">{jobs.length ? 'No saved job matches that search or filter.' : 'Add a profile, then paste your first job.'}</p>}
        {shown.map(j => <article key={j.id} className="card">
          <h3>{j.title}</h3><p>{j.company}{j.location && ` · ${j.location}`}{jobLink(j.url) && ` · ${PLATFORMS[jobLink(j.url)!.platform]}`}</p>
          <p><small>{j.signals.join(' · ')}</small></p>
          {j.match ? <details>
            <summary>CV match {j.match.stars}/5, {j.match.score}/100: {j.match.recommendation}</summary>
            <p>{j.match.explanation}</p>
            <ul>{j.match.items.map((r: any, i: number) => <li key={i}>{r.met ? 'Matched' : r.unconfirmed ? 'Unconfirmed' : 'Missing'} {r.mandatory ? 'required' : 'preferred'}: {r.name}{r.evidence && ` (CV: “${r.evidence}”)`}</li>)}</ul>
          </details> : <p><b>Not yet evaluated</b></p>}
          <button disabled={busy} onClick={() => run(async () => { await cl('evaluate', pid, j.id, model); await load(); })}>Evaluate against CV</button>
          <Documents key={`${pid}-${j.id}`} pid={pid} job={j} busy={busy} run={run} />
          <select aria-label={`Status of ${j.title}`} value={j.status} onChange={e => run(async () => { await cl('setStatus', pid, j.id, e.target.value); await load(); })}>
            {STATUSES.map(s => <option key={s}>{s}</option>)}
          </select>
          {j.url && <><button onClick={() => run(() => cl('open', j.url))}>Open job page</button>
            <button disabled={busy} onClick={() => run(async () => { const r = await cl('checkPosting', pid, j.id); setChecks(c => ({ ...c, [j.id]: r })); })}>Check still open</button></>}
          <button disabled={busy} onClick={() => { if (confirm(`Delete "${j.title}" and its history?`)) run(async () => { await cl('removeJob', pid, j.id); await load(); }); }}>Delete</button>
          {checks[j.id] && <p role="status">{checks[j.id]}</p>}
          <details><summary>Notes and description{j.notes && ' (has notes)'}</summary>
            <label>Notes<textarea rows={3} defaultValue={j.notes} onBlur={e => { const v = e.target.value; if (v !== j.notes) run(async () => { await cl('setNotes', pid, j.id, v); await load(); }); }} /></label>
            <label>Job description<textarea rows={8} defaultValue={j.description} placeholder="Paste the description to score this job" onBlur={e => { const v = e.target.value.trim(); if (v !== j.description) run(async () => { await cl('setDescription', pid, j.id, v); await load(); }); }} /></label>
          </details>
        </article>)}
      </section>
    </div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<App />);
