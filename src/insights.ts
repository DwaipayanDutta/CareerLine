import type { Job } from './store-types';

export type History = { job: number; status: string; at: string };

const DAY = 864e5;
const days = (from: string, to: string) => Math.floor((Date.parse(to) - Date.parse(from)) / DAY);
const plus = (from: string, n: number) => new Date(Date.parse(from) + n * DAY).toISOString().slice(0, 10);
const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}+#]+/gu, ' ').trim();

export function followUps(jobs: Job[], events: History[], sent: { job: number; at: string }[], today: string) {
  return jobs.flatMap(j => {
    const stage = j.status === 'Submitted' ? [7, 7] : ['Responded','Assessment'].includes(j.status) ? [1, 3] : j.status === 'Interview' ? [1, 3] : null;
    if (!stage) return [];
    const since = events.filter(e => e.job === j.id && e.status === j.status).map(e => e.at).sort().pop();
    if (!since) return [];
    const done = sent.filter(s => s.job === j.id && s.at >= since).map(s => s.at).sort();
    const cold = j.status === 'Submitted' && done.length >= 2;
    const due = cold ? '' : plus(done.length ? done[done.length - 1] : since, done.length ? stage[1] : stage[0]);
    return [{ id: j.id, title: j.title, company: j.company, status: j.status, waited: days(since, today), sent: done.length,
      due, state: cold ? 'cold' : due <= today ? 'due' : 'waiting' }];
  }).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
}

type Match = { score: number; items: { name: string; mandatory: boolean; met: boolean }[] };

export function stats(jobs: (Job & { match: Match | null })[], events: History[]) {
  const reached = (statuses: string[]) => jobs.filter(j =>
    statuses.includes(j.status) || events.some(e => e.job === j.id && statuses.includes(e.status)));
  const later = ['Interview','Offer','Hired'];
  const applied = reached(['Submitted','Responded','Assessment', ...later]);
  const heard = reached(['Responded','Assessment', ...later]);
  const interviews = reached(later);
  const offers = reached(['Offer','Hired']);
  const average = (list: typeof jobs) => {
    const scores = list.flatMap(j => j.match ? [j.match.score] : []);
    return scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  };
  // Requirements most often missing across evaluated jobs.
  const gaps = new Map<string, { name: string; jobs: number; required: number }>();
  for (const j of jobs) for (const r of j.match?.items ?? []) {
    if (r.met) continue;
    const g = gaps.get(norm(r.name)) ?? { name: r.name, jobs: 0, required: 0 };
    g.jobs++;
    if (r.mandatory) g.required++;
    gaps.set(norm(r.name), g);
  }
  return { saved: jobs.length, applied: applied.length, heard: heard.length, interviews: interviews.length, offers: offers.length,
    interviewScore: average(interviews), otherScore: average(applied.filter(j => !interviews.includes(j))),
    gaps: [...gaps.values()].sort((a, b) => b.jobs - a.jobs || b.required - a.required).slice(0, 8) };
}

const PAY = /(?:[$€£₹]|\b(?:USD|EUR|GBP|INR)\s?)\s?\d[\d,.]*\s?(?:k\b|lakh\b|LPA\b)?(?:\s?(?:-|–|to)\s?(?:[$€£₹]|\b(?:USD|EUR|GBP|INR)\s?)?\s?\d[\d,.]*\s?(?:k\b|lakh\b|LPA\b)?)?|\b\d+(?:\.\d+)?\s?(?:-|–|to)\s?\d+(?:\.\d+)?\s?LPA\b/i;

// Observations to help judge a posting. They are not accusations and do not change the match score.
export function signals(job: Job, all: Job[], today: string) {
  const out: string[] = [];
  const age = job.posted ? days(job.posted, today) : null;
  if (age !== null) out.push(age > 60 ? `Posted ${age} days ago: may be stale` : age > 30 ? `Posted ${age} days ago` : `Posted recently (${Math.max(age, 0)} days ago)`);
  const again = all.filter(o => o.id !== job.id && norm(o.company) === norm(job.company) && norm(o.title) === norm(job.title)
    && o.url !== job.url && Math.abs(days(o.added || today, job.added || today)) >= 14 && Math.abs(days(o.added || today, job.added || today)) <= 90);
  if (again.length) out.push('Same title saved earlier under another link: possibly reposted');
  if (job.description && job.description.length < 500) out.push('Very short description');
  const pay = job.description.match(PAY)?.[0]?.trim().replace(/[.,]$/, '');
  out.push(pay ? `Pay mentioned: ${pay}` : 'Pay: not posted');
  return out;
}

const CLOSED = /no longer (?:accepting applications|available|open)|(?:job|position|role|posting|vacancy) (?:is|has been) (?:closed|filled|expired)|(?:job|posting) has expired/i;

// Conservative: only a missing page or an explicit notice counts as closed.
export async function checkPosting(url: string, send: typeof fetch = fetch): Promise<string> {
  let res: Response;
  try { res = await send(url, { signal: AbortSignal.timeout(20000) }); }
  catch { return 'Could not check: the site did not respond'; }
  if (res.status === 404 || res.status === 410) return 'Closed: the page no longer exists';
  if (!res.ok) return `Could not check: the site answered ${res.status}`;
  const text = (await res.text()).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  return CLOSED.test(text) ? 'Closed: the page says it is no longer open' : 'No closure notice found. Open the page to confirm';
}
