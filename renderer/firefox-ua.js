// firefox-ua.js
// Google's sign-in page (accounts.google.com) blocks embedded Chromium browsers
// like Electron webviews with "This browser or app may not be secure", no matter
// how Chrome-like the identity is. It does accept Firefox, which has no
// client-hint headers or navigator.userAgentData to cross-check. So on the
// sign-in host only, WatchWall presents a Firefox identity. Shared by main.js
// (request headers) and webview-preload.js (navigator) so both always agree.

const GOOGLE_SIGNIN_HOSTS = new Set(['accounts.google.com']);

function isGoogleSignInHost(hostname) {
  return GOOGLE_SIGNIN_HOSTS.has(hostname);
}

// Approximate current Firefox release: 140 shipped 2025-06-24 and a new major
// ships roughly every 4 weeks. Being a version or two off is harmless; a badly
// stale version risks an "unsupported browser" page.
function firefoxVersion(now = Date.now()) {
  const anchor = Date.UTC(2025, 5, 24);
  const weeks4 = 28 * 24 * 60 * 60 * 1000;
  return 140 + Math.max(0, Math.floor((now - anchor) / weeks4));
}

// Build a Firefox UA for the same OS as the given Chrome UA, e.g.
// "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0"
function firefoxUserAgent(chromeUA) {
  const m = /^Mozilla\/5\.0 \(([^)]+)\)/.exec(chromeUA || '');
  const platform = m ? m[1] : 'Windows NT 10.0; Win64; x64';
  const v = firefoxVersion();
  return `Mozilla/5.0 (${platform}; rv:${v}.0) Gecko/20100101 Firefox/${v}.0`;
}

module.exports = { isGoogleSignInHost, firefoxUserAgent };
