const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  call: (name, ...a) => ipcRenderer.invoke('call', name, ...a),
  on: (fn) => ipcRenderer.on('st', (_, s) => fn(s)),
});
