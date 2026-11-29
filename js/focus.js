// Focus tools: generated ambient sounds (no audio files), a Pomodoro timer and zen mode.
import { t } from './i18n.js';
import { prefs } from './store.js';
import { $, toast } from './ui.js';
import { S, on, emit } from './state.js';

// ================= ambience (Web Audio synthesis) =================
const SOUNDS = [
  // boost evens out how loud each generated sound is at the same slider position
  { id: 'rain', name: 'Soft rain', icon: 'ti-cloud-rain', boost: 2 },
  { id: 'cafe', name: 'Quiet café', icon: 'ti-coffee', boost: 5.5 },
  { id: 'fire', name: 'Fireplace', icon: 'ti-flame', boost: 1.8 },
  { id: 'waves', name: 'Ocean waves', icon: 'ti-ripple', boost: 2.7 },
];
let ctx = null, master = null;
const live = {};
const vols = prefs.get('soundVols', { rain: 55, cafe: 45, fire: 50, waves: 50 });

const level = id => (vols[id] / 100) * 0.9 * SOUNDS.find(x => x.id === id).boost;

function audio() {
  if (!ctx) {
    // iPhone: play through the media channel so the silent switch doesn't mute the sounds
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.9;
    // gentle limiter so several sounds together never distort
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10; limiter.knee.value = 8; limiter.ratio.value = 6;
    limiter.attack.value = 0.005; limiter.release.value = 0.25;
    master.connect(limiter);
    limiter.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
const bufCache = new Map();
function noiseBuffer(type = 'white', seconds = 4) {
  const key = type + seconds;
  if (seconds < 0.5 && bufCache.has(key)) return bufCache.get(key);
  const b = makeNoise(type, seconds);
  if (seconds < 0.5) bufCache.set(key, b);
  return b;
}
function makeNoise(type, seconds) {
  const len = ctx.sampleRate * seconds;
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else if (type === 'pink') {
        b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.16;
      } else d[i] = w;
    }
  }
  return buf;
}
function loop(buf) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; }
function filt(type, freq, q = 0.7) { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; }
function gain(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes[nodes.length - 1]; }

function makeSound(id) {
  const out = gain(0);
  out.connect(master);
  const timers = [];
  const stopFns = [];
  if (id === 'rain') {
    const s1 = loop(noiseBuffer('pink'));
    chain(s1, filt('highpass', 500), filt('lowpass', 7000), gain(0.9), out);
    const s2 = loop(noiseBuffer('white', 3));
    chain(s2, filt('bandpass', 3200, 0.6), gain(0.08), out);
    // occasional heavier drops
    const drops = () => {
      const t = ctx.currentTime;
      const o = ctx.createBufferSource(); o.buffer = noiseBuffer('white', 0.05);
      const g = gain(0); const f = filt('bandpass', 1500 + Math.random() * 2500, 4);
      chain(o, f, g, out);
      g.gain.setValueAtTime(0.06 + Math.random() * 0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.start(t); o.stop(t + 0.06);
      timers.push(setTimeout(drops, 40 + Math.random() * 180));
    };
    drops();
    stopFns.push(() => { s1.stop(); s2.stop(); });
  } else if (id === 'cafe') {
    const s1 = loop(noiseBuffer('brown', 5));
    const murmur = chain(s1, filt('bandpass', 420, 0.5), filt('lowpass', 1100), gain(0.9));
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.23;
    const lg = gain(0.35); lfo.connect(lg);
    const mg = gain(0.6); lg.connect(mg.gain); murmur.connect(mg); mg.connect(out); lfo.start();
    const s2 = loop(noiseBuffer('pink', 4));
    chain(s2, filt('bandpass', 1800, 1.2), gain(0.05), out);
    const clink = () => {
      const t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 2200 + Math.random() * 2400;
      const g = gain(0); chain(o, g, out);
      g.gain.setValueAtTime(0.025 + Math.random() * 0.03, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      o.start(t); o.stop(t + 0.45);
      timers.push(setTimeout(clink, 2500 + Math.random() * 7000));
    };
    timers.push(setTimeout(clink, 1500));
    stopFns.push(() => { s1.stop(); s2.stop(); lfo.stop(); });
  } else if (id === 'fire') {
    const s1 = loop(noiseBuffer('brown', 5));
    chain(s1, filt('lowpass', 420), gain(1.1), out);
    const crackle = () => {
      const t = ctx.currentTime;
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const o = ctx.createBufferSource(); o.buffer = noiseBuffer('white', 0.03);
        const g = gain(0); const f = filt('highpass', 1200 + Math.random() * 3000);
        chain(o, f, g, out);
        const tt = t + i * 0.025;
        g.gain.setValueAtTime(0.08 + Math.random() * 0.22, tt); g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.02 + Math.random() * 0.03);
        o.start(tt); o.stop(tt + 0.06);
      }
      timers.push(setTimeout(crackle, 60 + Math.random() * 420));
    };
    crackle();
    stopFns.push(() => s1.stop());
  } else if (id === 'waves') {
    const s1 = loop(noiseBuffer('pink', 6));
    const f = filt('lowpass', 600);
    const g = gain(0.2);
    chain(s1, f, g, out);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.085;
    const lg = gain(0.5); lfo.connect(lg); lg.connect(g.gain);
    const lf = gain(500); lfo.connect(lf); lf.connect(f.frequency);
    lfo.start();
    stopFns.push(() => { s1.stop(); lfo.stop(); });
  }
  return { out, stop() { timers.forEach(clearTimeout); stopFns.forEach(fn => { try { fn(); } catch {} }); } };
}

function setSound(id, onOff) {
  audio();
  const btn = document.querySelector(`.sound [data-snd="${id}"]`);
  if (onOff && !live[id]) {
    if (S.quranPlaying) emit('quran-pause-request');   // the Quran always plays alone
    const s = makeSound(id);
    live[id] = s;
    s.out.gain.setValueAtTime(0.0001, ctx.currentTime);
    s.out.gain.linearRampToValueAtTime(level(id), ctx.currentTime + 1.2);
  } else if (!onOff && live[id]) {
    const s = live[id];
    delete live[id];
    s.out.gain.cancelScheduledValues(ctx.currentTime);
    s.out.gain.setValueAtTime(s.out.gain.value, ctx.currentTime);
    s.out.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8);
    setTimeout(() => { s.stop(); s.out.disconnect(); }, 900);
  }
  btn?.classList.toggle('on', !!live[id]);
  btn?.setAttribute('aria-pressed', !!live[id]);
  updateFocusBtn();
}
export function stopAmbience() { Object.keys(live).forEach(id => setSound(id, false)); }

function buildSounds() {
  $('#sounds').innerHTML = SOUNDS.map(s => `
    <div class="sound">
      <button data-snd="${s.id}" aria-label="${t(s.name)}" aria-pressed="false"><i class="ti ${s.icon}"></i></button>
      <div class="snd-body"><span class="snd-name" data-snd-name="${s.id}">${t(s.name)}</span><input type="range" min="0" max="100" step="1" value="${vols[s.id]}" data-vol="${s.id}" aria-label="${t('{name} volume', { name: t(s.name) })}"></div>
    </div>`).join('');
  $('#sounds').addEventListener('click', e => {
    // the icon or the name toggles the sound
    const b = e.target.closest('[data-snd], [data-snd-name]');
    if (!b) return;
    const id = b.dataset.snd || b.dataset.sndName;
    setSound(id, !live[id]);
  });
  $('#sounds').addEventListener('input', e => {
    const id = e.target.dataset.vol;
    if (!id) return;
    vols[id] = +e.target.value;
    prefs.set('soundVols', vols);
    if (live[id]) live[id].out.gain.setTargetAtTime(level(id), ctx.currentTime, 0.1);
    else if (vols[id] > 0) setSound(id, true);   // moving the slider of a silent sound turns it on
  });
}

// ================= pomodoro =================
const pomo = { len: prefs.get('pomoLen', 25), mode: 'focus', remaining: 0, running: false, t: null, end: 0 };
pomo.remaining = pomo.len * 60;

function fmt(s) { s = Math.max(0, Math.round(s)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
function renderPomo() {
  $('#pomo-time').textContent = fmt(pomo.remaining);
  $('#pomo-mode').textContent = t(pomo.mode === 'focus' ? 'Focus session' : 'Short break. Rest your eyes.');
  $('#pomo-start').innerHTML = pomo.running ? `<i class="ti ti-player-pause"></i> ${t('Pause')}` : `<i class="ti ti-player-play"></i> ${t(pomo.remaining < (pomo.mode === 'focus' ? pomo.len : 5) * 60 ? 'Resume' : 'Start')}`;
  const chip = $('#pomo-chip');
  chip.hidden = !pomo.running && pomo.remaining === (pomo.mode === 'focus' ? pomo.len : 5) * 60;
  chip.querySelector('span').textContent = fmt(pomo.remaining);
  chip.querySelector('i').className = 'ti ' + (pomo.mode === 'focus' ? 'ti-hourglass' : 'ti-cup');
  document.querySelectorAll('#pomo-len button').forEach(b => b.classList.toggle('active', +b.dataset.min === pomo.len));
  updateFocusBtn();
}
function chime() {
  if (S.quranPlaying) return;   // never interrupt the recitation
  audio();
  const t = ctx.currentTime;
  [659.25, 880, 1318.5].forEach((f, i) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = gain(0); chain(o, g, master);
    const tt = t + i * 0.18;
    g.gain.setValueAtTime(0, tt); g.gain.linearRampToValueAtTime(0.18, tt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, tt + 1.6);
    o.start(tt); o.stop(tt + 1.7);
  });
}
function tickPomo() {
  pomo.remaining = (pomo.end - Date.now()) / 1000;
  if (pomo.remaining <= 0) {
    chime();
    if (pomo.mode === 'focus') { pomo.mode = 'break'; pomo.remaining = 5 * 60; toast('Focus session done. Take a 5 minute break.', 5000); }
    else { pomo.mode = 'focus'; pomo.remaining = pomo.len * 60; toast('Break over. Back to reading.', 4000); }
    pomo.end = Date.now() + pomo.remaining * 1000;
  }
  renderPomo();
}
function togglePomo() {
  if (pomo.running) { clearInterval(pomo.t); pomo.running = false; }
  else { audio(); pomo.end = Date.now() + pomo.remaining * 1000; pomo.t = setInterval(tickPomo, 500); pomo.running = true; }
  renderPomo();
}
function resetPomo() {
  clearInterval(pomo.t); pomo.running = false; pomo.mode = 'focus'; pomo.remaining = pomo.len * 60; renderPomo();
}

function updateFocusBtn() {
  const active = Object.keys(live).length || pomo.running;
  $('#btn-focus').classList.toggle('active-dot', !!active);
  let dot = $('#btn-focus .dot');
  if (active && !dot) { dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = 'var(--gold)'; $('#btn-focus').appendChild(dot); }
  if (!active && dot) dot.remove();
}

// ================= zen =================
let peekT;
export function toggleZen(force) {
  const on = force ?? !document.body.classList.contains('zen');
  document.body.classList.toggle('zen', on);
  if (on) {
    document.documentElement.requestFullscreen?.().catch(() => {});
    toast('Zen mode. Move the mouse to the top or bottom edge to see controls. Press Z to exit.', 3600);
  } else if (document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => {});
  }
}

export function initFocus() {
  buildSounds();
  on('quran-play', () => {
    stopAmbience();
    $('#sounds').classList.add('paused-for-quran');
  });
  on('quran-stop', () => $('#sounds').classList.remove('paused-for-quran'));
  renderPomo();
  $('#pomo-start').addEventListener('click', togglePomo);
  $('#pomo-reset').addEventListener('click', resetPomo);
  $('#pomo-chip').addEventListener('click', togglePomo);
  document.querySelectorAll('#pomo-len button').forEach(b => b.addEventListener('click', () => {
    pomo.len = +b.dataset.min; prefs.set('pomoLen', pomo.len);
    if (!pomo.running && pomo.mode === 'focus') pomo.remaining = pomo.len * 60;
    renderPomo();
  }));
  window.addEventListener('pointermove', e => {
    if (!document.body.classList.contains('zen')) return;
    const nearEdge = e.clientY < 90 || e.clientY > innerHeight - 110;
    if (nearEdge) {
      document.body.classList.add('zen-peek');
      clearTimeout(peekT);
      peekT = setTimeout(() => document.body.classList.remove('zen-peek'), 2200);
    }
  }, { passive: true });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && document.body.classList.contains('zen')) document.body.classList.remove('zen', 'zen-peek');
  });
}
export function stopAllSounds() { Object.keys(live).forEach(id => setSound(id, false)); }
