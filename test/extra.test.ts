import test from 'node:test';
import assert from 'node:assert/strict';
import { scanBoard } from '../src/boards';
import { draft, toCsv } from '../src/docs';

test('board scan filters by title and cleans HTML', async () => {
  const send = (async () => new Response(JSON.stringify({ jobs: [
    { title: 'Data Engineer', absolute_url: 'https://x.io/1', content: '&lt;p&gt;Python&lt;/p&gt;' }, { title: 'Chef' }] }))) as typeof fetch;
  const jobs = await scanBoard('greenhouse', 'acme', 'data', send);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].description, 'Python');
  await assert.rejects(scanBoard('lever', '../x', 'a', send), /company name/);
});
test('invented numbers are flagged and CSV formulas neutralised', async () => {
  const r = await draft('letter', '5 years', { title: 'T', company: 'C', description: '' } as any, async () => ({ text: '5 years, 40% faster' }));
  assert.deepEqual(r.unverified, ['40']);
  assert.match(toCsv([{ t: '=1+1' }], ['t']), /"'=1\+1"/);
});
