import fs from 'node:fs';
import { evaluate } from './src/cv';
import { draft } from './src/docs';
import { client } from './src/ai';
(async () => {
  const ask = client({ provider: 'ollama', model: 'qwen2.5:0.5b', endpoint: '', key: '' });
  const cv = fs.readFileSync(process.argv[2], 'utf8').trim();
  const description = 'Required: Python, Kafka, Kubernetes, 5 years of data engineering. Preferred: Spark, Terraform.';
  for (let i = 0; i < 3; i++) try { const r = await evaluate(cv, description, ask);
    console.log('SCORE', r.score, r.recommendation, r.items.map(x => (x.met ? '+' : x.unconfirmed ? '?' : '-') + x.name).join(' | '), '::', r.explanation); } catch (e: any) { console.log('NOSCORE', e.message); }
  for (let i = 0; i < 3; i++) try { const d = await draft('resume', cv, { title: 'Senior Data Engineer', company: 'Globex', description } as any, ask);
    console.log('--- RESUME removed=', JSON.stringify(d.removed).slice(0, 300), 'numbers=', d.unverified, '\n' + d.text.slice(0, 600)); } catch (e: any) { console.log('NODRAFT', e.message); }
})();
