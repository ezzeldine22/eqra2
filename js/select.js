// Select finished drawings (pen, marker, shapes) with the pointer tool:
// click to select, drag to move, corner handles to resize, top handle to rotate,
// plus recolor, rotate 90°, duplicate and delete. Everything is undoable.
import { t } from './i18n.js';
import { S, on, uid, pageItems, addItems, removeItems, updateItem, INK_COLORS, MARKER_COLORS } from './state.js';
import { samplePoints, itemSvg, geomBBox, centerOf, rotatePoint, toLocal } from './ink.js';
import { $, toast } from './ui.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
let sel = null;          // { page, id }
let box = null;          // selection box element
const menu = $('#inkmenu');

const isDrawing = it => it && it.t !== 'text';
const r2 = n => Math.round(n * 100) / 100;

// ---------- geometry ----------
function pad(it) { return (it.t === 'hl' ? it.w / 2 : (it.w || 1) * 1.2) + 4; }

/** geometry fields after mapping every point through f */
function mapped(it, f) {
  if (it.t === 'shape') {
    const [a, b] = f(it.x1, it.y1), [c, d] = f(it.x2, it.y2);
    return { x1: r2(a), y1: r2(b), x2: r2(c), y2: r2(d) };
  }
  return { pts: it.pts.map(([x, y, pr]) => { const [a, b] = f(x, y); return [r2(a), r2(b), pr]; }) };
}
function geomOf(it) {
  const g = it.t === 'shape' ? { x1: it.x1, y1: it.y1, x2: it.x2, y2: it.y2 } : { pts: it.pts };
  g.rot = it.rot || 0;
  return g;
}

export function hitTest(p, pt) {
  const tol = 9 / S.viewer.scale;
  const items = pageItems(p.n);
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (!isDrawing(it)) continue;
    const r = tol + (it.t === 'hl' ? it.w / 2 : (it.w || 1));
    const [lx, ly] = toLocal(it, pt.x, pt.y);
    if (samplePoints(it).some(([x, y]) => (x - lx) ** 2 + (y - ly) ** 2 < r * r)) return it;
  }
  return null;
}

// ---------- selection ----------
function current() {
  if (!sel) return null;
  return pageItems(sel.page).find(i => i.id === sel.id) || null;
}
export function select(page, id) {
  sel = { page, id };
  drawBox();
}
export function deselect() {
  sel = null;
  box?.remove();
  box = null;
  menu.hidden = true;
}

function drawBox(it = current()) {
  const p = sel && S.viewer.pages[sel.page - 1];
  if (!it || !p) { deselect(); return; }
  if (!box || box.parentNode !== p.ov) {
    box?.remove();
    box = document.createElement('div');
    box.className = 'sel-box';
    box.innerHTML = ['nw', 'ne', 'sw', 'se'].map(h => `<span class="h ${h}" data-h="${h}"></span>`).join('')
      + `<span class="rot-stem"></span><span class="rot" title="${t('Drag to rotate. Hold Shift to snap.')}"></span>`;
    p.ov.appendChild(box);
  }
  placeBox(it);
}
function placeBox(it) {
  const b = geomBBox(it), pd = pad(it);
  box.style.left = b.x0 - pd + 'px';
  box.style.top = b.y0 - pd + 'px';
  box.style.width = b.x1 - b.x0 + pd * 2 + 'px';
  box.style.height = b.y1 - b.y0 + pd * 2 + 'px';
  box.style.transform = it.rot ? `rotate(${it.rot}deg)` : '';
}

/** draw a temporary version of the item while dragging */
function preview(it, patch) {
  const p = S.viewer.pages[sel.page - 1];
  const tmp = { ...it, ...patch };
  const old = p.svg.querySelector(`[data-id="${it.id}"]`);
  const holder = document.createElementNS(SVG_NS, 'svg');
  holder.innerHTML = itemSvg(tmp, false);
  if (old) p.svg.replaceChild(holder.firstChild, old);
  placeBox(tmp);
}

function showMenu() {
  const it = current();
  if (!it) return;
  const colors = it.t === 'hl' ? MARKER_COLORS : INK_COLORS;
  $('#ink-swatches').innerHTML = colors.map(c =>
    `<button class="swatch${c.c === it.c ? ' active' : ''}" data-c="${c.c}" style="background:${c.c}" aria-label="${t(c.name)}" data-tip="${t(c.name)}"></button>`).join('');
  menu.hidden = false;
  positionMenu();
}
function positionMenu() {
  if (!box || menu.hidden) return;
  const r = box.getBoundingClientRect();
  const w = menu.offsetWidth, h = menu.offsetHeight;
  let top = r.top - h - 34;
  if (top < 76) top = r.bottom + 14;
  menu.style.left = Math.min(innerWidth - w - 10, Math.max(10, r.left + r.width / 2 - w / 2)) + 'px';
  menu.style.top = top + 'px';
}

// ---------- gestures ----------
function drag(e, onMove, onEnd) {
  menu.hidden = true;
  const move = ev => { if (ev.pointerId === e.pointerId) onMove(ev); };
  const up = ev => {
    if (ev.pointerId !== e.pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    onEnd(ev);
    showMenu();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function startMove(e, p, it) {
  const s = S.viewer.scale;
  const sx = e.clientX, sy = e.clientY;
  let moved = false, patch = null;
  drag(e, ev => {
    const dx = (ev.clientX - sx) / s, dy = (ev.clientY - sy) / s;
    if (!moved && Math.hypot(dx * s, dy * s) < 3) return;
    moved = true;
    patch = mapped(it, (x, y) => [x + dx, y + dy]);
    preview(it, patch);
  }, () => {
    if (moved) updateItem(p.n, it.id, geomOf(it), { ...patch, rot: it.rot || 0 });
  });
}

function startResize(e, p, it, handle) {
  const b = geomBBox(it);
  const w0 = Math.max(1, b.x1 - b.x0), h0 = Math.max(1, b.y1 - b.y0);
  const ax = handle.includes('w') ? b.x1 : b.x0;   // opposite corner stays put
  const ay = handle.includes('n') ? b.y1 : b.y0;
  const rot = it.rot || 0;
  const [cx, cy] = centerOf(it);
  const anchorWorld = rotatePoint(ax, ay, cx, cy, rot);
  const keepRatio = it.t !== 'shape';
  let patch = null;
  drag(e, ev => {
    const q = S.viewer.toPage(p, ev.clientX, ev.clientY);
    const [qx, qy] = toLocal(it, q.x, q.y);
    let fx = Math.max(0.05, Math.abs(qx - ax) / w0), fy = Math.max(0.05, Math.abs(qy - ay) / h0);
    if (keepRatio || ev.shiftKey) { const f = Math.max(fx, fy); fx = fy = f; }
    if (b.x1 - b.x0 < 2) fx = 1;   // straight lines only stretch along their length
    if (b.y1 - b.y0 < 2) fy = 1;
    patch = mapped(it, (x, y) => [ax + (x - ax) * fx, ay + (y - ay) * fy]);
    if (rot) {
      // rotation happens around the new center, so shift back to keep the anchor corner in place
      const tmp = { ...it, ...patch };
      const [ncx, ncy] = centerOf(tmp);
      const [wx, wy] = rotatePoint(ax, ay, ncx, ncy, rot);
      const dx = anchorWorld[0] - wx, dy = anchorWorld[1] - wy;
      patch = mapped(tmp, (x, y) => [x + dx, y + dy]);
    }
    preview(it, patch);
  }, () => {
    if (patch) updateItem(p.n, it.id, geomOf(it), { ...patch, rot });
    else drawBox();
  });
}

function startRotate(e, p, it) {
  const [cx, cy] = centerOf(it);
  const angleAt = ev => {
    const q = S.viewer.toPage(p, ev.clientX, ev.clientY);
    return Math.atan2(q.y - cy, q.x - cx) * 180 / Math.PI;
  };
  const a0 = angleAt(e), rot0 = it.rot || 0;
  let rot = rot0;
  document.body.classList.add('rotating');
  drag(e, ev => {
    rot = rot0 + angleAt(ev) - a0;
    if (ev.shiftKey) rot = Math.round(rot / 15) * 15;
    rot = ((rot % 360) + 360) % 360;
    preview(it, { rot: r2(rot) });
    showAngle(ev, rot);
  }, () => {
    document.body.classList.remove('rotating');
    hideAngle();
    if (Math.abs(rot - rot0) > 0.05) updateItem(p.n, it.id, { rot: rot0 }, { rot: r2(rot) });
    else drawBox();
  });
}

let angleTip;
function showAngle(ev, deg) {
  if (!angleTip) { angleTip = document.createElement('div'); angleTip.className = 'angle-tip'; document.body.appendChild(angleTip); }
  angleTip.hidden = false;
  angleTip.textContent = Math.round(deg) + '°';
  angleTip.style.left = ev.clientX + 16 + 'px';
  angleTip.style.top = ev.clientY + 16 + 'px';
}
function hideAngle() { if (angleTip) angleTip.hidden = true; }

// ---------- actions ----------
function recolor(c) {
  const it = current();
  if (!it || it.c === c) return;
  updateItem(sel.page, it.id, { c: it.c }, { c });
}
function rotate90() {
  const it = current();
  if (!it) return;
  const rot0 = it.rot || 0;
  updateItem(sel.page, it.id, { rot: rot0 }, { rot: r2((rot0 + 90) % 360) });
}
function duplicate() {
  const it = current();
  if (!it) return;
  const off = 14;
  const copy = { ...JSON.parse(JSON.stringify(it)), id: uid(), ...mapped(it, (x, y) => [x + off, y + off]) };
  const page = sel.page;
  addItems([{ page, item: copy }]);
  select(page, copy.id);
  showMenu();
}
function remove() {
  const it = current();
  if (!it) return;
  const page = sel.page;
  deselect();
  removeItems([{ page, item: it }]);
  toast('Drawing deleted. Press Ctrl Z to undo.');
}

// ---------- init ----------
export function initSelect(pagesEl) {
  pagesEl.addEventListener('pointerdown', e => {
    S.inkGesture = false;
    if (S.tool !== 'read') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('.tnote, .note-badge')) return;
    const p = S.viewer.pageFromEl(e.target);
    if (!p) return;
    const it = current();
    const claim = () => { e.preventDefault(); e.stopPropagation(); S.inkGesture = true; };

    if (it && e.target.closest('.sel-box .rot')) { claim(); startRotate(e, p, it); return; }
    const handle = e.target.closest('.sel-box .h');
    if (it && handle) { claim(); startResize(e, p, it, handle.dataset.h); return; }
    if (it && e.target.closest('.sel-box')) { claim(); startMove(e, p, it); return; }

    const hit = hitTest(p, S.viewer.toPage(p, e.clientX, e.clientY));
    if (hit) {
      claim();
      getSelection().removeAllRanges();
      select(p.n, hit.id);
      startMove(e, p, hit);
      return;
    }
    if (sel) deselect();
  }, true);

  // hover feedback
  let raf = 0;
  pagesEl.addEventListener('pointermove', e => {
    if (S.tool !== 'read' || e.buttons || raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const p = S.viewer.pageFromEl(e.target);
      const over = !!(p && !e.target.closest('.tnote') && hitTest(p, S.viewer.toPage(p, e.clientX, e.clientY)));
      document.body.classList.toggle('over-ink', over);
    });
  });

  on('ink', page => {
    if (sel && sel.page === page) { drawBox(); if (!menu.hidden) showMenu(); }
    if (S.tool !== 'read' && S.tool !== 'text') selectionHint();
  });
  on('tool', () => { deselect(); document.body.classList.remove('over-ink'); });
  S.viewer.sc.addEventListener('scroll', () => positionMenu(), { passive: true });
  addEventListener('resize', positionMenu);

  $('#ink-swatches').addEventListener('click', e => {
    const b = e.target.closest('.swatch');
    if (b) recolor(b.dataset.c);
  });
  $('#ink-rot').addEventListener('click', rotate90);
  $('#ink-dup').addEventListener('click', duplicate);
  $('#ink-del').addEventListener('click', remove);
  document.addEventListener('pointerdown', e => {
    if (sel && !menu.contains(e.target) && !document.getElementById('pages').contains(e.target)) deselect();
  });

  addEventListener('keydown', e => {
    if (!sel || e.target.closest?.('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
    const it = current();
    if (!it) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    else if (e.key === 'Escape') deselect();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); }
    else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopImmediatePropagation(); rotate90(); }
    else if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const step = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      updateItem(sel.page, it.id, geomOf(it), { ...mapped(it, (x, y) => [x + dx, y + dy]), rot: it.rot || 0 });
    }
  }, true);
}

export function selectionHint() {
  try {
    if (localStorage.getItem('lumen.selectHint')) return;
    localStorage.setItem('lumen.selectHint', '1');
  } catch { return; }
  toast('Tip: switch to the pointer (V) and click a drawing to move, resize, rotate, recolor or delete it.', 4500);
}
