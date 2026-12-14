const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('recovery', {
  run: (email, code) => ipcRenderer.invoke('recovery:run', { email, code }),
});
