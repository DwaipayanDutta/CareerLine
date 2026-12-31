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
const limit = (s: string) => { if (s.length > 30000) throw new Error('The text is too long to analyse in one pass'); return s; };

export const parseProfile = (text: string, ask: Ask) => ask(limit(
`Extract this CV as JSON with keys name, contact, summary, totalExperience, employment, jobTitles, technicalSkills, functionalSkills, industries, projects, achievements, education, certifications, tools, inferred. Use only what is written. Put anything you inferred under "inferred" only. Use null or [] when absent.
CV:\n${text}`));

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
// Headings a model may return as if they were requirements.
const HEADINGS = /^(required |preferred )?(skills?|experience|projects?|role|seniority|domain|education|certifications?|tools?|industr(y|ies)|achievements?|requirements?|qualifications?)$/;
const NEGATED = /\b(no|not|never|without|lack|lacks|lacking|learning)\b/i;
// The term as a whole word, so "Java" does not match "JavaScript".
const has = (text: string, term: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}+#])`, 'iu').test(text);

export async function evaluate(cv: string, jd: string, ask: Ask) {
  if (!jd.trim()) throw new Error('Add the job description before evaluating');
  // The requirements are read without the CV, so CV content cannot become a requirement.
  const listed = await ask(limit(
`List what this job asks of a candidate: each skill, tool, qualification or kind of experience, one per entry. Return JSON {"requirements":[{"name":string,"mandatory":boolean}]}. Copy each name word for word from the job text.
JOB:\n${jd}`));
  const job = norm(jd), seen = new Set<string>();
  const reqs: { name: string; mandatory: boolean }[] = [];
  for (const r of Array.isArray(listed?.requirements) ? listed.requirements : [])
    for (const part of String(r?.name ?? '').split(/[,;]/)) {
      const name = part.replace(/^\s*(required|preferred)\s*:\s*/i, '').trim().replace(/\.$/, ''), key = norm(name);
      // Only what the job text really says counts.
      if (!key || seen.has(key) || HEADINGS.test(key) || !has(job, key)) continue;
      seen.add(key);
      const sentence = job.split(/(?<=[.!?])\s|\n/).find(x => has(x, key)) ?? '';
      reqs.push({ name, mandatory: r.mandatory === true && !/preferred|nice to have|bonus|a plus/.test(sentence) });
    }
  if (!reqs.length) throw new Error('No requirements could be identified, so no score was given. Try again or use a larger model');

  // A requirement named in the CV is met. The model is only asked about the others.
  const lines = cv.split('\nCONFIRMED PROFILE:')[0].split('\n');
  const items = reqs.map(r => {
    const line = lines.find(l => has(l, r.name) && !NEGATED.test(l))?.trim() ?? '';
    return { ...r, met: !!line, evidence: line, unconfirmed: false };
  });
  const open = items.filter(x => !x.met);
  if (open.length) {
    const out = await ask(limit(
`For each numbered requirement, say whether the CV shows it. Return JSON {"matches":[{"number":number,"met":boolean,"evidence":string}]}. evidence must be copied word for word from the CV, or "" if not met.
REQUIREMENTS:\n${open.map((x, i) => `${i + 1}. ${x.name}`).join('\n')}\nCV:\n${cv}`));
    const source = norm(cv);
    for (const m of Array.isArray(out?.matches) ? out.matches : []) {
      const item = open[Number(m?.number) - 1];
      if (!item || m.met !== true) continue;
      const evidence = norm(m.evidence);
      // A one-word requirement (usually a tool) must be named; a quote about something else is not enough.
      if (evidence.length >= 2 && source.includes(evidence) && /\s/.test(item.name)) Object.assign(item, { met: true, evidence: String(m.evidence) });
      else item.unconfirmed = true;
    }
  }
  const weight = (x: any) => x.mandatory ? 3 : 1;
  const sum = (a: any[]) => a.reduce((n, x) => n + weight(x), 0);
  const score = Math.round(100 * sum(items.filter(x => x.met)) / sum(items));
  const gap = items.some(x => x.mandatory && !x.met);
  const unsure = items.filter(x => x.unconfirmed).length;
  const met = items.filter(x => x.met).length;
  return { score, stars: Math.max(1, Math.round(score / 20)), items,
    explanation: `${met} of ${items.length} requirements found in your CV.` +
      (unsure ? ` The model claimed ${unsure} more but could not show it; check those yourself.` : ''),
    recommendation: score >= 75 && !gap ? 'Apply' : score >= 50 ? 'Review the gaps first' : 'Weak match' };
}
