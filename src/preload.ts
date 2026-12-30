import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('cl', (name: string, ...args: unknown[]) => ipcRenderer.invoke('api', name, ...args));
