// webview-preload.js
// Runs in each webview BEFORE any page script and patches the browser identity
// the page sees. DRM sites such as Prime Video run a browser-support check
// during initial page load, so the patch must already be in place by then.
//
// The page can't see changes made in this (isolated) world, so each patch is
// handed to contextBridge.executeInMainWorld(), which runs it synchronously in
// the page's own world. Those functions are serialized: they must be fully
// self-contained and take anything they need through `args`.
//
// Do NOT go back to contextIsolation:false to reach the page. It puts Electron's
// Node hooks in the page's world, where they break eval() on sites that enforce
// Trusted Types. On YouTube that crashes Google's bot check (BotGuard), after
// which videos opened from within YouTube never load.
//
// Which identity a site gets is decided in browser-identity.js; YouTube gets no
// patches at all. The rest of this comment is about the 'chrome' identity.
//
// Electron presents an otherwise-genuine Chromium identity (correct version,
// platform, platformVersion, webdriver=false, window.chrome present) but its
// User-Agent Client Hints advertise the brand as bare "Chromium" rather than
// "Google Chrome". DRM sites whitelist the "Google Chrome" brand and reject plain
// Chromium as unsupported. We drop the Electron/WatchWall tokens from the user
// agent and add a "Google Chrome" brand entry mirroring the REAL Chromium version, passing every
// other value through untouched. We deliberately do NOT spoof webdriver,
// window.chrome, or the OS version — those are already correct, and faking them
// creates inconsistencies detection scripts flag.

const { contextBridge, ipcRenderer } = require('electron');

// Tell the app when the mouse moves over this page, so it can show the box's
// controls and hide them again once the mouse rests. Pages can't see this.
if (process.isMainFrame) {
  let last = 0;
  window.addEventListener('mousemove', () => {
    const now = Date.now();
    if (now - last < 250) return;
    last = now;
    ipcRenderer.sendToHost('pointer-activity');
  }, { capture: true, passive: true });
}
const { identityFor, chromeUserAgent, firefoxUserAgent } = require('./browser-identity');

// Google sign-in rejects embedded Chromium outright, so there we present a
// Firefox identity instead (see browser-identity.js). It must match the User-Agent
// header main.js sends for this host, and include the properties that differ
// between Chrome and Firefox, or the page sees an inconsistent browser.
function applyFirefoxIdentity(ua) {
  const platform = (/^Mozilla\/5\.0 \(([^;)]+)/.exec(ua) || [])[1] || '';
  const define = (name, value) =>
    Object.defineProperty(Navigator.prototype, name, { get: () => value, configurable: true });
  define('userAgent', ua);
  define('appVersion', `5.0 (${platform.startsWith('Windows') ? 'Windows' : platform})`);
  define('vendor', '');
  define('oscpu', (/^Mozilla\/5\.0 \(([^)]+); rv:/.exec(ua) || [])[1] || '');
  define('userAgentData', undefined);
  try { delete window.chrome; } catch (_) {}
}

function applyChromeIdentity(ua) {
  const define = (name, value) =>
    Object.defineProperty(Navigator.prototype, name, { get: () => value, configurable: true });
  define('userAgent', ua);
  define('appVersion', ua.replace(/^Mozilla\//, ''));

  const uad = navigator.userAgentData;
  if (!uad || !Array.isArray(uad.brands)) return;
  if (uad.brands.some((b) => b.brand === 'Google Chrome')) return; // already present

  const chromium = uad.brands.find((b) => b.brand === 'Chromium');
  if (!chromium) return;
  const ver = chromium.version;

  const addChrome = (list, fullVersion) =>
    list.concat([{ brand: 'Google Chrome', version: fullVersion || ver }]);

  const realGHEV = uad.getHighEntropyValues.bind(uad);
  const shim = {
    brands:   addChrome(uad.brands),
    mobile:   uad.mobile,
    platform: uad.platform,
    getHighEntropyValues(hints) {
      return realGHEV(hints).then((v) => {
        if (Array.isArray(v.brands)) v.brands = addChrome(v.brands);
        if (Array.isArray(v.fullVersionList)) {
          const cf = v.fullVersionList.find((b) => b.brand === 'Chromium');
          v.fullVersionList = addChrome(v.fullVersionList, cf ? cf.version : undefined);
        }
        return v;
      });
    },
    toJSON() { return { brands: addChrome(uad.brands), mobile: uad.mobile, platform: uad.platform }; },
  };

  Object.defineProperty(Navigator.prototype, 'userAgentData', {
    get() { return shim; },
    configurable: true,
  });
}

// Embedded frames (this preload runs in those too) follow the page they are in:
// untouched on YouTube, otherwise the Chrome user agent. That includes frames on
// Google's sign-in page, which only needs its top page to look like Firefox.
//
// Never switch identity with webContents.setUserAgent() during a navigation
// instead: doing that on a redirect crashes Electron.
function applyChromeUserAgent(ua) {
  const define = (name, value) =>
    Object.defineProperty(Navigator.prototype, name, { get: () => value, configurable: true });
  define('userAgent', ua);
  define('appVersion', ua.replace(/^Mozilla\//, ''));
}

function topHostname() {
  const ancestors = location.ancestorOrigins;
  if (!ancestors.length) return location.hostname;
  try { return new URL(ancestors[ancestors.length - 1]).hostname; } catch { return ''; }
}

try {
  const identity = identityFor(topHostname());
  const chromeUA = chromeUserAgent(navigator.userAgent);
  if (identity === 'native') {
    // Leave the page alone.
  } else if (!process.isMainFrame) {
    contextBridge.executeInMainWorld({ func: applyChromeUserAgent, args: [chromeUA] });
  } else if (identity === 'firefox') {
    contextBridge.executeInMainWorld({
      func: applyFirefoxIdentity,
      args: [firefoxUserAgent(navigator.userAgent)],
    });
  } else {
    contextBridge.executeInMainWorld({ func: applyChromeIdentity, args: [chromeUA] });
  }
} catch (err) {
  console.error('[WatchWall] browser identity patch failed:', err);
}
