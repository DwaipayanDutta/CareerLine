import type { Ask } from './cv';

export const PROVIDERS = ['ollama','openai','azure','anthropic'] as const;
export type Config = { provider: typeof PROVIDERS[number]; model: string; endpoint: string; key: string };

export function azureUrl(endpoint: string) {
  const u = new URL(endpoint.trim());
  // The API key is only ever sent to Azure hosts.
  if (u.protocol !== 'https:' || !/\.(openai\.azure\.com|services\.ai\.azure\.com|cognitiveservices\.azure\.com)$/.test(u.hostname))
    throw new Error('Enter your Azure endpoint, for example https://name.openai.azure.com');
  return `${u.origin}/openai/v1/chat/completions`;
}

export const client = ({ provider, model, endpoint, key }: Config, send: typeof fetch = fetch): Ask => async prompt => {
  if (!model) throw new Error('Set a model name in AI settings');
  if (provider !== 'ollama' && !key) throw new Error('Add an API key in AI settings');
  const messages = [{ role: 'user', content: `${prompt}\n\nReply with JSON only.` }];
  const [url, headers, body]: [string, Record<string, string>, object] =
    provider === 'ollama' ? ['http://127.0.0.1:11434/api/chat', {}, { model, messages, stream: false, format: 'json', options: { temperature: 0, num_ctx: 16384 } }] :
    provider === 'anthropic' ? ['https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, { model, messages, max_tokens: 8192 }] :
    provider === 'openai' ? ['https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${key}` }, { model, messages, response_format: { type: 'json_object' } }] :
    [azureUrl(endpoint), { 'api-key': key }, { model, messages, response_format: { type: 'json_object' } }];
  const res = await send(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(300000),
    headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
    .catch(() => { throw new Error(provider === 'ollama' ? 'Ollama did not respond. Check that it is running' : 'The AI service did not respond'); });
  if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'The API key was rejected' :
    res.status === 404 ? `Model or deployment "${model}" was not found` :
    res.status === 429 ? 'Rate limit or quota reached' : `The AI request failed (${res.status})`);
  const data: any = await res.json();
  const text: string = provider === 'ollama' ? data.message?.content :
    provider === 'anthropic' ? data.content?.find((c: any) => c.type === 'text')?.text : data.choices?.[0]?.message?.content;
  try { return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); }
  catch { throw new Error('The model returned an unreadable answer. Try again'); }
};
