import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { openStore, cleanUrl } from './store';
import { client, PROVIDERS, type Config } from './ai';
import { extractText, evaluate, parseProfile } from './cv';

app.whenReady().then(() => {
  // Portable: data lives beside CareerLine.exe.
  const dir = path.join(app.isPackaged ? path.dirname(process.execPath) : app.getAppPath(), 'data');
  fs.mkdirSync(dir, { recursive: true });
  const store = openStore(path.join(dir, 'careerline.db'));
  const api: Record<string, (...a: any[]) => unknown> = {
    profiles: store.profiles, addProfile: store.addProfile, jobs: store.jobs,
    addJob: store.addJob, setStatus: store.setStatus,
    open: (url: string) => { const u = cleanUrl(url); if (u) return shell.openExternal(u); },
  };
  const cfgFile = path.join(dir, 'ai.json');
  let cfg: any = { provider: 'ollama', saved: {} };
  try { cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8')); } catch {}
  const view = () => {
    const v = cfg.saved[cfg.provider] ?? {};
    return { provider: cfg.provider, model: v.model ?? '', endpoint: v.endpoint ?? '', consent: !!v.consent, hasKey: !!v.key,
      ready: !!v.model && (cfg.provider === 'ollama' || (!!v.key && !!v.consent)) };
  };
  const ask = () => {
    const v = view();
    if (!v.ready) throw new Error('Complete and save AI settings first');
    let key = '';
    try { if (v.hasKey) key = safeStorage.decryptString(Buffer.from(cfg.saved[cfg.provider].key, 'base64')); }
    catch { throw new Error('The saved key cannot be read on this PC. Enter it again'); }
    return client({ provider: v.provider, model: v.model, endpoint: v.endpoint, key } as Config);
  };
  const write = () => fs.writeFileSync(cfgFile, JSON.stringify(cfg));

  Object.assign(api, {
    settings: (provider?: any) => {
      if (PROVIDERS.includes(provider)) { cfg.provider = provider; write(); }
      return view();
    },
    saveSettings: (s: any) => {
      if (!PROVIDERS.includes(s.provider)) throw new Error('Unknown provider');
      const old = cfg.saved[s.provider] ?? {};
      let key = old.key;
      if (s.key) {
        if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure key storage is not available');
        key = safeStorage.encryptString(s.key.trim()).toString('base64');
      }
      cfg.provider = s.provider;
      cfg.saved[s.provider] = { model: String(s.model).trim(), endpoint: String(s.endpoint).trim(), consent: s.consent === true, key };
      write();
      return view();
    },
    testAi: async () => { await ask()('Return {"ok":true}'); },
    ollamaModels: async () => {
      const r = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(10000) })
        .catch(() => { throw new Error('Ollama did not respond. Check that it is running'); });
      return ((await r.json() as any).models ?? []).map((m: any) => m.name);
    },
  });
  Object.assign(api, {
    cvs: store.cvs, activate: store.activate, saveCv: store.saveCv, ranked: store.ranked,
    upload: async (pid: number, file?: string) => {
      if (!pid) throw new Error('Add a profile first');
      file ||= (await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'CV', extensions: ['pdf','docx','txt'] }] })).filePaths[0];
      if (!file) return;
      const { text, data } = await extractText(file);
      store.addCv(pid, path.basename(file), data, text);
    },
    analyse: async (pid: number) => {
      const cv = store.active(pid);
      if (!cv) throw new Error('Upload a CV first');
      store.saveCv(pid, cv.id, JSON.stringify(await parseProfile(cv.text, ask()), null, 2), false);
    },
    evaluate: async (pid: number, jobId: number) => {
      const cv = store.active(pid), job = store.jobs(pid).find(j => j.id === jobId);
      if (!cv?.verified) throw new Error('Upload a CV and verify its profile first');
      if (!job) throw new Error('Job not found');
      const { inferred, ...verified } = JSON.parse(cv.data);
      store.saveEval(job.id, cv.id, await evaluate(`${cv.text}\nCONFIRMED PROFILE:\n${JSON.stringify(verified)}`, job.description, ask()));
    },
  });
  ipcMain.handle('api', (_e, name: string, ...args) => {
    if (!Object.hasOwn(api, name)) throw new Error('Unknown action');
    return api[name](...args);
  });
  const win = new BrowserWindow({ width: 1366, height: 800, minWidth: 1024, minHeight: 700,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true } });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(path.join(app.getAppPath(), 'index.html'));
});
app.on('window-all-closed', () => app.quit());
