import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { openStore, cleanUrl } from './store';
import { extractText, evaluate, parseProfile, ollama } from './cv';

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
  Object.assign(api, {
    cvs: store.cvs, activate: store.activate, saveCv: store.saveCv, ranked: store.ranked,
    upload: async (pid: number, file?: string) => {
      if (!pid) throw new Error('Add a profile first');
      file ||= (await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'CV', extensions: ['pdf','docx','txt'] }] })).filePaths[0];
      if (!file) return;
      const { text, data } = await extractText(file);
      store.addCv(pid, path.basename(file), data, text);
    },
    analyse: async (pid: number, model: string) => {
      const cv = store.active(pid);
      if (!cv) throw new Error('Upload a CV first');
      store.saveCv(pid, cv.id, JSON.stringify(await parseProfile(cv.text, ollama(model)), null, 2), false);
    },
    evaluate: async (pid: number, jobId: number, model: string) => {
      const cv = store.active(pid), job = store.jobs(pid).find(j => j.id === jobId);
      if (!cv?.verified) throw new Error('Upload a CV and verify its profile first');
      if (!job) throw new Error('Job not found');
      const { inferred, ...verified } = JSON.parse(cv.data);
      store.saveEval(job.id, cv.id, await evaluate(`${cv.text}\nCONFIRMED PROFILE:\n${JSON.stringify(verified)}`, job.description, ollama(model)));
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
