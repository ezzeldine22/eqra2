// Select finished drawings (pen, marker, shapes) with the pointer tool:
// click to select, drag to move, corner handles to resize, top handle to rotate,
// plus recolor, rotate 90°, duplicate and delete. Everything is undoable.
import { t } from './i18n.js';
import { S, on, emit, uid, commit, pageItems, addItems, removeItems, updateItem, INK_COLORS, MARKER_COLORS } from './state.js';
import { samplePoints, itemSvg, geomBBox, centerOf, rotatePoint, toLocal } from './ink.js';
import { $, toast, safeId } from './ui.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
let sel = null;          // { page, id }  one selected item
let box = null;          // selection box element
let group = null;        // { page, ids }  several items selected together (box selection / Shift+click)
let gbox = null;         // group box element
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
  clearGroup();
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
  if (group) { showGroupMenu(); return; }
  const it = current();
  if (!it) return;
  $('#ink-count').hidden = true;
  $('#ink-rot').hidden = false;
  const colors = it.t === 'hl' ? MARKER_COLORS : INK_COLORS;
  $('#ink-swatches').innerHTML = colors.map(c =>
    `<button class="swatch${c.c === it.c ? ' active' : ''}" data-c="${c.c}" style="background:${c.c}" aria-label="${t(c.name)}" data-tip="${t(c.name)}"></button>`).join('');
  menu.hidden = false;
  positionMenu();
}
function positionMenu() {
  const b = box || gbox;
  if (!b || menu.hidden) return;
  const r = b.getBoundingClientRect();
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

// ---------- group selection: drag a box, or Shift+click ----------
function groupItems() {
  if (!group) return [];
  const arr = pageItems(group.page);
  return group.ids.map(id => arr.find(i => i.id === id)).filter(Boolean);
}

/** the item's outline on the page, rotation and text notes included */
function worldBox(it, p) {
  let pts;
  if (it.t === 'text') {
    const el = p.notes.querySelector(`[data-id="${safeId(it.id)}"]`);
    const w = el ? el.offsetWidth : 40, h = el ? el.offsetHeight : 20;
    pts = [[it.x, it.y], [it.x + w, it.y], [it.x + w, it.y + h], [it.x, it.y + h]];
  } else {
    pts = samplePoints(it);
    if (it.rot) { const [cx, cy] = centerOf(it); pts = pts.map(([x, y]) => rotatePoint(x, y, cx, cy, it.rot)); }
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const pd = it.t === 'text' ? 2 : pad(it) - 4;
  return { x0: x0 - pd, y0: y0 - pd, x1: x1 + pd, y1: y1 + pd, pts };
}

function clearGroup() {
  group = null;
  gbox?.remove();
  gbox = null;
}

/** select a set of items on one page (one item falls back to the normal single selection) */
export function selectGroup(page, ids) {
  ids = [...new Set(ids)];
  sel = null; box?.remove(); box = null;
  clearGroup();
  if (!ids.length) { menu.hidden = true; return; }
  if (ids.length === 1) { select(page, ids[0]); showMenu(); return; }
  group = { page, ids };
  drawGroup();
  showGroupMenu();
}

function drawGroup(dx = 0, dy = 0) {
  const p = group && S.viewer.pages[group.page - 1];
  const items = groupItems();
  if (!p || items.length < 2) { const left = items.map(i => i.id); const pg = group?.page; clearGroup(); if (pg && left.length === 1) select(pg, left[0]); else menu.hidden = true; return; }
  if (!gbox || gbox.parentNode !== p.ov) {
    gbox?.remove();
    gbox = document.createElement('div');
    gbox.className = 'sel-box group';
    p.ov.appendChild(gbox);
  }
  const boxes = items.map(it => worldBox(it, p));
  const u = boxes.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }),
    { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const gp = 6;
  gbox.style.left = u.x0 - gp + 'px';
  gbox.style.top = u.y0 - gp + 'px';
  gbox.style.width = u.x1 - u.x0 + gp * 2 + 'px';
  gbox.style.height = u.y1 - u.y0 + gp * 2 + 'px';
  gbox.style.transform = dx || dy ? `translate(${dx}px, ${dy}px)` : '';
  // a light outline around each selected item
  gbox.innerHTML = boxes.map(b => `<span class="gitem" style="left:${b.x0 - u.x0 + gp}px;top:${b.y0 - u.y0 + gp}px;width:${b.x1 - b.x0}px;height:${b.y1 - b.y0}px"></span>`).join('');
}

function showGroupMenu() {
  if (!group) return;
  const n = groupItems().length;
  const count = $('#ink-count');
  count.hidden = false;
  count.textContent = t('{n} selected', { n });
  $('#ink-rot').hidden = true;
  $('#ink-swatches').innerHTML = INK_COLORS.map(c =>
    `<button class="swatch" data-c="${c.c}" style="background:${c.c}" aria-label="${t(c.name)}" data-tip="${t(c.name)}"></button>`).join('');
  menu.hidden = false;
  positionMenu();
}

/** apply before/after patches to many items as one undo step */
function commitPatches(page, list) {
  const apply = which => {
    const arr = pageItems(page);
    list.forEach(e => { const live = arr.find(i => i.id === e.id); if (live) Object.assign(live, e[which]); });
    emit('ink', page);
  };
  commit({ redo: () => apply('after'), undo: () => apply('before') });
}
function moveGroupBy(dx, dy) {
  const items = groupItems();
  commitPatches(group.page, items.map(it => it.t === 'text'
    ? { id: it.id, before: { x: it.x, y: it.y }, after: { x: r2(it.x + dx), y: r2(it.y + dy) } }
    : { id: it.id, before: geomOf(it), after: { ...mapped(it, (x, y) => [x + dx, y + dy]), rot: it.rot || 0 } }));
}

function startGroupMove(e, p) {
  const s = S.viewer.scale;
  const sx = e.clientX, sy = e.clientY;
  const items = groupItems();
  // remember each drawing's own transform (rotation) so the preview can add a shift on top
  const base = new Map(items.filter(it => it.t !== 'text').map(it => {
    const el = p.svg.querySelector(`[data-id="${safeId(it.id)}"]`);
    return [it.id, { el, tf: el?.getAttribute('transform') || '' }];
  }));
  let moved = false, dx = 0, dy = 0;
  drag(e, ev => {
    dx = (ev.clientX - sx) / s; dy = (ev.clientY - sy) / s;
    if (!moved && Math.hypot(dx * s, dy * s) < 3) return;
    moved = true;
    // preview: drawings get a temporary transform, notes slide with the box
    for (const it of items) {
      if (it.t === 'text') {
        const el = p.notes.querySelector(`[data-id="${safeId(it.id)}"]`);
        if (el) { el.style.left = it.x + dx + 'px'; el.style.top = it.y + dy + 'px'; }
      } else {
        const { el, tf } = base.get(it.id) || {};
        el?.setAttribute('transform', `translate(${dx} ${dy}) ${tf}`.trim());
      }
    }
    gbox.style.transform = `translate(${dx}px, ${dy}px)`;
  }, () => {
    if (moved) moveGroupBy(dx, dy);
  });
}

function startMarquee(e, p, additive) {
  const s = S.viewer.scale;
  const a = S.viewer.toPage(p, e.clientX, e.clientY);
  const before = additive ? (group ? [...group.ids] : sel && sel.page === p.n ? [sel.id] : []) : [];
  if (!additive) deselect();
  const m = document.createElement('div');
  m.className = 'marquee';
  p.ov.appendChild(m);
  let rect = null, active = false;
  const move = ev => {
    if (ev.pointerId !== e.pointerId) return;
    const q = S.viewer.toPage(p, ev.clientX, ev.clientY);
    if (!active && Math.hypot((q.x - a.x) * s, (q.y - a.y) * s) < 4) return;
    if (!active) { active = true; S.inkGesture = true; getSelection().removeAllRanges(); }
    rect = { x0: Math.min(a.x, q.x), y0: Math.min(a.y, q.y), x1: Math.max(a.x, q.x), y1: Math.max(a.y, q.y) };
    Object.assign(m.style, { left: rect.x0 + 'px', top: rect.y0 + 'px', width: rect.x1 - rect.x0 + 'px', height: rect.y1 - rect.y0 + 'px' });
  };
  const up = ev => {
    if (ev.pointerId !== e.pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    m.remove();
    if (!active || !rect) return;   // a plain click on empty space just clears the selection
    const inside = ([x, y]) => x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1;
    const hits = pageItems(p.n).filter(it => {
      const wb = worldBox(it, p);
      if (wb.x1 < rect.x0 || wb.x0 > rect.x1 || wb.y1 < rect.y0 || wb.y0 > rect.y1) return false;
      return it.t === 'text' || wb.pts.some(inside);
    }).map(it => it.id);
    selectGroup(p.n, additive ? before.concat(hits) : hits);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

// ---------- actions ----------
function recolor(c) {
  if (group) {
    const items = groupItems().filter(i => i.c !== c);
    if (items.length) commitPatches(group.page, items.map(it => ({ id: it.id, before: { c: it.c }, after: { c } })));
    return;
  }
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
  if (group) {
    const off = 14, page = group.page;
    const copies = groupItems().map(it => {
      const c = { ...JSON.parse(JSON.stringify(it)), id: uid() };
      return it.t === 'text' ? { ...c, x: r2(it.x + off), y: r2(it.y + off) } : { ...c, ...mapped(it, (x, y) => [x + off, y + off]) };
    });
    addItems(copies.map(item => ({ page, item })));
    selectGroup(page, copies.map(c => c.id));
    return;
  }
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
  if (group) {
    const page = group.page, items = groupItems();
    deselect();
    removeItems(items.map(item => ({ page, item })));
    toast(t('{n} items deleted. Press Ctrl Z to undo.', { n: items.length }));
    return;
  }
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

    const hit = hitTest(p, S.viewer.toPage(p, e.clientX, e.clientY));
    if (hit && e.shiftKey) {
      // Shift+click adds a drawing to the selection, or takes it out (checked first, so it also works on an already-selected drawing)
      claim();
      getSelection().removeAllRanges();
      const ids = group && group.page === p.n ? [...group.ids] : sel && sel.page === p.n ? [sel.id] : [];
      const i = ids.indexOf(hit.id);
      if (i >= 0) ids.splice(i, 1); else ids.push(hit.id);
      selectGroup(p.n, ids);
      return;
    }
    if (group && group.page === p.n && e.target.closest('.sel-box.group') && !e.shiftKey) { claim(); startGroupMove(e, p); return; }

    if (it && e.target.closest('.sel-box .rot')) { claim(); startRotate(e, p, it); return; }
    const handle = e.target.closest('.sel-box .h');
    if (it && handle) { claim(); startResize(e, p, it, handle.dataset.h); return; }
    if (it && e.target.closest('.sel-box')) { claim(); startMove(e, p, it); return; }

    if (hit && group && group.ids.includes(hit.id)) { claim(); startGroupMove(e, p); return; }
    if (hit) {
      claim();
      getSelection().removeAllRanges();
      select(p.n, hit.id);
      startMove(e, p, hit);
      return;
    }
    // drag on empty space (or Ctrl/Cmd + drag anywhere) draws a selection box.
    // Starting on text keeps normal text selection; touch keeps scrolling.
    const onText = e.target.closest('.textLayer span');
    if (e.pointerType !== 'touch' && (!onText || e.ctrlKey || e.metaKey) && !e.target.closest('.dogear, .tz, .note-badge')) {
      e.preventDefault();
      e.stopPropagation();
      startMarquee(e, p, e.shiftKey);
      return;
    }
    if (sel || group) deselect();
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
    if (group && group.page === page) { drawGroup(); if (group && !menu.hidden) showGroupMenu(); }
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
    if ((sel || group) && !menu.contains(e.target) && !document.getElementById('pages').contains(e.target)) deselect();
  });

  addEventListener('keydown', e => {
    if ((!sel && !group) || e.target.closest?.('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
    if (group) {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
      else if (e.key === 'Escape') deselect();
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicate(); }
      else if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const step = e.shiftKey ? 10 : 1;
        moveGroupBy(e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0);
      }
      return;
    }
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
