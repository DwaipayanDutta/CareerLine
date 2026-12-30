import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'careerline-'));
const fixture = (n: string) => path.join(process.cwd(), 'test', 'fixtures', n);
import { evaluate, extractText } from '../src/cv';
import { openStore } from '../src/store';

test('PDF and DOCX are read; corrupt files fail', async () => {
  for (const f of [fixture('cv.pdf'), fixture('cv.docx')]) assert.match((await extractText(f)).text, /Python and Azure/);
  const bad = path.join(tmp, 'bad.pdf');
  fs.writeFileSync(bad, 'junk');
  await assert.rejects(extractText(bad), /damaged/);
});
test('unsupported evidence is not credited; scores follow the CV version', async () => {
  const reply = { requirements: [{ name: 'Python', mandatory: true, met: true, evidence: 'Python' },
    { name: 'Kubernetes', mandatory: true, met: true, evidence: 'Kubernetes' }] };
  const r = await evaluate('I use Python daily', 'Needs Python, Kubernetes', async () => reply);
  assert.equal(r.score, 50);
  assert.equal(r.items[1].met, false);
  const db = path.join(tmp, 't.db');
  let s = openStore(db);
  const p = s.addProfile('A'), one = s.addCv(p, 'a.txt', Buffer.from('x'), 'x');
  s.addJob(p, { title: 'T', company: 'C', url: '', description: 'd' });
  s.saveEval(s.jobs(p)[0].id, one, r);
  s.close(); s = openStore(db);
  assert.equal(s.ranked(p)[0].match.score, 50);
  s.addCv(p, 'b.txt', Buffer.from('y'), 'y');
  assert.equal(s.ranked(p)[0].match, null);
  s.close(); // Windows locks open database files
});
