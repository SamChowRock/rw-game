// @ts-check
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('harborApp', {
  toggleFullscreen: () => ipcRenderer.send('harbor:toggle-fullscreen'),
  /** @param {(active: boolean) => void} notify */
  onFullscreen: notify => {
    ipcRenderer.on('harbor:fullscreen', (_event, active) => notify(active));
  },
});
