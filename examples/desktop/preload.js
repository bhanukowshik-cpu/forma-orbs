const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('memo', { microphone: () => ipcRenderer.invoke('microphone'), save: (b) => ipcRenderer.invoke('save', b), hide: () => ipcRenderer.send('hide'), folder: () => ipcRenderer.send('folder'), on: (what, f) => ipcRenderer.on(what, () => f()) });
