import fs from 'node:fs/promises';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

// A DOCX is a ZIP: read its header and body XML through the central directory.
function docxText(b: Buffer) {
  let end = b.length - 22;
  while (b.readUInt32LE(end) !== 0x06054b50) end--;
  let p = b.readUInt32LE(end + 16);
  const parts: [string, string][] = [];
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    const len = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42);
    const name = b.toString('utf8', p + 46, p + 46 + len);
    if (/^word\/(header\d*|document)\.xml$/.test(name)) {
      const start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
      const raw = b.subarray(start, start + b.readUInt32LE(p + 20));
      parts.push([name, (b.readUInt16LE(p + 10) ? inflateRawSync(raw, { maxOutputLength: 20e6 }) : raw).toString('utf8')]);
    }
    p += 46 + len + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return parts.sort((a, c) => c[0].localeCompare(a[0])).map(x => x[1]).join('')
    .replace(/<\/w:p>|<w:br\/>/g, '\n').replace(/<w:tab\/>/g, ' ').replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

export async function extractText(file: string) {
  const ext = path.extname(file).toLowerCase();
  if (!['.pdf','.docx','.txt'].includes(ext)) throw new Error('Choose a PDF, DOCX or TXT file');
  if ((await fs.stat(file)).size > 10e6) throw new Error('The CV must be under 10 MB');
  const data = await fs.readFile(file);
  let text = '';
  try {
    if (ext === '.txt') text = data.toString('utf8');
    else if (ext === '.docx') text = docxText(data);
    else {
      const pdf = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const doc = await pdf.getDocument({ data: new Uint8Array(data) }).promise;
      for (let i = 1; i <= doc.numPages; i++)
        text += (await (await doc.getPage(i)).getTextContent()).items.map((x: any) => x.str + (x.hasEOL ? '\n' : ' ')).join('');
    }
  } catch { throw new Error('This file is damaged or protected and cannot be read'); }
  if (text.trim().length < 50) throw new Error('No readable text found. Scanned image CVs are not supported');
  return { text: text.trim(), data };
}

export type Ask = (prompt: string) => Promise<any>;
export const ollama = (model: string): Ask => async prompt => {
  const res = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST', signal: AbortSignal.timeout(300000),
    body: JSON.stringify({ model, stream: false, format: 'json', options: { temperature: 0, num_ctx: 16384 },
      messages: [{ role: 'user', content: prompt }] }),
  }).catch(() => { throw new Error('Ollama did not respond. Check that it is running'); });
  if (!res.ok) throw new Error(`Ollama could not use model "${model}"`);
  try { return JSON.parse((await res.json() as any).message.content); }
  catch { throw new Error('The model returned an unreadable answer. Try again'); }
};
const limit = (s: string) => { if (s.length > 30000) throw new Error('The text is too long to analyse in one pass'); return s; };

export const parseProfile = (text: string, ask: Ask) => ask(limit(
`Extract this CV as JSON with keys name, contact, summary, totalExperience, employment, jobTitles, technicalSkills, functionalSkills, industries, projects, achievements, education, certifications, tools, inferred. Use only what is written. Put anything you inferred under "inferred" only. Use null or [] when absent.
CV:\n${text}`));

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
export async function evaluate(cv: string, jd: string, ask: Ask) {
  if (!jd.trim()) throw new Error('Add the job description before evaluating');
  const out = await ask(limit(
`Compare the CV with the job. Return JSON {"requirements":[{"name":string,"mandatory":boolean,"met":boolean,"evidence":string}],"explanation":string}. Cover skills, experience, projects, role, seniority, domain, education and certifications that the job asks for. evidence must be copied word for word from the CV, or "" if not met.
CV:\n${cv}\nJOB:\n${jd}`));
  const reqs = (Array.isArray(out?.requirements) ? out.requirements : []).filter((r: any) => r?.name);
  if (!reqs.length) throw new Error('No requirements could be identified, so no score was given');
  const source = norm(cv);
  // A match counts only if its quoted evidence really appears in the CV.
  const items = reqs.map((r: any) => {
    const evidence = norm(r.evidence);
    const met = r.met === true && evidence.length >= 2 && source.includes(evidence);
    return { name: String(r.name), mandatory: r.mandatory === true, met, evidence: met ? String(r.evidence) : '' };
  });
  const weight = (x: any) => x.mandatory ? 3 : 1;
  const sum = (a: any[]) => a.reduce((n, x) => n + weight(x), 0);
  const score = Math.round(100 * sum(items.filter((x: any) => x.met)) / sum(items));
  const gap = items.some((x: any) => x.mandatory && !x.met);
  return { score, stars: Math.max(1, Math.round(score / 20)), items, explanation: String(out.explanation ?? ''),
    recommendation: score >= 75 && !gap ? 'Apply' : score >= 50 ? 'Review the gaps first' : 'Weak match' };
}
