// app.js — renderer process

const gridArea  = document.getElementById('grid-area');
const gridStage = document.getElementById('grid-stage');

// ── Layout Configuration ──────────────────────────────────
// Every layout letterboxes the stage so each cell is exactly 16:9.
// Each def carries a `ratio` (stage W/H) computed from the grid fractions:
//
//   Equal grid:  ratio = (16*cols) / (9*rows)
//   Sidebar:     primary col = nRows fr, secondary cols = 1fr each
//                ratio = 16*(nRows+rightCols) / (9*nRows)
//   Bottom:      primary row = nCols fr, secondary rows = 1fr each
//                ratio = 16*nCols / (9*(nCols+bottomRows))
//
// With these fractions, setting the stage to this ratio makes every cell
// — primary and secondary — exactly 16:9.

function equalDef(label, cols, rows) {
  return {
    label,
    hasPrimarySlot: false,
    gridTemplateColumns: `repeat(${cols}, 1fr)`,
    gridTemplateRows:    `repeat(${rows}, 1fr)`,
    ratio: (16 * cols) / (9 * rows),
  };
}

const LAYOUT_DEFS = {
  'full':      equalDef('Full',                 1, 1),
  'equal-2':   equalDef('Equal — Side by Side', 2, 1),
  'equal-3':   equalDef('Equal — 3 Columns',    3, 1),
  'equal-2x2': equalDef('Equal Grid 2×2',       2, 2),
  'equal-3x2': equalDef('Equal Grid 3×2',       3, 2),
  'equal-4x2': equalDef('Equal Grid 4×2',       4, 2),
  'equal-5x2': equalDef('Equal Grid 5×2',       5, 2),
  'equal-3x3': equalDef('Equal Grid 3×3',       3, 3),
  'equal-4x3': equalDef('Equal Grid 4×3',       4, 3),
  'equal-5x3': equalDef('Equal Grid 5×3',       5, 3),
  'equal-4x4': equalDef('Equal Grid 4×4',       4, 4),
};

// Sidebar (left-primary): primary column = nRows fr so the primary cell is
// also 16:9; secondary boxes stack top-to-bottom in 1fr columns on the right.
function makeSidebarDef(n) {
  // n = number of secondary boxes (total boxes = n+1)
  let rightCols, nRows;
  if (n <= 6)       { rightCols = 1; nRows = n; }
  else if (n <= 14) { rightCols = 2; nRows = Math.ceil(n / 2); }
  else              { rightCols = 3; nRows = Math.ceil(n / 3); }

  const gridTemplateColumns = [`${nRows}fr`, ...Array(rightCols).fill('1fr')].join(' ');
  const gridTemplateRows    = `repeat(${nRows}, 1fr)`;
  const ratio               = 16 * (nRows + rightCols) / (9 * nRows);

  // placements[i] → state.boxes[i]:
  //   0 = primary (spans all rows in col 1)
  //   1..n = secondary boxes fill right column(s) top-to-bottom
  const placements = [{ col: '1', row: `1 / span ${nRows}` }];
  for (let i = 0; i < n; i++) {
    placements.push({
      col: String(Math.floor(i / nRows) + 2),
      row: String((i % nRows) + 1),
    });
  }

  // hasPrimarySlot only when primary is actually larger (n=1 gives 1fr:1fr — equal cells, no swap).
  return { label: `Main + ${n} Sidebar`, hasPrimarySlot: n > 1, gridTemplateColumns, gridTemplateRows, ratio, placements };
}

// Bottom (top-primary): primary row = nCols fr so the primary cell is also
// 16:9; secondary boxes fill left-to-right in 1fr rows below.
function makeBottomDef(n) {
  let bottomRows, nCols;
  if (n <= 6)       { bottomRows = 1; nCols = n; }
  else if (n <= 14) { bottomRows = 2; nCols = Math.ceil(n / 2); }
  else              { bottomRows = 3; nCols = Math.ceil(n / 3); }

  const gridTemplateRows    = [`${nCols}fr`, ...Array(bottomRows).fill('1fr')].join(' ');
  const gridTemplateColumns = `repeat(${nCols}, 1fr)`;
  const ratio               = 16 * nCols / (9 * (nCols + bottomRows));

  // primary spans all columns in row 1; secondaries fill cols left-to-right
  const placements = [{ col: `1 / span ${nCols}`, row: '1' }];
  for (let i = 0; i < n; i++) {
    placements.push({
      col: String((i % nCols) + 1),
      row: String(Math.floor(i / nCols) + 2),
    });
  }

  // hasPrimarySlot only when primary is actually larger (n=1 gives 1fr:1fr — equal cells, no swap).
  return { label: `Main + ${n} Bottom`, hasPrimarySlot: n > 1, gridTemplateColumns, gridTemplateRows, ratio, placements };
}

// Register all Main+N variants (N = 1 to 15).
for (let n = 1; n <= 15; n++) {
  LAYOUT_DEFS[`sidebar-${n}`] = makeSidebarDef(n);
  LAYOUT_DEFS[`bottom-${n}`]  = makeBottomDef(n);
}

// sidebar-1 special case: 3-row grid so the secondary is vertically centred.
//
// Geometry (ratio = 8/3):
//   Rows: 1fr (top pad) | 2fr (content) | 1fr (bottom pad) — total 4fr
//   Primary   — col 1 (2fr of 3fr = 2W/3), rows 1-3 (full H)   → (2W/3)/H = 16/9 ✓
//   Secondary — col 2 (1fr of 3fr = W/3),  row 2  (2/4·H = H/2) → (W/3)/(H/2) = 16/9 ✓
//   Empty     — col 2 rows 1 & 3 (equal 1/4·H pads above and below secondary)
LAYOUT_DEFS['sidebar-1'] = {
  label: 'Main + 1 Sidebar',
  hasPrimarySlot: true,
  gridTemplateColumns: '2fr 1fr',
  gridTemplateRows: '1fr 2fr 1fr',
  ratio: 8 / 3,
  placements: [
    { col: '1', row: '1 / span 3' },  // primary: full left column
    { col: '2', row: '2' },           // secondary: middle-right cell, vertically centred
  ],
};

// ── Mixed Grid Layouts ──────────────────────────────────
// Rows of unequal cell counts; the stage fills the available area (cells
// are not guaranteed to be exactly 16:9 but the full viewport is used).
function gcd(a, b) { return b === 0 ? a : gcd(b, a % b); }
function lcmTwo(a, b) { return (a * b) / gcd(a, b); }

function makeMixedDef(label, rows) {
  const totalCols = rows.reduce(lcmTwo);
  const gridTemplateColumns = `repeat(${totalCols}, 1fr)`;
  const gridTemplateRows    = rows.map(() => '1fr').join(' ');
  const placements = [];
  rows.forEach((n, rowIdx) => {
    const span = totalCols / n;
    for (let i = 0; i < n; i++) {
      placements.push({
        col: `${i * span + 1} / span ${span}`,
        row: String(rowIdx + 1),
      });
    }
  });
  return { label, hasPrimarySlot: false, fillArea: true, gridTemplateColumns, gridTemplateRows, placements };
}

LAYOUT_DEFS['mixed-5']  = makeMixedDef('Mixed Grid 2+3',   [2, 3]);
LAYOUT_DEFS['mixed-7']  = makeMixedDef('Mixed Grid 3+4',   [3, 4]);
LAYOUT_DEFS['mixed-11'] = makeMixedDef('Mixed Grid 4+4+3', [4, 4, 3]);
LAYOUT_DEFS['mixed-13'] = makeMixedDef('Mixed Grid 4+5+4', [4, 5, 4]);
LAYOUT_DEFS['mixed-14'] = makeMixedDef('Mixed Grid 5+5+4', [5, 5, 4]);

// ── 2-box stacked: large primary on top, small secondary on bottom ──────────
// A 1-column grid can't keep both boxes 16:9 when they have different heights.
// Solution: 3 columns (1fr 2fr 1fr).  Primary spans all 3 (full width).
// Secondary occupies only the middle column (half width), making both 16:9.
//
// Geometry (ratio = 32/27):
//   Primary   — cols 1-3 (full W),    row 1 (2H/3 tall) → W/(2H/3) = 3W/2H = 16/9 ✓
//   Secondary — col 2   (W/2 wide),   row 2 (H/3 tall)  → (W/2)/(H/3) = 3W/2H = 16/9 ✓
//   Empty cells — col 1 row 2 and col 3 row 2 (W/4 × H/3 each, dark background)
LAYOUT_DEFS['main-top-1'] = {
  label: 'Large Top + Small Bottom',
  hasPrimarySlot: true,
  gridTemplateColumns: '1fr 2fr 1fr',
  gridTemplateRows: '2fr 1fr',
  ratio: 32 / 27,
  placements: [
    { col: '1 / span 3', row: '1' },  // primary: full width
    { col: '2',          row: '2' },  // secondary: center-bottom, 16:9
  ],
};

// Equal pyramid: primary centered on top, two secondaries filling the bottom.
//
// Uses 4 equal columns so each box spans exactly 2 of them → all three boxes
// are the same width and (via aspect-ratio: 16/9) the same height.
// '2fr' instead of '1fr' bypasses the isEqualGrid check in resizeStage so the
// ratio path is used (ratio = 16/9 makes span-2 boxes exactly 16:9 at gap=0;
// at gap>0 the discrepancy is always less than one gap width, so no overlap).
LAYOUT_DEFS['pyramid-3'] = {
  label: 'Equal',
  hasPrimarySlot: true,
  gridTemplateColumns: '2fr 2fr 2fr 2fr',
  gridTemplateRows:    '1fr 1fr',
  ratio: 16 / 9,
  placements: [
    { col: '2 / span 2', row: '1' },  // primary: center-top
    { col: '1 / span 2', row: '2' },  // secondary: bottom-left
    { col: '3 / span 2', row: '2' },  // secondary: bottom-right
  ],
};

// Layout Picker options per box count.
const COUNT_LAYOUTS = {
  1:  ['full'],
  2:  ['equal-2',   'sidebar-1', 'main-top-1'],
  3:  ['pyramid-3', 'sidebar-2',  'bottom-2'],
  4:  ['equal-2x2', 'sidebar-3',  'bottom-3'],
  5:  ['equal-3x2', 'mixed-5',    'sidebar-4',  'bottom-4'],
  6:  ['equal-3x2', 'sidebar-5',  'bottom-5'],
  7:  ['equal-4x2', 'mixed-7',    'sidebar-6',  'bottom-6'],
  8:  ['equal-4x2', 'sidebar-7',  'bottom-7'],
  9:  ['equal-3x3', 'sidebar-8',  'bottom-8'],
  10: ['equal-4x3', 'equal-5x2',  'sidebar-9',  'bottom-9'],
  11: ['equal-4x3', 'mixed-11',   'sidebar-10', 'bottom-10'],
  12: ['equal-4x3', 'sidebar-11', 'bottom-11'],
  13: ['equal-4x4', 'mixed-13',   'sidebar-12', 'bottom-12'],
  14: ['equal-4x4', 'mixed-14',   'sidebar-13', 'bottom-13'],
  15: ['equal-4x4', 'equal-5x3',  'sidebar-14', 'bottom-14'],
  16: ['equal-4x4', 'sidebar-15', 'bottom-15'],
};

// ── Split Layout Helpers ──────────────────────────────────
// sidebar-1 and main-top-1 support a draggable split between the two panels.
// The split ratio p (primary fraction, [SPLIT_MIN, SPLIT_MAX]) drives dynamic
// grid template values so both boxes always remain exactly 16:9.
//
// sidebar-1  (left/right):
//   cols = p fr  q fr
//   rows = (2p-1) fr  2q fr  (2p-1) fr   ← centres the secondary vertically
//   stage ratio = 16 / (9p)
//
// main-top-1 (top/bottom):
//   rows = p fr  q fr
//   cols = (2p-1) fr  2q fr  (2p-1) fr   ← centres the secondary horizontally
//   stage ratio = 16p / 9

const SPLIT_MIN = 0.55;
const SPLIT_MAX = 0.90;

// Returns the minimum valid split ratio for a given layout.
// sidebar-1 and main-top-1 use a centering trick so any ratio ≥ SPLIT_MIN works.
// sidebar-N (N>1) and bottom-N: secondary boxes only fit within their row/column
// tracks when p ≥ nRows/(nRows+rightCols) — the layout's natural default split.
// Allowing smaller p causes secondary boxes to overflow their cells and overlap.
function getSplitMin(layoutId) {
  if (layoutId === 'sidebar-1' || layoutId === 'main-top-1') return SPLIT_MIN;
  if (layoutId.startsWith('sidebar-')) {
    const n = parseInt(layoutId.slice(8));
    let rightCols, nRows;
    if (n <= 6)       { rightCols = 1; nRows = n; }
    else if (n <= 14) { rightCols = 2; nRows = Math.ceil(n / 2); }
    else              { rightCols = 3; nRows = Math.ceil(n / 3); }
    return nRows / (nRows + rightCols);
  }
  if (layoutId.startsWith('bottom-')) {
    const n = parseInt(layoutId.slice(7));
    let bottomRows, nCols;
    if (n <= 6)       { bottomRows = 1; nCols = n; }
    else if (n <= 14) { bottomRows = 2; nCols = Math.ceil(n / 2); }
    else              { bottomRows = 3; nCols = Math.ceil(n / 3); }
    return nCols / (nCols + bottomRows);
  }
  return SPLIT_MIN;
}

function isSplitLayout(id) {
  return id === 'main-top-1' || /^(sidebar|bottom)-\d+$/.test(id);
}

function getEffectiveDef(layoutId) {
  const base = LAYOUT_DEFS[layoutId];
  if (!base || !isSplitLayout(layoutId)) return base;
  const p = Math.max(getSplitMin(layoutId), Math.min(SPLIT_MAX, state.splitRatio ?? 2 / 3));
  const q = 1 - p;

  // sidebar-1 and main-top-1: centering trick — secondary box is smaller than the
  // primary and padded so it stays exactly 16:9 at any split.
  if (layoutId === 'sidebar-1') {
    return {
      ...base,
      gridTemplateColumns: `${p}fr ${q}fr`,
      gridTemplateRows:    `${2 * p - 1}fr ${2 * q}fr ${2 * p - 1}fr`,
      ratio: 16 / (9 * p),
    };
  }
  if (layoutId === 'main-top-1') {
    return {
      ...base,
      gridTemplateRows:    `${p}fr ${q}fr`,
      gridTemplateColumns: `${2 * p - 1}fr ${2 * q}fr ${2 * p - 1}fr`,
      ratio: 16 * p / 9,
    };
  }

  // sidebar-N (N>1): primary in the left column, secondary boxes stacked in
  // rightCols columns on the right.  At the natural minimum split (p = pMin)
  // the secondary rows exactly fill the stage height.  For p > pMin the
  // secondary boxes would be shorter than their row tracks, so we insert equal
  // padding rows above and below the group to keep them centred and close.
  if (layoutId.startsWith('sidebar-')) {
    const n = parseInt(layoutId.slice(8));
    let rightCols, nRows;
    if (n <= 6)       { rightCols = 1; nRows = n; }
    else if (n <= 14) { rightCols = 2; nRows = Math.ceil(n / 2); }
    else              { rightCols = 3; nRows = Math.ceil(n / 3); }

    const secColFr = q / rightCols;            // each right column width (fr)
    const secRowH  = q / (p * rightCols);      // each secondary row height as fraction of H
    const pad      = Math.max(0, (1 - nRows * secRowH) / 2);

    let gridTemplateRows, totalRows, secRowStart;
    if (pad > 0) {
      gridTemplateRows = [pad, ...Array(nRows).fill(secRowH), pad].map(v => `${v}fr`).join(' ');
      totalRows    = nRows + 2;
      secRowStart  = 2;
    } else {
      gridTemplateRows = Array(nRows).fill('1fr').join(' ');
      totalRows    = nRows;
      secRowStart  = 1;
    }

    const placements = [{ col: '1', row: `1 / span ${totalRows}` }];
    for (let i = 0; i < n; i++) {
      placements.push({
        col: String(Math.floor(i / nRows) + 2),
        row: String((i % nRows) + secRowStart),
      });
    }

    return {
      ...base,
      gridTemplateColumns: `${p}fr ${Array(rightCols).fill(`${secColFr}fr`).join(' ')}`,
      gridTemplateRows,
      placements,
      ratio: 16 / (9 * p),
    };
  }

  // bottom-N: primary spans the top row, secondary boxes fill bottomRows rows
  // below it.  At p = pMin the secondaries exactly fill the stage width.  For
  // p > pMin the stage grows wider while the secondary row tracks shrink, so
  // secondary boxes (aspect-ratio:16/9) would overflow downward.  We insert
  // equal padding columns on each side to keep the secondary group centred and
  // correctly sized at any split.
  if (layoutId.startsWith('bottom-')) {
    const n = parseInt(layoutId.slice(7));
    let bottomRows, nCols;
    if (n <= 6)       { bottomRows = 1; nCols = n; }
    else if (n <= 14) { bottomRows = 2; nCols = Math.ceil(n / 2); }
    else              { bottomRows = 3; nCols = Math.ceil(n / 3); }

    const secRowFr = q / bottomRows;           // each secondary row height (fr)
    const secColW  = q / (p * bottomRows);     // each secondary column width as fraction of W
    const pad      = Math.max(0, (1 - nCols * secColW) / 2);

    let gridTemplateColumns, totalCols, secColStart;
    if (pad > 0) {
      gridTemplateColumns = [pad, ...Array(nCols).fill(secColW), pad].map(v => `${v}fr`).join(' ');
      totalCols   = nCols + 2;
      secColStart = 2;
    } else {
      gridTemplateColumns = Array(nCols).fill('1fr').join(' ');
      totalCols   = nCols;
      secColStart = 1;
    }

    const placements = [{ col: `1 / span ${totalCols}`, row: '1' }];
    for (let i = 0; i < n; i++) {
      placements.push({
        col: String((i % nCols) + secColStart),
        row: String(Math.floor(i / nCols) + 2),
      });
    }

    return {
      ...base,
      gridTemplateColumns,
      gridTemplateRows: `${p}fr ${Array(bottomRows).fill(`${secRowFr}fr`).join(' ')}`,
      placements,
      ratio: 16 * p / 9,
    };
  }

  return base;
}

// Default layout applied when a box count is first reached (per spec table).
const DEFAULT_LAYOUT_FOR_COUNT = {
  1:  'full',
  2:  'equal-2',
  3:  'pyramid-3',
  4:  'equal-2x2',
  5:  'sidebar-4',
  6:  'equal-3x2',
  7:  'sidebar-6',
  8:  'equal-4x2',
  9:  'equal-3x3',
  10: 'sidebar-9',
  11: 'sidebar-10',
  12: 'equal-4x3',
  13: 'sidebar-12',
  14: 'sidebar-13',
  15: 'sidebar-14',
  16: 'equal-4x4',
};

// ── Session Persistence ───────────────────────────────────

// Collect serialisable state plus current window bounds into one object.
function buildSessionData(bounds) {
  return {
    boxes: state.boxes.map((b) => {
      const wv = webviewMap.get(b.id);
      let url = b.url;
      try { url = wv?.getURL() || b.url; } catch {}
      return { id: b.id, url, audioOverride: b.audioOverride };
    }),
    highlightedBoxId: state.highlightedBoxId,
    layout: state.layout,
    splitRatio: state.splitRatio,
    nextBoxId: state.nextBoxId,
    overlayActive: state.overlayActive,
    hotkeysEnabled: state.hotkeysEnabled,
    window: bounds,
  };
}

// Async autosave — used for all triggers except app quit.
async function saveSession() {
  try {
    const bounds = await window.api.getWindowBounds();
    await window.api.saveSession(buildSessionData(bounds));
  } catch (e) {
    console.error('[session] autosave failed:', e);
  }
}

// Debounced wrapper for URL-navigation triggers (2 s delay per spec).
let _urlSaveTimer = null;
function scheduleUrlSave() {
  clearTimeout(_urlSaveTimer);
  _urlSaveTimer = setTimeout(saveSession, 2000);
}

// ── Startup ───────────────────────────────────────────────

function startFresh() {
  renderGrid();
  requestAnimationFrame(resizeStage);
}

function startWithSession(data) {
  if (!data || !Array.isArray(data.boxes) || data.boxes.length === 0) {
    startFresh();
    return;
  }

  state.boxes           = data.boxes.map((b) => ({ id: b.id, url: b.url || 'https://www.youtube.com', audioOverride: !!b.audioOverride }));
  state.highlightedBoxId = data.highlightedBoxId ?? state.boxes[0].id;
  state.layout          = LAYOUT_DEFS[data.layout] ? data.layout : DEFAULT_LAYOUT_FOR_COUNT[state.boxes.length];
  state.splitRatio      = (typeof data.splitRatio === 'number')
    ? Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, data.splitRatio)) : 2 / 3;
  state.nextBoxId       = data.nextBoxId ?? (Math.max(...state.boxes.map((b) => b.id)) + 1);
  state.overlayActive   = !!data.overlayActive;
  state.hotkeysEnabled  = data.hotkeysEnabled !== false; // default true if absent

  renderGrid();
  requestAnimationFrame(resizeStage);

  // Sync overlay visual state.
  gridStage.classList.toggle('overlays-active', state.overlayActive);
  document.getElementById('btn-overlay-toggle').setAttribute('aria-pressed', String(state.overlayActive));

  // Sync settings UI.
  const _hkBox = document.getElementById('setting-hotkeys');
  if (_hkBox) _hkBox.checked = state.hotkeysEnabled;

  // Restore window size / fullscreen (best-effort).
  if (data.window) window.api.restoreWindowBounds(data.window).catch(() => {});
}

function showRestoreDialog() {
  document.getElementById('restore-backdrop').classList.add('visible');
}
function hideRestoreDialog() {
  document.getElementById('restore-backdrop').classList.remove('visible');
}

function openSettings() {
  document.getElementById('settings-backdrop').classList.add('visible');
}
function closeSettings() {
  document.getElementById('settings-backdrop').classList.remove('visible');
}

// Rebuilds the sites list inside the Settings dialog.
function renderSettingsSites() {
  const list = document.getElementById('settings-sites-list');
  if (!list) return;
  list.innerHTML = '';

  if (prefs.sites.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'padding:8px 18px;font-size:12px;color:#484848';
    empty.textContent = 'No sites added yet.';
    list.appendChild(empty);
    return;
  }

  prefs.sites.forEach((site, i) => {
    const row = document.createElement('div');
    row.className = 'settings-site-row';

    const favicon = document.createElement('img');
    favicon.className = 'settings-site-favicon';
    favicon.src = faviconUrl(site.url);
    favicon.alt = '';
    favicon.onerror = () => { favicon.style.visibility = 'hidden'; };

    const label = document.createElement('span');
    label.className = 'settings-site-label';
    label.textContent = hostOf(site.url);
    label.title = site.url;

    const removeBtn = document.createElement('button');
    removeBtn.className = 'settings-site-remove';
    removeBtn.title = 'Remove';
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', () => {
      prefs.sites.splice(i, 1);
      savePrefs();
      renderSettingsSites();
    });

    row.append(favicon, label, removeBtn);
    list.appendChild(row);
  });
}

// ── URL Popup State ───────────────────────────────────────
const urlPopup = { targetBoxId: null };

function resolveUrl(raw) {
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  if (!raw.includes(' ') && raw.includes('.')) return 'https://' + raw;
  return `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
}

function openUrlPopup(boxId) {
  // boxId === null means "new box" mode: submitting creates a box instead of navigating.
  urlPopup.targetBoxId = boxId;
  const input = document.getElementById('url-input');
  if (boxId === null) {
    input.value = '';
  } else {
    const wv = webviewMap.get(boxId);
    try { input.value = wv ? (wv.getURL() || wv.src || '') : ''; } catch { input.value = ''; }
  }
  input.select();
  document.getElementById('url-popup-backdrop').classList.add('visible');
  input.focus();
}

function closeUrlPopup() {
  document.getElementById('url-popup-backdrop').classList.remove('visible');
  urlPopup.targetBoxId = null;
}

function submitUrl() {
  const raw = document.getElementById('url-input').value.trim();
  if (raw) {
    const resolved = resolveUrl(raw);
    if (urlPopup.targetBoxId === null) {
      // New-box mode: create a box with the entered URL.
      addBox(resolved);
    } else {
      const wv = webviewMap.get(urlPopup.targetBoxId);
      if (wv) wv.src = resolved;
    }
  }
  closeUrlPopup();
}

// ── Preferences ──────────────────────────────────────────
// Persisted independently of session so sites survive "Start Fresh".
const DEFAULT_SITES = [
  { url: 'https://www.youtube.com' },
  { url: 'https://www.twitch.tv' },
  { url: 'https://www.netflix.com' },
  { url: 'https://www.disneyplus.com' },
  { url: 'https://www.espn.com' },
];

const prefs = {
  sites: DEFAULT_SITES.map((s) => ({ ...s })),
  highlightColor:   '#3ea6ff',
  highlightEnabled: true,
  bgColor:          '#0f0f0f', // app background + letterbox colour
  menuPosition: 'bottom',   // 'bottom' | 'top' | 'left' | 'right'
  menuPinned:   false,      // true = always visible, false = hover to reveal
  boxGap:           0,     // px gap between grid cells (0–20)
  boxOuterGap:      false, // true = extend box gap to the outer grid edges
  boxCornerRadius:  0,     // % border-radius on each box (0–20)
  boxViewportWidth: 1920, // virtual px width webviews render at; 0 = auto (fills box)
};

async function savePrefs() {
  try {
    await window.api.savePrefs({
      sites:            prefs.sites,
      highlightColor:   prefs.highlightColor,
      highlightEnabled: prefs.highlightEnabled,
      bgColor:          prefs.bgColor,
      menuPosition:     prefs.menuPosition,
      menuPinned:       prefs.menuPinned,
      boxGap:           prefs.boxGap,
      boxOuterGap:      prefs.boxOuterGap,
      boxCornerRadius:  prefs.boxCornerRadius,
      boxViewportWidth: prefs.boxViewportWidth,
    });
  } catch {}
}

// Applies the current highlight preference to the CSS custom property.
// Setting --highlight-color to 'transparent' effectively disables the border
// without needing extra CSS rules.
function applyHighlightStyle() {
  const color = prefs.highlightEnabled ? prefs.highlightColor : 'transparent';
  document.documentElement.style.setProperty('--highlight-color', color);
}

// Apply defaults immediately (before prefs file is loaded) so the first
// render uses the right color.
applyHighlightStyle();

const DEFAULT_BG_COLOR = '#0f0f0f';

function applyBgColor() {
  document.documentElement.style.setProperty('--app-bg', prefs.bgColor || DEFAULT_BG_COLOR);
}
applyBgColor();

// Applies box gap and border-radius from prefs to CSS custom properties.
// Safe to call at any time — only touches :root CSS variables.
function applyBoxStyles() {
  const gap      = Number.isFinite(prefs.boxGap)          ? Math.max(0, Math.min(20, prefs.boxGap))         : 0;
  const radius   = Number.isFinite(prefs.boxCornerRadius) ? Math.max(0, Math.min(20, prefs.boxCornerRadius)) : 0;
  const outerGap = prefs.boxOuterGap ? gap + 'px' : '0px';
  document.documentElement.style.setProperty('--box-gap',        gap + 'px');
  document.documentElement.style.setProperty('--box-outer-gap',  outerGap);
  document.documentElement.style.setProperty('--box-corner-pct', radius);
}

applyBoxStyles();

// Applies the menu position and pin preference to the DOM.
// Sets data-menu-pos on <body> (drives all CSS position rules) and the
// menu-pinned class (drives always-visible override).
// When pinned, measures the menu's rendered size and adds matching padding
// to #grid-area so the grid never slides under the menu.
function applyMenuSettings() {
  const pos    = prefs.menuPosition || 'bottom';
  const pinned = !!prefs.menuPinned;

  document.body.dataset.menuPos = pos;
  document.body.classList.toggle('menu-pinned', pinned);

  // Clear any previously applied padding first.
  gridArea.style.paddingTop    = '';
  gridArea.style.paddingBottom = '';
  gridArea.style.paddingLeft   = '';
  gridArea.style.paddingRight  = '';

  if (pinned) {
    // Measure after the browser has applied the pinned styles (next frame).
    requestAnimationFrame(() => {
      const menu = document.getElementById('window-hover-menu');
      const rect = menu.getBoundingClientRect();
      if      (pos === 'bottom') gridArea.style.paddingBottom = rect.height + 'px';
      else if (pos === 'top')    gridArea.style.paddingTop    = rect.height + 'px';
      else if (pos === 'left')   gridArea.style.paddingLeft   = rect.width  + 'px';
      else if (pos === 'right')  gridArea.style.paddingRight  = rect.width  + 'px';
      resizeStage();
    });
  } else {
    resizeStage();
  }
}

// Apply the position attribute immediately so CSS is correct from first paint.
// The full applyMenuSettings() (which calls resizeStage and needs state) runs
// later in DOMContentLoaded once state is initialised.
document.body.dataset.menuPos = prefs.menuPosition || 'bottom';

// Returns the hostname without "www." for display labels.
function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

// Google's favicon CDN — reliable 64 px PNGs for any domain.
function faviconUrl(url) {
  try {
    const host = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${host}&sz=64`;
  } catch { return ''; }
}

// ── State ────────────────────────────────────────────────
const state = {
  boxes: [
    { id: 1, url: 'https://www.youtube.com', audioOverride: false },
    { id: 2, url: 'https://www.youtube.com', audioOverride: false },
  ],
  highlightedBoxId: 1,
  layout: 'equal-2',
  nextBoxId: 3,
  overlayActive: false,
  hotkeysEnabled: true,
  splitRatio: 2 / 3,
};

// Clean UA: strip Electron and app identifiers defensively, in case the
// session-level override in main.js hasn't propagated to navigator.userAgent yet.
const WEBVIEW_UA = navigator.userAgent
  .replace(/\s*WatchWall\/\S+/, '')
  .replace(/\s*Electron\/\S+/, '');

// Webview DOM nodes keyed by box ID — stored separately from state
// so they can be reparented without being destroyed.
const webviewMap = new Map(); // Map<boxId, HTMLWebViewElement>

// Holds the updateWebviewScale closure for every live box.
// Called all at once when prefs.boxViewportWidth changes so every webview
// immediately re-renders at the new virtual viewport size.
const webviewScaleUpdaters = new Set();

// Predetermined viewport width notches for the settings slider.
// Index 0 = Auto (webview fills box); higher indices = fixed virtual widths.
// The slider min/max matches the index range (0–6).
const VIEWPORT_NOTCHES = [0, 480, 768, 1024, 1280, 1440, 1920];

// ── Stage Sizing ──────────────────────────────────────────
const MENU_BAR_HEIGHT = 0; // top bar removed; grid-area fills the full window

function resizeStage() {
  const def = getEffectiveDef(state.layout);
  // Subtract any padding reserved for a pinned menu bar so the stage never
  // slides underneath it.  getComputedStyle reads back whatever was set by
  // applyMenuSettings() (or 0 when unpinned).
  const cs     = getComputedStyle(gridArea);
  const availW = (gridArea.clientWidth  - parseFloat(cs.paddingLeft)  - parseFloat(cs.paddingRight))
                 || window.innerWidth;
  const availH = (gridArea.clientHeight - parseFloat(cs.paddingTop)   - parseFloat(cs.paddingBottom))
                 || (window.innerHeight - MENU_BAR_HEIGHT);
  if (!availW || !availH) return;

  // Outer-gap padding lives inside #grid-stage (box-sizing: border-box), so
  // it reduces the space available to the grid cells.  Read directly from prefs
  // (same source of truth as the CSS variable) to avoid any computed-style
  // timing issues.  Padding is added back to get the total stage size.
  const outerGapPx = prefs.boxOuterGap ? Math.max(0, Math.min(20, prefs.boxGap)) : 0;
  const padW = outerGapPx * 2;
  const padH = outerGapPx * 2;

  if (def.fillArea) {
    // Mixed grids fill the entire available area; cells won't all be 16:9
    // but the full viewport is used.
    gridStage.style.width  = `${availW}px`;
    gridStage.style.height = `${availH}px`;
  } else {
    const gap      = Math.max(0, Math.min(20, prefs.boxGap));
    const colParts = (def.gridTemplateColumns || '1fr').trim().split(/\s+/);
    const rowParts = (def.gridTemplateRows    || '1fr').trim().split(/\s+/);
    const cols     = colParts.length;
    const rows     = rowParts.length;
    const gapH     = (cols - 1) * gap;   // total px consumed by column gaps
    const gapV     = (rows - 1) * gap;   // total px consumed by row gaps

    // Effective area available to cell content (excludes outer padding).
    const effW = availW - padW;
    const effH = availH - padH;

    const isEqualGrid = [...colParts, ...rowParts].every(v => v === '1fr');
    let Wc, Hc;

    if (isEqualGrid) {
      // Equal grids: every cell must be exactly 16k × 9k pixels (perfect 16:9
      // with zero rounding error).  Find the largest integer k such that all
      // cells plus their gaps still fit inside the available area, then size
      // the stage to exactly that.  The gap is unchanged; the stage letterboxes
      // by at most 15 px horizontally and 8 px vertically — imperceptible.
      const k = Math.max(1, Math.min(
        Math.floor((effW - gapH) / (16 * cols)),
        Math.floor((effH - gapV) / (9  * rows))
      ));
      Wc = 16 * cols * k + gapH;
      Hc = 9  * rows * k + gapV;
    } else {
      // Non-equal grids (sidebar, main-top…): use the layout's declared ratio.
      // The ratio is defined over the net cell area:
      //   ratio = (Wc − gapH) / (Hc − gapV)
      // so we solve for the largest (Wc, Hc) pair that fits effW × effH.
      const { ratio } = def;
      const Hc_byH = effH;
      const Hc_byW = (effW - gapH) / ratio + gapV;
      Hc = Math.min(Hc_byH, Hc_byW);
      Wc = ratio * (Hc - gapV) + gapH;
    }

    gridStage.style.width  = `${Math.floor(Wc + padW)}px`;
    gridStage.style.height = `${Math.floor(Hc + padH)}px`;
  }

  updateSplitDivider();
}

new ResizeObserver(resizeStage).observe(gridArea);

// ── Split Divider ─────────────────────────────────────────
// Positions the draggable divider element for sidebar-1 / main-top-1 layouts.
// Called at the end of resizeStage() so pixel dimensions are always current.
function updateSplitDivider() {
  const divider = document.getElementById('split-divider');
  if (!divider) return;

  if (!isSplitLayout(state.layout)) {
    divider.className = '';
    return;
  }

  const p          = Math.max(getSplitMin(state.layout), Math.min(SPLIT_MAX, state.splitRatio));
  const outerGapPx = prefs.boxOuterGap ? Math.max(0, Math.min(20, prefs.boxGap)) : 0;

  if (state.layout.startsWith('sidebar-')) {
    const stageW   = parseInt(gridStage.style.width)  || gridStage.offsetWidth;
    const contentW = stageW - 2 * outerGapPx;
    divider.className  = 'split-divider--vertical';
    divider.style.left = (outerGapPx + p * contentW) + 'px';
    divider.style.top  = '';
  } else {
    const stageH   = parseInt(gridStage.style.height) || gridStage.offsetHeight;
    const contentH = stageH - 2 * outerGapPx;
    divider.className  = 'split-divider--horizontal';
    divider.style.top  = (outerGapPx + p * contentH) + 'px';
    divider.style.left = '';
  }
}

// Wires up the drag-to-resize interaction on the split divider.
// Must be called after DOMContentLoaded.
function initSplitDivider() {
  const divider = document.getElementById('split-divider');
  const capture = document.getElementById('split-drag-capture');
  if (!divider) return;

  let dragging   = false;
  let dragLayout = null;

  const startDrag = (layout) => {
    dragging   = true;
    dragLayout = layout;
    divider.classList.add('dragging');
    const cur = layout.startsWith('sidebar-') ? 'col-resize' : 'row-resize';
    document.body.style.cursor = cur;
    if (capture) { capture.style.cursor = cur; capture.classList.add('active'); }
  };

  const endDrag = () => {
    if (!dragging) return;
    dragging   = false;
    dragLayout = null;
    divider.classList.remove('dragging');
    document.body.style.cursor = '';
    if (capture) { capture.style.cursor = ''; capture.classList.remove('active'); }
    saveSession();
  };

  divider.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    startDrag(state.layout);
  });

  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;

    const stageRect  = gridStage.getBoundingClientRect();
    const outerGapPx = prefs.boxOuterGap ? Math.max(0, Math.min(20, prefs.boxGap)) : 0;

    let newRatio;
    if (dragLayout.startsWith('sidebar-')) {
      const contentW = stageRect.width  - 2 * outerGapPx;
      newRatio = (e.clientX - (stageRect.left + outerGapPx)) / contentW;
    } else {
      const contentH = stageRect.height - 2 * outerGapPx;
      newRatio = (e.clientY - (stageRect.top  + outerGapPx)) / contentH;
    }

    newRatio = Math.max(getSplitMin(dragLayout), Math.min(SPLIT_MAX, newRatio));
    if (Math.abs(newRatio - state.splitRatio) > 0.0005) {
      state.splitRatio = newRatio;
      applyGridLayout();
      resizeStage();
    }
  });

  document.addEventListener('mouseup', endDrag);
}

// ── Grid Layout ───────────────────────────────────────────
// Sets CSS grid template and assigns grid-column / grid-row per box.
// DOM nodes are NEVER moved — only CSS properties change — so webviews
// never reload, lose fullscreen, or flash when the layout changes.
function applyGridLayout() {
  const def = getEffectiveDef(state.layout);

  gridStage.style.gridTemplateColumns = def.gridTemplateColumns;
  gridStage.style.gridTemplateRows    = def.gridTemplateRows;

  if (def.placements) {
    // Assign explicit grid positions based on current state.boxes order.
    // Sidebar/bottom: placements[0] = primary cell, placements[i>0] = secondary.
    // Mixed grids: placements cover every cell in row-by-row order.
    state.boxes.forEach((box, i) => {
      const el = gridStage.querySelector(`.box[data-box-id="${box.id}"]`);
      if (!el) return;
      const p = def.placements[i];
      el.style.gridColumn = p ? p.col : '';
      el.style.gridRow    = p ? p.row : '';
    });
  } else {
    // Equal grids: clear explicit placement so auto-placement (DOM order) applies.
    gridStage.querySelectorAll('.box').forEach((el) => {
      el.style.gridColumn = '';
      el.style.gridRow    = '';
    });
  }
}

// ── Layout Picker ─────────────────────────────────────────
// Rebuilds the bottom-bar layout picker to match the current box count.
function updateLayoutPicker() {
  const validIds = COUNT_LAYOUTS[state.boxes.length] ?? ['full'];
  const html = validIds
    .map((id) => `<option value="${id}">${LAYOUT_DEFS[id].label}</option>`)
    .join('');

  const picker = document.getElementById('layout-picker');
  picker.innerHTML = html;
  picker.value = state.layout;
}

// ── Set Layout ────────────────────────────────────────────
// Switches to a new layout without changing box count.
// If switching to a Main+N layout, moves the highlighted box to slot 0.
function setLayout(layoutId) {
  if (!LAYOUT_DEFS[layoutId]) return;
  state.layout = layoutId;
  ensurePrimarySlot();
  applyGridLayout();
  resizeStage();
  updateLayoutPicker();
  saveSession();
}

// If the current layout has a primary slot, swap state.boxes[0] with
// the highlighted box so it occupies the primary position.
function ensurePrimarySlot() {
  const def = getEffectiveDef(state.layout);
  if (!def.hasPrimarySlot) return;
  const idx = state.boxes.findIndex((b) => b.id === state.highlightedBoxId);
  if (idx > 0) {
    [state.boxes[0], state.boxes[idx]] = [state.boxes[idx], state.boxes[0]];
  }
}

// ── Fullscreen Override (injected into each webview) ──────
// Runs in the page's main JS world via executeJavaScript, bypassing
// contextIsolation. Overrides requestFullscreen so videos fill the box
// viewport instead of triggering OS-level window fullscreen.
const FULLSCREEN_OVERRIDE = `(function() {
  if (window.__mvFullscreenPatched) return;
  window.__mvFullscreenPatched = true;

  let fakeEl = null, savedStyle = '';

  // Force-hide every .ytp-chat-section element with an inline style so it
  // wins over any stylesheet or YouTube inline style YouTube may have set.
  function hideChatNow() {
    document.querySelectorAll('.ytp-chat-section').forEach(function(c) {
      c.style.setProperty('display', 'none', 'important');
      c.style.setProperty('width',   '0',    'important');
    });
  }

  function enter(el) {
    if (fakeEl === el) return;
    if (fakeEl) exit();
    fakeEl = el;
    savedStyle = el.style.cssText;
    el.style.cssText = savedStyle +
      ';position:fixed!important;top:0!important;left:0!important' +
      ';width:100%!important;height:100%!important' +
      ';z-index:2147483647!important;background:#000!important';

    // Suppress YouTube's live-chat overlay during fake fullscreen.
    // hideChatNow() covers elements already in the DOM; the MutationObserver
    // catches any YouTube adds lazily after the fullscreenchange event fires.
    hideChatNow();
    if (!window.__mvChatObs) {
      window.__mvChatObs = new MutationObserver(function() {
        if (fakeEl) hideChatNow();
      });
    }
    window.__mvChatObs.observe(document.documentElement, { childList: true, subtree: true });

    for (const p of ['fullscreenElement','webkitFullscreenElement','mozFullScreenElement'])
      Object.defineProperty(document, p, { get: () => el, configurable: true });
    document.dispatchEvent(new Event('fullscreenchange'));
    document.dispatchEvent(new Event('webkitfullscreenchange'));
  }

  function exit() {
    if (!fakeEl) return;
    fakeEl.style.cssText = savedStyle;
    fakeEl = null; savedStyle = '';

    // Stop watching and restore chat visibility.
    if (window.__mvChatObs) { window.__mvChatObs.disconnect(); window.__mvChatObs = null; }
    document.querySelectorAll('.ytp-chat-section').forEach(function(c) {
      c.style.removeProperty('display');
      c.style.removeProperty('width');
    });

    for (const p of ['fullscreenElement','webkitFullscreenElement','mozFullScreenElement'])
      Object.defineProperty(document, p, { get: () => null, configurable: true });
    document.dispatchEvent(new Event('fullscreenchange'));
    document.dispatchEvent(new Event('webkitfullscreenchange'));
  }

  Element.prototype.requestFullscreen       = function() { enter(this); return Promise.resolve(); };
  Element.prototype.webkitRequestFullscreen = function() { enter(this); };
  Element.prototype.mozRequestFullScreen    = function() { enter(this); };

  // Save native exit methods BEFORE overwriting them so the host-side
  // enter-html-full-screen safety-net can call the real ones to cancel any
  // fullscreen that slipped through the JS patches.
  var _nativeExit       = document.exitFullscreen        ? document.exitFullscreen.bind(document)        : null;
  var _nativeWebkitExit = document.webkitExitFullscreen  ? document.webkitExitFullscreen.bind(document)  : null;
  window.__mvExitNativeFullscreen = function() {
    try { if (_nativeExit)       _nativeExit();       } catch(e) {}
    try { if (_nativeWebkitExit) _nativeWebkitExit(); } catch(e) {}
  };

  document.exitFullscreen       = function() { exit(); return Promise.resolve(); };
  document.webkitExitFullscreen = function() { exit(); };
  document.mozCancelFullScreen  = function() { exit(); };

  // macOS WebKit exposes HTMLVideoElement.webkitEnterFullscreen, a separate
  // code path that bypasses Element.prototype.requestFullscreen entirely and
  // goes straight to OS-level fullscreen. Patch it here so YouTube's fallback
  // path is also intercepted.
  if (typeof HTMLVideoElement !== 'undefined') {
    HTMLVideoElement.prototype.webkitEnterFullscreen = function() { enter(this); };
    HTMLVideoElement.prototype.webkitExitFullscreen  = function() { exit(); };
  }

  for (const p of ['fullscreenEnabled','webkitFullscreenEnabled'])
    Object.defineProperty(document, p, { get: () => true, configurable: true });
  for (const p of ['fullscreenElement','webkitFullscreenElement','mozFullScreenElement'])
    Object.defineProperty(document, p, { get: () => null, configurable: true });
})();`;

// ── Box Creation ─────────────────────────────────────────
function createBox(box) {
  const wrapper = document.createElement('div');
  wrapper.classList.add('box');
  wrapper.dataset.boxId = box.id;

  const wv = document.createElement('webview');
  wv.useragent = WEBVIEW_UA;
  // The webview's preload, contextIsolation and sandbox settings are applied in
  // the main process via the 'will-attach-webview' handler (see main/main.js).
  wv.src = box.url;

  wv.addEventListener('dom-ready', () => {
    wv.executeJavaScript(FULLSCREEN_OVERRIDE).catch(() => {});
    wv.setAudioMuted(box.id !== state.highlightedBoxId && !box.audioOverride);
    updateNavButtons();
  });

  // Safety net for macOS: if any fullscreen request bypasses the JS patches
  // (e.g. HTMLVideoElement.webkitEnterFullscreen before dom-ready fires, or
  // an unpatched code path), cancel it immediately from the host side by
  // invoking the native exit methods we saved inside the injected script.
  wv.addEventListener('enter-html-full-screen', () => {
    wv.executeJavaScript(
      'window.__mvExitNativeFullscreen && window.__mvExitNativeFullscreen();'
    ).catch(() => {});
  });

  // Debounced URL autosave on every navigation (full-page and SPA).
  // Also refreshes the back/forward button disabled state.
  wv.addEventListener('did-navigate',         () => { scheduleUrlSave(); updateNavButtons(); });
  wv.addEventListener('did-navigate-in-page', () => { scheduleUrlSave(); updateNavButtons(); });

  // Click guard: transparent overlay on unhighlighted boxes captures the
  // click so YouTube doesn't see it (and won't pause). CSS sets
  // pointer-events:none on the highlighted box so its clicks pass through.
  const guard = document.createElement('div');
  guard.classList.add('box-click-guard');
  guard.addEventListener('click', () => highlightBox(box.id));

  // Per-box hover menu (top-center, fades in on hover via CSS).
  const menu = document.createElement('div');
  menu.classList.add('box-menu');

  const btnBack = document.createElement('button');
  btnBack.classList.add('box-menu-btn', 'box-menu-btn--icon');
  btnBack.title = 'Back';
  btnBack.disabled = true;
  btnBack.innerHTML = `<svg width="13" height="13" viewBox="0 0 13 13" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 2L4 6.5L8 11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  btnBack.addEventListener('click', (e) => { e.stopPropagation(); wv.goBack(); });

  const btnForward = document.createElement('button');
  btnForward.classList.add('box-menu-btn', 'box-menu-btn--icon');
  btnForward.title = 'Forward';
  btnForward.disabled = true;
  btnForward.innerHTML = `<svg width="13" height="13" viewBox="0 0 13 13" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5 2L9 6.5L5 11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  btnForward.addEventListener('click', (e) => { e.stopPropagation(); wv.goForward(); });

  const updateNavButtons = () => {
    btnBack.disabled    = !wv.canGoBack();
    btnForward.disabled = !wv.canGoForward();
  };

  const btnGoToUrl = document.createElement('button');
  btnGoToUrl.classList.add('box-menu-btn', 'box-menu-btn--icon');
  btnGoToUrl.title = 'Go to URL';
  btnGoToUrl.innerHTML = `<svg width="13" height="13" viewBox="0 0 13 13" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5.5 4H4A2.5 2.5 0 0 0 4 9H5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M7.5 4H9A2.5 2.5 0 0 1 9 9H7.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M5 6.5H8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  btnGoToUrl.addEventListener('click', (e) => { e.stopPropagation(); openUrlPopup(box.id); });

  const btnRefresh = document.createElement('button');
  btnRefresh.classList.add('box-menu-btn', 'box-menu-btn--icon');
  btnRefresh.title = 'Refresh';
  btnRefresh.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`;
  btnRefresh.addEventListener('click', (e) => { e.stopPropagation(); wv.reload(); });

  const btnHighlight = document.createElement('button');
  btnHighlight.classList.add('box-menu-btn', 'box-menu-btn--highlight');
  btnHighlight.textContent = box.id === state.highlightedBoxId ? 'Highlighted' : 'Highlight';
  btnHighlight.disabled = box.id === state.highlightedBoxId;
  btnHighlight.addEventListener('click', (e) => { e.stopPropagation(); highlightBox(box.id); });

  const btnAudio = document.createElement('button');
  btnAudio.classList.add('box-menu-btn', 'box-menu-btn--audio');
  btnAudio.dataset.boxId = String(box.id);
  btnAudio.textContent = box.audioOverride ? 'Audio: On' : 'Audio: Auto';
  btnAudio.addEventListener('click', (e) => { e.stopPropagation(); toggleAudioOverride(box.id); });

  const btnClose = document.createElement('button');
  btnClose.classList.add('box-menu-btn', 'box-menu-btn--close', 'box-menu-btn--icon');
  btnClose.title = 'Close';
  btnClose.innerHTML = `<svg width="11" height="11" viewBox="0 0 11 11" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M1 1l9 9M10 1L1 10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  btnClose.disabled = state.boxes.length <= 1;
  btnClose.addEventListener('click', (e) => { e.stopPropagation(); closeBox(box.id); });

  menu.append(btnBack, btnForward, btnGoToUrl, btnRefresh, btnHighlight, btnAudio, btnClose);

  const overlay = document.createElement('div');
  overlay.classList.add('box-overlay');
  overlay.textContent = String(box.id);

  // Audio-override indicator: speaker icon, top-right, only visible when active.
  const audioIndicator = document.createElement('div');
  audioIndicator.classList.add('box-audio-indicator');
  if (box.audioOverride) audioIndicator.classList.add('active');
  audioIndicator.innerHTML =
    '<svg width="11" height="11" viewBox="0 0 11 11" fill="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M1 3.5v4h2l2.5 2.5V1L3 3.5H1z" fill="currentColor"/>' +
    '<path d="M7.5 2.5a4 4 0 010 6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>' +
    '</svg>';

  webviewMap.set(box.id, wv);
  wrapper.appendChild(wv);
  wrapper.appendChild(guard);
  wrapper.appendChild(overlay);
  wrapper.appendChild(audioIndicator);
  wrapper.appendChild(menu);

  // Scale the webview to match prefs.boxViewportWidth.
  //   > 0  → fixed virtual viewport (e.g. 1920 px); scale down to fit the box
  //   === 0 → Auto: webview fills the box exactly (no scaling; site sees the
  //            real box dimensions, may render mobile/compact layouts)
  // ResizeObserver fires once on mount and again on every box resize.
  const updateWebviewScale = () => {
    const vw = prefs.boxViewportWidth;
    if (vw > 0) {
      const vh = Math.round(vw * 9 / 16);
      const s  = wrapper.clientWidth / vw;
      wv.style.width     = vw + 'px';
      wv.style.height    = vh + 'px';
      wv.style.transform = s > 0 ? `scale(${s})` : '';
    } else {
      wv.style.width     = '100%';
      wv.style.height    = '100%';
      wv.style.transform = '';
    }
  };
  webviewScaleUpdaters.add(updateWebviewScale);
  wrapper._scaleUpdater = updateWebviewScale; // stored for cleanup in closeBox
  new ResizeObserver(updateWebviewScale).observe(wrapper);

  return wrapper;
}

// ── New Box Picker ────────────────────────────────────────
function openNewBoxPicker() {
  if (state.boxes.length >= 16) return;
  renderNewBoxPicker();
  document.getElementById('newbox-backdrop').classList.add('visible');
}

function closeNewBoxPicker() {
  document.getElementById('newbox-backdrop').classList.remove('visible');
}

function renderNewBoxPicker() {
  const grid = document.getElementById('newbox-grid');
  grid.innerHTML = '';

  if (prefs.sites.length === 0) {
    const msg = document.createElement('div');
    msg.className = 'newbox-empty';
    msg.textContent = 'No sites configured — add some in Settings.';
    grid.appendChild(msg);
    return;
  }

  prefs.sites.forEach((site) => {
    const btn = document.createElement('button');
    btn.className = 'site-btn';

    const img = document.createElement('img');
    img.className = 'site-btn-icon';
    img.src = faviconUrl(site.url);
    img.alt = hostOf(site.url);
    img.onerror = () => {
      // Replace broken img with a simple SVG globe placeholder
      const ph = document.createElement('span');
      ph.className = 'site-btn-icon-fallback';
      ph.innerHTML = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="8" stroke="currentColor" stroke-width="1.4"/><path d="M10 2c0 0-4 3-4 8s4 8 4 8M10 2c0 0 4 3 4 8s-4 8-4 8M2 10h16" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
      img.replaceWith(ph);
    };

    const label = document.createElement('span');
    label.className = 'site-btn-label';
    label.textContent = hostOf(site.url);

    btn.append(img, label);
    btn.addEventListener('click', () => {
      addBox(site.url);
      closeNewBoxPicker();
    });

    grid.appendChild(btn);
  });

  // "Go to URL" — opens the URL popup in new-box mode.
  const urlBtn = document.createElement('button');
  urlBtn.className = 'site-btn site-btn--custom';

  const linkIcon = document.createElement('span');
  linkIcon.className = 'site-btn-icon-fallback';
  linkIcon.innerHTML =
    '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M8.5 11.5a4 4 0 005.66 0l2-2a4 4 0 00-5.66-5.66l-1 1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '<path d="M11.5 8.5a4 4 0 00-5.66 0l-2 2a4 4 0 005.66 5.66l1-1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>' +
    '</svg>';

  const urlLabel = document.createElement('span');
  urlLabel.className = 'site-btn-label';
  urlLabel.textContent = 'Go to URL';

  urlBtn.append(linkIcon, urlLabel);
  urlBtn.addEventListener('click', () => {
    closeNewBoxPicker();
    openUrlPopup(null);
  });

  grid.appendChild(urlBtn);
}

// Pick the best layout for a new box count by preserving the current family
// (sidebar-, bottom-, equal-, pyramid-, etc.). Falls back to the default.
function nextLayoutForCount(newCount) {
  const prefix = (state.layout || '').match(/^([a-z-]+)/)?.[1];
  if (prefix) {
    const same = (COUNT_LAYOUTS[newCount] || []).find(k => k.startsWith(prefix));
    if (same) return same;
  }
  return DEFAULT_LAYOUT_FOR_COUNT[newCount];
}

// ── Add Box ───────────────────────────────────────────────
function addBox(url) {
  if (state.boxes.length >= 16) return;

  const box = { id: state.nextBoxId++, url: url || 'https://www.youtube.com', audioOverride: false };
  state.boxes.push(box);
  state.layout = nextLayoutForCount(state.boxes.length);

  // If the new default has a primary slot, put the highlighted box there.
  ensurePrimarySlot();

  if (!gridStage.querySelector(`.box[data-box-id="${box.id}"]`)) {
    gridStage.appendChild(createBox(box));
  }

  applyGridLayout();
  resizeStage();
  updateLayoutPicker();
  updateAddBoxButton();
  applyHighlight();
  applyMuteStates();
  saveSession();
}

// ── Highlight ─────────────────────────────────────────────
// In Main+N layouts: swaps the clicked box into the primary slot (index 0).
// In equal grids: only updates audio and the highlight ring.
function highlightBox(id) {
  if (state.highlightedBoxId === id) return;
  state.highlightedBoxId = id;

  const def = getEffectiveDef(state.layout);
  if (def.hasPrimarySlot && state.boxes[0].id !== id) {
    const idx = state.boxes.findIndex((b) => b.id === id);
    if (idx > 0) {
      [state.boxes[0], state.boxes[idx]] = [state.boxes[idx], state.boxes[0]];
      applyGridLayout(); // reorders DOM and updates grid-column/grid-row
    }
  }

  applyHighlight();
  applyMuteStates();
  saveSession();
}

// ── Renumber Boxes ────────────────────────────────────────
// After any box removal, compact ids to 1..n so hotkeys, overlay badges,
// and session data stay consistent.
//
// Two-pass DOM update: when state.boxes is reordered (e.g. primary-slot swap),
// oldIds can be non-sequential.  A single-pass rename of data-box-id would
// create temporary duplicates that cause later querySelector calls to find the
// wrong element.  Pass 1 tags every element with data-box-next-id (without
// touching data-box-id), so every querySelector still hits the right node.
// Pass 2 commits all the new ids at once.
function renumberBoxes() {
  const oldIds = state.boxes.map((b) => b.id);

  // Update highlighted reference using the new sequential position.
  const highlightIdx = state.boxes.findIndex((b) => b.id === state.highlightedBoxId);
  if (highlightIdx !== -1) state.highlightedBoxId = highlightIdx + 1;

  // Pass 1: tag each element and rebuild webviewMap; do NOT change data-box-id yet.
  const newWebviewMap = new Map();
  oldIds.forEach((oldId, i) => {
    const newId = i + 1;

    const el = gridStage.querySelector(`.box[data-box-id="${oldId}"]`);
    if (el) {
      el.dataset.boxNextId = String(newId);          // stage the new id
      const overlay  = el.querySelector('.box-overlay');
      if (overlay)  overlay.textContent = String(newId);
      const audioBtn = el.querySelector('.box-menu-btn--audio');
      if (audioBtn) audioBtn.dataset.boxId = String(newId);
    }

    const wv = webviewMap.get(oldId);
    if (wv) newWebviewMap.set(newId, wv);

    // Mutate state object — closures in createBox() reference the same
    // object, so they automatically see the updated id going forward.
    state.boxes[i].id = newId;
  });

  // Pass 2: commit staged ids now that all elements have been tagged.
  gridStage.querySelectorAll('.box[data-box-next-id]').forEach((el) => {
    el.dataset.boxId = el.dataset.boxNextId;
    delete el.dataset.boxNextId;
  });

  webviewMap.clear();
  newWebviewMap.forEach((wv, id) => webviewMap.set(id, wv));

  state.nextBoxId = state.boxes.length + 1;
}

// ── Close Box ─────────────────────────────────────────────
function closeBox(id) {
  if (state.boxes.length <= 1) return;

  // Transfer highlight to the next-higher-id box before removing.
  if (state.highlightedBoxId === id) {
    const others = state.boxes.filter((b) => b.id !== id).sort((a, b) => a.id - b.id);
    const next = others.find((b) => b.id > id) ?? others[others.length - 1];
    state.highlightedBoxId = next.id;
  }

  state.boxes.splice(state.boxes.findIndex((b) => b.id === id), 1);
  webviewMap.delete(id);

  const el = gridStage.querySelector(`.box[data-box-id="${id}"]`);
  if (el) {
    if (el._scaleUpdater) webviewScaleUpdaters.delete(el._scaleUpdater);
    el.remove();
  }

  // Compact remaining ids to 1..n (updates DOM, webviewMap, and state).
  renumberBoxes();

  state.layout = nextLayoutForCount(state.boxes.length);
  ensurePrimarySlot();
  applyGridLayout();
  resizeStage();
  updateLayoutPicker();
  updateAddBoxButton();
  applyHighlight();
  applyMuteStates();
  saveSession();
}

// ── Audio Override ────────────────────────────────────────
function toggleAudioOverride(id) {
  const box = state.boxes.find((b) => b.id === id);
  if (!box) return;
  box.audioOverride = !box.audioOverride;
  applyMuteStates();
  const btn = gridStage.querySelector(`.box-menu-btn--audio[data-box-id="${id}"]`);
  if (btn) btn.textContent = box.audioOverride ? 'Audio: On' : 'Audio: Auto';
  const indicator = gridStage.querySelector(`.box[data-box-id="${id}"] .box-audio-indicator`);
  if (indicator) indicator.classList.toggle('active', box.audioOverride);
  saveSession();
}

// ── DOM Updaters ──────────────────────────────────────────
function applyHighlight() {
  gridStage.querySelectorAll('.box').forEach((el) => {
    const id = Number(el.dataset.boxId);
    const isHighlighted = id === state.highlightedBoxId;
    el.classList.toggle('box--highlighted', isHighlighted);
    const btn = el.querySelector('.box-menu-btn--highlight');
    if (btn) {
      btn.textContent = isHighlighted ? 'Highlighted' : 'Highlight';
      btn.disabled = isHighlighted;
    }
  });
}

function applyMuteStates() {
  state.boxes.forEach((box) => {
    const wv = webviewMap.get(box.id);
    if (!wv) return;
    wv.setAudioMuted(box.id !== state.highlightedBoxId && !box.audioOverride);
  });
}

function updateAddBoxButton() {
  const atMax = state.boxes.length >= 16;
  const atMin = state.boxes.length <= 1;

  document.getElementById('btn-add-box').disabled = atMax;

  // Disable Close on all box menus when only one box remains.
  gridStage.querySelectorAll('.box-menu-btn--close').forEach((btn) => {
    btn.disabled = atMin;
  });
}

// ── Render ────────────────────────────────────────────────
// Idempotent: creates only missing box DOM nodes; existing ones are preserved.
function renderGrid() {
  state.boxes.forEach((box) => {
    if (!gridStage.querySelector(`.box[data-box-id="${box.id}"]`)) {
      gridStage.appendChild(createBox(box));
    }
  });

  applyGridLayout();
  resizeStage();
  updateLayoutPicker();
  updateAddBoxButton();
  applyHighlight();
}

// ── Menu Bar ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initSplitDivider();

  // Fullscreen
  const btnFullscreen = document.getElementById('btn-fullscreen');
  btnFullscreen.addEventListener('click', () => window.api.toggleFullscreen());
  window.api.onFullscreenChange((isFullscreen) => {
    btnFullscreen.title = isFullscreen ? 'Exit Fullscreen (F11)' : 'Toggle Fullscreen (F11)';
  });

  // Add Box — opens site picker instead of adding directly
  document.getElementById('btn-add-box').addEventListener('click', openNewBoxPicker);

  // Layout Picker
  document.getElementById('layout-picker').addEventListener('change', (e) => {
    setLayout(e.target.value);
  });

  // ── Bottom Hover Menu ─────────────────────────────────
  // #bottom-trigger (z-index 1000) always intercepts the cursor, even over
  // webviews. The menu is docked to the same bottom edge so the cursor is
  // already on the menu the moment it appears — no gap to cross.
  const bottomTrigger  = document.getElementById('bottom-trigger');
  const windowMenuEl   = document.getElementById('window-hover-menu');
  let wmHideTimer = null;

  function showWindowMenu() {
    clearTimeout(wmHideTimer);
    windowMenuEl.classList.add('visible');
  }
  function scheduleHideWindowMenu() {
    // In pinned mode the CSS keeps the menu visible regardless of the class,
    // but skip the timer to avoid unnecessary DOM churn.
    if (prefs.menuPinned) return;
    wmHideTimer = setTimeout(() => windowMenuEl.classList.remove('visible'), 120);
  }

  bottomTrigger.addEventListener('mouseenter', showWindowMenu);
  bottomTrigger.addEventListener('mouseleave', scheduleHideWindowMenu);
  windowMenuEl.addEventListener('mouseenter', showWindowMenu);
  windowMenuEl.addEventListener('mouseleave', scheduleHideWindowMenu);

  // Overlay toggle
  const btnOverlayToggle = document.getElementById('btn-overlay-toggle');
  btnOverlayToggle.addEventListener('click', () => {
    state.overlayActive = !state.overlayActive;
    btnOverlayToggle.setAttribute('aria-pressed', String(state.overlayActive));
    gridStage.classList.toggle('overlays-active', state.overlayActive);
    saveSession();
  });

  // ── New Box Picker ───────────────────────────────────
  document.getElementById('newbox-close').addEventListener('click', closeNewBoxPicker);
  document.getElementById('newbox-backdrop').addEventListener('click', (e) => {
    if (e.target === document.getElementById('newbox-backdrop')) closeNewBoxPicker();
  });

  // ── Settings popup ───────────────────────────────────
  document.getElementById('btn-settings').addEventListener('click', openSettings);
  document.getElementById('settings-close').addEventListener('click', closeSettings);
  document.getElementById('settings-backdrop').addEventListener('click', (e) => {
    if (e.target === document.getElementById('settings-backdrop')) closeSettings();
  });
  document.getElementById('setting-hotkeys').addEventListener('change', (e) => {
    state.hotkeysEnabled = e.target.checked;
    saveSession();
  });

  const highlightColorInput   = document.getElementById('setting-highlight-color');
  const highlightEnabledInput = document.getElementById('setting-highlight-enabled');

  highlightEnabledInput.addEventListener('change', (e) => {
    prefs.highlightEnabled = e.target.checked;
    highlightColorInput.disabled = !prefs.highlightEnabled;
    applyHighlightStyle();
    savePrefs();
  });

  highlightColorInput.addEventListener('input', (e) => {
    prefs.highlightColor = e.target.value;
    applyHighlightStyle();
    savePrefs();
  });

  // ── Settings — background color ───────────────────────
  const bgColorInput = document.getElementById('setting-bg-color');
  const bgResetBtn   = document.getElementById('setting-bg-reset');

  bgColorInput.addEventListener('input', (e) => {
    prefs.bgColor = e.target.value;
    applyBgColor();
    savePrefs();
  });

  bgResetBtn.addEventListener('click', () => {
    prefs.bgColor = DEFAULT_BG_COLOR;
    bgColorInput.value = DEFAULT_BG_COLOR;
    applyBgColor();
    savePrefs();
  });

  // ── Settings — sites management ───────────────────────
  const siteInput  = document.getElementById('settings-site-input');
  const siteAddBtn = document.getElementById('settings-site-add-btn');

  function addSiteFromInput() {
    let url = siteInput.value.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    try {
      new URL(url); // validate
    } catch {
      siteInput.style.borderColor = '#ff7070';
      setTimeout(() => { siteInput.style.borderColor = ''; }, 1200);
      return;
    }
    prefs.sites.push({ url });
    savePrefs();
    renderSettingsSites();
    siteInput.value = '';
    siteInput.focus();
  }

  siteAddBtn.addEventListener('click', addSiteFromInput);
  siteInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addSiteFromInput(); }
  });

  // ── Settings — menu bar position & pin ───────────────────
  const menuPositionSelect = document.getElementById('setting-menu-position');
  const menuPinnedInput    = document.getElementById('setting-menu-pinned');

  menuPositionSelect.addEventListener('change', (e) => {
    prefs.menuPosition = e.target.value;
    applyMenuSettings();
    savePrefs();
  });

  menuPinnedInput.addEventListener('change', (e) => {
    prefs.menuPinned = e.target.checked;
    applyMenuSettings();
    savePrefs();
  });

  // ── Settings — box appearance ─────────────────────────
  const boxGapRange       = document.getElementById('setting-box-gap');
  const boxGapLabel       = document.getElementById('setting-box-gap-label');
  const boxOuterGapCb     = document.getElementById('setting-box-outer-gap');
  const boxRadiusRange    = document.getElementById('setting-box-rounded');
  const boxRadiusLabel    = document.getElementById('setting-box-rounded-label');
  const boxZoomRange      = document.getElementById('setting-box-zoom');
  const boxZoomLabel      = document.getElementById('setting-box-zoom-label');

  function zoomLabelText(v) { return v === 0 ? 'Auto' : v + 'px'; }
  // Convert a stored pixel value back to the nearest slider index.
  function zoomValueToIndex(v) {
    const idx = VIEWPORT_NOTCHES.indexOf(v);
    return idx >= 0 ? idx : VIEWPORT_NOTCHES.length - 1;
  }

  boxGapRange.addEventListener('input', (e) => {
    prefs.boxGap = Number(e.target.value);
    boxGapLabel.textContent = prefs.boxGap + 'px';
    applyBoxStyles();
    resizeStage();
    savePrefs();
  });

  boxOuterGapCb.addEventListener('change', (e) => {
    prefs.boxOuterGap = e.target.checked;
    applyBoxStyles();
    resizeStage();
    savePrefs();
  });

  boxRadiusRange.addEventListener('input', (e) => {
    prefs.boxCornerRadius = Number(e.target.value);
    boxRadiusLabel.textContent = prefs.boxCornerRadius + '%';
    applyBoxStyles();
    savePrefs();
  });

  boxZoomRange.addEventListener('input', (e) => {
    prefs.boxViewportWidth = VIEWPORT_NOTCHES[Number(e.target.value)];
    boxZoomLabel.textContent = zoomLabelText(prefs.boxViewportWidth);
    webviewScaleUpdaters.forEach((fn) => fn());
    savePrefs();
  });

  // ── URL Popup controls ───────────────────────────────
  const urlInput    = document.getElementById('url-input');
  const urlBackdrop = document.getElementById('url-popup-backdrop');

  document.getElementById('url-submit').addEventListener('click', submitUrl);

  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter')  { e.preventDefault(); submitUrl(); }
    if (e.key === 'Escape') { e.preventDefault(); closeUrlPopup(); }
  });

  // Click backdrop (outside popup card) to dismiss.
  urlBackdrop.addEventListener('click', (e) => {
    if (e.target === urlBackdrop) closeUrlPopup();
  });

  // ── Keyboard shortcuts ────────────────────────────────
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F11') {
      e.preventDefault();
      window.api.toggleFullscreen();
      return;
    }

    // Escape closes any open popup or dialog.
    if (e.key === 'Escape') { closeUrlPopup(); hideRestoreDialog(); closeSettings(); closeNewBoxPicker(); return; }

    if (document.activeElement?.tagName === 'WEBVIEW') return;

    if (state.hotkeysEnabled) {
      const boxIndex = e.key === '0' ? 10 : parseInt(e.key, 10);
      if (!isNaN(boxIndex) && boxIndex >= 1) {
        const box = state.boxes.find((b) => b.id === boxIndex);
        if (box) highlightBox(boxIndex);
      }
    }
  });

  // ── Session restore dialog ────────────────────────────
  document.getElementById('btn-restore').addEventListener('click', async () => {
    hideRestoreDialog();
    const data = await window.api.loadSession();
    startWithSession(data);
  });

  document.getElementById('btn-fresh').addEventListener('click', () => {
    hideRestoreDialog();
    startFresh();
  });

  // ── Save on quit (synchronous so it completes before the process exits) ──
  window.api.onBeforeQuit(() => {
    try {
      const bounds = window.api.getWindowBoundsSync();
      window.api.saveSessionSync(buildSessionData(bounds));
    } catch (e) {
      console.error('[session] quit-save failed:', e);
    }
  });

  // ── Load prefs (independent of session — survives "Start Fresh") ──
  window.api.loadPrefs().then((data) => {
    if (data) {
      if (Array.isArray(data.sites) && data.sites.length > 0) prefs.sites = data.sites;
      if (typeof data.highlightColor   === 'string')  prefs.highlightColor   = data.highlightColor;
      if (typeof data.bgColor          === 'string')  prefs.bgColor          = data.bgColor;
      if (typeof data.highlightEnabled === 'boolean') prefs.highlightEnabled = data.highlightEnabled;
      if (typeof data.menuPosition     === 'string')  prefs.menuPosition = data.menuPosition;
      if (typeof data.menuPinned       === 'boolean') prefs.menuPinned   = data.menuPinned;
      if (typeof data.boxGap           === 'number')  prefs.boxGap           = data.boxGap;
      if (typeof data.boxOuterGap      === 'boolean') prefs.boxOuterGap      = data.boxOuterGap;
      if (typeof data.boxCornerRadius  === 'number')  prefs.boxCornerRadius  = data.boxCornerRadius;
      else if (data.boxRounded === true)              prefs.boxCornerRadius  = 8; // migrate old toggle
      if (typeof data.boxViewportWidth === 'number')  prefs.boxViewportWidth = data.boxViewportWidth;
    }
    // Sync settings UI to loaded values.
    highlightColorInput.value     = prefs.highlightColor;
    highlightColorInput.disabled  = !prefs.highlightEnabled;
    highlightEnabledInput.checked = prefs.highlightEnabled;
    bgColorInput.value            = prefs.bgColor;
    menuPositionSelect.value      = prefs.menuPosition;
    menuPinnedInput.checked       = prefs.menuPinned;
    boxGapRange.value             = prefs.boxGap;
    boxGapLabel.textContent       = prefs.boxGap + 'px';
    boxOuterGapCb.checked         = prefs.boxOuterGap;
    boxRadiusRange.value          = prefs.boxCornerRadius;
    boxRadiusLabel.textContent    = prefs.boxCornerRadius + '%';
    boxZoomRange.value            = zoomValueToIndex(prefs.boxViewportWidth);
    boxZoomLabel.textContent      = zoomLabelText(prefs.boxViewportWidth);
    applyHighlightStyle();
    applyBgColor();
    applyBoxStyles();
    applyMenuSettings();
    renderSettingsSites();
  }).catch(() => { applyHighlightStyle(); applyBgColor(); applyBoxStyles(); applyMenuSettings(); renderSettingsSites(); });

  // ── Session check — show restore dialog or start fresh ──
  window.api.sessionExists().then((has) => {
    if (has) showRestoreDialog();
    else     startFresh();
  });
});
