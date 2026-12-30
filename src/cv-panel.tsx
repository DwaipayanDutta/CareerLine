import { useEffect, useState } from 'react';
declare const window: any;

export function CvPanel({ pid, model, setModel, busy, run, changed }: any) {
  const [cvs, setCvs] = useState<any[]>([]);
  const [draft, setDraft] = useState('');
  const cv = cvs.find(c => c.active);
  const load = async () => {
    const list = pid ? await window.cl('cvs', pid) : [];
    setCvs(list); setDraft(list.find((c: any) => c.active)?.data ?? '');
  };
  useEffect(() => { run(load); }, []);
  const act = (...a: unknown[]) => run(async () => { await window.cl(...a); await load(); await changed(); });

  return <section className="card" onDragOver={e => e.preventDefault()}
    onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) act('upload', pid, window.pathOf(f)); }}>
    <h2>Your experience. Your next move.</h2>
    <button disabled={!pid || busy} onClick={() => act('upload', pid)}>Upload your CV</button> or drop a PDF, DOCX or TXT here.
    {cv && <>
      <p><select aria-label="Active CV" value={cv.id} onChange={e => act('activate', pid, +e.target.value)}>
        {cvs.map((c, i) => <option key={c.id} value={c.id}>Version {cvs.length - i}: {c.filename}</option>)}
      </select> <b>{cv.verified ? 'Profile verified' : 'Profile not verified'}</b></p>
      <label>Ollama model name<input value={model} onChange={e => setModel(e.target.value)} placeholder="A model you have installed" /></label>
      <button disabled={busy || !model} onClick={() => act('analyse', pid, model)}>Analyse CV</button>
      <details><summary>Extracted text</summary><pre style={{ whiteSpace: 'pre-wrap' }}>{cv.text}</pre></details>
      {cv.data && <label>Check and correct your profile
        <textarea rows={12} value={draft} onChange={e => setDraft(e.target.value)} />
        <button disabled={busy} onClick={() => act('saveCv', pid, cv.id, draft, true)}>Confirm profile</button></label>}
    </>}
  </section>;
}
