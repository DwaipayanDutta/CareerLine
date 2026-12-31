import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { scanBoard, detectBoard, BOARDS } from '../src/boards';
import { followUps, stats, signals, checkPosting } from '../src/insights';
import { openStore } from '../src/store';

const temp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cl-')), 't.db');
const reply = (body: unknown, status = 200) => (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;
const job = (o: any) => ({ id: 1, title: 'Data Engineer', company: 'Acme', url: '', description: '', status: 'Discovered', location: '', posted: '', notes: '', added: '2026-01-01', ...o });

test('every board type reads its listing shape', async () => {
  const title = 'Data Engineer';
  const bodies: Record<string, unknown> = {
    greenhouse: { jobs: [{ title }] }, lever: [{ text: title }], 'lever-eu': [{ text: title }], ashby: { jobs: [{ title }] },
    workable: { jobs: [{ title }] }, recruitee: { offers: [{ title }] }, smartrecruiters: { content: [{ name: title, id: '1' }] },
    breezy: [{ name: title }], bamboohr: { result: [{ jobOpeningName: title, id: 1 }] },
    teamtailor: `<rss><item><title>${title}</title><link>https://a.teamtailor.com/jobs/1</link><pubDate>Mon, 05 Jan 2026 10:00:00 GMT</pubDate></item></rss>`,
  };
  for (const type of BOARDS) {
    const found = await scanBoard(type, 'acme', 'chef, data', reply(bodies[type]));
    assert.equal(found[0]?.title, title, type);
  }
});

test('scan applies exclude and location filters', async () => {
  const send = reply({ jobs: [{ title: 'Data Engineer', location: 'Pune' }, { title: 'Senior Data Engineer', location: 'Pune' }, { title: 'Data Analyst', location: 'Berlin' }] });
  const found = await scanBoard('ashby', 'acme', 'data', send, 'senior', 'pune');
  assert.deepEqual(found.map(j => j.title), ['Data Engineer']);
});

test('board links are recognised', () => {
  assert.deepEqual(detectBoard('https://jobs.lever.co/acme/123'), { type: 'lever', slug: 'acme' });
  assert.deepEqual(detectBoard('https://acme.bamboohr.com/careers'), { type: 'bamboohr', slug: 'acme' });
  assert.equal(detectBoard('https://example.com/jobs'), null);
  assert.equal(detectBoard('acme'), null);
});

test('follow-ups come due after a week and go cold after two', () => {
  const jobs = [job({ status: 'Submitted' })], events = [{ job: 1, status: 'Submitted', at: '2026-01-01' }];
  assert.equal(followUps(jobs, events, [], '2026-01-05')[0].state, 'waiting');
  assert.equal(followUps(jobs, events, [], '2026-01-08')[0].state, 'due');
  const sent = [{ job: 1, at: '2026-01-08' }];
  assert.equal(followUps(jobs, events, sent, '2026-01-09')[0].due, '2026-01-15');
  assert.equal(followUps(jobs, events, [...sent, { job: 1, at: '2026-01-15' }], '2026-02-01')[0].state, 'cold');
});

test('stats count stages reached and common gaps', () => {
  const match = { score: 60, items: [{ name: 'Kafka', mandatory: true, met: false }] };
  const s = stats([job({ status: 'Rejected', match }), job({ id: 2, match: null })], [{ job: 1, status: 'Interview', at: '2026-01-02' }]);
  assert.equal(s.interviews, 1);
  assert.equal(s.applied, 1);
  assert.deepEqual(s.gaps, [{ name: 'Kafka', jobs: 1, required: 1 }]);
});

test('posting signals and closure check are conservative', async () => {
  const old = job({ id: 1, url: 'https://a/1', added: '2026-01-01' });
  const again = job({ id: 2, url: 'https://a/2', added: '2026-02-01', posted: '2025-11-01', description: 'Pay ₹20 LPA.' });
  const out = signals(again, [old, again], '2026-02-01').join('|');
  assert.match(out, /stale.*reposted.*Pay mentioned: ₹20 LPA/);
  assert.match(await checkPosting('https://a/1', reply('', 404)), /^Closed/);
  assert.match(await checkPosting('https://a/1', reply('<p>This job is no longer available</p>')), /^Closed/);
  assert.match(await checkPosting('https://a/1', reply('', 403)), /^Could not check/);
  assert.match(await checkPosting('https://a/1', reply('<script>"job has expired"</script>Apply now')), /^No closure/);
});

test('a version 1 database is upgraded in place and history is kept per profile', () => {
  const file = temp();
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE profiles(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE jobs(id INTEGER PRIMARY KEY, profile INTEGER NOT NULL, title TEXT NOT NULL, company TEXT NOT NULL, url TEXT NOT NULL,
      description TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Discovered');
    INSERT INTO profiles VALUES(1,'a'); INSERT INTO jobs VALUES(1,1,'Dev','Acme','','','Discovered');`);
  old.close();
  const s = openStore(file);
  assert.equal(s.jobs(1)[0].title, 'Dev');
  s.setStatus(1, 1, 'Submitted');
  s.setStatus(1, 1, 'Submitted');
  s.setStatus(2, 1, 'Offer');
  assert.equal(s.events(1).length, 1);
  assert.throws(() => s.addFollowup(2, 1), /not found/);
  s.saveBoard(1, { type: 'lever', slug: 'acme', keyword: 'dev', exclude: '', location: '' });
  s.saveBoard(1, { type: 'lever', slug: 'acme', keyword: 'data', exclude: '', location: '' });
  assert.deepEqual(s.boards(1).map(b => b.keyword), ['data']);
  const copy = temp();
  s.backup(copy);
  s.removeJob(1, 1);
  assert.equal(s.events(1).length, 0);
  s.close();
  const restored = openStore(copy);
  assert.equal(restored.jobs(1).length, 1);
  restored.close();
});
