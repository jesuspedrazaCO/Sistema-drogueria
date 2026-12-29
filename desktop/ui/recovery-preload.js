const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('recovery', {
  run: (email, code, response) => ipcRenderer.invoke('recovery:run', { email, code, response }),
  challenge: () => ipcRenderer.invoke('recovery:challenge'),
});
