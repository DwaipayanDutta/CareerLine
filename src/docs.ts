import type { Ask } from './cv';
import type { Job } from './store';

const tasks: Record<string, string> = {
  resume: 'Write an ATS-friendly plain text resume tailored to the job by selecting and reordering CV facts. Keep the wording of the CV, one fact per line.',
  letter: 'Write a concise cover letter for the job.',
  interview: 'Write likely interview questions for the job, with talking points taken from the CV.',
  stories: 'Write five interview stories in STAR+Reflection form, each using only events in the CV. Mark every missing detail as [fill in].',
  answers: 'Draft answers to common application form questions for this job, such as why this company, why this role and a relevant achievement. Mark anything only the candidate knows as [fill in].',
  outreach: 'Write a LinkedIn connection note to a recruiter or hiring manager for this job, at most 300 characters, with no phone number.',
  email: 'Write a short application email with a subject line and a list of attachments to include. Include no phone number.',
  followup: 'Write a brief, polite follow-up message about an application already sent for this job.',
  research: 'List what to find out about this company and role before applying or interviewing, with questions to ask them. State no facts about the company beyond the job text.',
  learn: 'List the requirements of this job that the CV does not show, and for each a small practical way to build it. Claim no experience the CV lacks.',
};
// Words a resume may use that need no support in the CV.
const FILLER = new Set(('a an and the of to in on at for with by from as is are was were be been i my me ' +
  'using used use including skills skill experience summary profile education employment work history projects project ' +
  'certifications certification achievements professional technical key tools roles role responsibilities present').split(' '));
const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? [];
const stem = (w: string) => w.length > 5 ? w.slice(0, 5) : w;

// Keep only sentences whose words all come from the CV and that do not borrow the target job's title or employer.
function supported(text: string, source: string, job: Job) {
  const known = new Set(words(source).map(stem));
  const flat = (s: string) => ` ${words(s).join(' ')} `;
  const borrowed = [job.title, job.company].map(flat).filter(p => p.trim() && !flat(source).includes(p));
  const removed: string[] = [];
  const kept = text.split('\n').map(line => !line.trim() ? '' : line.split(/(?<=[.!?])\s+/).filter(sentence => {
    const ok = words(sentence).every(w => FILLER.has(w) || known.has(stem(w))) && !borrowed.some(p => flat(sentence).includes(p));
    if (!ok) removed.push(sentence.trim());
    return ok;
  }).join(' ') || null).filter(l => l !== null).join('\n').trim();
  return { kept, removed };
}

// In letters and messages new wording is normal, so only point out what to check.
function toCheck(text: string, source: string, job: Job) {
  const known = new Set(words(`${source} ${job.title} ${job.company}`).map(stem));
  const terms = (job.description.match(/\b[A-Z][\p{L}\p{N}+#]*/gu) ?? [])
    .filter(t => !FILLER.has(t.toLowerCase()) && !/^(required|preferred|we|you|our)$/i.test(t) && !known.has(stem(t.toLowerCase())));
  const said = new Set(words(text));
  return [...new Set(terms)].filter(t => said.has(t.toLowerCase()));
}

export async function draft(kind: string, source: string, job: Job, ask: Ask) {
  if (!tasks[kind]) throw new Error('Unknown document type');
  const out = await ask(`${tasks[kind]} Never add employers, dates, skills, numbers or achievements that are not in the CV. The job below is one the candidate is applying for: they have not held it, so never list its title or company as their experience. Return JSON {"text":string}.
CV:\n${source}\nJOB: ${job.title} at ${job.company}\n${job.description}`);
  let text = String(out?.text ?? '').trim();
  if (!text) throw new Error('The model returned an empty document');
  let removed: string[] = [], check: string[] = [];
  if (kind === 'resume') {
    const result = supported(text, source, job);
    removed = result.removed;
    // If little survives, start from the CV itself instead of a fragment.
    text = words(result.kept).length >= 15 ? result.kept : source.split('\nCONFIRMED PROFILE:')[0].trim();
  } else if (kind !== 'research' && kind !== 'learn') check = toCheck(text, source, job);
  // Flag figures that do not appear in the CV.
  const known = new Set(source.match(/\d+/g));
  return { text, removed, check, unverified: [...new Set(text.match(/\d+/g))].filter(n => !known.has(n)) };
}
export const toCsv = (rows: Record<string, unknown>[], keys: string[]) =>
  [keys, ...rows.map(r => keys.map(k => r[k]))].map(line => line.map(v => {
    const s = String(v ?? '');
    return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  }).join(',')).join('\r\n');
