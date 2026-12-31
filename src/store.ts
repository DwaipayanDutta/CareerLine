import { DatabaseSync } from 'node:sqlite';

import { STATUSES, type Job, type NewJob, type Board } from './store-types';
export { STATUSES };
import { jobLink } from './platforms';
export type { Job, NewJob, Board };

const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}+#]+/gu, ' ').trim();
export function cleanUrl(raw: string) {
  if (!raw.trim()) return '';
  const u = new URL(raw.trim());
  if (u.protocol !== 'https:') throw new Error('Job links must start with https://');
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|trk|ref)/i.test(k)) u.searchParams.delete(k);
  return jobLink(u.toString())?.url ?? u.toString();
}

export function openStore(file: string) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS profiles(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, profile INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      title TEXT NOT NULL, company TEXT NOT NULL, url TEXT NOT NULL, description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Discovered');
    PRAGMA user_version=2;`);
  // Columns added after version 1; existing databases keep their data.
  const have = (db.prepare('PRAGMA table_info(jobs)').all() as any[]).map(c => c.name);
  for (const c of ['location','posted','notes','added'])
    if (!have.includes(c)) db.exec(`ALTER TABLE jobs ADD COLUMN ${c} TEXT NOT NULL DEFAULT ''`);
  db.exec(`CREATE TABLE IF NOT EXISTS events(job INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, status TEXT NOT NULL, at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS followups(job INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE, at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS boards(id INTEGER PRIMARY KEY, profile INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      type TEXT NOT NULL, slug TEXT NOT NULL, keyword TEXT NOT NULL, exclude TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT '',
      UNIQUE(profile,type,slug));`);
  const today = () => new Date().toLocaleDateString('sv'); // local YYYY-MM-DD
  const owned = (profile: number, id: number) => {
    if (!db.prepare('SELECT 1 FROM jobs WHERE id=? AND profile=?').get(id, profile)) throw new Error('Job not found');
  };
  const jobs = (profile: number) => db.prepare('SELECT id,title,company,url,description,status,location,posted,notes,added FROM jobs WHERE profile=? ORDER BY id DESC').all(profile) as Job[];
  db.exec(`CREATE TABLE IF NOT EXISTS cvs(id INTEGER PRIMARY KEY, profile INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      filename TEXT, file BLOB, text TEXT, data TEXT NOT NULL DEFAULT '', verified INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1, uploaded TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS evals(job INTEGER REFERENCES jobs(id) ON DELETE CASCADE, cv INTEGER REFERENCES cvs(id) ON DELETE CASCADE,
      result TEXT NOT NULL, PRIMARY KEY(job,cv));`);
  const cvs = (profile: number) => db.prepare('SELECT id,filename,text,data,verified,active,uploaded FROM cvs WHERE profile=? ORDER BY id DESC').all(profile) as any[];
  const activate = (profile: number, id: number) => { db.prepare('UPDATE cvs SET active=(id=?) WHERE profile=?').run(id, profile); };
  const active = (profile: number) => cvs(profile).find(c => c.active);
  return {
    cvs, activate, active,
    addCv(profile: number, filename: string, file: Uint8Array, text: string) {
      const id = Number(db.prepare('INSERT INTO cvs(profile,filename,file,text) VALUES(?,?,?,?)').run(profile, filename, file, text).lastInsertRowid);
      activate(profile, id);
      return id;
    },
    saveCv(profile: number, id: number, data: string, verified: boolean) {
      JSON.parse(data);
      db.prepare('UPDATE cvs SET data=?, verified=? WHERE id=? AND profile=?').run(data, Number(verified), id, profile);
      db.prepare('DELETE FROM evals WHERE cv=? AND cv IN (SELECT id FROM cvs WHERE profile=?)').run(id, profile);
    },
    saveEval(job: number, cv: number, result: unknown) {
      db.prepare('INSERT OR REPLACE INTO evals VALUES(?,?,?)').run(job, cv, JSON.stringify(result));
    },
    ranked(profile: number) {
      const cv = active(profile);
      const get = db.prepare('SELECT result FROM evals WHERE job=? AND cv=?');
      return jobs(profile).map(j => {
        const row = cv && get.get(j.id, cv.id) as any;
        return { ...j, match: row ? JSON.parse(row.result) : null };
      }).sort((a, b) => (b.match?.score ?? -1) - (a.match?.score ?? -1));
    },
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
      db.prepare('INSERT INTO jobs(profile,title,company,url,description,location,posted,added) VALUES(?,?,?,?,?,?,?,?)')
        .run(profile, title, company, url, j.description.trim(), j.location?.trim() ?? '', j.posted ?? '', today());
    },
    setStatus(profile: number, id: number, status: string) {
      if (!STATUSES.includes(status)) throw new Error('Unknown status');
      const changed = db.prepare('UPDATE jobs SET status=? WHERE id=? AND profile=? AND status<>?').run(status, id, profile, status).changes;
      if (changed) db.prepare('INSERT INTO events VALUES(?,?,?)').run(id, status, today());
    },
    setNotes(profile: number, id: number, notes: string) {
      db.prepare('UPDATE jobs SET notes=? WHERE id=? AND profile=?').run(String(notes), id, profile);
    },
    setDescription(profile: number, id: number, description: string) {
      owned(profile, id);
      db.prepare('UPDATE jobs SET description=? WHERE id=?').run(String(description).trim(), id);
      db.prepare('DELETE FROM evals WHERE job=?').run(id); // the old score was for other text
    },
    removeJob(profile: number, id: number) {
      db.prepare('DELETE FROM jobs WHERE id=? AND profile=?').run(id, profile);
    },
    events: (profile: number) => db.prepare('SELECT e.job,e.status,e.at FROM events e JOIN jobs j ON j.id=e.job WHERE j.profile=?').all(profile) as any[],
    followups: (profile: number) => db.prepare('SELECT f.job,f.at FROM followups f JOIN jobs j ON j.id=f.job WHERE j.profile=?').all(profile) as any[],
    addFollowup(profile: number, id: number) {
      owned(profile, id);
      db.prepare('INSERT INTO followups VALUES(?,?)').run(id, today());
    },
    boards: (profile: number) => db.prepare('SELECT id,type,slug,keyword,exclude,location FROM boards WHERE profile=? ORDER BY slug').all(profile) as Board[],
    saveBoard(profile: number, b: Omit<Board, 'id'>) {
      db.prepare('INSERT OR REPLACE INTO boards(profile,type,slug,keyword,exclude,location) VALUES(?,?,?,?,?,?)')
        .run(profile, b.type, b.slug, b.keyword, b.exclude, b.location);
    },
    removeBoard(profile: number, id: number) {
      db.prepare('DELETE FROM boards WHERE id=? AND profile=?').run(id, profile);
    },
    backup(file: string) { db.prepare('VACUUM INTO ?').run(file); },
    close: () => db.close(),
  };
}
