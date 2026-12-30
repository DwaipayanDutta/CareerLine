import test from 'node:test';
import assert from 'node:assert/strict';
import { client, azureUrl } from '../src/ai';

test('each provider sends its key and reads its reply', async () => {
  const text = '```json\n{"ok":true}\n```';
  for (const [provider, host, reply] of [
    ['ollama', '127.0.0.1', { message: { content: text } }],
    ['openai', 'api.openai.com', { choices: [{ message: { content: text } }] }],
    ['azure', 'x.openai.azure.com', { choices: [{ message: { content: text } }] }],
    ['anthropic', 'api.anthropic.com', { content: [{ type: 'text', text }] }]] as const) {
    const send = (async (url: string, o: any) => {
      assert.equal(new URL(url).hostname, host);
      assert.equal(JSON.stringify(o.headers).includes('secret'), provider !== 'ollama');
      return new Response(JSON.stringify(reply));
    }) as typeof fetch;
    const ask = client({ provider, model: 'm', endpoint: 'https://x.openai.azure.com', key: 'secret' }, send);
    assert.deepEqual(await ask('hi'), { ok: true });
  }
  assert.throws(() => azureUrl('https://evil.example.com'), /Azure/);
});
