import { DatabaseSync } from 'node:sqlite';

import { STATUSES } from './store-types';
export { STATUSES };
export type Job = { id: number; title: string; company: string; url: string; description: string; status: string };
export type NewJob = Pick<Job, 'title'|'company'|'url'|'description'>;

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}+#]+/gu, ' ').trim();
export function cleanUrl(raw: string) {
  if (!raw.trim()) return '';
  const u = new URL(raw.trim());
  if (u.protocol !== 'https:') throw new Error('Job links must start with https://');
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|trk|ref)/i.test(k)) u.searchParams.delete(k);
  return u.toString();
}

export function openStore(file: string) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS profiles(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, profile INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL, company TEXT NOT NULL, url TEXT NOT NULL, description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Discovered');
    PRAGMA user_version=1;`);
  const jobs = (profile: number) => db.prepare('SELECT id,title,company,url,description,status FROM jobs WHERE profile=? ORDER BY id DESC').all(profile) as Job[];
  return {
    profiles: () => db.prepare('SELECT id,name FROM profiles ORDER BY name').all() as { id: number; name: string }[],
    addProfile(name: string) {
      if (!name.trim()) throw new Error('Enter a profile name');
      return Number(db.prepare('INSERT INTO profiles(name) VALUES(?)').run(name.trim()).lastInsertRowid);
    },
    jobs,
    addJob(profile: number, j: NewJob) {
      const title = j.title.trim(), company = j.company.trim(), url = cleanUrl(j.url);
      if (!title || !company) throw new Error('Title and company are required');
      // Same link, or same title and company when either side has no link.
      const dup = jobs(profile).some(x => (url && x.url === url) ||
        ((!url || !x.url) && norm(x.title) === norm(title) && norm(x.company) === norm(company)));
      if (dup) throw new Error('This job is already saved in this profile');
      db.prepare('INSERT INTO jobs(profile,title,company,url,description) VALUES(?,?,?,?,?)').run(profile, title, company, url, j.description.trim());
    },
    setStatus(profile: number, id: number, status: string) {
      if (!STATUSES.includes(status)) throw new Error('Unknown status');
      db.prepare('UPDATE jobs SET status=? WHERE id=? AND profile=?').run(status, id, profile);
    },
    close: () => db.close(),
  };
}
