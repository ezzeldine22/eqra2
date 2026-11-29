// Quran recitation player (audio from mp3quran.net, free, no key needed).
// It always plays on its own: starting it pauses the ambience, and starting ambience pauses it.
import { S, on, emit } from './state.js';
import { prefs } from './store.js';
import { $, toast, escapeHtml, safeNum } from './ui.js';
import { t, isAr } from './i18n.js';

const API = 'https://www.mp3quran.net/api/v3';
// well-known reciters, shown first (mp3quran reciter ids)
const FEATURED = [123, 51, 54, 118, 112, 102, 30, 92, 5, 31, 4, 86, 74, 62, 106, 81];
const CACHE_DAYS = 7;

const audio = new Audio();
audio.preload = 'none';
let reciters = [];          // [{ id, name, server, surahs:Set }]
let suwar = [];             // [{ id, name }]
let loaded = null;
const cfg = { reciter: 123, surah: 1, vol: 70, auto: true, mini: true, ...prefs.get('quran', {}) };
let dismissed = false;   // the small player was closed until the next play

// ---------- data ----------
async function cachedJSON(url, key) {
  const c = prefs.get(key, null);
  if (c && Date.now() - c.at < CACHE_DAYS * 864e5) return c.data;
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const data = await r.json();
  prefs.set(key, { at: Date.now(), data });
  return data;
}

function isAudioServer(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === 'mp3quran.net' || u.hostname.endsWith('.mp3quran.net'));
  } catch { return false; }
}

function pickMoshaf(list) {
  const hafs = m => /حفص|hafs/i.test(m.name);
  const murattal = m => /مرتل|murattal/i.test(m.name);
  return list.find(m => hafs(m) && murattal(m) && m.surah_total === 114)
    || list.filter(hafs).sort((a, b) => b.surah_total - a.surah_total)[0]
    || [...list].sort((a, b) => b.surah_total - a.surah_total)[0];
}

function load() {
  if (loaded) return loaded;
  const lang = isAr() ? 'ar' : 'eng';
  setStatus(t('Loading reciters…'));
  loaded = Promise.all([
    cachedJSON(`${API}/reciters?language=${lang}`, 'q-reciters-' + lang),
    cachedJSON(`${API}/suwar?language=${lang}`, 'q-suwar-' + lang),
  ]).then(([r, s]) => {
    // treat the API as untrusted: numeric ids, text names, and audio only from mp3quran.net over https
    reciters = (r.reciters || []).map(x => {
      const m = pickMoshaf(x.moshaf || []);
      const id = safeNum(x.id, NaN);
      if (!m || !Number.isInteger(id) || !isAudioServer(m.server)) return null;
      return { id, name: String(x.name || '').trim(), server: m.server, surahs: new Set(String(m.surah_list).split(',').map(Number)) };
    }).filter(Boolean);
    suwar = (s.suwar || []).map(x => ({ id: safeNum(x.id, NaN), name: String(x.name || '').trim() }))
      .filter(x => Number.isInteger(x.id) && x.id >= 1 && x.id <= 114);
    buildSelects();
    setStatus(t('Plays on its own. Other sounds pause while it plays.'));
  }).catch(err => {
    console.warn('quran', err);
    loaded = null;
    setStatus(`${t('Couldn’t load the reciters. Check your connection and try again.')} <button class="text-btn" id="q-retry">${t('Try again')}</button>`, true);
    $('#q-retry')?.addEventListener('click', load);
  });
  return loaded;
}

function setStatus(html, isHtml = false) {
  const el = $('#q-status');
  if (isHtml) el.innerHTML = html; else el.textContent = html;
}

function buildSelects() {
  const byId = new Map(reciters.map(r => [r.id, r]));
  const featured = FEATURED.map(id => byId.get(id)).filter(Boolean);
  const rest = reciters.filter(r => !FEATURED.includes(r.id)).sort((a, b) => a.name.localeCompare(b.name, isAr() ? 'ar' : 'en'));
  const opt = r => `<option value="${r.id}">${escapeHtml(r.name)}</option>`;
  $('#q-reciter').innerHTML =
    `<optgroup label="${t('Famous reciters')}">${featured.map(opt).join('')}</optgroup>` +
    `<optgroup label="${t('All reciters')}">${rest.map(opt).join('')}</optgroup>`;
  if (!byId.has(cfg.reciter)) cfg.reciter = featured[0]?.id || reciters[0]?.id;
  $('#q-reciter').value = cfg.reciter;
  buildSurahs();
}
function buildSurahs() {
  const r = current();
  const list = suwar.filter(s => !r || r.surahs.has(s.id));
  $('#q-surah').innerHTML = list.map(s => `<option value="${s.id}">${s.id}. ${escapeHtml(s.name)}</option>`).join('');
  if (!list.some(s => s.id === cfg.surah)) cfg.surah = list[0]?.id || 1;
  $('#q-surah').value = cfg.surah;
}
const current = () => reciters.find(r => r.id === cfg.reciter);
const surahName = id => suwar.find(s => s.id === id)?.name || id;
function save() { prefs.set('quran', cfg); }

// ---------- playback ----------
function srcFor(r, n) { return r.server + String(n).padStart(3, '0') + '.mp3'; }

async function play() {
  await load();
  const r = current();
  if (!r) return;
  const src = srcFor(r, cfg.surah);
  if (audio.src !== src) { audio.src = src; audio.currentTime = 0; }
  audio.volume = cfg.vol / 100;
  try {
    await audio.play();
  } catch (err) {
    if (err?.name !== 'AbortError') toast(t('Couldn’t play this recitation. Check your connection.'));
  }
}
export function pauseQuran() { if (!audio.paused) audio.pause(); }
export const isQuranPlaying = () => !audio.paused;

function step(dir) {
  const r = current();
  const ids = suwar.filter(s => !r || r.surahs.has(s.id)).map(s => s.id);
  const i = ids.indexOf(cfg.surah);
  const next = ids[i + dir];
  if (!next) return false;
  cfg.surah = next;
  $('#q-surah').value = next;
  save();
  const wasPlaying = !audio.paused || audio.ended;
  audio.src = srcFor(r, next);
  if (wasPlaying) play(); else renderState();
  return true;
}

function fmt(s) {
  if (!isFinite(s)) return '0:00';
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
}

function renderState() {
  const playing = !audio.paused;
  S.quranPlaying = playing;
  const btn = $('#q-play');
  btn.innerHTML = `<i class="ti ${playing ? 'ti-player-pause' : 'ti-player-play'}"></i>`;
  btn.setAttribute('aria-label', t(playing ? 'Pause' : 'Play'));
  btn.classList.toggle('on', playing);
  $('#quran-sec').classList.toggle('playing', playing);
  const r = current();
  $('#q-now').textContent = r ? `${t('Surah {name}', { name: surahName(cfg.surah) })} · ${r.name}` : '';
  renderMini(playing, r);
  updateMediaSession();
}

// ---------- the small player shown while reading ----------
function renderMini(playing, r) {
  const mini = $('#q-mini');
  const started = !!audio.src && (playing || audio.currentTime > 0);
  mini.hidden = !(cfg.mini && started && !dismissed);
  if (mini.hidden) return;
  const btn = $('#qm-play');
  btn.innerHTML = `<i class="ti ${playing ? 'ti-player-pause' : 'ti-player-play'}"></i>`;
  btn.setAttribute('aria-label', t(playing ? 'Pause' : 'Play'));
  mini.classList.toggle('playing', playing);
  $('#qm-title').textContent = t('Surah {name}', { name: surahName(cfg.surah) });
  $('#qm-sub').textContent = r?.name || '';
}
function renderTime() {
  const d = audio.duration, c = audio.currentTime;
  const seek = $('#q-seek');
  if (!seek.matches(':active')) seek.value = d ? Math.round((c / d) * 1000) : 0;
  $('#q-time').textContent = `${fmt(c)} / ${fmt(d)}`;
  const ms = $('#qm-seek');
  if (!ms.matches(':active')) ms.value = seek.value;
  ms.style.setProperty('--p', (seek.value / 10) + '%');
}

function updateMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const r = current();
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t('Surah {name}', { name: surahName(cfg.surah) }),
      artist: r?.name || '',
      album: t('Quran recitation'),
    });
    navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
  } catch {}
}

// ---------- init ----------
export function initQuran() {
  const pop = $('#focus-pop');
  new MutationObserver(() => { if (!pop.hidden) load(); }).observe(pop, { attributes: true, attributeFilter: ['hidden'] });

  $('#q-vol').value = cfg.vol;
  $('#q-auto').checked = cfg.auto;
  $('#q-mini-opt').checked = cfg.mini;
  $('#q-play').addEventListener('click', () => (audio.paused ? play() : audio.pause()));
  $('#q-prev').addEventListener('click', () => step(-1));
  $('#q-next').addEventListener('click', () => step(1));
  $('#q-reciter').addEventListener('change', e => {
    cfg.reciter = +e.target.value;
    const wasPlaying = !audio.paused;
    buildSurahs();
    save();
    audio.src = srcFor(current(), cfg.surah);
    if (wasPlaying) play(); else renderState();
  });
  $('#q-surah').addEventListener('change', e => {
    cfg.surah = +e.target.value;
    save();
    const wasPlaying = !audio.paused;
    audio.src = srcFor(current(), cfg.surah);
    if (wasPlaying) play(); else renderState();
  });
  $('#q-vol').addEventListener('input', e => { cfg.vol = +e.target.value; audio.volume = cfg.vol / 100; save(); });
  $('#q-auto').addEventListener('change', e => { cfg.auto = e.target.checked; save(); });
  $('#q-mini-opt').addEventListener('change', e => { cfg.mini = e.target.checked; dismissed = false; save(); renderState(); });

  // small player controls
  $('#qm-play').addEventListener('click', () => (audio.paused ? play() : audio.pause()));
  $('#qm-prev').addEventListener('click', () => step(-1));
  $('#qm-next').addEventListener('click', () => step(1));
  $('#qm-close').addEventListener('click', () => { audio.pause(); dismissed = true; renderState(); });
  $('#qm-seek').addEventListener('input', e => {
    if (audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration;
  });
  const openPanel = () => { if (document.body.dataset.view === 'reader') $('#btn-focus').click(); };
  $('#qm-open').addEventListener('click', openPanel);
  $('#qm-open').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel(); } });
  $('#q-seek').addEventListener('input', e => {
    if (audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration;
  });

  audio.addEventListener('play', () => { dismissed = false; emit('quran-play'); renderState(); });
  audio.addEventListener('pause', () => { emit('quran-stop'); renderState(); });
  audio.addEventListener('timeupdate', renderTime);
  audio.addEventListener('loadedmetadata', renderTime);
  audio.addEventListener('ended', () => { if (!(cfg.auto && step(1))) renderState(); });
  audio.addEventListener('error', () => {
    if (!audio.src) return;
    toast(t('Couldn’t play this recitation. Check your connection.'));
    renderState();
  });

  // ambience asked to play: the Quran steps aside
  on('quran-pause-request', () => { if (!audio.paused) { audio.pause(); toast(t('Quran paused')); } });

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.setActionHandler('play', () => play());
      navigator.mediaSession.setActionHandler('pause', () => audio.pause());
      navigator.mediaSession.setActionHandler('nexttrack', () => step(1));
      navigator.mediaSession.setActionHandler('previoustrack', () => step(-1));
    } catch {}
  }
  renderState();
  renderTime();
}
