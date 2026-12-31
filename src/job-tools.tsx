import { useEffect, useState } from 'react';
declare const window: any;

const BOARD_NAMES: Record<string, string> = { greenhouse: 'Greenhouse', lever: 'Lever', 'lever-eu': 'Lever (EU)', ashby: 'Ashby', workable: 'Workable',
  recruitee: 'Recruitee', smartrecruiters: 'SmartRecruiters', breezy: 'Breezy HR', bamboohr: 'BambooHR', teamtailor: 'Teamtailor' };
const blank = { type: 'greenhouse', slug: '', keyword: '', exclude: '', location: '', watch: true };

export function ScanPanel({ pid, busy, run, changed }: any) {
  const [f, setF] = useState(blank);
  const [boards, setBoards] = useState<any[]>([]);
  const [note, setNote] = useState('');
  const load = async () => setBoards(pid ? await window.cl('boards', pid) : []);
  useEffect(() => { setNote(''); run(load); }, [pid]);
  const field = (k: 'slug'|'keyword'|'exclude'|'location', label: string) =>
    <input aria-label={label} placeholder={label} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} />;
  const report = (r: any) => setNote(`${r.added} added, ${r.found - r.added} already saved` + (r.failed?.length ? `. Failed: ${r.failed.join(', ')}` : ''));

  return <section className="card">
    <h2>Scan employer job boards</h2>
    <select aria-label="Board type" value={f.type} onChange={e => setF({ ...f, type: e.target.value })}>
      {Object.entries(BOARD_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
    {field('slug', 'Careers page link or company name')}
    {field('keyword', 'Title keywords, comma separated')}
    {field('exclude', 'Exclude title words')}
    {field('location', 'Locations')}
    <label style={{ display: 'inline' }}><input type="checkbox" checked={f.watch} onChange={e => setF({ ...f, watch: e.target.checked })} /> Watch this board</label>
    <button disabled={!pid || busy} onClick={() => run(async () => { report(await window.cl('scan', pid, f)); await load(); await changed(); })}>Scan</button>
    <button disabled={!pid || busy || !boards.length} onClick={() => run(async () => { report(await window.cl('scanAll', pid)); await changed(); })}>Scan all watched ({boards.length})</button>
    <button disabled={!pid || busy} onClick={() => run(() => window.cl('exportCsv', pid))}>Export tracker CSV</button>
    <button disabled={busy} onClick={() => run(async () => { if (await window.cl('backup')) setNote('Backup saved'); })}>Back up data</button>
    <p role="status">{note}</p>
    {boards.length > 0 && <ul>{boards.map(b => <li key={b.id}>{BOARD_NAMES[b.type]}: {b.slug} ({b.keyword}{b.location && `; ${b.location}`})
      <button disabled={busy} onClick={() => run(async () => { await window.cl('removeBoard', pid, b.id); await load(); })}>Stop watching</button></li>)}</ul>}
  </section>;
}

export function Insights({ pid, version, busy, run }: any) {
  const [data, setData] = useState<any>(null);
  const load = async () => setData(pid ? await window.cl('insights', pid) : null);
  useEffect(() => { run(load); }, [pid, version]);
  if (!data) return null;
  const { due, stats: s } = data;
  const waiting = due.filter((d: any) => d.state === 'due').length;

  return <details className="card">
    <summary><b>Follow-ups and progress: {waiting} due</b></summary>
    {!due.length && <p>Nothing to follow up. Jobs appear here once marked Submitted, Responded, Assessment or Interview.</p>}
    <ul>{due.map((d: any) => <li key={d.id}>{d.title} at {d.company} ({d.status}, {d.waited} days, {d.sent} sent): {
      d.state === 'cold' ? 'no reply after two follow-ups' : d.state === 'due' ? <b>follow up now</b> : `follow up on ${d.due}`}
      {d.state !== 'cold' && <button disabled={busy} onClick={() => run(async () => { await window.cl('addFollowup', pid, d.id); await load(); })}>I followed up</button>}</li>)}</ul>
    <p>{s.saved} saved, {s.applied} applied, {s.heard} heard back, {s.interviews} interviews, {s.offers} offers.</p>
    {s.interviewScore !== null && s.otherScore !== null && <p>Average CV match: {s.interviewScore} for jobs that reached interview, {s.otherScore} for other applications.</p>}
    {s.gaps.length > 0 && <><p><b>Most often missing from your CV</b></p>
      <ul>{s.gaps.map((g: any) => <li key={g.name}>{g.name}: {g.jobs} jobs ({g.required} as required)</li>)}</ul></>}
  </details>;
}

const DOCS = [['resume', 'Tailored resume'], ['letter', 'Cover letter'], ['email', 'Application email'], ['answers', 'Form answers'],
  ['outreach', 'LinkedIn note'], ['followup', 'Follow-up message'], ['research', 'Company research'], ['interview', 'Interview prep'],
  ['stories', 'STAR stories'], ['learn', 'Skill gap plan']];

export function Documents({ pid, job, busy, run }: any) {
  const [kind, setKind] = useState('resume');
  const [doc, setDoc] = useState<any>(null);
  return <div>
    <select aria-label={`Draft type for ${job.title}`} value={kind} onChange={e => setKind(e.target.value)}>
      {DOCS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>
    <button disabled={busy} onClick={() => run(async () => setDoc({ ...await window.cl('draft', pid, job.id, kind), kind }))}>Draft</button>
    {doc && <>
      <p><b>Draft. Check every line against your CV. It is not saved until you export it.</b></p>
      {doc.removed.length > 0 && <details open><summary>Left out because your CV does not support it ({doc.removed.length})</summary>
        <ul>{doc.removed.map((l: string, i: number) => <li key={i}>{l}</li>)}</ul></details>}
      {doc.check.length > 0 && <p role="alert">In the job ad but not in your CV, check how these are worded: {doc.check.join(', ')}</p>}
      {doc.unverified.length > 0 && <p role="alert">Numbers not found in your CV: {doc.unverified.join(', ')}</p>}
      {doc.kind === 'outreach' && <p role={doc.text.length > 300 ? 'alert' : undefined}>{doc.text.length}/300 characters</p>}
      <textarea aria-label="Draft document" rows={14} style={{ width: '100%' }} value={doc.text} onChange={e => setDoc({ ...doc, text: e.target.value })} />
      <button disabled={busy} onClick={() => run(() => window.cl('exportPdf', doc.text))}>I have checked it: export PDF</button>
    </>}
  </div>;
}
