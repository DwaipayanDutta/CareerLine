import type { NewJob } from './store';

export const BOARDS = ['greenhouse','lever','lever-eu','ashby','workable','recruitee','smartrecruiters','breezy','bamboohr','teamtailor'];
export type Filters = { keyword: string; exclude?: string; location?: string };

const plain = (s = '') => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
const words = (s = '') => s.toLowerCase().split(',').map(w => w.trim()).filter(Boolean);
const day = (v: unknown) => { const d = new Date((v ?? '') as string); return v && !isNaN(+d) ? d.toISOString().slice(0, 10) : ''; };
const place = (...parts: unknown[]) => parts.filter(Boolean).join(', ');
const validSlug = (s: string) => /^[\w-]+(\.[\w-]+)*$/.test(s);

// Turn a pasted careers page link into a board type and company name.
export function detectBoard(link: string): { type: string; slug: string } | null {
  let u: URL;
  try { u = new URL(link.trim()); } catch { return null; }
  const host = u.hostname.toLowerCase(), first = u.pathname.split('/').filter(Boolean)[0] ?? '';
  const byPath: Record<string, string> = { 'boards.greenhouse.io': 'greenhouse', 'job-boards.greenhouse.io': 'greenhouse',
    'jobs.lever.co': 'lever', 'jobs.eu.lever.co': 'lever-eu', 'jobs.ashbyhq.com': 'ashby', 'apply.workable.com': 'workable',
    'jobs.smartrecruiters.com': 'smartrecruiters', 'careers.smartrecruiters.com': 'smartrecruiters' };
  if (byPath[host]) return validSlug(first) ? { type: byPath[host], slug: first } : null;
  const sub = host.match(/^([\w-]+)\.(recruitee\.com|breezy\.hr|bamboohr\.com|teamtailor\.com)$/);
  return sub ? { type: sub[2].split('.')[0], slug: sub[1] } : null;
}

type Found = NewJob & { detail?: string };

export async function scanBoard(type: string, slug: string, keyword: string, send: typeof fetch = fetch, exclude = '', location = ''): Promise<NewJob[]> {
  if (!validSlug(slug)) throw new Error('Enter the company name exactly as it appears in the board link');
  const want = words(keyword), skip = words(exclude), where = words(location);
  if (!want.length) throw new Error('Enter a job title keyword');
  if (!BOARDS.includes(type)) throw new Error('Unknown board type');

  const get = async (url: string) => {
    const res = await send(url, { signal: AbortSignal.timeout(30000) }).catch(() => { throw new Error('The job board did not respond'); });
    if (!res.ok) throw new Error('No board was found for that company name');
    return res;
  };
  const json = async (url: string): Promise<any> => (await get(url)).json().catch(() => { throw new Error('No board was found for that company name'); });
  const job = (title: unknown, url: unknown, loc: unknown, posted: unknown, description: string, detail?: string): Found =>
    ({ company: slug, title: String(title ?? '').trim(), url: String(url ?? ''), location: String(loc ?? ''), posted: day(posted), description, detail });
  let found: Found[] = [];

  if (type === 'greenhouse') {
    const d = await json(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`);
    found = (d.jobs ?? []).map((j: any) => job(j.title, j.absolute_url, j.location?.name, j.first_published, plain(j.content)));
  } else if (type === 'lever' || type === 'lever-eu') {
    const d = await json(`https://api${type === 'lever-eu' ? '.eu' : ''}.lever.co/v0/postings/${slug}?mode=json`);
    found = d.map((j: any) => job(j.text, j.hostedUrl, j.categories?.location, j.createdAt,
      [j.descriptionPlain, ...(j.lists ?? []).map((l: any) => `${l.text}\n${plain(l.content)}`), j.additionalPlain].filter(Boolean).join('\n')));
  } else if (type === 'ashby') {
    const d = await json(`https://api.ashbyhq.com/posting-api/job-board/${slug}`);
    found = (d.jobs ?? []).map((j: any) => job(j.title, j.jobUrl, j.location, j.publishedAt, j.descriptionPlain ?? ''));
  } else if (type === 'workable') {
    const d = await json(`https://apply.workable.com/api/v1/widget/accounts/${slug}?details=true`);
    found = (d.jobs ?? []).map((j: any) => job(j.title, j.url, place(j.city, j.country, j.telecommuting && 'Remote'), j.published_on, plain(j.description)));
  } else if (type === 'recruitee') {
    const d = await json(`https://${slug}.recruitee.com/api/offers/`);
    found = (d.offers ?? []).map((j: any) => job(j.title, j.careers_url, place(j.location, j.remote && 'Remote'), j.published_at,
      plain([j.description, j.requirements].filter(Boolean).join('\n'))));
  } else if (type === 'breezy') {
    const d = await json(`https://${slug}.breezy.hr/json`);
    found = d.map((j: any) => job(j.name, j.url, place(j.location?.name, j.location?.country?.name, j.location?.is_remote && 'Remote'), j.published_date, ''));
  } else if (type === 'bamboohr') {
    const d = await json(`https://${slug}.bamboohr.com/careers/list`);
    found = (d.result ?? []).map((j: any) => job(j.jobOpeningName, `https://${slug}.bamboohr.com/careers/${j.id}`,
      place(j.location?.city, j.location?.state, j.isRemote && 'Remote'), '', '', `https://${slug}.bamboohr.com/careers/${encodeURIComponent(j.id)}/detail`));
  } else if (type === 'smartrecruiters') {
    for (let offset = 0; offset < 1000; offset += 100) {
      const d = await json(`https://api.smartrecruiters.com/v1/companies/${slug}/postings?limit=100&offset=${offset}`);
      const list: any[] = d.content ?? [];
      found.push(...list.map(j => job(j.name, `https://jobs.smartrecruiters.com/${slug}/${j.id}`,
        j.location?.fullLocation ?? place(j.location?.city, j.location?.country, j.location?.remote && 'Remote'), j.releasedDate, '',
        `https://api.smartrecruiters.com/v1/companies/${slug}/postings/${encodeURIComponent(j.id)}`)));
      if (list.length < 100) break;
    }
  } else {
    let last = '';
    for (let offset = 0; offset < 1000; offset += 100) {
      const xml = await (await get(`https://${slug}.teamtailor.com/jobs.rss${offset ? `?offset=${offset}` : ''}`)).text();
      const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]);
      const tag = (s: string, t: string) => plain(s.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1]);
      if (!items.length || items[0] === last) break;
      last = items[0];
      // The description is escaped HTML, so it is cleaned twice.
      found.push(...items.map(i => job(tag(i, 'title'), tag(i, 'link'), tag(i, 'tt:city'), tag(i, 'pubDate'), plain(tag(i, 'description')))));
      if (items.length < 100) break;
    }
  }

  const matched = found.filter(j => {
    const title = j.title.toLowerCase(), loc = j.location!.toLowerCase();
    return want.some(w => title.includes(w)) && !skip.some(w => title.includes(w)) && (!where.length || !loc || where.some(w => loc.includes(w)));
  });
  // Some boards list jobs without text; fetch it for the matches only.
  for (const j of matched.filter(j => j.detail).slice(0, 100)) {
    try {
      const d = await json(j.detail!);
      j.description = plain(type === 'bamboohr' ? d.result?.jobOpening?.description ?? '' :
        Object.values(d.jobAd?.sections ?? {}).map((s: any) => s?.text ?? '').join('\n'));
    } catch { /* keep the listing without a description */ }
  }
  return matched.map(({ detail, ...j }) => j);
}
