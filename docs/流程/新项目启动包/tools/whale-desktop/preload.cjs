'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => {
    try {
      callback(payload);
    } catch {}
  };
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('whale', {
  getSnapshot: () => ipcRenderer.invoke('usage:get'),
  getWorkstation: () => ipcRenderer.invoke('workstation:get'),
  getBoard: (opts) => ipcRenderer.invoke('board:get', opts),
  openHistoryDetail: (day) => ipcRenderer.invoke('brief:open-history', day),
  setBoardMode: (open) => ipcRenderer.invoke('board:mode', Boolean(open)),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),
  setIgnoreMouse: (ignore) => ipcRenderer.send('win:ignore-mouse', Boolean(ignore)),
  showMenu: () => ipcRenderer.send('win:context-menu'),
  dragStart: () => ipcRenderer.invoke('drag:start'),
  dragMove: () => ipcRenderer.invoke('drag:move'),
  dragEnd: () => ipcRenderer.invoke('drag:end'),
  hide: () => ipcRenderer.invoke('win:hide'),
  quit: () => ipcRenderer.invoke('win:quit'),
  onSnapshot: (callback) => subscribe('usage:snapshot', callback),
  onSettings: (callback) => subscribe('settings:changed', callback),
  onBoardToggle: (callback) => subscribe('board:toggle', callback),
});
