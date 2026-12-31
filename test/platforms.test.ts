import test from 'node:test';
import assert from 'node:assert/strict';
import { searchUrl, jobLink, findJobs } from '../src/platforms';
import { cleanUrl } from '../src/store';

test('search links carry the keyword and location', () => {
  assert.equal(searchUrl('linkedin', 'Data Engineer', 'Pune'), 'https://www.linkedin.com/jobs/search/?keywords=Data+Engineer&location=Pune');
  assert.equal(searchUrl('indeed', 'Data Engineer'), 'https://in.indeed.com/jobs?q=Data+Engineer');
  assert.equal(searchUrl('naukri', 'Data Engineer', 'Pune'), 'https://www.naukri.com/data-engineer-jobs-in-pune?k=Data+Engineer&l=Pune');
  assert.equal(searchUrl('iimjobs', 'Product Manager', 'Pune'), 'https://www.iimjobs.com/k/product-manager-jobs');
  assert.throws(() => searchUrl('naukri', '  '), /keyword/);
});

test('job links are recognised and tracking removed; lookalike hosts are refused', () => {
  assert.equal(jobLink('https://www.linkedin.com/comm/jobs/view/123456?trackingId=x')?.url, 'https://www.linkedin.com/jobs/view/123456');
  assert.equal(jobLink('https://in.linkedin.com/jobs/view/data-engineer-at-acme-987')?.url, 'https://www.linkedin.com/jobs/view/987');
  assert.equal(jobLink('https://in.indeed.com/rc/clk?jk=ab12&from=email')?.url, 'https://in.indeed.com/viewjob?jk=ab12');
  assert.equal(jobLink('https://www.naukri.com/job-listings-data-engineer-acme-pune-050826011769?src=x')?.platform, 'naukri');
  assert.equal(jobLink('https://www.iimjobs.com/j/acme-product-manager-1742118?ref=a')?.url, 'https://www.iimjobs.com/j/acme-product-manager-1742118');
  assert.equal(jobLink('https://notlinkedin.com/jobs/view/1'), null);
  assert.equal(jobLink('https://linkedin.com.evil.example/jobs/view/1'), null);
  assert.equal(jobLink('https://www.naukri.com/data-jobs'), null);
  assert.equal(cleanUrl('https://www.linkedin.com/comm/jobs/view/5?trackingId=y'), 'https://www.linkedin.com/jobs/view/5');
});

test('a plain text alert gives title, company and location', () => {
  const jobs = findJobs(`Your job alert\n---------\nData Engineer\nAcme\nPune, India\nView job: https://www.linkedin.com/comm/jobs/view/111/?x=1\n\n---------\nAnalyst\nGlobex\nDelhi\nView job: https://www.linkedin.com/comm/jobs/view/222/`);
  assert.deepEqual(jobs.map(j => [j.title, j.company, j.location]), [['Data Engineer', 'Acme', 'Pune, India'], ['Analyst', 'Globex', 'Delhi']]);
});

test('pasted rich text links merge duplicates and fall back to the link for a title', () => {
  const href = 'https://www.iimjobs.com/j/acme-product-manager-1742118';
  const jobs = findJobs('', [{ href, text: 'Apply now' }, { href: `${href}?x=1`, text: '' }, { href: 'https://example.com', text: 'x' }]);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].title, 'Acme Product Manager');
});

test('a saved email source is decoded', () => {
  const jobs = findJobs('Content-Transfer-Encoding: quoted-printable\n\nhttps://in.indeed.com/viewjob?jk=3Dabc1=\n23');
  assert.equal(jobs[0].url, 'https://in.indeed.com/viewjob?jk=abc123');
});
