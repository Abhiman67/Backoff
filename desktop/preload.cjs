const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktopProof', {
  status: () => ipcRenderer.invoke('desktop:status'),
  connect: () => ipcRenderer.invoke('desktop:connect'),
  disconnect: () => ipcRenderer.invoke('desktop:disconnect'),
  workspace: () => ipcRenderer.invoke('desktop:workspace'),
  recoverWorkspace: () => ipcRenderer.invoke('desktop:recoverWorkspace'),
  discardWorkspace: () => ipcRenderer.invoke('desktop:discardWorkspace'),
  saveKey: key => ipcRenderer.invoke('desktop:saveKey', { key }),
  removeKey: () => ipcRenderer.invoke('desktop:removeKey'),
  checkGemini: () => ipcRenderer.invoke('desktop:checkGemini'),
  checkCodex: () => ipcRenderer.invoke('desktop:checkCodex'),
  chooseCodex: () => ipcRenderer.invoke('desktop:chooseCodex'),
  preferences: request => ipcRenderer.invoke('desktop:preferences', request),
  onRefresh: listener => {
    const handler = () => listener();
    ipcRenderer.on('desktop:refresh', handler);
    return () => ipcRenderer.removeListener('desktop:refresh', handler);
  },
  run: request => ipcRenderer.invoke('desktop:run', request),
  cancel: () => ipcRenderer.invoke('desktop:cancel'),
  projectChoose: () => ipcRenderer.invoke('desktop:projectChoose'),
  projectRun: request => ipcRenderer.invoke('desktop:projectRun', request),
  projectApply: proposalId => ipcRenderer.invoke('desktop:projectApply', { proposalId }),
  projectRestore: proposalId => ipcRenderer.invoke('desktop:projectRestore', { proposalId }),
  projectDiscard: (proposalId, keepCurrent) => ipcRenderer.invoke('desktop:projectDiscard', { proposalId, keepCurrent }),
  onProgress: listener => {
    const handler = (_, value) => listener(value);
    ipcRenderer.on('desktop:progress', handler);
    return () => ipcRenderer.removeListener('desktop:progress', handler);
  },
});
