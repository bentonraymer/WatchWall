// ui.js — the controls: dock, panels, box controls, drag to swap, settings and
// shortcuts, plus startup. Loaded last.

// ── Helpers ───────────────────────────────────────────────
// h('button', { class, text, onclick, … }, ...children). Text always goes in as
// text, never HTML: names and titles come from web pages.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (key === 'class')     el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key in el)      el[key] = value;
    else                     el.setAttribute(key, value);
  }
  el.append(...children.filter(Boolean));
  return el;
}

const ICONS = {
  plus:    '<path d="M12 5v14M5 12h14"/>',
  layout:  '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16M14 12h7"/>',
  walls:   '<path d="M4 7l8-4 8 4-8 4-8-4zM4 12l8 4 8-4M4 17l8 4 8-4"/>',
  expand:  '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  back:    '<path d="M15 5l-7 7 7 7"/>',
  forward: '<path d="M9 5l7 7-7 7"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6"/>',
  sound:   '<path d="M4 9v6h4l5 4V5L8 9H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  muted:   '<path d="M4 9v6h4l5 4V5L8 9H4zM17 9.5l5 5M22 9.5l-5 5"/>',
  more:    '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  close:   '<path d="M6 6l12 12M18 6L6 18"/>',
  star:    '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  starred: '<path fill="currentColor" d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  link:    '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  live:    '<circle cx="12" cy="12" r="2"/><path d="M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',
  search:  '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  globe:   '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/>',
  pencil:  '<path d="M4 20l1-4L16 5l3 3L8 19l-4 1z"/>',
  trash:   '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
};

function icon(name) {
  const span = h('span', { class: 'icon', 'aria-hidden': 'true' });
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return span;
}

function iconButton(name, label, onclick, cls = '') {
  return h('button', { class: `icon-btn ${cls}`, title: label, 'aria-label': label, onclick }, icon(name));
}

const $ = (id) => document.getElementById(id);
const MOD = window.api.platform === 'darwin' ? '⌘' : 'Ctrl+';

// ── Panels ────────────────────────────────────────────────
// One panel is open at a time. The scrim behind it catches outside clicks,
// which would otherwise go to a webview and never reach this page.
let openPanelName = null;
const isPanelOpen = (name) => openPanelName === name;

function openPanel(name) {
  closePanels();
  openPanelName = name;
  $(`panel-${name}`).classList.add('open');
  $('scrim').classList.add('open');
  document.body.dataset.panel = name;
  for (const btn of document.querySelectorAll('[data-panel-button]')) {
    btn.setAttribute('aria-expanded', String(btn.dataset.panelButton === name));
  }
  showDock();
}

function closePanels() {
  if (!openPanelName) return;
  const panel = $(`panel-${openPanelName}`);
  if (panel.contains(document.activeElement)) document.activeElement.blur();
  panel.classList.remove('open');
  $('scrim').classList.remove('open');
  delete document.body.dataset.panel;
  document.querySelectorAll('[data-panel-button]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  openPanelName = null;
  hideDockSoon();
}

function togglePanel(name, open) {
  if (isPanelOpen(name)) closePanels();
  else open();
}

// ── Dock ──────────────────────────────────────────────────
// Hidden until the pointer touches its edge of the window, so it takes no space.
let dockTimer = null;
let dockHovered = false;

function showDock() {
  clearTimeout(dockTimer);
  $('dock').classList.add('visible');
}

function hideDockSoon(delay = 350) {
  clearTimeout(dockTimer);
  dockTimer = setTimeout(() => {
    if (!dockHovered && !openPanelName) $('dock').classList.remove('visible');
  }, delay);
}

function updateDock() {
  $('btn-add').disabled = state.boxes.length >= MAX_BOXES;
  const wall = currentWall();
  $('btn-walls-label').textContent = wall ? wall.name : 'Walls';
  if (isPanelOpen('layout')) renderLayoutPanel();
}

// ── Layout Pictures ───────────────────────────────────────
// Rectangles of a layout's boxes in a 160 × 90 picture.
function layoutRects(layoutId, count) {
  const def = LAYOUT_DEFS[layoutId], W = 160, H = 90, gap = 5;
  if (def.split) {
    const { axis, lines, perLine } = def.split;
    const geo = splitGeometry(def.split, 2 / 3, W, H, gap);
    return Array.from({ length: count }, (_, i) => {
      const line = Math.floor((i - 1) / perLine), slot = (i - 1) % perLine;
      const main  = i ? geo.primary + gap + line * (geo.secondary + gap) : 0;
      const cross = i ? geo.pad + slot * (geo.secondaryCross + gap) : 0;
      const mainSize  = i ? geo.secondary : geo.primary;
      const crossSize = i ? geo.secondaryCross : geo.cross;
      return axis === 'x' ? [main, cross, mainSize, crossSize] : [cross, main, crossSize, mainSize];
    });
  }
  const rows = def.mixedRows || (layoutId === 'pyramid-3' ? [1, 2]
    : Array(def.gridTemplateRows.split(' ').length).fill(def.gridTemplateColumns.split(' ').length));
  const widest = Math.max(...rows);
  const out = [];
  let y = 0;
  for (const n of rows) {
    // Mixed rows fill the width; elsewhere every box is the same size.
    const w = (W - ((def.mixedRows ? n : widest) - 1) * gap) / (def.mixedRows ? n : widest);
    const x0 = layoutId === 'pyramid-3' ? (W - n * w - (n - 1) * gap) / 2 : 0;
    for (let i = 0; i < n && out.length < count; i++) out.push([x0 + i * (w + gap), y, w, w * 9 / 16]);
    y += w * 9 / 16 + gap;
  }
  return out;
}

function layoutThumb(layoutId, count) {
  const rects = layoutRects(LAYOUT_DEFS[layoutId] ? layoutId : DEFAULT_LAYOUT_FOR_COUNT[count], count);
  const w = Math.max(...rects.map((r) => r[0] + r[2])), t = Math.max(...rects.map((r) => r[1] + r[3]));
  const NS  = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${-(160 - w) / 2} ${-(90 - t) / 2} 160 90`);
  svg.setAttribute('class', 'thumb');
  svg.setAttribute('aria-hidden', 'true');
  for (const [x, y, rw, rh] of rects) {
    const r = document.createElementNS(NS, 'rect');
    for (const [k, v] of Object.entries({ x, y, width: rw, height: rh, rx: 3 })) r.setAttribute(k, v.toFixed(1));
    svg.appendChild(r);
  }
  return svg;
}

function layoutName(id) {
  if (id === 'full') return 'Full';
  if (id.startsWith('sidebar-')) return 'Side';
  if (id.startsWith('bottom-') || id === 'main-top-1') return 'Bottom';
  if (id.startsWith('mixed-')) return 'Mixed';
  return id === 'equal-2' || id === 'pyramid-3' ? 'Equal' : `Grid ${id.replace('equal-', '').replace('x', ' × ')}`;
}

function renderLayoutPanel() {
  const count = state.boxes.length;
  $('panel-layout').replaceChildren(...(COUNT_LAYOUTS[count] || []).map((id) => h('button', {
    class: 'layout-option', title: LAYOUT_DEFS[id].label, 'aria-pressed': String(id === state.layout),
    onclick: () => setLayout(id),
  }, layoutThumb(id, count), h('span', { text: layoutName(id) }))));
}

// ── Box Controls ──────────────────────────────────────────
// A name label (top left, also the drag handle) and a few buttons (top right).
// They appear when the pointer moves over a box and go once it rests.
const CONTROLS_IDLE_MS = 2200;

function createBoxControls(box, guard) {
  const ui = box.ui = {
    number: h('b'), name: h('span', { class: 'chip-name' }), live: h('span', { class: 'live-dot', title: 'Live' }),
    sound: icon('sound'),
    back:   iconButton('back', 'Back', () => box.wv.goBack(), 'tool--wide'),
    reload: iconButton('refresh', 'Reload', () => box.wv.reload(), 'tool--wide'),
    fav:    iconButton('star', '', () => box.channel && toggleFavorite(box.channel), 'tool--mid'),
    audio:  iconButton('muted', '', () => toggleSound(box)),
    more:   iconButton('more', 'More', () => openBoxMenu(box, ui.more)),
    close:  iconButton('close', `Close (${MOD}W closes the selected box)`, () => closeBox(box.id), 'tool--close'),
  };
  const chip  = h('div', { class: 'chip', title: 'Drag to move' }, ui.number, ui.live, ui.name, ui.sound);
  const tools = h('div', { class: 'tools' }, ui.back, ui.reload, ui.fav, ui.audio, ui.more, ui.close);
  const layer = h('div', { class: 'box-ui' }, chip, tools);

  let timer = null, held = false;
  const wake = () => {
    box.el?.classList.add('awake');
    clearTimeout(timer);
    if (!held) timer = setTimeout(() => box.el?.classList.remove('awake'), CONTROLS_IDLE_MS);
  };
  guard.addEventListener('pointermove', wake);
  box.el.addEventListener('mouseenter', wake);
  box.wv.addEventListener('ipc-message', (e) => { if (e.channel === 'pointer-activity') wake(); });
  for (const el of [chip, tools]) {
    el.addEventListener('mouseenter', () => { held = true;  wake(); });
    el.addEventListener('mouseleave', () => { held = false; wake(); });
  }

  makeDraggable(chip, box);
  makeDraggable(guard, box);
  for (const event of ['did-navigate', 'did-navigate-in-page']) {
    box.wv.addEventListener(event, () => updateBoxControls(box));
  }
  return layer;
}

function setIconButton(btn, name, label) {
  if (btn.dataset.icon !== name) { btn.dataset.icon = name; btn.replaceChildren(icon(name)); }
  btn.title = label;
  btn.setAttribute('aria-label', label);
}

function updateBoxControls(box) {
  const { ui } = box;
  if (!ui || !box.el) return;
  const audible  = isAudible(box);
  const selected = box.id === state.highlightedBoxId;

  ui.number.textContent = box.id;
  ui.name.textContent   = boxName(box);
  ui.live.hidden        = !box.live;
  ui.sound.hidden       = !audible;
  setIconButton(ui.audio, audible ? 'sound' : 'muted',
    audible ? 'Mute' : selected ? 'Unmute' : 'Keep sound on, even when another box is selected');

  ui.fav.hidden = !box.channel;
  if (box.channel) {
    const starred = isFavorite(box.channel.id);
    setIconButton(ui.fav, starred ? 'starred' : 'star',
      starred ? `Remove ${box.channel.name} from favorites` : `Add ${box.channel.name} to favorites`);
    ui.fav.classList.toggle('is-on', starred);
  }
  let canGoBack = false;
  try { canGoBack = box.wv.canGoBack(); } catch {}
  ui.back.hidden  = !canGoBack;
  ui.close.hidden = state.boxes.length <= 1;
}

function openBoxMenu(box, anchor) {
  let canGoForward = false;
  try { canGoForward = box.wv.canGoForward(); } catch {}
  let canGoBack = false;
  try { canGoBack = box.wv.canGoBack(); } catch {}
  const starred = box.channel && isFavorite(box.channel.id);

  const item = (name, label, run) =>
    h('button', { class: 'menu-item', onclick: () => { closePanels(); run(); } }, icon(name), h('span', { text: label }));

  $('panel-box').replaceChildren(...[
    box.channel && !box.live && item('live', `Go to ${box.channel.name}’s live stream`, () => goToLive(box)),
    box.channel && item(starred ? 'starred' : 'star',
      starred ? 'Remove channel from favorites' : 'Add channel to favorites', () => toggleFavorite(box.channel)),
    item('link', 'Go to address…', () => openAddress(box)),
    canGoBack && item('back', 'Back', () => box.wv.goBack()),
    canGoForward && item('forward', 'Forward', () => box.wv.goForward()),
    item('refresh', 'Reload', () => box.wv.reload()),
  ].filter(Boolean));

  openPanel('box');
  const panel = $('panel-box'), a = anchor.getBoundingClientRect(), p = panel.getBoundingClientRect();
  panel.style.left = Math.max(8, Math.min(innerWidth - p.width - 8, a.right - p.width)) + 'px';
  panel.style.top  = Math.max(8, Math.min(innerHeight - p.height - 8, a.bottom + 6)) + 'px';
}

let addressBox = null;

function openAddress(box) {
  if (!box) return;
  addressBox = box;
  const input = $('address-input');
  input.value = currentUrl(box);
  openPanel('address');
  input.focus();
  input.select();
}

function submitAddress() {
  const text = $('address-input').value.trim();
  const url  = text && resolveUrl(text);
  if (url && isWebUrl(url) && addressBox?.wv) {
    addressBox.resuming = null;   // the user has chosen somewhere else to be
    addressBox.wv.src = url;
  }
  closePanels();
}

// ── Drag to Swap ──────────────────────────────────────────
const DRAG_THRESHOLD = 6;

function makeDraggable(handle, box) {
  const cover = $('drag-cover');
  let start = null, ghost = null, target = null;

  const boxAt = (x, y) => state.boxes.find((b) => {
    const r = b.el.getBoundingClientRect();
    return b !== box && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
  const setTarget = (next) => {
    if (next === target) return;
    target?.el?.classList.remove('drop-target');
    target = next;
    target?.el.classList.add('drop-target');
  };
  const finish = () => {
    setTarget(null);
    ghost?.remove();
    cover.classList.remove('active');
    cover.style.cursor = '';
    box.el?.classList.remove('dragging');
    start = ghost = null;
  };

  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    start = { x: e.clientX, y: e.clientY };
    // Keeps the events coming to this handle wherever the pointer goes.
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (!start) return;
    if (!ghost) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD) return;
      ghost = h('div', { class: 'drag-ghost', text: `${box.id}  ${boxName(box)}` });
      document.body.append(ghost);
      box.el.classList.add('dragging');
      // Webviews take the mouse even from a captured pointer, so cover them.
      cover.style.cursor = 'grabbing';
      cover.classList.add('active');
    }
    ghost.style.transform = `translate(${e.clientX + 12}px, ${e.clientY + 12}px)`;
    setTarget(boxAt(e.clientX, e.clientY));
  });
  handle.addEventListener('pointerup', () => {
    if (!start) return;
    const dropped = ghost && target, clicked = !ghost;
    finish();
    if (dropped) swapBoxes(box, dropped);
    else if (clicked) highlightBox(box.id);
  });
  handle.addEventListener('pointercancel', finish);
}

// ── Toast ─────────────────────────────────────────────────
let toastTimer = null;

function showToast(message, actionLabel, action) {
  const toast = $('toast');
  const close = () => toast.classList.remove('visible');
  toast.replaceChildren(h('span', { text: message }));
  if (action) toast.append(h('button', { text: actionLabel, onclick: () => { close(); action(); } }));
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(close, action ? 7000 : 2500);
}

let reopenClosed = null;

// Offers to undo closing a box, from the toast or the reopen shortcut.
function setUndo(message, undo) {
  const once = () => { if (reopenClosed === once) reopenClosed = null; else return; undo(); };
  reopenClosed = once;
  showToast(message, 'Undo', once);
}

// ── Settings ──────────────────────────────────────────────
const settingSyncers = [];   // each copies a stored value into its control

function bindSetting(id, event, read, write) {
  const el = $(id);
  const prop = el.type === 'checkbox' ? 'checked' : 'value';
  settingSyncers.push(() => { el[prop] = read(); });
  el.addEventListener(event, () => {
    write(prop === 'checked' ? el.checked : el.value);
    syncSettings();
    savePrefs();
    saveSession();
  });
}

function syncSettings() {
  settingSyncers.forEach((sync) => sync());
  $('gap-value').textContent    = prefs.boxGap + 'px';
  $('radius-value').textContent = prefs[cornerSetting().key];
  $('zoom-value').textContent   = prefs.boxViewportWidth ? prefs.boxViewportWidth + 'px' : 'Auto';
  $('setting-highlight-color').disabled = !prefs.highlightEnabled;
  gridStage.dataset.labels = prefs.boxLabels;
}

function applyAppearance() {
  applyHighlightStyle();
  applyBgColor();
  applyBoxStyles();
  applyMenuSettings();
}

function removableRow(lead, label, title, onRemove) {
  return h('div', { class: 'row row--plain' }, lead, h('span', { class: 'row-title', text: label, title }),
    iconButton('close', `Remove ${label}`, onRemove));
}

function renderFavoriteSettings() {
  $('channels-export').disabled = !prefs.favorites.length;
  $('settings-favorites').replaceChildren(...(prefs.favorites.length
    ? prefs.favorites.map((c) => removableRow(avatarOf(c), c.name, c.name, () => toggleFavorite(c)))
    : [h('p', { class: 'hint', text: 'No favorites yet. Star a channel from a box or from Add stream.' })]));
}

function renderSiteSettings() {
  $('settings-sites').replaceChildren(...prefs.sites.map((site) =>
    removableRow(siteIcon(site.url), hostOf(site.url), site.url, () => {
      prefs.sites = prefs.sites.filter((s) => s !== site);
      savePrefs();
      renderSiteSettings();
    })));
}

function openSettings() {
  syncSettings();
  renderFavoriteSettings();
  renderSiteSettings();
  openPanel('settings');
}

function showSettingsTab(name) {
  document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  document.querySelectorAll('[data-tab-page]').forEach((p) => { p.hidden = p.dataset.tabPage !== name; });
}

function initSettings() {
  bindSetting('setting-highlight-enabled', 'change', () => prefs.highlightEnabled, (v) => { prefs.highlightEnabled = v; applyHighlightStyle(); });
  bindSetting('setting-highlight-color',   'input',  () => prefs.highlightColor,   (v) => { prefs.highlightColor = v;   applyHighlightStyle(); });
  bindSetting('setting-bg-color',          'input',  () => prefs.bgColor,          (v) => { prefs.bgColor = v;          applyBgColor(); });
  bindSetting('setting-gap',               'input',  () => prefs.boxGap,           (v) => { prefs.boxGap = Number(v);   applyBoxStyles(); resizeStage(); });
  bindSetting('setting-outer-gap',         'change', () => prefs.boxOuterGap,      (v) => { prefs.boxOuterGap = v;      applyBoxStyles(); resizeStage(); });
  settingSyncers.push(() => { $('setting-radius').max = cornerSetting().max; });   // before its value
  bindSetting('setting-radius',            'input',  () => prefs[cornerSetting().key], (v) => { prefs[cornerSetting().key] = Number(v); applyBoxStyles(); });
  document.querySelectorAll('[data-corner-unit]').forEach((btn) => {
    settingSyncers.push(() => btn.setAttribute('aria-pressed', String(btn.dataset.cornerUnit === prefs.boxCornerUnit)));
    btn.addEventListener('click', () => {
      prefs.boxCornerUnit = btn.dataset.cornerUnit;
      applyBoxStyles();
      syncSettings();
      savePrefs();
    });
  });
  bindSetting('setting-labels',            'change', () => prefs.boxLabels,        (v) => { prefs.boxLabels = v; });
  bindSetting('setting-dock-position',     'change', () => prefs.menuPosition,     (v) => { prefs.menuPosition = v; applyMenuSettings(); });
  bindSetting('setting-dock-pinned',       'change', () => prefs.menuPinned,       (v) => { prefs.menuPinned = v;   applyMenuSettings(); });
  bindSetting('setting-hotkeys',           'change', () => state.hotkeysEnabled,   (v) => { state.hotkeysEnabled = v; });
  bindSetting('setting-zoom',              'input',
    () => Math.max(0, VIEWPORT_NOTCHES.indexOf(prefs.boxViewportWidth)),
    (v) => { prefs.boxViewportWidth = VIEWPORT_NOTCHES[Number(v)]; webviewScaleUpdaters.forEach((fn) => fn()); });

  const reset = (id, key, value, apply) => $(id).addEventListener('click', () => {
    prefs[key] = value;
    apply();
    syncSettings();
    savePrefs();
  });
  reset('reset-highlight', 'highlightColor', DEFAULT_HIGHLIGHT_COLOR, applyHighlightStyle);
  reset('reset-bg',        'bgColor',        DEFAULT_BG_COLOR,        applyBgColor);

  document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showSettingsTab(b.dataset.tab)));
  $('settings-close').addEventListener('click', closePanels);
  $('channels-export').addEventListener('click', exportChannels);
  $('channels-import').addEventListener('click', importFile);
  $('walls-export').addEventListener('click', exportWalls);
  $('walls-import').addEventListener('click', importFile);

  $('site-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('site-input');
    const text  = input.value.trim();
    const url   = /^https?:\/\//i.test(text) ? text : 'https://' + text;
    const ok    = looksLikeLink(text) && isWebUrl(url);
    input.classList.toggle('invalid', !ok);
    if (!ok) return;
    prefs.sites.push({ url });
    savePrefs();
    renderSiteSettings();
    input.value = '';
  });
  $('site-input').addEventListener('input', () => $('site-input').classList.remove('invalid'));
}

// ── Shortcuts ─────────────────────────────────────────────
// Sent by the main process, so they work while a stream has the keyboard.
function runShortcut({ action, number }) {
  if (!sessionStarted) return;
  const selected = boxById(state.highlightedBoxId);
  switch (action) {
    case 'fullscreen': window.api.toggleFullscreen(); break;
    case 'select':     if (state.hotkeysEnabled) highlightBox(number); break;
    case 'add':        togglePanel('add', openAddPanel); break;
    case 'close':      if (openPanelName) closePanels(); else closeBox(state.highlightedBoxId); break;
    case 'reopen':     reopenClosed?.(); break;
    case 'address':    openAddress(selected); break;
    case 'settings':   togglePanel('settings', openSettings); break;
  }
}

// ── Startup ───────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('[data-icon]').forEach((el) => el.prepend(icon(el.dataset.icon)));
  document.querySelectorAll('[data-shortcut]').forEach((el) => {
    el.title = `${el.title} (${el.dataset.shortcut.replace('mod', MOD)})`;
  });

  initSplitDivider();
  initSettings();

  // Dock
  $('dock-trigger').addEventListener('mouseenter', () => { showDock(); hideDockSoon(900); });
  $('dock').addEventListener('mouseenter', () => { dockHovered = true;  showDock(); });
  $('dock').addEventListener('mouseleave', () => { dockHovered = false; hideDockSoon(); });
  $('btn-add').addEventListener('click',        () => togglePanel('add', openAddPanel));
  $('btn-layout').addEventListener('click',     () => togglePanel('layout', () => { openPanel('layout'); renderLayoutPanel(); }));
  $('btn-walls').addEventListener('click',      () => togglePanel('walls', openWallsPanel));
  $('btn-settings').addEventListener('click',   () => togglePanel('settings', openSettings));
  $('btn-fullscreen').addEventListener('click', () => window.api.toggleFullscreen());

  // Panels
  $('scrim').addEventListener('pointerdown', closePanels);
  $('add-form').addEventListener('submit', (e) => { e.preventDefault(); submitAdd(); });
  $('add-input').addEventListener('input', (e) => {
    if (search && !e.target.value.trim()) { search = null; renderAddPanel(); }
  });
  $('address-form').addEventListener('submit', (e) => { e.preventDefault(); submitAddress(); });
  $('wall-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('wall-name').value.trim();
    if (!name) { $('wall-name').focus(); return; }
    saveWall(name);
    $('wall-name').value = '';
  });

  // Keyboard
  window.api.onShortcut(runShortcut);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closePanels(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, select, textarea')) return;
    if (/^[0-9]$/.test(e.key)) runShortcut({ action: 'select', number: e.key === '0' ? 10 : Number(e.key) });
  });

  // Save on quit (synchronous so it completes before the process exits)
  window.api.onBeforeQuit(() => {
    try {
      if (sessionStarted) window.api.saveSessionSync(buildSessionData(window.api.getWindowBoundsSync()));
    } catch (e) {
      console.error('[session] quit-save failed:', e);
    } finally {
      window.api.quitReady();
    }
  });

  // Preferences first: a session can refer to a saved wall.
  loadPrefs(await window.api.loadPrefs().catch(() => null));
  applyAppearance();
  startSession(await window.api.loadSession().catch(() => null));
  syncSettings();
  updateDock();

  // Show where the dock is.
  showDock();
  hideDockSoon(4000);
});
