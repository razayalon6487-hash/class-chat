'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  pickImage: () => ipcRenderer.invoke('pick-image'),
  installUpdate: (url) => ipcRenderer.invoke('install-update', url),
  onUpdateProgress: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('update-progress', (_event, data) => cb(data));
  },
});
