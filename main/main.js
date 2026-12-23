const { app, BrowserWindow, dialog, ipcMain, session, components } = require('electron');
const path = require('path');
const fs = require('fs');
const { identityFor, chromeUserAgent, firefoxUserAgent } = require('../renderer/browser-identity');
const youtube = require('./youtube');

const SESSION_PATH   = path.join(app.getPath('userData'), 'session.json');
const SESSION_TMP    = path.join(app.getPath('userData'), 'session.tmp.json');
const PREFS_PATH     = path.join(app.getPath('userData'), 'prefs.json');
const PREFS_TMP      = path.join(app.getPath('userData'), 'prefs.tmp.json');

// Keep old name as alias so existing references compile.
const SESSION_TMP_PATH = SESSION_TMP;

const ICON_PATH = path.join(__dirname, '../watchwallicon.png');

let mainWindow = null;

// ── Keyboard shortcuts ───────────────────────────────────────
// Handled here rather than in the page because a box that has been clicked into
// receives the keyboard itself, so the app's own page never sees the keys.
function shortcutFor(input) {
  if (input.type !== 'keyDown' || input.isAutoRepeat) return null;
  if (input.key === 'F11') return { action: 'fullscreen' };

  const mod = process.platform === 'darwin' ? input.meta && !input.control : input.control && !input.meta;
  if (!mod || input.alt) return null;
  const key = input.key.toLowerCase();
  if (input.shift) return key === 't' ? { action: 'reopen' } : null;
  if (/^[0-9]$/.test(key)) return { action: 'select', number: key === '0' ? 10 : Number(key) };
  const action = { t: 'add', w: 'close', l: 'address', ',': 'settings' }[key];
  return action ? { action } : null;
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('before-input-event', (event, input) => {
    const shortcut = shortcutFor(input);
    if (!shortcut || !mainWindow || mainWindow.isDestroyed()) return;
    event.preventDefault();
    mainWindow.webContents.send('app:shortcut', shortcut);
  });
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 640,
    minHeight: 400,
    title: 'WatchWall',
    icon: ICON_PATH,
    backgroundColor: '#0f0f0f',
    frame: true,
    fullscreenable: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Configure every <webview> guest before it attaches. Setting these here (as a
  // real webPreferences object) is the reliable path — the webview element's
  // `webpreferences=""` attribute string does not dependably disable isolation.
  //
  // contextIsolation must stay ON: with it off, YouTube's bot check crashes and
  // streams fail to load (details in webview-preload.js). sandbox is off only so
  // the preload can require() browser-identity.js; nodeIntegration stays false, so
  // guest pages get no access to Node/Electron APIs.
  mainWindow.webContents.on('will-attach-webview', (_event, webPreferences) => {
    webPreferences.contextIsolation = true;
    webPreferences.sandbox          = false;
    webPreferences.nodeIntegration  = false;
    // Despite the name, this only makes the preload run in embedded frames too.
    // Google's sign-in page runs its security check in one.
    webPreferences.nodeIntegrationInSubFrames = true;
    webPreferences.preload          = path.join(__dirname, '../renderer/webview-preload.js');
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.on('enter-full-screen', () => {
    mainWindow.webContents.send('window:fullscreen-changed', true);
  });

  mainWindow.on('leave-full-screen', () => {
    mainWindow.webContents.send('window:fullscreen-changed', false);
  });

  // Hold the window open until the renderer has written the session; otherwise
  // it is torn down before it can handle the message and the save is lost.
  // destroy() skips this handler, and the timeout covers a hung renderer.
  let closing = false;
  mainWindow.on('close', (event) => {
    event.preventDefault();
    if (closing) return;
    closing = true;
    const win = mainWindow;
    const finish = () => { if (!win.isDestroyed()) win.destroy(); };
    ipcMain.once('app:quit-ready', finish);
    win.once('closed', () => ipcMain.removeListener('app:quit-ready', finish));
    setTimeout(finish, 1500);
    win.webContents.send('app:before-quit');
  });
}

// IPC: session:load
ipcMain.handle('session:load', () => {
  try {
    const raw = fs.readFileSync(SESSION_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
});

// IPC: session:save — atomic write via tmp + rename
ipcMain.handle('session:save', (_, data) => {
  try {
    fs.writeFileSync(SESSION_TMP_PATH, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(SESSION_TMP_PATH, SESSION_PATH);
  } catch (err) {
    console.error('Failed to save session:', err);
  }
});

// IPC: window:toggle-fullscreen
ipcMain.handle('window:toggle-fullscreen', () => {
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

// IPC: window:get-bounds
ipcMain.handle('window:get-bounds', () => {
  const bounds = mainWindow.getBounds();
  return { ...bounds, isFullscreen: mainWindow.isFullScreen() };
});

// IPC: window:get-bounds-sync  (used on quit where async IPC can't be awaited)
ipcMain.on('window:get-bounds-sync', (event) => {
  event.returnValue = { ...mainWindow.getBounds(), isFullscreen: mainWindow.isFullScreen() };
});

// IPC: session:save-sync  (synchronous write used on quit)
ipcMain.on('session:save-sync', (event, data) => {
  try {
    fs.writeFileSync(SESSION_TMP_PATH, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(SESSION_TMP_PATH, SESSION_PATH);
  } catch (err) {
    console.error('Sync session save failed:', err);
  }
  event.returnValue = null;
});

// IPC: prefs:load
ipcMain.handle('prefs:load', () => {
  try {
    const raw = fs.readFileSync(PREFS_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
});

// IPC: prefs:save — atomic write via tmp + rename
ipcMain.handle('prefs:save', (_, data) => {
  try {
    fs.writeFileSync(PREFS_TMP, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(PREFS_TMP, PREFS_PATH);
  } catch (err) {
    console.error('Failed to save prefs:', err);
  }
});

// IPC: file:export — asks where to save, then writes `data` as readable JSON.
// Resolves to 'saved', 'canceled' or 'failed'.
ipcMain.handle('file:export', async (_, defaultName, data) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    defaultPath: path.join(app.getPath('documents'), path.basename(String(defaultName))),
    filters: [{ name: 'WatchWall file', extensions: ['json'] }],
  });
  if (canceled || !filePath) return 'canceled';
  try {
    await fs.promises.writeFile(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
    return 'saved';
  } catch (err) {
    console.error('Export failed:', err);
    return 'failed';
  }
});

// IPC: file:import — asks for a file and returns its parsed JSON. Resolves to
// null if canceled and undefined if the file can't be read as JSON.
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
ipcMain.handle('file:import', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [{ name: 'WatchWall file', extensions: ['json'] }],
  });
  if (canceled || !filePaths[0]) return null;
  try {
    if ((await fs.promises.stat(filePaths[0])).size > MAX_IMPORT_BYTES) return undefined;
    const text = await fs.promises.readFile(filePaths[0], 'utf-8');
    return JSON.parse(text.replace(/^\uFEFF/, '')) ?? undefined;
  } catch {
    return undefined;
  }
});

// IPC: YouTube channel lookups (see youtube.js)
ipcMain.handle('youtube:check-live',    (_, id)    => youtube.checkLive(id));
ipcMain.handle('youtube:find-channels', (_, query) => youtube.findChannels(query));

// IPC: window:restore-bounds  (called on session restore; size only, no position)
ipcMain.handle('window:restore-bounds', (_, bounds) => {
  if (!bounds) return;
  if (bounds.isFullscreen) {
    mainWindow.setFullScreen(true);
  } else if (bounds.width && bounds.height) {
    mainWindow.setSize(bounds.width, bounds.height, true);
  }
});

app.whenReady().then(async () => {
  // Download, verify, and load the VMP-signed Widevine CDM before opening any
  // window. Provided by the castLabs electron-releases fork (the `components`
  // module). Premium streaming sites (Prime Video, ESPN, Netflix, Disney+) gate
  // playback on a verified Widevine CDM; without this they show a black screen
  // or an "unsupported browser" page no matter how clean the user agent is.
  // Require only the Widevine CDM (whenReady() with no argument implicitly
  // requires all supported components, including the experimental Windows CDM
  // that is unavailable on macOS). This is best-effort and non-fatal: if the
  // Component Updater Service has no CDM for this OS/Chromium combination the
  // promise rejects, we log it, and the app still runs for non-DRM sites.
  try {
    await components.whenReady([components.WIDEVINE_CDM_ID]);
    console.log('Widevine CDM ready:', JSON.stringify(components.status()));
  } catch (err) {
    console.warn('Widevine CDM unavailable on this platform; DRM playback will not work:', err.message);
  }

  // Send each site the identity browser-identity.js picks for it. The session's
  // own user agent is deliberately left untouched: YouTube needs the real one.
  //
  // For the 'chrome' identity, also add the "Google Chrome" brand to the
  // Sec-CH-UA client-hint headers, matching what webview-preload.js does to
  // navigator.userAgentData; some sites reject a mismatch between the two.
  const addChromeBrand = (value) => {
    if (typeof value !== 'string' || value.includes('"Google Chrome"')) return value;
    const m = value.match(/"Chromium";v="([^"]+)"/);
    return m ? `${value}, "Google Chrome";v="${m[1]}"` : value;
  };

  const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ''; } };

  const nativeUA = session.defaultSession.getUserAgent();
  const chromeUA = chromeUserAgent(nativeUA);
  const signInUA = firefoxUserAgent(nativeUA);

  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders;

    // A page's subresources (including third-party ones, such as the bot-check
    // script YouTube loads from google.com) must match the page itself.
    let identity = identityFor(hostOf(details.url));
    if (identity === 'chrome' && details.resourceType !== 'mainFrame') {
      const pageUrl = details.webContents?.getURL() || details.referrer;
      if (identityFor(hostOf(pageUrl)) === 'native') identity = 'native';
    }

    if (identity === 'firefox') {
      // Firefox sends no client hints at all.
      headers['User-Agent'] = signInUA;
      for (const key of Object.keys(headers)) {
        if (key.toLowerCase().startsWith('sec-ch-ua')) delete headers[key];
      }
    } else if (identity === 'chrome') {
      headers['User-Agent'] = chromeUA;
      for (const key of Object.keys(headers)) {
        const lower = key.toLowerCase();
        if (lower === 'sec-ch-ua' || lower === 'sec-ch-ua-full-version-list') {
          headers[key] = addChromeBrand(headers[key]);
        }
      }
    }
    callback({ requestHeaders: headers });
  });

  if (app.dock) app.dock.setIcon(ICON_PATH);
  createWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
