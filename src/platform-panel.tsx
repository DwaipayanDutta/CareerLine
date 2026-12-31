import { useState } from 'react';
import { PLATFORMS, searchUrl, findJobs, decodeEmail, type FoundJob, type Platform } from './platforms';
declare const window: any;

const anchorsIn = (html: string) => [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('a[href]')]
  .map(a => ({ href: a.getAttribute('href') ?? '', text: a.textContent ?? '' }));

export function PlatformPanel({ pid, busy, run, changed }: any) {
  const [platform, setPlatform] = useState<Platform>('naukri');
  const [keyword, setKeyword] = useState('');
  const [location, setLocation] = useState('');
  const [text, setText] = useState('');
  const [html, setHtml] = useState('');
  const [found, setFound] = useState<FoundJob[]>([]);
  const [note, setNote] = useState('');
  const edit = (i: number, patch: Partial<FoundJob>) => setFound(found.map((j, n) => n === i ? { ...j, ...patch } : j));

  const read = () => {
    const source = decodeEmail(text);
    const list = findJobs(text, anchorsIn(html || (/<a\s/i.test(source) ? source : '')));
    setFound(list);
    setNote(list.length ? '' : 'No job links found. Email links that go through a tracking address cannot be read; copy the job page address instead.');
  };
  const addAll = () => run(async () => {
    let added = 0;
    for (const j of found) try {
      await window.cl('addJob', pid, { title: j.title.trim(), company: j.company.trim() || 'Company not stated', location: j.location, url: j.url, description: '' });
      added++;
    } catch { /* already saved or missing a title */ }
    setNote(`${added} added, ${found.length - added} skipped. Open each job to paste its description before scoring.`);
    setFound([]); setText(''); setHtml('');
    await changed();
  });

  return <section className="card">
    <h2>Naukri, IIMJobs, Indeed and LinkedIn</h2>
    <p>Search opens in your browser. CareerLine does not log in to these sites or collect from them.</p>
    <select aria-label="Job site" value={platform} onChange={e => setPlatform(e.target.value as Platform)}>
      {Object.entries(PLATFORMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
    <input aria-label="Search job title" placeholder="Job title" value={keyword} onChange={e => setKeyword(e.target.value)} />
    <input aria-label="Search location" placeholder={platform === 'iimjobs' ? 'Location: choose it on the site' : 'Location'} disabled={platform === 'iimjobs'} value={location} onChange={e => setLocation(e.target.value)} />
    <button disabled={busy || !keyword.trim()} onClick={() => run(async () => window.cl('open', searchUrl(platform, keyword, location)))}>Search on {PLATFORMS[platform]}</button>
    <label>Paste a job alert email or job links
      <textarea rows={4} value={text} onChange={e => { setText(e.target.value); if (!e.target.value) setHtml(''); }}
        onPaste={e => setHtml(h => h + e.clipboardData.getData('text/html'))} /></label>
    <button disabled={!text.trim()} onClick={read}>Find jobs</button>
    <p role="status">{note}</p>
    {found.length > 0 && <>
      {found.map((j, i) => <div key={j.url}>
        {PLATFORMS[j.platform]}
        <input aria-label={`Title ${i + 1}`} placeholder="Job title (required)" value={j.title} onChange={e => edit(i, { title: e.target.value })} />
        <input aria-label={`Company ${i + 1}`} placeholder="Company" value={j.company} onChange={e => edit(i, { company: e.target.value })} />
        <button onClick={() => setFound(found.filter((_, n) => n !== i))}>Remove</button>
        <br /><small>{j.url}</small>
      </div>)}
      <button disabled={!pid || busy || !found.some(j => j.title.trim())} onClick={addAll}>Add {found.filter(j => j.title.trim()).length} jobs</button>
    </>}
  </section>;
}
