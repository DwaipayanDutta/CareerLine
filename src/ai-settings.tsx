import { useEffect, useState } from 'react';
declare const window: any;
const names: any = { ollama: 'Ollama (on this computer)', openai: 'OpenAI', azure: 'Azure OpenAI', anthropic: 'Anthropic' };

export function AiSettings({ setModel, busy, run }: any) {
  const [s, setS] = useState<any>({ provider: 'ollama', model: '', endpoint: '', consent: false, hasKey: false });
  const [key, setKey] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [ok, setOk] = useState('');
  const show = (v: any) => { setS(v); setModel(v.ready ? v.model : ''); };
  useEffect(() => { run(async () => show(await window.cl('settings'))); }, []);
  const set = (k: string, v: unknown) => { setOk(''); setModel(''); setS({ ...s, [k]: v }); };
  const save = async () => { show(await window.cl('saveSettings', { ...s, key })); setKey(''); };
  const cloud = s.provider !== 'ollama';

  return <details className="card">
    <summary><b>AI settings: {names[s.provider]} {s.model}</b></summary>
    <label>Provider<select value={s.provider} onChange={e => { setKey(''); setModels([]); run(async () => show(await window.cl('settings', e.target.value))); }}>
      {Object.keys(names).map(p => <option key={p} value={p}>{names[p]}</option>)}</select></label>
    <label>{s.provider === 'azure' ? 'Deployment name' : s.provider === 'ollama' ? 'Ollama model name' : 'Model name'}
      <input list="models" value={s.model} onChange={e => set('model', e.target.value)} /></label>
    <datalist id="models">{models.map(m => <option key={m} value={m} />)}</datalist>
    {!cloud && <button disabled={busy} onClick={() => run(async () => setModels(await window.cl('ollamaModels')))}>List installed models</button>}
    {s.provider === 'azure' && <label>Endpoint<input value={s.endpoint} placeholder="https://name.openai.azure.com" onChange={e => set('endpoint', e.target.value)} /></label>}
    {cloud && <>
      <label>API key<input type="password" value={key} placeholder={s.hasKey ? 'Saved. Leave blank to keep it' : ''} onChange={e => { setKey(e.target.value); setOk(''); }} /></label>
      <label><input type="checkbox" checked={s.consent} onChange={e => set('consent', e.target.checked)} /> Send my CV and job text to {names[s.provider]}</label>
    </>}
    <button disabled={busy} onClick={() => run(save)}>Save</button>
    <button disabled={busy} onClick={() => run(async () => { await save(); await window.cl('testAi'); setOk('Connection works'); })}>Save and test</button>
    <span role="status"> {ok}</span>
  </details>;
}
