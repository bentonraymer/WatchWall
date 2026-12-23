// app.js — renderer process: layouts, session, preferences and boxes.
// Loaded first; streams.js (channels, walls) and ui.js (dock, panels, startup)
// share its scope.

const gridArea  = document.getElementById('grid-area');
const gridStage = document.getElementById('grid-stage');

// ── Layout Configuration ──────────────────────────────────
// Every layout letterboxes the stage so each box is exactly 16:9. resizeStage()
// does the sizing, from one of these in the layout's def:
//   ratio      equal grids: stage W/H, not counting gaps
//   mixedRows  mixed grids: number of boxes in each row
//   split      Main + N:    see splitGeometry()

function equalDef(label, cols, rows) {
  return {
    label,
    hasPrimarySlot: false,
    // Written out in full: resizeStage() counts the tracks.
    gridTemplateColumns: Array(cols).fill('1fr').join(' '),
    gridTemplateRows:    Array(rows).fill('1fr').join(' '),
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

// Main + N layouts: one large primary box, with n smaller secondary boxes in
// `lines` columns to its right (sidebar) or rows below it (bottom), up to
// `perLine` boxes in each. Sizes come from splitGeometry(), not from the def.
function makeSplitDef(label, axis, n) {
  const lines = n <= 6 ? 1 : n <= 14 ? 2 : 3;
  return { label, hasPrimarySlot: true, split: { axis, lines, perLine: Math.ceil(n / lines) } };
}

// Register all Main+N variants (N = 1 to 15).
for (let n = 1; n <= 15; n++) {
  LAYOUT_DEFS[`sidebar-${n}`] = makeSplitDef(`Main + ${n} Sidebar`, 'x', n);
  LAYOUT_DEFS[`bottom-${n}`]  = makeSplitDef(`Main + ${n} Bottom`,  'y', n);
}

// ── Mixed Grid Layouts ──────────────────────────────────
// Rows of unequal box counts. Every row is the full stage width, so rows with
// fewer boxes are taller; resizeStage() sets the row heights to match.
function makeMixedDef(label, rows) {
  const placements = [];
  rows.forEach((n, rowIdx) => {
    const width = `(100% - ${n - 1} * var(--box-gap)) / ${n}`;
    for (let i = 0; i < n; i++) {
      placements.push({
        col: '1',
        row: String(rowIdx + 1),
        width:      `calc(${width})`,
        marginLeft: `calc(${i} * (${width} + var(--box-gap)))`,
      });
    }
  });
  return { label, hasPrimarySlot: false, mixedRows: rows, gridTemplateColumns: '100%', placements };
}

LAYOUT_DEFS['mixed-5']  = makeMixedDef('Mixed Grid 2+3',   [2, 3]);
LAYOUT_DEFS['mixed-7']  = makeMixedDef('Mixed Grid 3+4',   [3, 4]);
LAYOUT_DEFS['mixed-11'] = makeMixedDef('Mixed Grid 4+4+3', [4, 4, 3]);
LAYOUT_DEFS['mixed-13'] = makeMixedDef('Mixed Grid 4+5+4', [4, 5, 4]);
LAYOUT_DEFS['mixed-14'] = makeMixedDef('Mixed Grid 5+5+4', [5, 5, 4]);

// 2-box stacked: large primary on top, small secondary centred below it.
LAYOUT_DEFS['main-top-1'] = makeSplitDef('Large Top + Small Bottom', 'y', 1);

// Equal pyramid: one box centered on top, two filling the bottom.
//
// Uses 4 equal columns so each box spans exactly 2 of them → all three boxes
// are the same width and (via aspect-ratio: 16/9) the same height.
// Each box also spans the gap between its two columns, so only one of the three
// column gaps separates boxes (see `colGaps`).
LAYOUT_DEFS['pyramid-3'] = {
  label: 'Equal',
  hasPrimarySlot: false,
  gridTemplateColumns: '1fr 1fr 1fr 1fr',
  gridTemplateRows:    '1fr 1fr',
  ratio: 16 / 9,
  colGaps: 1,
  placements: [
    { col: '2 / span 2', row: '1' },  // center-top
    { col: '1 / span 2', row: '2' },  // bottom-left
    { col: '3 / span 2', row: '2' },  // bottom-right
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
// Main + N layouts have a draggable split between the primary box and the rest.
// state.splitRatio is the primary's share of the space the boxes occupy along
// the split axis, not counting gaps.

const SPLIT_MIN = 0.55;
const SPLIT_MAX = 0.90;

function isSplitLayout(id) {
  return !!LAYOUT_DEFS[id]?.split;
}

// Box sizes in px for a split layout that fits in effW × effH, with every box
// exactly 16:9 and exactly `gap` between neighbours. "main" is the split axis
// (x for sidebar, y for bottom) and "cross" the other one.
function splitGeometry({ axis, lines, perLine }, ratio, effW, effH, gap) {
  const k        = axis === 'x' ? 9 / 16 : 16 / 9;   // box cross size / main size
  const effMain  = axis === 'x' ? effW : effH;
  const effCross = axis === 'x' ? effH : effW;
  const lineGaps = lines * gap;
  const boxGaps  = (perLine - 1) * gap;

  let primary   = Math.min(ratio * (effMain - lineGaps), effCross / k);
  let secondary = primary * (1 - ratio) / (ratio * lines);

  // The secondary boxes may not extend past the primary. If they would at this
  // ratio, use the smallest split where they line up with its edges instead.
  if (perLine * secondary * k + boxGaps > primary * k) {
    primary = Math.min(
      (effMain - lineGaps + lines * boxGaps / (perLine * k)) / (1 + lines / perLine),
      effCross / k
    );
    secondary = (primary * k - boxGaps) / (perLine * k);
  }
  primary   = Math.max(1, primary);
  secondary = Math.max(1, secondary);

  const main  = primary + lineGaps + lines * secondary;
  const cross = primary * k;
  return {
    primary, secondary, main, cross,
    secondaryCross: secondary * k,
    pad:   Math.max(0, (cross - perLine * secondary * k - boxGaps) / 2),
    ratio: primary / (primary + lines * secondary),
  };
}

// Gaps are explicit tracks (the stage's own gap is 0 in split layouts), so the
// primary can span the whole cross axis without growing by the gaps it covers.
function splitTracks({ axis, lines, perLine }, geo, gap) {
  const px    = (sizes) => sizes.map((v) => `${v}px`).join(' ');
  const main  = [geo.primary];
  for (let i = 0; i < lines; i++) main.push(gap, geo.secondary);
  const cross = [geo.pad];
  for (let i = 0; i < perLine; i++) cross.push(...(i ? [gap] : []), geo.secondaryCross);
  cross.push(geo.pad);
  return axis === 'x'
    ? { columns: px(main),  rows: px(cross) }
    : { columns: px(cross), rows: px(main) };
}

// Grid placement of state.boxes[i] within the tracks above (0 = primary).
// Sidebars fill column by column, bottom layouts row by row.
function splitPlacement({ axis, perLine }, i) {
  const main  = i === 0 ? '1'      : String(2 * Math.floor((i - 1) / perLine) + 3);
  const cross = i === 0 ? '1 / -1' : String(2 * ((i - 1) % perLine) + 2);
  return axis === 'x' ? { col: main, row: cross } : { col: cross, row: main };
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

// ── State ────────────────────────────────────────────────
// A box:
//   id       number shown on it and used by the number keys (always 1..n)
//   url      where it started; the live address comes from the webview
//   audio    'auto' (sound only while selected), 'on' or 'off'
//   channel  { id, name } of the YouTube channel being watched, or null
//   live     whether that is a live stream
//   videoId  the YouTube video being watched, or null
//   filled   whether the video fills the box (the page's fullscreen mode)
//   title    page title
//   el, wv, shadow   its elements
const MAX_BOXES = 16;
const HOME_URL  = 'https://www.youtube.com';

const state = {
  boxes: [],
  highlightedBoxId: 1,
  layout: 'equal-2',
  hotkeysEnabled: true,
  splitRatio: 2 / 3,
  wallId: null,           // saved wall this session was opened from
};

const boxById = (id) => state.boxes.find((b) => b.id === id);

function isWebUrl(url) {
  try { return ['http:', 'https:'].includes(new URL(url).protocol); } catch { return false; }
}

const CHANNEL_ID = /^UC[\w-]{22}$/;
const cleanChannel = (c) =>
  CHANNEL_ID.test(c?.id) ? { id: c.id, name: String(c.name || 'YouTube channel').slice(0, 100) } : null;

// Holds the updateWebviewScale closure for every live box.
// Called all at once when prefs.boxViewportWidth changes so every webview
// immediately re-renders at the new virtual viewport size.
const webviewScaleUpdaters = new Set();

// Predetermined viewport width notches for the settings slider.
// Index 0 = Auto (webview fills box); higher indices = fixed virtual widths.
// The slider min/max matches the index range (0–6).
const VIEWPORT_NOTCHES = [0, 480, 768, 1024, 1280, 1440, 1920];

// Smallest page width Auto will give a site; narrower boxes scale it down.
// Sites have minimum sizes: YouTube's player is never shorter than 240 px, so in
// a smaller page the video is centred partly outside the box.
const MIN_AUTO_VIEWPORT = 480;

// How long a box must keep its size before its page is resized to match.
const RESIZE_SETTLE_MS = 200;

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

// ── Session Persistence ───────────────────────────────────

function currentUrl(box) {
  let url = '';
  try { url = box.wv.getURL(); } catch {}
  return isWebUrl(url) ? url : box.url;
}

// The boxes and their arrangement, as stored in sessions and saved walls.
function captureArrangement() {
  return {
    boxes: state.boxes.map((b) => ({
      id: b.id, audio: b.audio,
      url: b.live && b.videoId ? watchUrl(b.videoId) : currentUrl(b),
      channel: b.channel, live: b.live, filled: b.filled,
      title: b.title,
    })),
    highlightedBoxId: state.highlightedBoxId,
    layout: state.layout,
    splitRatio: state.splitRatio,
  };
}

function buildSessionData(bounds) {
  return {
    ...captureArrangement(),
    wallId: state.wallId,
    hotkeysEnabled: state.hotkeysEnabled,
    window: bounds,
  };
}

// Replaces every box with a stored arrangement. Returns false if it is unusable.
function applyArrangement(data) {
  const boxes = (Array.isArray(data?.boxes) ? data.boxes : [])
    .filter((b) => isWebUrl(b?.url)).slice(0, MAX_BOXES);
  if (!boxes.length) return false;

  const selected = Math.max(0, boxes.findIndex((b) => b.id === data.highlightedBoxId));
  // Older sessions stored `audioOverride: true` for 'on'.
  const next = boxes.map((b) => newBox(b.url, {
    audio:   ['auto', 'on', 'off'].includes(b.audio) ? b.audio : b.audioOverride ? 'on' : 'auto',
    channel: cleanChannel(b.channel),
    live:    !!b.live,
    filled:  !!b.filled,
    title:   typeof b.title === 'string' ? b.title.slice(0, 200) : '',
  }));

  state.boxes.forEach(destroyBox);
  state.boxes = next;
  // Keep the saved numbers if they are a clean 1..n, otherwise number by position.
  const ids = boxes.map((b) => b.id);
  const valid = [...ids].sort((a, b) => a - b).every((id, i) => id === i + 1);
  next.forEach((box, i) => { box.id = valid ? ids[i] : i + 1; });
  state.highlightedBoxId = next[selected].id;
  state.layout = COUNT_LAYOUTS[next.length].includes(data.layout)
    ? data.layout : DEFAULT_LAYOUT_FOR_COUNT[next.length];
  state.splitRatio = Number.isFinite(data.splitRatio)
    ? Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, data.splitRatio)) : 2 / 3;

  next.forEach(mountBox);
  refreshLayout();
  return true;
}

// False until the last session has been loaded. Until then `state` is empty,
// and saving it would overwrite that session.
let sessionStarted = false;

// Async autosave — used for all triggers except app quit.
async function saveSession() {
  if (!sessionStarted) return;
  try {
    const bounds = await window.api.getWindowBounds();
    await window.api.saveSession(buildSessionData(bounds));
  } catch (e) {
    console.error('[session] autosave failed:', e);
  }
}

// Debounced wrapper for URL-navigation triggers.
let _urlSaveTimer = null;
function scheduleUrlSave() {
  clearTimeout(_urlSaveTimer);
  _urlSaveTimer = setTimeout(saveSession, 2000);
}

function startSession(data) {
  if (data) {
    if (data.overlayActive) prefs.boxLabels = 'name';   // where older versions kept it
    state.hotkeysEnabled = data.hotkeysEnabled !== false;
    state.wallId         = prefs.walls.some((w) => w.id === data.wallId) ? data.wallId : null;
  }
  if (!applyArrangement(data)) {
    applyArrangement({ boxes: [{ id: 1, url: HOME_URL }, { id: 2, url: HOME_URL }], layout: 'equal-2' });
  }
  sessionStarted = true;
  if (data?.window) window.api.restoreWindowBounds(data.window).catch(() => {});
}

// ── Preferences ──────────────────────────────────────────
// Persisted independently of the session.
const DEFAULT_SITES = [
  { url: 'https://www.youtube.com' },
  { url: 'https://www.twitch.tv' },
  { url: 'https://www.netflix.com' },
  { url: 'https://www.disneyplus.com' },
  { url: 'https://www.espn.com' },
];
const DEFAULT_HIGHLIGHT_COLOR = '#ef4b3f';
const DEFAULT_BG_COLOR        = '#0f0f0f';
const PREFS_VERSION           = 2;

const prefs = {
  sites: DEFAULT_SITES.map((s) => ({ ...s })),
  favorites: [],            // YouTube channels: { id, name, avatar }
  recents:   [],            // recently watched channels, newest first; same shape
  walls:     [],            // { id, name, ...captureArrangement() }
  highlightColor:   DEFAULT_HIGHLIGHT_COLOR,
  highlightEnabled: true,
  bgColor:          DEFAULT_BG_COLOR, // app background + letterbox colour
  menuPosition: 'bottom',   // dock edge: 'bottom' | 'top' | 'left' | 'right'
  menuPinned:   false,      // true = dock always visible (reserves space for it)
  boxLabels:    'none',     // shown on idle boxes: 'none' | 'number' | 'name' (number and name)
  boxGap:           0,      // px gap between grid cells (0–20)
  boxOuterGap:      false,  // true = extend box gap to the outer grid edges
  boxCornerUnit: 'percent', // 'percent' (bigger boxes get rounder corners) | 'px' (same on every box)
  boxCornerRadius:  0,      // corner size in 'percent', % of box height (0–20)
  boxCornerPx:     12,      // corner size in 'px' (0–40)
  boxViewportWidth: 1920,   // virtual px width webviews render at; 0 = auto (fills box)
};

async function savePrefs() {
  try {
    await window.api.savePrefs({ ...prefs, version: PREFS_VERSION });
  } catch (e) {
    console.error('[prefs] save failed:', e);
  }
}

// Copies saved values over the defaults, ignoring anything of the wrong type.
function loadPrefs(data) {
  if (!data) return;
  for (const key of Object.keys(prefs)) {
    const ok = Array.isArray(prefs[key]) ? Array.isArray(data[key]) : typeof data[key] === typeof prefs[key];
    if (ok) prefs[key] = data[key];
  }
  if (!['none', 'number', 'name'].includes(prefs.boxLabels)) prefs.boxLabels = 'none';
  if (!Object.hasOwn(CORNER_UNITS, prefs.boxCornerUnit)) prefs.boxCornerUnit = 'percent';
  prefs.sites     = prefs.sites.filter((s) => isWebUrl(s?.url));
  prefs.favorites = prefs.favorites.filter((c) => CHANNEL_ID.test(c?.id));
  prefs.recents   = prefs.recents.filter((c) => CHANNEL_ID.test(c?.id));
  prefs.walls     = prefs.walls.filter((w) => w?.id && w.name && Array.isArray(w.boxes));

  if (!(data.version >= 2)) {
    if (data.boxRounded === true && data.boxCornerRadius === undefined) prefs.boxCornerRadius = 8;
    // The old menu bar took space from the wall when pinned; the dock floats.
    prefs.menuPinned = false;
    if (prefs.highlightColor === '#3ea6ff') prefs.highlightColor = DEFAULT_HIGHLIGHT_COLOR; // old default
  }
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

function applyBgColor() {
  document.documentElement.style.setProperty('--app-bg', prefs.bgColor || DEFAULT_BG_COLOR);
}
applyBgColor();

// The corner setting in use: a share of the box's height, or a fixed size.
const CORNER_UNITS = {
  percent: { key: 'boxCornerRadius', max: 20 },
  px:      { key: 'boxCornerPx',     max: 40 },
};
const cornerSetting = () => CORNER_UNITS[prefs.boxCornerUnit];

// CSS border-radius for the boxes. A percentage applies to width and height
// separately, so on a 16:9 box the width's share is 9/16 of the height's to
// keep the corners circular.
function cornerRadius() {
  const { key, max } = cornerSetting();
  const value = Math.max(0, Math.min(max, prefs[key] || 0));
  return prefs.boxCornerUnit === 'px' ? `${value}px` : `${value * 9 / 16}% / ${value}%`;
}

// Applies box gap and border-radius from prefs to CSS custom properties.
// Safe to call at any time — only touches :root CSS variables.
function applyBoxStyles() {
  const gap      = Number.isFinite(prefs.boxGap)          ? Math.max(0, Math.min(20, prefs.boxGap))         : 0;
  const outerGap = prefs.boxOuterGap ? gap + 'px' : '0px';
  document.documentElement.style.setProperty('--box-gap',        gap + 'px');
  document.documentElement.style.setProperty('--box-outer-gap',  outerGap);
  document.documentElement.style.setProperty('--box-radius', cornerRadius());
}

applyBoxStyles();

// Applies the dock's edge and pin preference. The stage makes room for a pinned
// dock, see dockReserve().
function applyMenuSettings() {
  document.body.dataset.menuPos = prefs.menuPosition || 'bottom';
  document.body.classList.toggle('menu-pinned', !!prefs.menuPinned);
  resizeStage();
}

// ── Stage Sizing ──────────────────────────────────────────
// Space available to the stage once `reserve` px are kept free for the dock, and
// the gap settings that apply inside it.
function stageMetrics(reserve) {
  const gap      = Math.max(0, Math.min(20, prefs.boxGap));
  const outerGap = prefs.boxOuterGap ? gap : 0;   // padding inside #grid-stage
  const onSide   = ['left', 'right'].includes(prefs.menuPosition);
  const availW   = (gridArea.clientWidth  || window.innerWidth)  - (onSide ? reserve : 0);
  const availH   = (gridArea.clientHeight || window.innerHeight) - (onSide ? 0 : reserve);
  return { availW, availH, gap, outerGap, effW: availW - 2 * outerGap, effH: availH - 2 * outerGap };
}

// The largest stage that fits: its size, and any grid tracks that depend on it.
function stageSize(def, ratio, { gap, outerGap, effW, effH }) {
  const pad = outerGap * 2;

  if (def.mixedRows) {
    // A row of n boxes has height 9/16 · (W − (n−1)·gap) / n. Use the widest
    // stage whose rows, plus the gaps between them, fit the available height.
    const rows      = def.mixedRows;
    const rowHeight = (n, w) => (9 / 16) * (w - (n - 1) * gap) / n;
    const rowGaps   = (rows.length - 1) * gap;
    const perPx     = rows.reduce((sum, n) => sum + 9 / (16 * n), 0);
    const atZero    = rows.reduce((sum, n) => sum + rowHeight(n, 0), 0);
    const Wc = Math.min(effW, (effH - rowGaps - atZero) / perPx);
    const heights = rows.map((n) => Math.max(1, rowHeight(n, Wc)));
    return {
      width:  Wc + pad,
      height: heights.reduce((a, b) => a + b, 0) + rowGaps + pad,
      rows:   heights.map((h) => `${h}px`).join(' '),
    };
  }

  if (def.split) {
    const geo = splitGeometry(def.split, ratio, effW, effH, gap);
    const isX = def.split.axis === 'x';
    return {
      width:  (isX ? geo.main : geo.cross) + pad,
      height: (isX ? geo.cross : geo.main) + pad,
      ...splitTracks(def.split, geo, gap),
      geo,
    };
  }

  const cols = def.gridTemplateColumns.split(' ').length;
  const rows = def.gridTemplateRows.split(' ').length;
  const gapH = (def.colGaps ?? cols - 1) * gap;   // total px consumed by column gaps
  const gapV = (rows - 1) * gap;                  // total px consumed by row gaps
  // The ratio is defined over the net cell area:
  //   ratio = (Wc − gapH) / (Hc − gapV)
  // so we solve for the largest (Wc, Hc) pair that fits effW × effH.
  const Hc = Math.min(effH, (effW - gapH) / def.ratio + gapV);
  return { width: def.ratio * (Hc - gapV) + gapH + pad, height: Hc + pad };
}

// Px to keep free on the dock's edge so a pinned dock covers no box. The stage
// is centred in what is left, so if there is enough empty space beside it this
// is 0 and nothing moves; otherwise the stage moves only as far as it has to,
// and shrinks only once there is no empty space left.
const DOCK_MARGIN = 6;   // matches the dock's distance from the edge in styles.css
function dockReserve(def, ratio) {
  if (!prefs.menuPinned) return 0;
  const dock   = document.getElementById('dock');
  const onSide = ['left', 'right'].includes(prefs.menuPosition);
  const all    = stageMetrics(0);
  const need   = (onSide ? dock.offsetWidth : dock.offsetHeight) + 2 * DOCK_MARGIN - all.outerGap;
  const size   = stageSize(def, ratio, all);
  const empty  = onSide ? all.availW - size.width : all.availH - size.height;
  return Math.max(0, Math.min(need, 2 * need - empty));
}

function resizeStage() {
  const def     = LAYOUT_DEFS[state.layout];
  const reserve = dockReserve(def, state.splitRatio);
  const metrics = stageMetrics(reserve);
  if (metrics.availW <= 0 || metrics.availH <= 0) return;
  const size = stageSize(def, state.splitRatio, metrics);

  for (const edge of ['top', 'bottom', 'left', 'right']) {
    gridArea.style.setProperty(`padding-${edge}`, edge === prefs.menuPosition ? `${reserve}px` : '0px');
  }
  gridStage.style.gap = def.split ? '0px' : '';   // '' = --box-gap
  if (size.columns) gridStage.style.gridTemplateColumns = size.columns;
  if (size.rows)    gridStage.style.gridTemplateRows    = size.rows;
  gridStage.style.width  = `${size.width}px`;
  gridStage.style.height = `${size.height}px`;

  updateSplitDivider(size.geo, metrics);
}

new ResizeObserver(resizeStage).observe(gridArea);

// ── Split Divider ─────────────────────────────────────────
// Centres the draggable divider in the gap after the primary box.
// Called at the end of resizeStage() so it always matches the current sizes.
function updateSplitDivider(geo, { gap, outerGap }) {
  const divider = document.getElementById('split-divider');
  if (!geo) {
    divider.className = '';
    return;
  }
  const pos = `${outerGap + geo.primary + gap / 2}px`;
  const isX = LAYOUT_DEFS[state.layout].split.axis === 'x';
  divider.className  = isX ? 'split-divider--vertical' : 'split-divider--horizontal';
  divider.style.left = isX ? pos : '';
  divider.style.top  = isX ? '' : pos;
}

// Returns the split ratio that puts the divider at `target` px from the left or
// top of the grid area. The stage changes size and place with the ratio, but
// the divider only ever moves the same way as it, so bisect.
function splitRatioAt(target) {
  const def = LAYOUT_DEFS[state.layout];
  const isX = def.split.axis === 'x';
  const at  = (ratio) => {
    const reserve = dockReserve(def, ratio);
    const m       = stageMetrics(reserve);
    const { geo, width, height } = stageSize(def, ratio, m);
    const before  = prefs.menuPosition === (isX ? 'left' : 'top') ? reserve : 0;
    const start   = before + (isX ? m.availW - width : m.availH - height) / 2;
    return { divider: start + m.outerGap + geo.primary + m.gap / 2, ratio: geo.ratio };
  };
  let lo = SPLIT_MIN, hi = SPLIT_MAX;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid).divider < target) lo = mid; else hi = mid;
  }
  return Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, at((lo + hi) / 2).ratio));
}

// Wires up the drag-to-resize interaction on the split divider.
// Must be called after DOMContentLoaded.
function initSplitDivider() {
  const divider = document.getElementById('split-divider');
  const capture = document.getElementById('drag-cover');
  if (!divider) return;

  let dragging  = false;
  let dragSplit = null;
  let grabDelta = 0;   // pointer position relative to the divider's centre

  const startDrag = (e) => {
    dragging  = true;
    dragSplit = LAYOUT_DEFS[state.layout].split;
    const isX  = dragSplit.axis === 'x';
    const rect = divider.getBoundingClientRect();
    grabDelta  = isX ? e.clientX - (rect.left + rect.width / 2)
                     : e.clientY - (rect.top + rect.height / 2);
    divider.classList.add('dragging');
    const cur = isX ? 'col-resize' : 'row-resize';
    document.body.style.cursor = cur;
    if (capture) { capture.style.cursor = cur; capture.classList.add('active'); }
  };

  const endDrag = () => {
    if (!dragging) return;
    dragging  = false;
    dragSplit = null;
    divider.classList.remove('dragging');
    document.body.style.cursor = '';
    if (capture) { capture.style.cursor = ''; capture.classList.remove('active'); }
    saveSession();
  };

  divider.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    startDrag(e);
  });

  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;

    const rect     = gridArea.getBoundingClientRect();
    const newRatio = splitRatioAt(dragSplit.axis === 'x'
      ? e.clientX - grabDelta - rect.left
      : e.clientY - grabDelta - rect.top);
    if (Math.abs(newRatio - state.splitRatio) > 0.0005) {
      state.splitRatio = newRatio;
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
  const def = LAYOUT_DEFS[state.layout];

  // resizeStage() sets the tracks that depend on the stage size: both axes for
  // split layouts, rows for mixed grids.
  if (def.gridTemplateColumns) gridStage.style.gridTemplateColumns = def.gridTemplateColumns;
  if (def.gridTemplateRows)    gridStage.style.gridTemplateRows    = def.gridTemplateRows;

  state.boxes.forEach((box, i) => {
    const p = placementFor(def, i);
    for (const { style } of [box.el, box.shadow]) {
      style.gridColumn = p.col;
      style.gridRow    = p.row;
      style.width      = p.width ?? '';
      style.marginLeft = p.marginLeft ?? '';
    }
  });
}

// Where state.boxes[i] goes. In Main + N layouts, index 0 is the primary box.
function placementFor(def, i) {
  if (def.split)      return splitPlacement(def.split, i);
  if (def.placements) return def.placements[i];
  const cols = def.gridTemplateColumns.split(' ').length;
  return { col: String((i % cols) + 1), row: String(Math.floor(i / cols) + 1) };
}

// Re-applies everything that depends on which boxes exist and their order.
function refreshLayout() {
  ensurePrimarySlot();
  applyGridLayout();
  resizeStage();
  applyHighlight();
  applyMuteStates();
  updateDock();
}

// Switches to a new layout without changing box count.
function setLayout(layoutId) {
  if (!LAYOUT_DEFS[layoutId]) return;
  state.layout = layoutId;
  refreshLayout();
  saveSession();
}

// If the current layout has a primary slot, swap state.boxes[0] with
// the highlighted box so it occupies the primary position.
function ensurePrimarySlot() {
  if (!LAYOUT_DEFS[state.layout].hasPrimarySlot) return;
  const idx = state.boxes.findIndex((b) => b.id === state.highlightedBoxId);
  if (idx > 0) swapPositions(0, idx);
}

function swapPositions(i, j) {
  [state.boxes[i], state.boxes[j]] = [state.boxes[j], state.boxes[i]];
}

// Pick the best layout for a new box count by preserving the current family
// (sidebar-, bottom-, equal-, pyramid-, etc.). Falls back to the default.
function nextLayoutForCount(newCount) {
  const prefix = (state.layout || '').match(/^([a-z-]+)/)?.[1];
  if (prefix) {
    const same = (COUNT_LAYOUTS[newCount] || []).find((k) => k.startsWith(prefix));
    if (same) return same;
  }
  return DEFAULT_LAYOUT_FOR_COUNT[newCount];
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

  // YouTube puts an open live chat beside the video in fullscreen, and its
  // close button is inside the chat iframe, so it can't be closed until that
  // has loaded. Collapse the panel ourselves, once per fullscreen (per video),
  // so the user can still open chat afterwards; exit() puts it back.
  let chatHandled = null, chatCollapsedByUs = false;
  function setChatCollapsed(chat, collapsed) {
    if (chat.hasAttribute('collapsed') === collapsed) return;
    // YouTube's own toggle also marks chat as hidden by the user; without that,
    // YouTube reopens it when fullscreen starts.
    const ctrl = chat.polymerController || chat;
    if (typeof ctrl.onShowHideChat === 'function') ctrl.onShowHideChat();
    else ctrl.collapsed = collapsed;
  }
  function collapseChat() {
    const chat = document.querySelector('ytd-live-chat-frame#chat');
    if (!chat || chat === chatHandled) return;
    chatHandled = chat;
    if (!chat.hasAttribute('collapsed')) {
      setChatCollapsed(chat, true);
      chatCollapsedByUs = true;
    }
  }
  function restoreChat() {
    if (chatCollapsedByUs && chatHandled) setChatCollapsed(chatHandled, false);
    chatHandled = null;
    chatCollapsedByUs = false;
  }
  document.addEventListener('yt-navigate-finish', function() {
    if (fakeEl) { chatHandled = null; collapseChat(); }
  });

  // YouTube sizes the video with a script that runs a moment after a resize.
  // While it fills the box, keep it filled with CSS instead, so it never lags.
  const fillStyle = document.createElement('style');
  fillStyle.textContent =
    '.html5-video-player.ytp-fullscreen .html5-video-container{position:absolute!important;inset:0!important;width:100%!important;height:100%!important}' +
    '.html5-video-player.ytp-fullscreen .html5-main-video{left:0!important;top:0!important;width:100%!important;height:100%!important;object-fit:contain!important}';
  document.documentElement.append(fillStyle);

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
    collapseChat();
    if (!window.__mvChatObs) {
      window.__mvChatObs = new MutationObserver(function() {
        if (fakeEl) { hideChatNow(); collapseChat(); }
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
    restoreChat();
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

// ── Boxes ────────────────────────────────────────────────
function newBox(url, fields = {}) {
  return {
    id: 0, url, audio: 'auto', channel: null, live: false, videoId: null,
    filled: false, title: '', el: null, wv: null, ...fields,
  };
}

function mountBox(box) {
  // The shadow is its own element so it falls behind every box, not on neighbours.
  box.shadow = document.createElement('div');
  box.shadow.className = 'box-shadow';
  gridStage.append(box.shadow, createBox(box));
  watchBox(box);   // streams.js
}

function destroyBox(box) {
  webviewScaleUpdaters.delete(box.updateScale);
  box.el?.remove();
  box.shadow?.remove();
  box.el = box.wv = box.shadow = null;
}

// A picture of what a webview shows now, or null if that isn't possible soon.
// Protected (DRM) video comes out black in pictures, so those pages get none.
async function stillOf(wv) {
  const take = async () => {
    const isProtected = await wv.executeJavaScript(
      `[...document.querySelectorAll('video')].some((v) => v.mediaKeys)`);
    if (isProtected) return null;
    const img = new Image();
    img.className = 'box-still';
    img.src = (await wv.capturePage()).toDataURL();
    await img.decode();
    return img;
  };
  try { return await Promise.race([take(), sleep(400).then(() => null)]); } catch { return null; }
}

// Resolves once the page has drawn itself at its new width, or after 400 ms.
async function pageRedrawn(wv, width) {
  const drawn = `new Promise((done) => {
    const check = () => Math.abs(innerWidth - ${width}) <= 1
      ? requestAnimationFrame(() => requestAnimationFrame(() => done(true)))
      : requestAnimationFrame(check);
    check();
  })`;
  try { await Promise.race([wv.executeJavaScript(drawn), sleep(400)]); } catch {}
  await new Promise(requestAnimationFrame);
}

function createBox(box) {
  const wrapper = document.createElement('div');
  wrapper.className = 'box';
  wrapper.dataset.boxId = box.id;

  const wv = document.createElement('webview');
  // Don't set a user agent here: identity is chosen per site, see browser-identity.js.
  // The webview's preload, contextIsolation and sandbox settings are applied in
  // the main process via the 'will-attach-webview' handler (see main/main.js).
  wv.src = box.url;

  box.el = wrapper;
  box.wv = wv;

  wv.addEventListener('dom-ready', () => {
    wv.executeJavaScript(FULLSCREEN_OVERRIDE).catch(() => {});
    applyMuteStates();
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
  wv.addEventListener('did-navigate',         scheduleUrlSave);
  wv.addEventListener('did-navigate-in-page', scheduleUrlSave);

  // Click guard: transparent overlay on unhighlighted boxes captures the
  // click so YouTube doesn't see it (and won't pause). CSS sets
  // pointer-events:none on the highlighted box so its clicks pass through.
  const guard = document.createElement('div');
  guard.className = 'box-click-guard';

  wrapper.append(wv, guard, createBoxControls(box, guard));   // ui.js

  // Sizes the page inside the box to match prefs.boxViewportWidth.
  //   > 0  → fixed page width (e.g. 1920 px), scaled to fit the box
  //   === 0 → Auto: the page is the size of the box, except in boxes narrower
  //            than MIN_AUTO_VIEWPORT, which scale it down
  // A page takes a moment to redraw at a new size, which shows as a jump when
  // boxes swap. So scale the page as it is first, which is instant, and resize
  // it once the box has settled, behind a still of what it was showing.
  let pageW = 0, pageH = 0, resizeTimer = null, resizing = null;
  box.updateScale = () => {
    const { width, height } = wrapper.getBoundingClientRect();
    if (!width || !height) return;
    const fixed = prefs.boxViewportWidth || (width < MIN_AUTO_VIEWPORT ? MIN_AUTO_VIEWPORT : 0);
    const w = fixed || Math.ceil(width);
    const h = fixed ? Math.round(fixed * 9 / 16) : Math.ceil(height);

    const fit = () => {
      wv.style.transform = pageW === w && !fixed ? '' : `scale(${Math.max(width / pageW, height / pageH)})`;
    };
    const resize = () => {
      pageW = w;
      pageH = h;
      wv.style.width  = w + 'px';
      wv.style.height = h + 'px';
      fit();
    };
    clearTimeout(resizeTimer);
    resizing = null;
    if (!pageW) { resize(); return; }
    fit();
    if (pageW === w && pageH === h) return;
    resizeTimer = setTimeout(async () => {
      const run = resizing = Symbol('resize');
      const still = await stillOf(wv);
      if (resizing !== run) return;   // the box changed size again meanwhile
      if (still) wrapper.insertBefore(still, guard);
      resize();
      if (still) {
        await pageRedrawn(wv, w);
        still.remove();
      }
    }, RESIZE_SETTLE_MS);
  };
  webviewScaleUpdaters.add(box.updateScale);
  new ResizeObserver(box.updateScale).observe(wrapper);

  return wrapper;
}

function addBox(url, fields) {
  if (state.boxes.length >= MAX_BOXES) return null;
  const box = newBox(url, fields);
  box.id = state.boxes.length + 1;
  state.boxes.push(box);
  state.layout = nextLayoutForCount(state.boxes.length);
  mountBox(box);
  refreshLayout();
  saveSession();
  return box;
}

// Selects a box: it gets the sound and, in Main + N layouts, the main position.
function highlightBox(id) {
  if (state.highlightedBoxId === id || !boxById(id)) return;
  state.highlightedBoxId = id;
  refreshLayout();
  saveSession();
}

// Swaps two boxes. In layouts with a main position that box is always the
// selected one, so moving a box into or out of it changes the selection.
function swapBoxes(a, b) {
  const i = state.boxes.indexOf(a), j = state.boxes.indexOf(b);
  if (i < 0 || j < 0 || i === j) return;
  if (LAYOUT_DEFS[state.layout].hasPrimarySlot && (i === 0 || j === 0)) {
    highlightBox((i === 0 ? b : a).id);
    return;
  }
  swapPositions(i, j);
  refreshLayout();
  saveSession();
}

function closeBox(id) {
  if (state.boxes.length <= 1) return;
  const box  = boxById(id);
  const undo = captureArrangement();
  const index = state.boxes.indexOf(box);
  const saved = undo.boxes[index];
  noteRecent(box);   // streams.js

  state.boxes.splice(index, 1);
  destroyBox(box);

  // Keep numbers 1..n: everything after the closed box moves down one. If the
  // selected box was closed, the next number up (or the last one) takes over.
  const wasSelected = state.highlightedBoxId === id;
  state.boxes.forEach((b) => { if (b.id > id) b.id--; });
  if (wasSelected) state.highlightedBoxId = Math.min(id, state.boxes.length);
  else if (state.highlightedBoxId > id) state.highlightedBoxId--;

  state.layout = nextLayoutForCount(state.boxes.length);
  refreshLayout();
  saveSession();

  setUndo(`Closed ${boxName(box)}`, () => {
    if (state.boxes.length >= MAX_BOXES) return;
    const back = newBox(saved.url, { ...saved });
    state.boxes.forEach((b) => { if (b.id >= id) b.id++; });
    if (state.highlightedBoxId >= id) state.highlightedBoxId++;
    back.id = Math.min(id, state.boxes.length + 1);
    state.boxes.splice(Math.min(index, state.boxes.length), 0, back);
    if (wasSelected) state.highlightedBoxId = back.id;
    state.layout = COUNT_LAYOUTS[state.boxes.length].includes(undo.layout)
      ? undo.layout : nextLayoutForCount(state.boxes.length);
    mountBox(back);
    refreshLayout();
    saveSession();
  });
}

// ── Sound and Highlight ───────────────────────────────────
const isAudible = (box) =>
  box.audio === 'on' || (box.audio === 'auto' && box.id === state.highlightedBoxId);

// Flips what you hear now, preferring 'auto' whenever that gives the right result.
function toggleSound(box) {
  const want = !isAudible(box);
  box.audio = 'auto';
  if (isAudible(box) !== want) box.audio = want ? 'on' : 'off';
  applyMuteStates();
  saveSession();
}

function applyMuteStates() {
  state.boxes.forEach((box) => {
    // Throws until the page's first dom-ready, which calls this again.
    try { box.wv.setAudioMuted(!isAudible(box)); } catch {}
    updateBoxControls(box);
  });
}

function applyHighlight() {
  state.boxes.forEach((box) => {
    box.el.dataset.boxId = box.id;
    box.el.classList.toggle('box--highlighted', box.id === state.highlightedBoxId);
  });
}
