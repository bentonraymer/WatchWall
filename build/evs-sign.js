// evs-sign.js — electron-builder hook (afterPack + afterSign).
//
// DRM sites only play in a packaged app if it carries a production Widevine VMP
// signature, which castLabs issues for free through their EVS service:
//   https://github.com/castlabs/electron-releases/wiki/EVS
//
// Order matters: on macOS the VMP signature must be added BEFORE code signing
// (afterPack), on Windows AFTER it (afterSign). Linux does not use VMP.
//
// Without the castlabs-evs Python module the build still succeeds, but DRM
// playback won't work in it. With the module installed, a signing failure fails
// the build. Set EVS_PYTHON to use a specific interpreter, e.g. a virtualenv's.

const { spawnSync } = require('child_process');

const HOOK_FOR_PLATFORM = { darwin: 'afterPack', win32: 'afterSign' };

function evsSign(hook, context) {
  if (HOOK_FOR_PLATFORM[context.electronPlatformName] !== hook) return;

  const python = process.env.EVS_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

  if (spawnSync(python, ['-c', 'import castlabs_evs'], { stdio: 'ignore' }).status !== 0) {
    const msg = 'castlabs-evs is not installed, so this build is not VMP-signed: DRM sites will not play in it. See "DRM signing" in README.md.';
    console.warn(process.env.GITHUB_ACTIONS ? `::warning::${msg}` : `  • WARNING: ${msg}`);
    return;
  }

  const { status, error } = spawnSync(
    python, ['-m', 'castlabs_evs.vmp', 'sign-pkg', context.appOutDir], { stdio: 'inherit' });
  if (error) throw error;
  if (status !== 0) throw new Error(`EVS VMP signing failed (exit code ${status})`);
}

exports.afterPack = async (context) => evsSign('afterPack', context);
exports.afterSign = async (context) => evsSign('afterSign', context);
