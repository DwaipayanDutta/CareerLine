import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/cv';
import { draft } from '../src/docs';

const cv = `Asha Rao
Data Engineer, Initech, 2021 to 2025
Built Python and Kafka pipelines processing 2 million events a day.
Used Spark and Airflow for batch jobs. No Terraform experience.
B.Tech Computer Science, 2020`;
const jd = 'Required: Python, Kafka, Kubernetes, batch processing experience. Preferred: Terraform.';
const names = (...list: string[]) => ({ requirements: list.map(name => ({ name, mandatory: true })) });

test('skills named in the CV are met even when the model says nothing about them', async () => {
  const replies = [names('Python, Kafka', 'skills', 'Rust', 'Kubernetes', 'Terraform'), { matches: [{ number: 1, met: true, evidence: 'Initech' }] }];
  const r = await evaluate(cv, jd, async () => replies.shift());
  // "skills" is a heading and "Rust" is not in the job.
  assert.deepEqual(r.items.map(i => [i.name, i.met]), [['Python', true], ['Kafka', true], ['Kubernetes', false], ['Terraform', false]]);
  assert.equal(r.items[2].unconfirmed, true); // a quote about something else earns nothing
  assert.equal(r.items[3].mandatory, false);
});
test('a longer requirement can be met by a real quote', async () => {
  const replies = [names('batch processing experience'), { matches: [{ number: 1, met: true, evidence: 'Used Spark and Airflow for batch jobs.' }] }];
  assert.equal((await evaluate(cv, jd, async () => replies.shift())).score, 100);
});
test('no score is given when the model only returns headings', async () => {
  await assert.rejects(evaluate(cv, jd, async () => names('skills', 'experience', 'certifications')), /no score/);
});
test('a resume cannot claim the target job or skills the CV lacks', async () => {
  const job = { title: 'Senior Data Engineer', company: 'Globex', description: jd } as any;
  const text = `Asha Rao
Data Engineer, Initech, 2021 to 2025
Job titles: Senior Data Engineer, Globex.
Built Python and Kafka pipelines processing 2 million events a day. Ran Kubernetes clusters.
B.Tech Computer Science, 2020`;
  const r = await draft('resume', cv, job, async () => ({ text }));
  assert.doesNotMatch(r.text, /Globex|Senior|Kubernetes/);
  assert.match(r.text, /2 million events/);
  assert.equal(r.removed.length, 2);
  // Nothing usable: fall back to the CV.
  assert.equal((await draft('resume', cv, job, async () => ({ text: 'Expert at Globex.' }))).text, cv);
  assert.deepEqual((await draft('letter', cv, job, async () => ({ text: 'I know Kubernetes well.' }))).check, ['Kubernetes']);
});
