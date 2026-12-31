// Naukri, IIMJobs, Indeed and LinkedIn do not permit automated collection, so nothing here
// contacts them. It builds search links for the user's browser and reads what the user pastes.
export type Platform = 'naukri' | 'iimjobs' | 'indeed' | 'linkedin';
export const PLATFORMS: Record<Platform, string> = { naukri: 'Naukri', iimjobs: 'IIMJobs', indeed: 'Indeed', linkedin: 'LinkedIn' };
export type FoundJob = { platform: Platform; url: string; title: string; company: string; location: string };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function searchUrl(platform: Platform, keyword: string, location = ''): string {
  const k = keyword.trim(), l = location.trim();
  if (!slug(k)) throw new Error('Enter a job title keyword');
  const q = (o: Record<string, string>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();
  if (platform === 'linkedin') return `https://www.linkedin.com/jobs/search/?${q({ keywords: k, location: l })}`;
  if (platform === 'indeed') return `https://in.indeed.com/jobs?${q({ q: k, l })}`;
  if (platform === 'naukri') return `https://www.naukri.com/${slug(k)}-jobs${slug(l) ? `-in-${slug(l)}` : ''}?${q({ k, l })}`;
  // IIMJobs has keyword pages only; it takes no location in the link.
  return `https://www.iimjobs.com/k/${slug(k)}-jobs`;
}

// Recognise a single job's link and reduce it to one stable address.
export function jobLink(raw: string): { platform: Platform; url: string } | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase();
  const on = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (on('linkedin.com')) {
    const id = u.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d+)/)?.[1] ?? u.searchParams.get('currentJobId');
    return id && /^\d+$/.test(id) ? { platform: 'linkedin', url: `https://www.linkedin.com/jobs/view/${id}` } : null;
  }
  if (on('indeed.com')) {
    const id = u.searchParams.get('jk') ?? u.searchParams.get('vjk');
    return id && /^\w+$/.test(id) ? { platform: 'indeed', url: `https://${host}/viewjob?jk=${id}` } : null;
  }
  if (on('naukri.com'))
    return /^\/job-listings-.*\d{6,}/.test(u.pathname) ? { platform: 'naukri', url: `https://www.naukri.com${u.pathname}` } : null;
  if (on('iimjobs.com'))
    return /^\/j\/.*\d/.test(u.pathname) ? { platform: 'iimjobs', url: `https://www.iimjobs.com${u.pathname}` } : null;
  return null;
}

// A saved email source wraps lines and escapes characters.
export const decodeEmail = (s: string) => !/content-transfer-encoding:\s*quoted-printable/i.test(s) ? s :
  s.replace(/=\r?\n/g, '').replace(/(=[0-9A-F]{2})+/g, run => {
    try { return decodeURIComponent(run.replace(/=/g, '%')); } catch { return run; }
  });

const GENERIC = /^(view|apply|see)\b|^(view job|apply now|more details)$/i;
const fromSlug = (url: string) => {
  const m = url.match(/\/(?:job-listings-|j\/)([a-z0-9-]+?)-\d+(?:\.html)?$/i);
  return m ? m[1].replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : '';
};

// Links come from the pasted rich text (anchors) and from addresses written out in the text.
export function findJobs(text: string, anchors: { href: string; text: string }[] = []): FoundJob[] {
  const found = new Map<string, FoundJob>();
  const add = (href: string, title: string, company = '', location = '') => {
    const link = jobLink(href);
    if (!link) return;
    const old = found.get(link.url);
    found.set(link.url, { ...link, title: old?.title || title, company: old?.company || company, location: old?.location || location });
  };
  for (const a of anchors) {
    const lines = a.text.split('\n').map(s => s.trim()).filter(Boolean);
    add(a.href, lines[0] && !GENERIC.test(lines[0]) ? lines[0] : '', lines[1], lines[2]);
  }
  const lines = decodeEmail(text).split(/\r?\n/).map(s => s.trim());
  let block: string[] = [];
  for (const line of lines) {
    const urls = line.match(/https?:\/\/[^\s<>"')]+/g);
    if (urls) {
      // Alert emails list title, company and location just above the link.
      const [title = '', company = '', location = ''] = block.filter(s => !GENERIC.test(s)).slice(-3);
      for (const url of urls) add(url, title, company, location);
      block = [];
    } else if (/^[-=_*]{3,}$/.test(line)) block = [];
    else if (line) block.push(line);
  }
  return [...found.values()].map(j => ({ ...j, title: (j.title || fromSlug(j.url)).slice(0, 150), company: j.company.slice(0, 100), location: j.location.slice(0, 100) }));
}
