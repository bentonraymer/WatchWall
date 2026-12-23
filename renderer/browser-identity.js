// browser-identity.js
// Decides which browser WatchWall presents itself as, per site. Shared by
// main.js (request headers) and webview-preload.js (navigator) so the two agree.
//
//   'native'  YouTube. The real, unmodified Electron identity. YouTube's bot
//             check compares the claimed browser with how it actually behaves;
//             claiming to be plain Chrome makes it cut streams off after ~45 s
//             with "Something went wrong. Refresh or try again later."
//   'firefox' Google sign-in. accounts.google.com blocks embedded Chromium with
//             "This browser or app may not be secure", however Chrome-like it
//             looks. It accepts Firefox, which has no client-hint headers or
//             navigator.userAgentData to cross-check.
//   'chrome'  Everything else. Streaming sites (Prime Video, ESPN, ...) reject
//             user agents that mention Electron as unsupported.

const GOOGLE_SIGNIN_HOSTS = new Set(['accounts.google.com']);

function identityFor(hostname) {
  if (GOOGLE_SIGNIN_HOSTS.has(hostname)) return 'firefox';
  // Google's account service on a YouTube domain; it is loaded by the sign-in page.
  if (hostname === 'accounts.youtube.com') return 'chrome';
  if (/(^|\.)(youtube|youtube-nocookie)\.com$/.test(hostname)) return 'native';
  return 'chrome';
}

// The native UA without the "WatchWall/x" and "Electron/x" tokens.
function chromeUserAgent(nativeUA) {
  return nativeUA.replace(/\s*WatchWall\/\S+/, '').replace(/\s*Electron\/\S+/, '');
}

// Approximate current Firefox release: 140 shipped 2025-06-24 and a new major
// ships roughly every 4 weeks. Being a version or two off is harmless; a badly
// stale version risks an "unsupported browser" page.
function firefoxVersion(now = Date.now()) {
  const anchor = Date.UTC(2025, 5, 24);
  const weeks4 = 28 * 24 * 60 * 60 * 1000;
  return 140 + Math.max(0, Math.floor((now - anchor) / weeks4));
}

// Build a Firefox UA for the same OS as the given Chromium UA, e.g.
// "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0"
function firefoxUserAgent(chromiumUA) {
  const m = /^Mozilla\/5\.0 \(([^)]+)\)/.exec(chromiumUA || '');
  const platform = m ? m[1] : 'Windows NT 10.0; Win64; x64';
  const v = firefoxVersion();
  return `Mozilla/5.0 (${platform}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
}

module.exports = { identityFor, chromeUserAgent, firefoxUserAgent };
