'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pixelBrowser', {
  command: (action, payload) => ipcRenderer.invoke('browser:command', action, payload),
  onState: (callback) => ipcRenderer.on('browser:state', (_event, state) => callback(state)),
  onNotice: (callback) => ipcRenderer.on('browser:notice', (_event, message) => callback(message)),
  onFocusAddress: (callback) => ipcRenderer.on('browser:focus-address', () => callback()),
  onFullscreen: (callback) => ipcRenderer.on('browser:fullscreen', (_event, enabled) => callback(enabled)),
  onGamingCenter: (callback) => ipcRenderer.on('browser:gaming-center', (_event, opened) => callback(opened)),
  ready: () => ipcRenderer.send('browser:renderer-ready'),
  layoutReady: () => ipcRenderer.send('browser:layout-ready')
});
