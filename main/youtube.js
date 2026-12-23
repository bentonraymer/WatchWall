// youtube.js
// Looks up YouTube channels without an API key, by reading the data YouTube
// embeds in its own pages. Each lookup is a full page (about 1 MB), so results
// are cached, only a few run at once, and everything stops for a while if
// YouTube starts refusing requests.
//
// Requests carry no cookies, so they never touch the user's YouTube account.

const { net } = require('electron');

const LIVE_CACHE_MS   = 2 * 60 * 1000;
const BACKOFF_MS      = 10 * 60 * 1000;
const TIMEOUT_MS      = 15 * 1000;
const MAX_CONCURRENT  = 3;
const CHANNEL_ID      = /^UC[\w-]{22}$/;

const liveCache = new Map();   // channelId → { at, result: Promise }
let blockedUntil = 0;
let active = 0;
const waiting = [];

async function withSlot(fn) {
  if (active >= MAX_CONCURRENT) await new Promise((resolve) => waiting.push(resolve));
  else active++;
  try {
    return await fn();
  } finally {
    // Hand the slot straight to the next in line, if any.
    if (waiting.length) waiting.shift()();
    else active--;
  }
}

function fetchPage(url) {
  return withSlot(async () => {
    if (Date.now() < blockedUntil) throw new Error('YouTube is limiting requests');
    const res = await net.fetch(url, {
      credentials: 'omit',
      headers: { 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const html = res.status === 429 ? '' : await res.text();
    // Too many requests, or sent to Google's "unusual traffic" page. (net.fetch
    // doesn't report the address it was redirected to, so go by the content.)
    if (res.status === 429 || (!html.includes('ytInitialData') && /unusual traffic|\/sorry\//.test(html))) {
      blockedUntil = Date.now() + BACKOFF_MS;
      throw new Error('YouTube is limiting requests');
    }
    if (!res.ok) throw new Error(`YouTube returned ${res.status}`);
    return html;
  });
}

// Parses the object literal assigned to `name` in a page's inline script.
function embeddedJson(html, name) {
  const at = html.search(new RegExp(`${name}\\s*=\\s*\\{`));
  if (at < 0) return null;
  const start = html.indexOf('{', at);
  let depth = 0, inString = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

// Every object stored under `key`, anywhere in a nested structure.
function findAll(node, key, out = []) {
  if (!node || typeof node !== 'object') return out;
  for (const [k, v] of Object.entries(node)) {
    if (k === key && v && typeof v === 'object' && !Array.isArray(v)) out.push(v);
    findAll(v, key, out);
  }
  return out;
}

const textOf = (t) => t?.simpleText ?? t?.runs?.map((r) => r.text).join('') ?? '';

function imageOf(holder) {
  const list = holder?.thumbnails;
  const url  = Array.isArray(list) && list.length ? String(list[list.length - 1].url) : '';
  const full = url.startsWith('//') ? 'https:' + url : url;
  return full.startsWith('https://') ? full : '';
}

async function lookUpLive(id) {
  const html   = await fetchPage(`https://www.youtube.com/channel/${id}/live`);
  const video  = embeddedJson(html, 'ytInitialPlayerResponse')?.videoDetails;
  const data   = embeddedJson(html, 'ytInitialData');
  if (!video && !data) throw new Error('Unrecognised YouTube page');

  // A scheduled stream also has videoDetails, but isLive is only set once on air.
  if (video?.isLive && video.channelId === id) {
    const views = findAll(data, 'videoViewCountRenderer')[0];
    return {
      status:  'live',
      videoId: video.videoId,
      title:   video.title || '',
      viewers: textOf(views?.extraShortViewCount),
      name:    video.author || '',
      avatar:  imageOf(findAll(data, 'videoOwnerRenderer')[0]?.thumbnail),
    };
  }
  const meta = findAll(data, 'channelMetadataRenderer')[0];
  return { status: 'offline', name: meta?.title || '', avatar: imageOf(meta?.avatar) };
}

// → { status: 'live' | 'offline' | 'unknown', … }. Never rejects.
function checkLive(id) {
  if (!CHANNEL_ID.test(id)) return Promise.resolve({ status: 'unknown' });
  const cached = liveCache.get(id);
  if (cached && Date.now() - cached.at < LIVE_CACHE_MS) return cached.result;

  const result = lookUpLive(id).catch((err) => {
    console.warn('[youtube] live check failed:', err.message);
    liveCache.delete(id);
    return { status: 'unknown' };
  });
  liveCache.set(id, { at: Date.now(), result });
  return result;
}

// → [{ id, name, handle, subscribers, avatar }], or null if the search failed.
async function findChannels(query) {
  try {
    const params = new URLSearchParams({ search_query: String(query).slice(0, 100), sp: 'EgIQAg==' }); // channels only
    const data   = embeddedJson(await fetchPage(`https://www.youtube.com/results?${params}`), 'ytInitialData');
    if (!data) throw new Error('Unrecognised YouTube page');
    return findAll(data, 'channelRenderer')
      .filter((c) => CHANNEL_ID.test(c.channelId))
      .slice(0, 8)
      .map((c) => {
        // YouTube puts the handle in the subscriber field and vice versa.
        const labels = [textOf(c.subscriberCountText), textOf(c.videoCountText)];
        return {
          id:          c.channelId,
          name:        textOf(c.title),
          handle:      labels.find((l) => l.startsWith('@')) || '',
          subscribers: labels.find((l) => /subscriber/.test(l)) || '',
          avatar:      imageOf(c.thumbnail),
        };
      });
  } catch (err) {
    console.warn('[youtube] channel search failed:', err.message);
    return null;
  }
}

module.exports = { checkLive, findChannels };
