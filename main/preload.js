const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,

  // --- Session ---
  loadSession:   () => ipcRenderer.invoke('session:load'),
  saveSession:   (data) => ipcRenderer.invoke('session:save', data),

  // --- Window ---
  toggleFullscreen: () => ipcRenderer.invoke('window:toggle-fullscreen'),
  getWindowBounds:  () => ipcRenderer.invoke('window:get-bounds'),

  // --- Main → Renderer events ---
  onFullscreenChange: (cb) => {
    ipcRenderer.on('window:fullscreen-changed', (_, isFullscreen) => cb(isFullscreen));
  },
  onShortcut: (cb) => {
    ipcRenderer.on('app:shortcut', (_, shortcut) => cb(shortcut));
  },
  onBeforeQuit: (cb) => {
    ipcRenderer.on('app:before-quit', () => cb());
  },

  // Synchronous variants used on quit (async IPC cannot be awaited there).
  getWindowBoundsSync: () => ipcRenderer.sendSync('window:get-bounds-sync'),
  saveSessionSync:     (data) => ipcRenderer.sendSync('session:save-sync', data),

  // Tells main the quit-time save is done and the window can close.
  quitReady: () => ipcRenderer.send('app:quit-ready'),

  // Restore window size / fullscreen on session load.
  restoreWindowBounds: (bounds) => ipcRenderer.invoke('window:restore-bounds', bounds),

  // --- Export and import files ---
  exportFile: (defaultName, data) => ipcRenderer.invoke('file:export', defaultName, data),
  importFile: () => ipcRenderer.invoke('file:import'),

  // --- YouTube channels ---
  checkLive:    (channelId) => ipcRenderer.invoke('youtube:check-live', channelId),
  findChannels: (query)     => ipcRenderer.invoke('youtube:find-channels', query),

  // --- Preferences (including favorites and walls; persists independently of session) ---
  loadPrefs: ()       => ipcRenderer.invoke('prefs:load'),
  savePrefs: (data)   => ipcRenderer.invoke('prefs:save', data),
});
