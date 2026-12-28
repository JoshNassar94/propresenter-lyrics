// The only things the control window can ask of the app.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('app', {
  start: () => ipcRenderer.invoke('panel:start'),              // { strings, state }
  onState: (fn) => ipcRenderer.on('panel:state', (_e, s) => fn(s)),
  setConnection: (c) => ipcRenderer.invoke('panel:connection', c),
  setStartup: (on) => ipcRenderer.invoke('panel:startup', on),
  setLanguage: (lang) => ipcRenderer.invoke('panel:language', lang),
  action: (name) => ipcRenderer.send('panel:action', name),    // 'look', 'reload', 'quit'
});
