import { contextBridge, ipcRenderer } from 'electron';

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? '';

// Only these narrow functions are exposed to the page. File access is limited to the data folder by the main process.
contextBridge.exposeInMainWorld('finwise', {
  version: arg('finwise-version'),
  dataPath: arg('finwise-data'),
  read: (p: string) => ipcRenderer.invoke('fs:read', p),
  write: (p: string, d: Uint8Array) => ipcRenderer.invoke('fs:write', p, d),
  remove: (p: string) => ipcRenderer.invoke('fs:remove', p),
  list: (p: string) => ipcRenderer.invoke('fs:list', p),
  saveFile: (n: string, d: Uint8Array, f: unknown) => ipcRenderer.invoke('dlg:save', n, d, f),
  openFile: (f: unknown) => ipcRenderer.invoke('dlg:open', f),
  chooseFolder: () => ipcRenderer.invoke('dlg:folder'),
  copyOut: (folder: string, name: string, d: Uint8Array) => ipcRenderer.invoke('fs:copyOut', folder, name, d),
  openExternal: (u: string) => ipcRenderer.invoke('shell:open', u),
  revealData: () => ipcRenderer.invoke('shell:reveal'),
});
