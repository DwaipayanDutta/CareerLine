import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { openStore, cleanUrl } from './store';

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
