// Two-page book mode: spreads, page turns (click, drag, keys, wheel, swipe),
// page-thickness edges and a synthesized page-turn sound.
import { S, on, emit } from './state.js';
import { F } from './features.js';
import { toast } from './ui.js';

const pagesEl = document.getElementById('pages');
const viewport = document.getElementById('viewport');
let active = false;
let spread = [null, 1];
let busy = false;
let wheelAcc = 0, lastWheelTurn = 0;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const N = () => S.viewer.pages.length;
const pg = n => (n ? S.viewer.pages[n - 1] : null);
const single = () => innerWidth < 760;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export const isBook = () => active;
// Arabic books read right to left: the earlier page sits on the right and pages turn toward the right
const rtl = () => !!(F.rtlBooks && S.doc?.isArabic);

/** look at the first pages' text to tell whether the book is written in Arabic */
export async function detectArabic(pdf) {
  let ar = 0, latin = 0;
  for (let i = 1; i <= Math.min(4, pdf.numPages); i++) {
    try {
      const tc = await (await pdf.getPage(i)).getTextContent();
      for (const it of tc.items) {
        const s = it.str || '';
        ar += (s.match(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
        latin += (s.match(/[A-Za-z]/g) || []).length;
      }
    } catch {}
  }
  return ar > 40 && ar > latin;
}
export function refreshBook() { if (active) { pagesEl.classList.toggle('rtl', rtl()); show(S.viewer.current || 1); } }

function spreadOf(n) {
  n = clamp(n, 1, N());
  if (single()) return [null, n];
  if (n === 1) return [null, 1];
  const l = n % 2 === 0 ? n : n - 1;
  return [l, l + 1 <= N() ? l + 1 : null];
}

// ---------- layout ----------
function layout([l, r]) {
  S.viewer.pages.forEach(p => p.el.classList.remove('in-spread', 'spread-left', 'spread-right', 'spread-single'));
  const L = pg(l), R = pg(r);
  if (single()) {
    R?.el.classList.add('in-spread', 'spread-single');
    pagesEl.classList.remove('only-right', 'only-left', 'rtl');
  } else {
    // visual sides: in a right-to-left book the earlier page is on the right
    const [VL, VR] = rtl() ? [R, L] : [L, R];
    VL?.el.classList.add('in-spread', 'spread-left');
    VR?.el.classList.add('in-spread', 'spread-right');
    pagesEl.classList.toggle('only-right', !VL);
    pagesEl.classList.toggle('only-left', !VR);
  }
  pagesEl.classList.toggle('rtl', rtl());
}

export function show(n) {
  if (!active) return;
  spread = spreadOf(n);
  layout(spread);
  afterShow();
}

function afterShow() {
  const cur = spread[0] || spread[1];
  if (S.viewer.current !== cur) {
    S.viewer.current = cur;
    S.viewer.hooks.onPage?.(cur);
  }
  const last = spread[1] || spread[0];
  S.viewer.hooks.onScroll?.(N() > 1 ? (last - 1) / (N() - 1) : 1);
  updateEdges();
  preload();
  emit('book-show', spread);
}

function preload() {
  const near = [];
  const lo = (spread[0] || spread[1]) - 2, hi = (spread[1] || spread[0]) + 2;
  for (let n = lo; n <= hi; n++) if (n >= 1 && n <= N()) near.push(n);
  near.forEach(n => S.viewer.renderNow(pg(n)));
}

// ---------- page thickness ----------
function updateEdges() {
  const last = spread[1] || spread[0];
  const frac = N() > 1 ? (last - 1) / (N() - 1) : 0;
  const total = clamp(Math.round(N() / 12) + 4, 4, 12);
  const read = Math.round(frac * total), unread = total - read;
  const [left, right] = rtl() ? [unread, read] : [read, unread];
  const dark = document.documentElement.dataset.theme === 'dark';
  const a = dark ? '#30333c' : '#efe9dc', b = dark ? '#24272e' : '#d8cfbb';
  const layers = (k, dir) => Array.from({ length: k }, (_, i) => `${dir * (i + 1) * 1.6}px ${(i + 1) * 0.55}px 0 0 ${i % 2 ? b : a}`).join(',') || 'none';
  pagesEl.style.setProperty('--stackL', layers(left, -1));
  pagesEl.style.setProperty('--stackR', layers(right, 1));
}
new MutationObserver(() => { if (active) updateEdges(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

// ---------- fitting ----------
let dims = null;
export function fit() {
  if (!active || !N()) return;
  if (!dims || dims.doc !== S.doc) {
    let w = 0, h = 0;
    for (const p of S.viewer.pages) { w = Math.max(w, p.w); h = Math.max(h, p.h); }
    dims = { w, h, doc: S.doc };
  }
  const sb = document.body.classList.contains('sb-open') && innerWidth >= 980 ? 330 : 0;
  const availW = viewport.clientWidth - sb - (single() ? 24 : 80);
  const availH = viewport.clientHeight - (single() ? 150 : 170);
  const cols = single() ? 1 : 2;
  const s = clamp(Math.min(availW / (cols * dims.w), availH / dims.h), 0.2, 4);
  S.viewer.fitMode = false;
  S.viewer.setScale(s, null, true);
  pagesEl.style.setProperty('--pw', dims.w * s + 'px');
  show(S.viewer.current || 1);
}

// ---------- snapshot of a page for the turning leaf ----------
function snapshot(n) {
  const p = pg(n);
  const wrap = document.createElement('div');
  wrap.className = 'leaf-page';
  if (!p) return wrap;
  const c = p.el.cloneNode(true);
  c.className = 'pv-page snap rendered';
  c.style.width = '100%';
  c.style.height = '100%';
  c.querySelectorAll('.textLayer, .pnum, .tz, .sel-box, .dogear, .skeleton').forEach(el => el.remove());
  const src = p.canvas, dst = c.querySelector('canvas');
  if (src && dst) {
    dst.width = src.width; dst.height = src.height;
    dst.getContext('2d').drawImage(src, 0, 0);
  }
  wrap.appendChild(c);
  return wrap;
}

function geom(el) {
  return { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight };
}

// ---------- the turning leaf ----------
function buildLeaf(g, origin, frontN, backN) {
  const leaf = document.createElement('div');
  leaf.className = 'leaf';
  Object.assign(leaf.style, { left: g.left + 'px', top: g.top + 'px', width: g.width + 'px', height: g.height + 'px', transformOrigin: origin + ' center' });
  const front = document.createElement('div');
  front.className = 'leaf-face front';
  front.appendChild(snapshot(frontN));
  const back = document.createElement('div');
  back.className = 'leaf-face back';
  back.appendChild(backN ? snapshot(backN) : Object.assign(document.createElement('div'), { className: 'leaf-blank' }));
  front.insertAdjacentHTML('beforeend', `<div class="leaf-shade" style="background:linear-gradient(to ${origin === 'left' ? 'left' : 'right'}, rgba(0,0,0,.25), rgba(0,0,0,0) 60%)"></div>`);
  back.insertAdjacentHTML('beforeend', `<div class="leaf-shade" style="background:linear-gradient(to ${origin === 'left' ? 'right' : 'left'}, rgba(0,0,0,.28), rgba(0,0,0,0) 55%)"></div>`);
  leaf.append(front, back);
  pagesEl.appendChild(leaf);
  return leaf;
}
function setAngle(leaf, a) {
  leaf.style.transform = `perspective(2400px) rotateY(${a}deg)`;
  const t = Math.sin(Math.abs(a) * Math.PI / 180);
  leaf.querySelectorAll('.leaf-shade').forEach(s => { s.style.opacity = t; });
  leaf.style.setProperty('--lift', t);
}
function animateAngle(leaf, from, to, ms) {
  return new Promise(res => {
    const t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / ms);
      setAngle(leaf, from + (to - from) * ease(k));
      if (k < 1) requestAnimationFrame(step); else res();
    };
    requestAnimationFrame(step);
  });
}

function bump(dir) {
  pagesEl.classList.remove('bump-l', 'bump-r');
  void pagesEl.offsetWidth;
  pagesEl.classList.add(dir > 0 ? 'bump-r' : 'bump-l');
  toast(dir > 0 ? 'That’s the last page' : 'That’s the first page', 1400);
}

/**
 * Turn one spread. With a drag gesture the leaf follows the pointer;
 * otherwise it animates on its own.
 */
export async function turn(dir, gesture = null) {
  if (!active || busy) return;
  const cur = spread;
  let target;
  if (dir > 0) {
    const last = cur[1] ?? cur[0];
    if (last >= N()) return bump(1);
    target = spreadOf(last + 1);
  } else {
    const first = cur[0] ?? cur[1];
    if (first <= 1) return bump(-1);
    target = spreadOf(first - 1);
  }
  busy = true;
  const sng = single();
  let frontN, backN, under, srcEl, origin, a0, a1;
  if (sng) {
    // one page: it hinges on its left edge (right edge for Arabic books)
    const side = rtl() ? 1 : -1;
    if (dir > 0) { frontN = cur[1]; backN = null; under = [null, target[1]]; a0 = 0; a1 = 180 * side; }
    else { frontN = target[1]; backN = null; under = [null, cur[1]]; a0 = 180 * side; a1 = 0; }
    srcEl = pg(cur[1]).el; origin = rtl() ? 'right' : 'left';
  } else {
    if (dir > 0) { frontN = cur[1]; backN = target[0]; under = [cur[0], target[1]]; srcEl = pg(cur[1]).el; }
    else { frontN = cur[0]; backN = target[1]; under = [target[0], cur[1]]; srcEl = pg(cur[0]).el; }
    // a leaf on the right half hinges on its left edge and sweeps leftward, and vice versa
    const fromRight = (dir > 0) !== rtl();
    if (fromRight) { origin = 'left'; a0 = 0; a1 = -180; } else { origin = 'right'; a0 = 0; a1 = 180; }
  }
  const need = [frontN, backN].filter(Boolean).map(n => S.viewer.renderNow(pg(n)));
  await Promise.race([Promise.all(need), new Promise(r => setTimeout(r, 1500))]);

  const g = geom(srcEl);
  const leaf = buildLeaf(g, origin, frontN, backN);
  setAngle(leaf, a0);
  layout(under);
  document.body.classList.add('turning');

  let done = true;
  if (gesture) done = await gesture(leaf, a0, a1, g);
  else {
    sound();
    await animateAngle(leaf, a0, a1, sng ? 560 : 720);
  }
  leaf.remove();
  document.body.classList.remove('turning');
  spread = done ? target : cur;
  layout(spread);
  busy = false;
  afterShow();
}

/** pointer-driven turn from a page edge */
function dragTurn(e, dir) {
  const startX = e.clientX, startT = performance.now();
  let moved = false;
  turn(dir, (leaf, a0, a1, g) => new Promise(resolve => {
    const r = leaf.getBoundingClientRect();
    const spineX = a1 < 0 && a0 === 0 ? r.left : r.right;   // forward turns hinge on the left edge
    const W = g.width;
    let a = a0;
    const angleFor = x => {
      if (a0 === 0 && a1 === -180) return -Math.acos(clamp((x - spineX) / W, -1, 1)) * 180 / Math.PI;
      if (a0 === 0 && a1 === 180) return Math.acos(clamp((spineX - x) / W, -1, 1)) * 180 / Math.PI;
      return a1;
    };
    const move = ev => {
      if (ev.pointerId !== e.pointerId) return;
      if (!moved && Math.abs(ev.clientX - startX) < 5) return;
      moved = true;
      a = angleFor(ev.clientX);
      setAngle(leaf, a);
    };
    const up = async ev => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      const dt = performance.now() - startT;
      const progress = Math.abs(a - a0) / 180;
      const flick = moved && dt < 300 && Math.abs(ev.clientX - startX) > 40;
      const complete = !moved || progress > 0.32 || flick;
      if (complete) sound();
      await animateAngle(leaf, a, complete ? a1 : a0, complete ? 420 + (1 - progress) * 300 : 300);
      resolve(complete);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }));
}

// ---------- page-turn sound (synthesized) ----------
let actx = null;
function sound() {
  if (!F.turnSound || S.quranPlaying) return;
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const sr = actx.sampleRate, t = actx.currentTime, dur = 0.85;
    const out = actx.createGain();
    out.gain.value = 0.9;
    out.connect(actx.destination);
    const play = (buf, nodes, at = 0) => {
      const src = actx.createBufferSource(); src.buffer = buf;
      nodes.reduce((a, n) => a.connect(n), src).connect(out);
      src.start(t + at);
    };
    const curve = x => Math.sin(Math.PI * Math.min(1, x)) ** 1.6;   // slow swell in and out

    // 1) the air swoosh of the moving sheet: soft, low, smooth
    const n1 = Math.floor(sr * dur), b1 = actx.createBuffer(1, n1, sr), d1 = b1.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < n1; i++) { lp = lp * 0.9 + (Math.random() * 2 - 1) * 0.1; d1[i] = lp * curve(i / n1) * 3; }
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.5;
    bp.frequency.setValueAtTime(450, t); bp.frequency.linearRampToValueAtTime(900, t + dur * 0.5); bp.frequency.linearRampToValueAtTime(380, t + dur);
    const g1 = actx.createGain(); g1.gain.value = 0.05;
    play(b1, [bp, g1]);

    // 2) paper texture: tiny, sparse fiber crinkles while the page bends
    const b2 = actx.createBuffer(1, n1, sr), d2 = b2.getChannelData(0);
    for (let i = 0; i < n1; i++) {
      const x = i / n1;
      if (Math.random() < 0.0016 * curve(x * 1.1)) {
        const len = Math.floor(sr * (0.0015 + Math.random() * 0.004));
        const amp = 0.25 + Math.random() * 0.75;
        for (let k = 0; k < len && i + k < n1; k++) d2[i + k] += (Math.random() * 2 - 1) * amp * Math.exp(-k / (len * 0.3));
      }
    }
    const hp2 = actx.createBiquadFilter(); hp2.type = 'highpass'; hp2.frequency.value = 1800;
    const lp2 = actx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 5200;
    const g2 = actx.createGain(); g2.gain.value = 0.022;
    play(b2, [hp2, lp2, g2]);

    // 3) the page settling down: a very soft, low brush at the end
    const n3 = Math.floor(sr * 0.12), b3 = actx.createBuffer(1, n3, sr), d3 = b3.getChannelData(0);
    let lp3 = 0;
    for (let i = 0; i < n3; i++) { lp3 = lp3 * 0.94 + (Math.random() * 2 - 1) * 0.06; d3[i] = lp3 * 4 * Math.exp(-i / (n3 * 0.25)); }
    const lpf3 = actx.createBiquadFilter(); lpf3.type = 'lowpass'; lpf3.frequency.value = 320;
    const g3 = actx.createGain(); g3.gain.value = 0.06;
    play(b3, [lpf3, g3], dur * 0.72);

    setTimeout(() => out.disconnect(), (dur + 0.3) * 1000);
  } catch { /* audio unavailable */ }
}

// ---------- enter / exit ----------
export function enterBook() {
  if (active || !S.doc || !N()) return;
  active = true;
  document.body.classList.add('book');
  S.viewer.bookCtl = { show, fit };
  dims = null;
  fit();
}
export function exitBook(silent = false) {
  if (!active) return;
  const cur = S.viewer.current;
  active = false;
  busy = false;
  document.body.classList.remove('book', 'turning');
  pagesEl.classList.remove('only-right', 'only-left');
  pagesEl.querySelectorAll('.leaf').forEach(l => l.remove());
  S.viewer.bookCtl = null;
  S.viewer.pages.forEach(p => p.el.classList.remove('in-spread', 'spread-left', 'spread-right', 'spread-single'));
  if (silent || !S.doc) return;
  S.viewer.setScale(S.viewer.autoScale());
  requestAnimationFrame(() => S.viewer.goTo(cur, { smooth: false }));
}

export function initBook() {
  // turn zones on the outer edges of every page
  on('built', pages => {
    pages.forEach(p => {
      p.el.insertAdjacentHTML('beforeend', '<div class="tz tz-prev" title="Previous page"></div><div class="tz tz-next" title="Next page"></div>');
    });
  });
  pagesEl.addEventListener('pointerdown', e => {
    const tz = e.target.closest('.tz');
    if (!tz || !active || S.tool !== 'read') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    S.inkGesture = true;
    const dir = tz.classList.contains('tz-next') ? 1 : -1;
    if (single() && dir < 0) turn(-1);   // the page comes back from the side, so no drag
    else dragTurn(e, dir);
  });

  addEventListener('keydown', e => {
    if (!active || document.body.dataset.view !== 'reader') return;
    if (e.target.closest?.('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const fwdArrow = rtl() ? 'ArrowLeft' : 'ArrowRight', backArrow = rtl() ? 'ArrowRight' : 'ArrowLeft';
    const next = [fwdArrow, 'PageDown', ' ', ']'].includes(e.key);
    const prev = [backArrow, 'PageUp', '['].includes(e.key);
    if (e.key === 'Home') { e.preventDefault(); show(1); return; }
    if (e.key === 'End') { e.preventDefault(); show(N()); return; }
    if (!next && !prev) return;
    if (document.querySelector('.sel-box') && e.key.startsWith('Arrow')) return; // arrows nudge a selected drawing
    e.preventDefault();
    e.stopImmediatePropagation();
    turn(next ? 1 : -1);
  }, true);

  viewport.addEventListener('wheel', e => {
    if (!active || e.ctrlKey || e.metaKey) return;
    if (viewport.scrollHeight > viewport.clientHeight + 4) return;   // zoomed in: scroll normally
    e.preventDefault();
    const now = performance.now();
    wheelAcc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(wheelAcc) > 60 && now - lastWheelTurn > 420 && !busy) {
      turn(Math.sign(wheelAcc));
      wheelAcc = 0;
      lastWheelTurn = now;
    }
  }, { passive: false });

  let touch = null;
  viewport.addEventListener('touchstart', e => {
    if (!active || e.touches.length !== 1 || S.tool !== 'read') { touch = null; return; }
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() };
  }, { passive: true });
  viewport.addEventListener('touchend', e => {
    if (!touch || !active) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touch.x, dy = t.clientY - touch.y;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 60 && performance.now() - touch.t < 600 && !getSelection().toString()) turn((dx < 0) !== rtl() ? 1 : -1);
    touch = null;
  }, { passive: true });

  addEventListener('resize', () => { if (active) fit(); });
}
