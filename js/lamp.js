// Desk lamp: a beam that follows your eyes (mouse, keys or touch) with gentle inertia.
import { prefs } from './store.js';
import { toast } from './ui.js';

const $ = s => document.querySelector(s);
const lamp = $('#lamp');
const cfg = prefs.get('lamp', { style: 'strip', size: 150, warm: 30, dim: 82 });

let on = false;
let target = { x: innerWidth / 2, y: innerHeight * 0.42 };
let pos = { ...target };
let raf = 0;
let lastPointer = 0;

function warmRGB(v) {
  // 0 = candle, 100 = cool daylight
  const stops = [[255, 150, 70], [255, 196, 120], [255, 236, 200], [225, 236, 255]];
  const t = (v / 100) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(t));
  const f = t - i;
  return stops[i].map((c, k) => Math.round(c + (stops[i + 1][k] - c) * f)).join(',');
}

function apply() {
  lamp.dataset.style = cfg.style;
  lamp.style.setProperty('--lh', cfg.size + 'px');
  lamp.style.setProperty('--dim', (cfg.dim / 100).toFixed(2));
  lamp.style.setProperty('--warm', warmRGB(cfg.warm));
  $('#lamp-size').value = cfg.size;
  $('#lamp-warm').value = cfg.warm;
  $('#lamp-dim').value = cfg.dim;
  document.querySelectorAll('#lamp-style button').forEach(b => b.classList.toggle('active', b.dataset.style === cfg.style));
  prefs.set('lamp', cfg);
}

function tick() {
  const k = 0.2;
  pos.x += (target.x - pos.x) * k;
  pos.y += (target.y - pos.y) * k;
  lamp.style.setProperty('--lx', pos.x.toFixed(1) + 'px');
  lamp.style.setProperty('--ly', pos.y.toFixed(1) + 'px');
  if (Math.abs(target.x - pos.x) > 0.3 || Math.abs(target.y - pos.y) > 0.3) raf = requestAnimationFrame(tick);
  else raf = 0;
}
function kick() { if (!raf && on) raf = requestAnimationFrame(tick); }

export function isLampOn() { return on; }
export function setLamp(v) {
  on = v ?? !on;
  document.body.classList.toggle('lamp-on', on);
  const b = $('#btn-lamp');
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', on);
  if (on) {
    pos = { ...target };
    lamp.style.setProperty('--lx', pos.x + 'px');
    lamp.style.setProperty('--ly', pos.y + 'px');
  }
  prefs.set('lampOn', on);
}

/** move the beam by n "lines"; scrolls the page when the beam reaches an edge */
export function nudgeLamp(dir, viewport) {
  const step = cfg.style === 'strip' ? Math.max(22, cfg.size * 0.42) : Math.max(30, cfg.size * 0.5);
  const top = 90, bottom = innerHeight - 90;
  let y = target.y + dir * step;
  if (y > bottom) { viewport.scrollBy({ top: y - bottom + step, behavior: 'smooth' }); y = bottom - step; }
  if (y < top) { viewport.scrollBy({ top: y - top - step, behavior: 'smooth' }); y = top + step; }
  target.y = y;
  kick();
}

export function initLamp() {
  apply();
  window.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    lastPointer = performance.now();
    target.x = e.clientX; target.y = e.clientY;
    kick();
  }, { passive: true });

  // touch: drag anywhere with one finger to aim
  window.addEventListener('touchmove', e => {
    if (!on || e.touches.length !== 1) return;
    target.x = e.touches[0].clientX; target.y = e.touches[0].clientY - 60;
    kick();
  }, { passive: true });

  $('#lamp-size').addEventListener('input', e => { cfg.size = +e.target.value; apply(); });
  $('#lamp-warm').addEventListener('input', e => { cfg.warm = +e.target.value; apply(); });
  $('#lamp-dim').addEventListener('input', e => { cfg.dim = +e.target.value; apply(); });
  document.querySelectorAll('#lamp-style button').forEach(b => b.addEventListener('click', () => {
    cfg.style = b.dataset.style; apply();
  }));
  addEventListener('resize', () => { target.x = Math.min(target.x, innerWidth); target.y = Math.min(target.y, innerHeight); kick(); });
}

export function lampHint() {
  if (!prefs.get('lampHinted', false)) {
    toast('Move your mouse to aim the lamp. Use the arrow keys to move it line by line.', 4200);
    prefs.set('lampHinted', true);
  }
}
