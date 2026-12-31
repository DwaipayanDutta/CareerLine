import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { openStore, cleanUrl } from './store';
import { client, PROVIDERS, type Config } from './ai';
import { scanBoard, detectBoard } from './boards';
import { followUps, stats, signals, checkPosting } from './insights';
import { draft, toCsv } from './docs';
import { extractText, evaluate, parseProfile } from './cv';

let mainWindow: BrowserWindow | null = null;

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
    cvs: store.cvs, activate: store.activate, saveCv: store.saveCv,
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
  const saveAs = async (name: string, ext: string, data: () => Promise<string | Buffer> | string) => {
    const { filePath } = await dialog.showSaveDialog({ defaultPath: `${name}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (filePath) fs.writeFileSync(filePath, await data());
  };
  const today = () => new Date().toLocaleDateString('sv'); // local YYYY-MM-DD
  const scanOne = async (pid: number, f: any) => {
    const link = detectBoard(f.slug);
    const board = { type: link?.type ?? f.type, slug: link?.slug ?? f.slug.trim(),
      keyword: String(f.keyword), exclude: String(f.exclude ?? ''), location: String(f.location ?? '') };
    const found = await scanBoard(board.type, board.slug, board.keyword, fetch, board.exclude, board.location);
    let added = 0;
    for (const j of found) try { store.addJob(pid, j); added++; } catch {}
    return { board, found: found.length, added };
  };
  Object.assign(api, {
    ranked: (pid: number) => {
      const all = store.ranked(pid);
      return all.map(j => ({ ...j, signals: signals(j, all, today()) }));
    },
    insights: (pid: number) => ({
      due: followUps(store.jobs(pid), store.events(pid), store.followups(pid), today()),
      stats: stats(store.ranked(pid), store.events(pid)),
    }),
    setNotes: store.setNotes, setDescription: store.setDescription, removeJob: store.removeJob, addFollowup: store.addFollowup,
    boards: store.boards, removeBoard: store.removeBoard,
    scan: async (pid: number, f: any) => {
      if (!pid) throw new Error('Add a profile first');
      const { board, ...result } = await scanOne(pid, f);
      if (f.watch) store.saveBoard(pid, board);
      return result;
    },
    scanAll: async (pid: number) => {
      let found = 0, added = 0;
      const failed: string[] = [];
      for (const b of store.boards(pid)) try {
        const r = await scanOne(pid, b); found += r.found; added += r.added;
      } catch { failed.push(b.slug); }
      return { found, added, failed };
    },
    checkPosting: (pid: number, jobId: number) => {
      const url = store.jobs(pid).find(j => j.id === jobId)?.url;
      if (!url) throw new Error('This job has no link');
      return checkPosting(url);
    },
    backup: async () => {
      const { filePath } = await dialog.showSaveDialog({ defaultPath: `careerline-backup-${today()}.db`, filters: [{ name: 'Database', extensions: ['db'] }] });
      if (!filePath) return false;
      if (path.resolve(filePath) === path.resolve(dir, 'careerline.db')) throw new Error('Choose a different file for the backup');
      fs.rmSync(filePath, { force: true });
      store.backup(filePath);
      return true;
    },
    draft: (pid: number, jobId: number, kind: string) => {
      const cv = store.active(pid), job = store.jobs(pid).find(j => j.id === jobId);
      if (!cv?.verified) throw new Error('Upload a CV and verify its profile first');
      if (!job?.description) throw new Error('This job has no description');
      const { inferred, ...verified } = JSON.parse(cv.data);
      return draft(kind, `${cv.text}\nCONFIRMED PROFILE:\n${JSON.stringify(verified)}`, job, ask());
    },
    exportCsv: (pid: number) => saveAs('careerline-tracker', 'csv', () => '\ufeff' + toCsv(store.jobs(pid), ['title','company','status','url','location','posted','added','notes'])),
    exportPdf: (text: string) => saveAs('careerline-document', 'pdf', async () => {
      const page = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
      const safe = String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;');
      try {
        await page.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<meta charset="utf-8"><pre style="font:11pt Arial;white-space:pre-wrap">${safe}</pre>`));
        return await page.webContents.printToPDF({ pageSize: 'A4' });
      } finally { page.destroy(); }
    }),
  });
  ipcMain.handle('api', (_e, name: string, ...args) => {
    if (!Object.hasOwn(api, name)) throw new Error('Unknown action');
    return api[name](...args);
  });
  const win = new BrowserWindow({ width: 1366, height: 800, minWidth: 1024, minHeight: 700,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true } });
  mainWindow = win;
  win.on('closed', () => { mainWindow = null; });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(path.join(app.getAppPath(), 'app.html'));
});
app.on('window-all-closed', () => app.quit());
