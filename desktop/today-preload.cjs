const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('todayPanel', {
  refresh: () => ipcRenderer.invoke('today:refresh'),
  workspace: () => ipcRenderer.invoke('today:workspace'),
  settings: () => ipcRenderer.invoke('today:settings'),
  onRefresh: listener => { const handler = () => listener(); ipcRenderer.on('today:refresh', handler); return () => ipcRenderer.removeListener('today:refresh', handler); },
  onData: listener => { const handler = (_, value) => listener(value); ipcRenderer.on('today:data', handler); return () => ipcRenderer.removeListener('today:data', handler); },
});
