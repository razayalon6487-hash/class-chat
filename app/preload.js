'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  pickImage: () => ipcRenderer.invoke('pick-image'),
});
