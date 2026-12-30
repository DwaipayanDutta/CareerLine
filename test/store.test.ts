import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore, cleanUrl } from '../src/store';
const job = { title: 'Data Analyst', company: 'Acme', url: '', description: '' };

test('profiles are isolated and duplicates rejected', () => {
  const s = openStore(':memory:'), a = s.addProfile('A'), b = s.addProfile('B');
  s.addJob(a, job);
  assert.throws(() => s.addJob(a, { ...job, title: 'data  analyst' }), /already saved/);
  s.addJob(b, job);
  s.setStatus(b, s.jobs(a)[0].id, 'Offer'); // wrong profile: no effect
  assert.equal(s.jobs(a)[0].status, 'Discovered');
  assert.throws(() => s.setStatus(a, 1, 'Nope'), /Unknown/);
});
test('links are https only and tracking is stripped', () => {
  assert.equal(cleanUrl('https://example.com/j?id=1&utm_source=x#top'), 'https://example.com/j?id=1');
  assert.throws(() => cleanUrl('file:///c:/x'));
});
