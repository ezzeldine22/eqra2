// Small UI helpers: toast, anchored popovers, theme.
import { prefs } from './store.js';
import { t as tr } from './i18n.js';

const $ = sel => document.querySelector(sel);
export { $ };

let toastT;
export function toast(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = tr(msg);
  el.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- popovers ----------
const openPops = new Set();
export function togglePopover(pop, anchor, force) {
  const show = force ?? pop.hidden;
  closePopovers(pop);
  if (!show) { pop.hidden = true; anchor?.classList.remove('open'); openPops.delete(pop); return; }
  pop.hidden = false;
  openPops.add(pop);
  anchor?.classList.add('open');
  pop._anchor = anchor;
  placeAbove(pop, anchor);
}
export function placeAbove(pop, anchor) {
  if (!anchor || window.innerWidth <= 720) { pop.style.left = ''; pop.style.top = ''; pop.style.bottom = ''; return; }
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  const left = Math.min(window.innerWidth - w - 12, Math.max(12, r.left + r.width / 2 - w / 2));
  pop.style.left = left + 'px';
  // open above the button, or below it when there isn't room (top bar buttons)
  pop.style.top = (r.top - h - 14 < 12 ? Math.min(innerHeight - h - 12, r.bottom + 10) : r.top - h - 14) + 'px';
  pop.style.bottom = 'auto';
}
export function closePopovers(except) {
  for (const p of openPops) {
    if (p === except) continue;
    p.hidden = true;
    p._anchor?.classList.remove('open');
    openPops.delete(p);
  }
}
document.addEventListener('pointerdown', e => {
  for (const p of openPops) {
    if (p.contains(e.target) || p._anchor?.contains(e.target)) continue;
    p.hidden = true;
    p._anchor?.classList.remove('open');
    openPops.delete(p);
  }
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !openPops.size) return;
  const inside = [...openPops].some(p => p.contains(document.activeElement));
  closePopovers();
  if (inside) document.activeElement.blur();
  if (inside || e.target.matches?.('input[type="checkbox"]')) e.stopPropagation();
}, true);

// ---------- theme ----------
const THEMES = ['light', 'sepia', 'dark'];
const THEME_ICON = { light: 'ti-sun', sepia: 'ti-coffee', dark: 'ti-moon-stars' };
const THEME_NAME = { light: 'Light', sepia: 'Sepia', dark: 'Dark' };
export function currentTheme() { return document.documentElement.dataset.theme || 'light'; }
export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  prefs.set('theme', t);
  try { localStorage.setItem('lumen.theme', t); } catch {}
  document.querySelectorAll('#btn-theme i, #lib-theme i').forEach(i => { i.className = 'ti ' + THEME_ICON[t]; });
}
export function cycleTheme() {
  const t = THEMES[(THEMES.indexOf(currentTheme()) + 1) % THEMES.length];
  setTheme(t);
  toast(`${THEME_NAME[t]} theme`);
}
export function initTheme() {
  let t = currentTheme();
  try { t = localStorage.getItem('lumen.theme') || t; } catch {}
  if (!THEMES.includes(t)) t = 'light';
  setTheme(t);
}

// ---------- safe values for HTML/SVG templates (defense in depth for stored data) ----------
export const safeColor = (c, fallback = '#1b1f2a') => (typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c) ? c : fallback);
export const safeNum = (v, fallback = 0) => (Number.isFinite(+v) ? +v : fallback);
export const safeId = v => String(v ?? '').replace(/[^\w-]/g, '');

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function timeAgo(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return tr('just now');
  if (s < 3600) return tr('{n} min ago', { n: Math.round(s / 60) });
  if (s < 86400) return tr('{n} h ago', { n: Math.round(s / 3600) });
  const d = Math.round(s / 86400);
  if (d === 1) return tr('yesterday');
  if (d < 30) return tr('{n} days ago', { n: d });
  return new Date(ts).toLocaleDateString();
}

export function downloadText(name, text, type = 'text/markdown') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
