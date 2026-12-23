// streams.js — knows what each box is showing, plus favorite channels, the
// Add stream panel and saved walls. Loaded after app.js, before ui.js.
//
// Channels are identified by YouTube's permanent channel ID. Stream links and
// even @handles change; the ID doesn't.

const channelUrl     = (id) => `https://www.youtube.com/channel/${id}`;
const channelLiveUrl = (id) => `${channelUrl(id)}/live`;   // YouTube opens whatever is live there
const watchUrl       = (videoId) => `https://www.youtube.com/watch?v=${videoId}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ── What a Box Is Showing ─────────────────────────────────
// Runs in the page. YouTube's player describes the current video, including on
// in-page navigation, which the page's own embedded data doesn't follow.
const READ_PAGE = `(() => {
  let video = null;
  if (/(^|\\.)youtube\\.com$/.test(location.hostname) && /^\\/(watch$|live\\/)|\\/live$/.test(location.pathname)) {
    try {
      const d = document.getElementById('movie_player').getPlayerResponse().videoDetails;
      if (d) video = { id: d.videoId, live: !!d.isLive, channelId: d.channelId, channel: d.author };
    } catch {}
  }
  return { href: location.href, title: document.title, filled: !!document.fullscreenElement, video };
})()`;

// Presses YouTube's own fullscreen button, which WatchWall keeps inside the box.
// Returns true once the video really fills it. The player appears before the page
// layout around it, and its button already works then, but the layout never
// catches up. So wait for the layout, and if it still didn't follow, leave
// fullscreen and let the next call try again. `anyLayout` skips that check, in
// case YouTube renames the element.
const fillBoxScript = (anyLayout) => `(() => {
  const button = document.querySelector('.ytp-fullscreen-button');
  const layout = document.querySelector('ytd-watch-flexy');
  if (!window.__mvFullscreenPatched || !button) return false;
  if (!layout && !${anyLayout}) return false;
  const filled = () => !!document.fullscreenElement && (${anyLayout} || layout.hasAttribute('fullscreen'));
  if (!filled()) button.click();
  return filled();
})()`;

// Resolves to null if the page isn't ready or doesn't answer.
function runInBox(box, script) {
  try {
    return Promise.race([box.wv.executeJavaScript(script).catch(() => null), sleep(3000).then(() => null)]);
  } catch {
    return Promise.resolve(null);
  }
}

function boxName(box) {
  return box.channel?.name || box.title || hostOf(box.url);
}

function watchBox(box) {
  let timer = null;
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => refreshBox(box), 600); };
  for (const event of ['page-title-updated', 'did-navigate', 'did-navigate-in-page', 'did-stop-loading']) {
    box.wv.addEventListener(event, soon);
  }
  if (box.live || box.filled) resumeBox(box);
}

async function refreshBox(box) {
  if (!box.wv || box.resuming) return;
  const page = await runInBox(box, READ_PAGE);
  if (page && box.wv && !box.resuming) applyPage(box, page);
}

function applyPage(box, page) {
  const before  = JSON.stringify([box.channel, box.live, box.videoId, box.filled, box.title]);
  const channel = page.video && cleanChannel({ id: page.video.channelId, name: page.video.channel });

  box.title   = String(page.title || '').replace(/^\(\d+\)\s*/, '').replace(/ - YouTube$/, '').slice(0, 200);
  box.live    = !!(channel && page.video.live);
  box.videoId = page.video?.id || null;
  box.filled  = !!page.filled;
  // On the channel's own page there is no video, but it is still that channel.
  if (channel) box.channel = channel;
  else if (box.channel && !page.href.includes(box.channel.id)) box.channel = null;

  if (JSON.stringify([box.channel, box.live, box.videoId, box.filled, box.title]) === before) return;
  if (box.live) noteRecent(box);
  updateBoxControls(box);
  scheduleUrlSave();
}

// Nothing announces when a stream ends or a video leaves fullscreen.
setInterval(() => state.boxes.forEach(refreshBox), 5000);

// Brings a reopened box back to what it was showing. For a live channel, the
// saved stream is kept if it is still on air (a channel can have several);
// otherwise the box moves to whatever that channel is streaming now.
async function resumeBox(box) {
  const { channel, live, filled } = box;
  const run = box.resuming = Symbol('resume');
  const current = () => box.wv && box.resuming === run;

  let hopped    = !(live && channel) || box.url === channelLiveUrl(channel.id);
  let staleId   = null;
  let deadline  = Date.now() + 15000;
  let page      = null;
  const giveUp  = Date.now() + 90000;

  while (current()) {
    page = await runInBox(box, READ_PAGE);
    if (!current()) return;
    // Still loading: the time limit is for a loaded page that shows no stream.
    if (!page && Date.now() < giveUp) {
      deadline = Date.now() + 15000;
      await sleep(700);
      continue;
    }
    const video = page?.video;
    const ready = video && (!live || (video.live && (!channel || video.channelId === channel.id)));

    if (ready) {
      for (let i = 0; filled && i < 25 && current(); i++) {
        if (await runInBox(box, fillBoxScript(i >= 20))) break;
        await sleep(700);
      }
      break;
    }
    const wrong = video && video.id !== staleId;
    if (wrong || Date.now() > deadline) {
      if (hopped) break;
      hopped   = true;
      staleId  = video?.id ?? null;
      deadline = Date.now() + 15000;
      box.wv.src = channelLiveUrl(channel.id);
    }
    await sleep(700);
  }
  if (!current()) return;
  box.resuming = null;
  refreshBox(box);
}

function goToLive(box) {
  const { channel } = box;
  Object.assign(box, { live: true, filled: true, url: channelLiveUrl(channel.id) });
  box.wv.src = box.url;
  resumeBox(box);
}

// ── Favorites and Recents ─────────────────────────────────
const isFavorite = (id) => prefs.favorites.some((c) => c.id === id);

function toggleFavorite({ id, name, avatar }) {
  if (isFavorite(id)) prefs.favorites = prefs.favorites.filter((c) => c.id !== id);
  else prefs.favorites.push({ id, name, avatar: avatar || '' });
  favoritesChanged();
}

function favoritesChanged() {
  savePrefs();
  state.boxes.forEach(updateBoxControls);
  renderAddPanel();
  renderFavoriteSettings();
}

function noteRecent(box) {
  if (!box?.channel || prefs.recents[0]?.id === box.channel.id) return;
  const known = prefs.recents.find((c) => c.id === box.channel.id);
  prefs.recents = [
    { avatar: '', ...known, ...box.channel },
    ...prefs.recents.filter((c) => c.id !== box.channel.id),
  ].slice(0, 12);
  savePrefs();
}

// ── Live Status ───────────────────────────────────────────
const liveStatus = new Map();   // channel id → result of api.checkLive()
let checkingLive = false;
let liveOrder    = [];          // order of the list; only re-sorted once a check finishes,
                                // so rows don't move under the pointer

function sortLive() {
  const rank = (c) => ({ live: 0, unknown: 1, offline: 2 })[liveStatus.get(c.id)?.status] ?? 1;
  liveOrder = [...prefs.favorites].sort((a, b) => rank(a) - rank(b)).map((c) => c.id);
}

async function checkFavorites() {
  if (checkingLive || !prefs.favorites.length) return;
  checkingLive = true;
  renderAddPanel();
  await Promise.all(prefs.favorites.map(async (channel) => {
    const result = await window.api.checkLive(channel.id).catch(() => ({ status: 'unknown' }));
    liveStatus.set(channel.id, result);
    if (result.name)   channel.name   = result.name;
    if (result.avatar) channel.avatar = result.avatar;
    renderAddPanel();
  }));
  checkingLive = false;
  sortLive();
  savePrefs();
  renderAddPanel();
}

// ── Add Stream Panel ──────────────────────────────────────
let search = null;   // { query, loading, results } while showing channel results

const looksLikeLink = (text) =>
  /^https?:\/\//i.test(text) || (/^[^\s@]+\.[^\s.]{2,}/.test(text) && !text.includes(' '));

function resolveUrl(raw) {
  if (/^https?:\/\//i.test(raw)) return raw;
  if (looksLikeLink(raw)) return 'https://' + raw;
  return `https://www.google.com/search?q=${encodeURIComponent(raw)}`;
}

async function submitAdd() {
  const input = document.getElementById('add-input');
  const text  = input.value.trim();
  if (!text) return;
  if (looksLikeLink(text)) {
    const url = resolveUrl(text);
    if (isWebUrl(url)) { addBox(url); closePanels(); }
    return;
  }
  const mine = search = { query: text, loading: true, results: [] };
  renderAddPanel();
  mine.results = await window.api.findChannels(text).catch(() => null);
  mine.loading = false;
  if (search === mine) renderAddPanel();
}

function addChannel(channel) {
  const live = liveStatus.get(channel.id);
  const box  = live?.status === 'live'
    ? addBox(watchUrl(live.videoId), { channel: cleanChannel(channel), live: true, filled: true })
    // Not known to be live: let YouTube decide, it shows the channel if not.
    : addBox(channelLiveUrl(channel.id), { channel: cleanChannel(channel), live: true, filled: true });
  if (box) renderAddPanel();
}

function avatarOf(channel) {
  const letter = h('span', { class: 'avatar', text: (channel.name || '?').trim()[0]?.toUpperCase() });
  if (!channel.avatar) return letter;
  const img = h('img', { class: 'avatar', src: channel.avatar, alt: '' });
  img.addEventListener('error', () => img.replaceWith(letter));
  return img;
}

function siteIcon(url) {
  const img = h('img', { class: 'favicon', src: faviconUrl(url), alt: '' });
  img.addEventListener('error', () => img.replaceWith(icon('globe')));
  return img;
}

function channelRow(channel, { detail, live = false }) {
  const onWall = state.boxes.some((b) => b.channel?.id === channel.id);
  const full   = state.boxes.length >= MAX_BOXES;
  const starred = isFavorite(channel.id);
  return h('div', { class: 'row' },
    h('button', {
      class: 'row-main', disabled: full,
      title: full ? 'The wall is full (16 streams)' : `Add ${channel.name}`,
      onclick: () => addChannel(channel),
    },
      avatarOf(channel),
      h('span', { class: 'row-text' },
        h('span', { class: 'row-title', text: channel.name }),
        h('span', { class: 'row-detail', text: detail })),
      live && h('span', { class: 'live-badge', text: 'Live' }),
      h('span', { class: 'row-action' }, onWall ? h('span', { class: 'row-note', text: 'On wall' }) : icon('plus'))),
    iconButton(starred ? 'starred' : 'star', starred ? 'Remove from favorites' : 'Add to favorites',
      () => toggleFavorite(channel), starred ? 'is-on' : ''));
}

function sectionTitle(text, action) {
  return h('div', { class: 'section-title' }, h('span', { text }), action);
}

function renderAddPanel() {
  const body = document.getElementById('add-body');
  if (!body || !isPanelOpen('add')) return;
  const scroll = body.scrollTop;
  body.replaceChildren(...(search ? searchResults() : addSections()));
  body.scrollTop = scroll;
}

function searchResults() {
  const youtube = h('button', {
    class: 'row-main row-main--solo',
    onclick: () => {
      addBox(`https://www.youtube.com/results?search_query=${encodeURIComponent(search.query)}`);
      closePanels();
    },
  }, icon('search'), h('span', { class: 'row-text' },
    h('span', { class: 'row-title', text: `Search videos for “${search.query}”` }),
    h('span', { class: 'row-detail', text: 'Opens YouTube in a new box' })));

  let list;
  if (search.loading)       list = [h('p', { class: 'hint', text: 'Searching channels…' })];
  else if (!search.results) list = [h('p', { class: 'hint', text: 'Couldn’t search YouTube right now. Try again in a few minutes.' })];
  else if (!search.results.length) list = [h('p', { class: 'hint', text: 'No channels found.' })];
  else list = search.results.map((c) =>
    channelRow(c, { detail: [c.handle, c.subscribers].filter(Boolean).join(' · ') }));
  return [youtube, sectionTitle('Channels'), ...list];
}

function addSections() {
  const out = [];

  const refresh = iconButton('refresh', 'Check again', checkFavorites, checkingLive ? 'is-busy' : '');
  out.push(sectionTitle('Favorite channels', prefs.favorites.length ? refresh : null));
  if (!prefs.favorites.length) {
    out.push(h('p', { class: 'hint', text: 'Search for a channel above and star it. Whenever it’s live, you can add it from here in one click.' }));
  }
  const place = new Map(liveOrder.map((id, i) => [id, i]));
  [...prefs.favorites]
    .sort((a, b) => (place.get(a.id) ?? 1e3) - (place.get(b.id) ?? 1e3))
    .forEach((c) => {
      const s = liveStatus.get(c.id);
      const live = s?.status === 'live';
      const detail = live ? [s.title, s.viewers && `${s.viewers} watching`].filter(Boolean).join(' · ')
        : s?.status === 'offline' ? 'Not live'
        : checkingLive ? 'Checking…' : 'Couldn’t check';
      out.push(channelRow(c, { detail, live }));
    });

  const recents = prefs.recents.filter((c) => !isFavorite(c.id)).slice(0, 4);
  if (recents.length) {
    out.push(sectionTitle('Recent'));
    recents.forEach((c) => out.push(channelRow(c, { detail: 'Watched recently' })));
  }

  if (prefs.sites.length) {
    out.push(sectionTitle('Sites'));
    out.push(h('div', { class: 'sites' }, ...prefs.sites.map((site) => {
      return h('button', {
        class: 'site', title: site.url,
        onclick: () => { addBox(site.url); closePanels(); },
      }, siteIcon(site.url), h('span', { text: hostOf(site.url) }));
    })));
  }
  return out;
}

function openAddPanel() {
  const input = document.getElementById('add-input');
  input.value = '';
  search = null;
  sortLive();
  openPanel('add');
  renderAddPanel();
  input.focus();
  checkFavorites();
}

// ── Saved Walls ───────────────────────────────────────────
const currentWall = () => prefs.walls.find((w) => w.id === state.wallId) || null;

// A wall remembers channels, not links: every YouTube channel box is stored as
// "whatever this channel is streaming". The current stream is kept only as a
// first try, for channels that run several at once.
function captureWall() {
  const data = captureArrangement();
  data.boxes = data.boxes.map((b) => !b.channel ? b : {
    ...b,
    url:    b.live ? b.url : channelLiveUrl(b.channel.id),
    live:   true,
    filled: true,
  });
  return data;
}

function saveWall(name) {
  const wall = { id: crypto.randomUUID(), name, ...captureWall() };
  prefs.walls.push(wall);
  state.wallId = wall.id;
  wallsChanged();
  showToast(`Saved “${name}”`);
}

function updateWall(wall) {
  Object.assign(wall, captureWall());
  wallsChanged();
  showToast(`Updated “${wall.name}”`);
}

function deleteWall(wall) {
  const index = prefs.walls.indexOf(wall);
  prefs.walls.splice(index, 1);
  wallsChanged();
  showToast(`Deleted “${wall.name}”`, 'Undo', () => {
    prefs.walls.splice(index, 0, wall);
    wallsChanged();
  });
}

function openWall(wall) {
  const before = { data: captureArrangement(), wallId: state.wallId };
  if (!applyArrangement(wall)) return;
  state.wallId = wall.id;
  wallsChanged();
  closePanels();
  showToast(`Opened “${wall.name}”`, 'Undo', () => {
    applyArrangement(before.data);
    state.wallId = before.wallId;
    wallsChanged();
  });
}

function wallsChanged() {
  savePrefs();
  saveSession();
  updateDock();
  renderWallsPanel();
}

let renamingWall = null;

function renderWallsPanel() {
  const list = document.getElementById('walls-list');
  if (!list) return;
  document.getElementById('walls-export').disabled = !prefs.walls.length;
  if (!prefs.walls.length) {
    list.replaceChildren(h('p', { class: 'hint', text: 'Save the streams you have open, then bring them all back in one click. Channels open whatever they’re streaming at the time.' }));
    return;
  }
  list.replaceChildren(...prefs.walls.map((wall) => {
    if (renamingWall === wall.id) {
      const input = h('input', { class: 'field', value: wall.name, maxLength: 40, 'aria-label': 'Wall name' });
      const done = (save) => {
        if (renamingWall !== wall.id) return;
        renamingWall = null;
        const name = input.value.trim();
        if (save && name) wall.name = name;
        wallsChanged();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter')  done(true);
        if (e.key === 'Escape') { e.stopPropagation(); done(false); }
      });
      input.addEventListener('blur', () => done(true));
      setTimeout(() => input.select());
      return h('div', { class: 'row row--edit' }, input);
    }
    const current = wall.id === state.wallId;
    const names   = wall.boxes.map((b) => b.channel?.name || hostOf(b.url));
    return h('div', { class: 'row' },
      h('button', { class: 'row-main', title: `Open ${wall.name}`, onclick: () => openWall(wall) },
        layoutThumb(wall.layout, wall.boxes.length),
        h('span', { class: 'row-text' },
          h('span', { class: 'row-title', text: wall.name }),
          h('span', { class: 'row-detail', text: names.join(', ') })),
        current && h('span', { class: 'row-note', text: 'Current' })),
      current && h('button', { class: 'text-btn', text: 'Update', title: 'Replace this wall with what’s open now', onclick: () => updateWall(wall) }),
      iconButton('pencil', 'Rename', () => { renamingWall = wall.id; renderWallsPanel(); }),
      iconButton('trash', 'Delete', () => deleteWall(wall)));
  }));
}

function openWallsPanel() {
  renamingWall = null;
  document.getElementById('wall-name').value = '';
  openPanel('walls');
  renderWallsPanel();
}

// ── Export and Import ─────────────────────────────────────
// Walls and favorite channels are separate files, holding only what another
// device needs. Importing adds to what is there and never replaces it.
const EXPORT_VERSION = 1;

async function exportFile(kind, items) {
  const result = await window.api.exportFile(`watchwall-${kind}.json`, { watchwall: kind, version: EXPORT_VERSION, [kind]: items })
    .catch(() => 'failed');
  if (result === 'saved')  showToast(`Exported ${count(items.length, kind)}`);
  if (result === 'failed') showToast('Couldn’t save the file');
}

const count = (n, kind) => `${n} ${n === 1 ? kind.slice(0, -1) : kind}`;

const exportChannels = () => exportFile('channels', prefs.favorites.map(({ id, name }) => ({ id, name })));
const exportWalls    = () => exportFile('walls', prefs.walls.map(portableWall));

function portableWall(wall) {
  return {
    name: wall.name,
    layout: wall.layout,
    splitRatio: wall.splitRatio,
    selected: wall.highlightedBoxId,
    boxes: wall.boxes.map((b) => ({
      id: b.id,
      ...(b.channel && { channel: cleanChannel(b.channel) }),
      // A channel box only needs a link if it names one of several streams.
      ...(!(b.channel && b.url === channelLiveUrl(b.channel.id)) && { url: b.url }),
      ...(b.audio !== 'auto' && { audio: b.audio }),
      ...(!b.channel && b.filled && { filled: true }),
    })),
  };
}

// Turns a wall from a file into one we can store, or null if it is unusable.
function readWall(raw) {
  const name  = typeof raw?.name === 'string' ? raw.name.trim().slice(0, 40) : '';
  const boxes = (Array.isArray(raw?.boxes) ? raw.boxes : []).slice(0, MAX_BOXES).map((b, i) => {
    const channel = cleanChannel(b?.channel);
    const url     = isWebUrl(b?.url) ? b.url : channel && channelLiveUrl(channel.id);
    return url && {
      id: Number.isInteger(b.id) ? b.id : i + 1,
      audio: ['on', 'off'].includes(b.audio) ? b.audio : 'auto',
      url, channel, live: !!channel, filled: !!channel || b.filled === true, title: '',
    };
  }).filter(Boolean);
  if (!name || !boxes.length) return null;
  return {
    id: crypto.randomUUID(), name, boxes,
    highlightedBoxId: Number.isInteger(raw.selected) ? raw.selected : boxes[0].id,
    layout: COUNT_LAYOUTS[boxes.length].includes(raw.layout) ? raw.layout : DEFAULT_LAYOUT_FOR_COUNT[boxes.length],
    splitRatio: Number.isFinite(raw.splitRatio) ? raw.splitRatio : 2 / 3,
  };
}

// Takes either kind of file, whichever Import button was used.
async function importFile() {
  const file = await window.api.importFile().catch(() => undefined);
  if (file === null) return;
  const kind = file?.watchwall;
  if (!['walls', 'channels'].includes(kind) || !Array.isArray(file[kind])) {
    showToast('That isn’t a WatchWall walls or channels file');
    return;
  }
  const added = kind === 'walls' ? importWalls(file.walls) : importChannels(file.channels);
  if (!added.length) { showToast(`No new ${kind} in that file`); return; }

  const key = kind === 'walls' ? 'walls' : 'favorites';
  const changed = kind === 'walls' ? wallsChanged : favoritesChanged;
  prefs[key].push(...added);
  changed();
  showToast(`Added ${count(added.length, kind)}`, 'Undo', () => {
    prefs[key] = prefs[key].filter((item) => !added.includes(item));
    changed();
  });
}

function importChannels(list) {
  const known = new Set(prefs.favorites.map((c) => c.id));
  return list.map(cleanChannel).filter((c) => c && !known.has(c.id) && known.add(c.id))
    .map((c) => ({ ...c, avatar: '' }));   // the picture arrives with the next live check
}

// Skips walls that are already here; a different wall with a taken name gets a number.
function importWalls(list) {
  const content = (wall) => JSON.stringify({ ...portableWall(wall), name: '' });
  const base    = (name) => name.replace(/ \(\d+\)$/, '');
  const all = [...prefs.walls], added = [];
  for (const wall of list.map(readWall)) {
    if (!wall || all.some((w) => base(w.name) === base(wall.name) && content(w) === content(wall))) continue;
    const name = wall.name;
    for (let n = 2; all.some((w) => w.name === wall.name); n++) wall.name = `${base(name)} (${n})`;
    all.push(wall);
    added.push(wall);
  }
  return added;
}
