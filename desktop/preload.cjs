const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tftDesktop', {
  overlay: {
    state: () => ipcRenderer.invoke('overlay-state'),
    show: (show) => ipcRenderer.invoke('overlay-show', show === undefined ? undefined : !!show),
    clickThrough: (on) => ipcRenderer.invoke('overlay-click-through', on === undefined ? undefined : !!on),
    opacity: (v) => ipcRenderer.invoke('overlay-opacity', Number(v)),
    layout: (l) => ipcRenderer.invoke('overlay-layout', String(l)),
    expand: (on) => ipcRenderer.invoke('overlay-expand', on === undefined ? undefined : !!on),
    onState: (cb) => {
      const fn = (_e, st) => cb(st);
      ipcRenderer.on('overlay-state', fn);
      return () => ipcRenderer.removeListener('overlay-state', fn);
    },
  },
  focusMain: (hash) => ipcRenderer.invoke('main-focus', hash === undefined ? undefined : String(hash)),
  info: () => ipcRenderer.invoke('app-info'),
  copy: (text) => ipcRenderer.invoke('clipboard-write', String(text)),
  update: {
    state: () => ipcRenderer.invoke('update-state'),
    check: () => ipcRenderer.invoke('update-check'),
    install: () => ipcRenderer.invoke('update-install'),
    onState: (cb) => {
      const fn = (_e, st) => cb(st);
      ipcRenderer.on('update-state', fn);
      return () => ipcRenderer.removeListener('update-state', fn);
    },
  },
});
