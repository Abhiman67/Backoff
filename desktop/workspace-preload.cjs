const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('vidyasarthiDesktop', {
  submit: value => ipcRenderer.invoke('workspace:submit', value),
  snapshot: conversationId => ipcRenderer.invoke('workspace:snapshot', { conversationId }),
  recover: conversationId => ipcRenderer.invoke('workspace:recover', { conversationId }),
  cancel: conversationId => ipcRenderer.invoke('workspace:cancel', { conversationId }),
  onUpdate: listener => {
    const handler = (_, value) => listener(value);
    ipcRenderer.on('workspace:update', handler);
    return () => ipcRenderer.removeListener('workspace:update', handler);
  },
});
