import { contextBridge, ipcRenderer, webUtils } from 'electron';
contextBridge.exposeInMainWorld('cl', (name: string, ...args: unknown[]) => ipcRenderer.invoke('api', name, ...args));
contextBridge.exposeInMainWorld('pathOf', (f: File) => webUtils.getPathForFile(f));
