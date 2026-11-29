// Ink: pressure-aware pen, marker, shapes (with hold-to-snap), text notes, eraser.
import { getStroke, getStrokePoints } from 'https://cdn.jsdelivr.net/npm/perfect-freehand@1.2.2/+esm';
import { S, on, emit, uid, pageItems, addItems, removeItems, updateItem, commit, scheduleSave } from './state.js';
import { toast } from './ui.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
export const PEN_SIZES = [1.4, 2.4, 4.2];
export const MARKER_SIZES = [10, 15, 22];
export const SHAPE_SIZES = [1.4, 2.4, 4];
export const TEXT_SIZES = { hand: [18, 24, 34], serif: [12, 16, 23] };
const DRAW_TOOLS = ['pen', 'hl', 'shape', 'text', 'eraser'];
const HOLD_MS = 520;
const EDITABLE = (() => {
  try { const d = document.createElement('div'); d.contentEditable = 'plaintext-only'; return d.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true'; } catch { return 'true'; }
})();

let penSeen = false;
let active = null;       // current gesture
let pathCache = new WeakMap();   // keyed by the item's pts array, so edits invalidate it

const r2 = n => Math.round(n * 100) / 100;

// ---------- geometry ----------
// ---------- pen styles: each one has its own feel ----------
export const PEN_STYLES = [
  { id: 'fountain', label: 'Fountain pen' },   // pressure-sensitive, tapered ending
  { id: 'ballpoint', label: 'Ballpoint' },     // steady, even line
  { id: 'felt', label: 'Felt-tip' },           // bold and round, no pressure
  { id: 'brush', label: 'Brush' },             // very expressive, long tapers
  { id: 'pencil', label: 'Pencil' },           // fine, with paper grain
  { id: 'calligraphy', label: 'Calligraphy' }, // flat nib held at an angle
];

function strokeOptions(item, last = true) {
  if (item.t === 'hl') {
    return { size: item.w, thinning: 0, smoothing: 0.6, streamline: 0.55, simulatePressure: false, last,
      start: { cap: true }, end: { cap: true } };
  }
  const w = item.w, sim = !!item.sim;
  switch (item.pen) {
    case 'ballpoint':
      return { size: w * 1.45, thinning: 0.12, smoothing: 0.6, streamline: 0.5, simulatePressure: false, last,
        start: { cap: true }, end: { cap: true } };
    case 'felt':
      return { size: w * 2.7, thinning: 0, smoothing: 0.55, streamline: 0.5, simulatePressure: false, last,
        start: { cap: true }, end: { cap: true } };
    case 'brush':
      return { size: w * 3.6, thinning: 0.82, smoothing: 0.7, streamline: 0.45, simulatePressure: sim, last,
        easing: t => Math.sin((t * Math.PI) / 2),
        start: { cap: true, taper: w * 7 }, end: { cap: true, taper: w * 12 } };
    case 'pencil':
      return { size: w * 1.25, thinning: 0.35, smoothing: 0.45, streamline: 0.35, simulatePressure: sim, last,
        start: { cap: true, taper: w * 1.5 }, end: { cap: true, taper: w * 2.5 } };
    default: // fountain
      return { size: w * 2.1, thinning: 0.62, smoothing: 0.55, streamline: 0.42, simulatePressure: sim, last,
        start: { cap: true, taper: 0 }, end: { cap: true, taper: w * 3 } };
  }
}

/** calligraphy: a flat nib at a fixed angle sweeps the stroke (thick and thin by direction) */
function calligraphyPath(item, last = true) {
  const pts = getStrokePoints(item.pts, { size: item.w, smoothing: 0.5, streamline: 0.45, last }).map(p => p.point);
  if (pts.length < 2) return '';
  const nib = item.w * 3.4, a = (-40 * Math.PI) / 180;
  const nx = (Math.cos(a) * nib) / 2, ny = (Math.sin(a) * nib) / 2;
  let d = '';
  // one quad per segment: the shape a flat nib paints between two points
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    d += `M${r2(x0 + nx)} ${r2(y0 + ny)}L${r2(x1 + nx)} ${r2(y1 + ny)}L${r2(x1 - nx)} ${r2(y1 - ny)}L${r2(x0 - nx)} ${r2(y0 - ny)}Z`;
  }
  return d;
}
function outlineToPath(pts) {
  if (pts.length < 2) return '';
  let d = `M${r2(pts[0][0])} ${r2(pts[0][1])}Q`;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    d += `${r2(x0)} ${r2(y0)} ${r2((x0 + x1) / 2)} ${r2((y0 + y1) / 2)} `;
  }
  return d + 'Z';
}
function strokePath(item, last = true) {
  if (item.t === 'pen' && item.pen === 'calligraphy') return calligraphyPath(item, last);
  const pts = item.straight ? [item.pts[0], item.pts[item.pts.length - 1]] : item.pts;
  return outlineToPath(getStroke(pts, strokeOptions(item, last)));
}

function arrowHead(x1, y1, x2, y2, w) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.max(9, w * 5);
  const sp = 0.48;
  return `M${r2(x2 - len * Math.cos(a - sp))} ${r2(y2 - len * Math.sin(a - sp))}L${r2(x2)} ${r2(y2)}L${r2(x2 - len * Math.cos(a + sp))} ${r2(y2 - len * Math.sin(a + sp))}`;
}

// ---------- rotation (items may carry rot, in degrees, around their geometry center) ----------
export function geomBBox(it) {
  const pts = it.t === 'shape' ? [[it.x1, it.y1], [it.x2, it.y2]] : it.pts;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
}
export function centerOf(it) {
  const b = geomBBox(it);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}
export function rotatePoint(x, y, cx, cy, deg) {
  const a = deg * Math.PI / 180, dx = x - cx, dy = y - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
}
/** page point -> the item's own (unrotated) frame */
export function toLocal(it, x, y) {
  if (!it.rot) return [x, y];
  const [cx, cy] = centerOf(it);
  return rotatePoint(x, y, cx, cy, -it.rot);
}
function rotAttr(it) {
  if (!it.rot) return '';
  const [cx, cy] = centerOf(it);
  return ` transform="rotate(${r2(it.rot)} ${r2(cx)} ${r2(cy)})"`;
}

function shapeSvg(item) {
  const { k, x1, y1, x2, y2, c, w } = item;
  const common = `class="shape" stroke="${c}" stroke-width="${w}" data-id="${item.id}"${rotAttr(item)}`;
  const x = Math.min(x1, x2), y = Math.min(y1, y2), ww = Math.abs(x2 - x1), hh = Math.abs(y2 - y1);
  if (k === 'rect') return `<rect ${common} x="${r2(x)}" y="${r2(y)}" width="${r2(ww)}" height="${r2(hh)}" rx="${Math.min(3, ww / 4, hh / 4)}"/>`;
  if (k === 'ellipse') return `<ellipse ${common} cx="${r2(x + ww / 2)}" cy="${r2(y + hh / 2)}" rx="${r2(ww / 2)}" ry="${r2(hh / 2)}"/>`;
  if (k === 'arrow') return `<path ${common} d="M${r2(x1)} ${r2(y1)}L${r2(x2)} ${r2(y2)}${arrowHead(x1, y1, x2, y2, w)}"/>`;
  return `<line ${common} x1="${r2(x1)}" y1="${r2(y1)}" x2="${r2(x2)}" y2="${r2(y2)}"/>`;
}

export function itemSvg(item, useCache = true) {
  if (item.t === 'shape') return shapeSvg(item);
  let d = useCache ? pathCache.get(item.pts) : null;
  if (!d) { d = strokePath(item); if (useCache) pathCache.set(item.pts, d); }
  if (item.t === 'hl') return `<path class="hls" d="${d}" fill="${item.c}" fill-opacity=".42" data-id="${item.id}"${rotAttr(item)}/>`;
  return `<path class="pen" d="${d}" fill="${item.c}"${penAttrs(item)} data-id="${item.id}"${rotAttr(item)}/>`;
}
function penAttrs(item) {
  if (item.pen === 'pencil') return ' fill-opacity=".9" filter="url(#ink-pencil)"';
  if (item.pen === 'calligraphy') return ` stroke="${item.c}" stroke-width=".45" stroke-linejoin="round"`;
  if (item.pen === 'felt') return ' fill-opacity=".94"';
  return '';
}
/** a small sample stroke for the pen picker */
export function penPreview(style, color) {
  const pts = [];
  for (let i = 0; i <= 26; i++) {
    const x = 4 + i * 1.3, y = 12 - Math.sin(i / 4.2) * 6 + (i / 26) * 2;
    pts.push([x, y, 0.35 + Math.sin((i / 26) * Math.PI) * 0.45]);
  }
  const item = { t: 'pen', pen: style, c: color, w: style === 'brush' ? 1.1 : 1.4, sim: false, pts };
  return `<svg viewBox="0 0 42 24" width="42" height="24" aria-hidden="true">${itemSvg(item, false)}</svg>`;
}

/** sample points along an item for hit testing */
export function samplePoints(item) {
  if (item.t === 'pen' || item.t === 'hl') {
    const pts = item.straight ? [item.pts[0], item.pts[item.pts.length - 1]] : item.pts;
    return densify(pts.map(p => [p[0], p[1]]));
  }
  if (item.t === 'shape') {
    const { k, x1, y1, x2, y2 } = item;
    if (k === 'line' || k === 'arrow') return densify([[x1, y1], [x2, y2]]);
    if (k === 'rect') return densify([[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]]);
    const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
    const out = [];
    for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
    return out;
  }
  return [];
}
function densify(pts, step = 3) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    out.push(pts[i]);
    const n = pts[i + 1];
    if (!n) break;
    const d = Math.hypot(n[0] - pts[i][0], n[1] - pts[i][1]);
    for (let s = step; s < d; s += step) {
      const t = s / d;
      out.push([pts[i][0] + (n[0] - pts[i][0]) * t, pts[i][1] + (n[1] - pts[i][1]) * t]);
    }
  }
  return out;
}

// ---------- quick-shape recognition ----------
function recognize(pts) {
  if (pts.length < 6) return null;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const diag = Math.hypot(maxX - minX, maxY - minY);
  if (diag < 18) return null;
  const [sx, sy] = pts[0];
  const [ex, ey] = pts[pts.length - 1];
  const closed = Math.hypot(ex - sx, ey - sy) < diag * 0.22;
  if (!closed) {
    // how straight is it? max deviation from the chord
    const L = Math.hypot(ex - sx, ey - sy) || 1;
    let dev = 0;
    for (const [x, y] of pts) dev = Math.max(dev, Math.abs((ey - sy) * x - (ex - sx) * y + ex * sy - ey * sx) / L);
    if (dev / L < 0.12) return { k: 'line', x1: sx, y1: sy, x2: ex, y2: ey };
    return null;
  }
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, rx = (maxX - minX) / 2 || 1, ry = (maxY - minY) / 2 || 1;
  let eErr = 0, rErr = 0;
  for (const [x, y] of pts) {
    const rr = Math.hypot((x - cx) / rx, (y - cy) / ry);
    eErr += Math.abs(rr - 1) * Math.min(rx, ry);
    rErr += Math.min(Math.abs(x - minX), Math.abs(x - maxX), Math.abs(y - minY), Math.abs(y - maxY));
  }
  eErr /= pts.length; rErr /= pts.length;
  const k = rErr < eErr ? 'rect' : 'ellipse';
  if (Math.min(eErr, rErr) > diag * 0.09) return null;
  return { k, x1: minX, y1: minY, x2: maxX, y2: maxY };
}

// ---------- page rendering ----------
export function renderPage(n) {
  const p = S.viewer?.pages[n - 1];
  if (!p) return;
  const items = S.annots.ink[n] || [];
  p.svg.innerHTML = items.filter(i => i.t !== 'text').map(itemSvg).join('');
  if (!p.notes.contains(document.activeElement)) {
    p.notes.innerHTML = '';
    items.filter(i => i.t === 'text').forEach(it => p.notes.appendChild(textEl(it, n)));
  }
}
export function renderAll() {
  pathCache = new WeakMap();
  S.viewer?.pages.forEach(p => renderPage(p.n));
}

function textEl(it, page) {
  const el = document.createElement('div');
  el.className = 'tnote ' + (it.font === 'serif' ? 'serif' : 'hand');
  el.dataset.id = it.id;
  el.dataset.page = page;
  el.dir = 'auto';
  el.style.left = it.x + 'px';
  el.style.top = it.y + 'px';
  el.style.fontSize = it.size + 'px';
  el.style.color = it.c;
  el.contentEditable = S.tool === 'text' ? EDITABLE : 'false';
  el.textContent = it.text || '';
  const grip = document.createElement('span');
  grip.className = 'grip';
  grip.contentEditable = 'false';
  el.prepend(grip);
  return el;
}
function noteText(el) {
  return [...el.childNodes].filter(n => !(n.classList && n.classList.contains('grip'))).map(n => n.textContent).join('').replace(/ /g, ' ');
}

// ---------- pointer handling ----------
export function initInk(pagesEl) {
  on('ink', n => renderPage(n));
  on('tool', tool => {
    document.querySelectorAll('.tnote').forEach(el => { el.contentEditable = tool === 'text' ? EDITABLE : 'false'; });
    updateTouchAction();
    updateCursor();
  });
  on('opts', updateCursor);

  pagesEl.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: false });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', e => { if (e.key === 'Shift' && active?.item?.t === 'hl') { active.item.straight = true; drawLive(); } });
  window.addEventListener('keyup', e => { if (e.key === 'Shift' && active?.item?.t === 'hl' && !active.snapped) { active.item.straight = false; drawLive(); } });

  // Notes respond in Read and Text mode: click to edit, drag to move.
  let wasEditing = false;
  pagesEl.addEventListener('pointerdown', e => {
    wasEditing = !!document.activeElement?.closest?.('.tnote');
    if (S.tool !== 'read' && S.tool !== 'text') return;
    const el = e.target.closest('.tnote');
    if (!el || e.target.closest('.grip')) return;
    if (document.activeElement === el) return;   // already editing: let the caret move
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    noteGesture(e, el);
  }, true);
  pagesEl.addEventListener('click', e => {
    if (S.tool !== 'text' || e.target.closest('.tnote')) return;
    if (wasEditing) { wasEditing = false; return; }  // a click away just finishes the note
    const p = S.viewer.pageFromEl(e.target);
    if (!p) return;
    createText(p, S.viewer.toPage(p, e.clientX, e.clientY));
  });
  pagesEl.addEventListener('focusout', e => {
    const el = e.target.closest?.('.tnote');
    if (el) commitText(el);
  });
  pagesEl.addEventListener('keydown', e => {
    const el = e.target.closest?.('.tnote');
    if (el && e.key === 'Escape') { e.preventDefault(); el.blur(); }
  });

  const cur = document.getElementById('eraser-cursor');
  pagesEl.addEventListener('pointermove', e => {
    if (S.tool !== 'eraser') return;
    const d = eraserRadius() * 2 * S.viewer.scale;
    cur.hidden = false;
    cur.style.width = cur.style.height = d + 'px';
    cur.style.left = e.clientX + 'px';
    cur.style.top = e.clientY + 'px';
  });
  pagesEl.addEventListener('pointerleave', () => { cur.hidden = true; });
}

function updateTouchAction() {
  const drawing = DRAW_TOOLS.includes(S.tool) && S.tool !== 'text';
  document.querySelectorAll('.pv-page .ov').forEach(ov => {
    ov.style.touchAction = drawing && !penSeen ? 'none' : 'pan-x pan-y';
  });
  document.getElementById('pages').style.touchAction = drawing && !penSeen ? 'none' : '';
}
export function refreshTouchAction() { updateTouchAction(); }

function cursorFor(tool) {
  const o = S.opts[tool];
  if (tool === 'pen' || tool === 'shape') {
    const svg = `<svg xmlns="${SVG_NS}" width="24" height="24"><circle cx="12" cy="12" r="3.2" fill="${o.color}" stroke="white" stroke-width="1.5"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, crosshair`;
  }
  if (tool === 'hl') {
    const svg = `<svg xmlns="${SVG_NS}" width="28" height="28"><rect x="9" y="5" width="10" height="18" rx="3" fill="${o.color}" fill-opacity=".8" stroke="white" stroke-width="1.5"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 14 14, crosshair`;
  }
  return '';
}
function updateCursor() {
  const c = cursorFor(S.tool);
  document.querySelectorAll('.pv-page .ov').forEach(ov => { ov.style.cursor = c; });
  if (S.tool !== 'eraser') document.getElementById('eraser-cursor').hidden = true;
}
export function applyPageCursors() { updateCursor(); updateTouchAction(); }

function eraserRadius() { return 10 / (S.viewer?.scale || 1); }

function onDown(e) {
  if (!DRAW_TOOLS.includes(S.tool)) return;
  if (e.pointerType === 'pen' && !penSeen) { penSeen = true; updateTouchAction(); }
  if (e.pointerType === 'touch' && penSeen) return;            // palm rejection: fingers scroll, pen draws
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const p = S.viewer.pageFromEl(e.target);
  if (!p) return;
  const pt = S.viewer.toPage(p, e.clientX, e.clientY);

  if (S.tool === 'text') {
    const grip = e.target.closest('.grip');
    if (grip) { startTextDrag(e, grip.parentElement, p); return; }
    return; // notes are created on click (see initInk) so focus isn't stolen
  }

  e.preventDefault();
  try { p.ov.setPointerCapture(e.pointerId); } catch {}
  const pressure = e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5;

  if (S.tool === 'eraser') {
    active = { kind: 'erase', p, id: e.pointerId, hits: new Map() };
    eraseAt(pt);
    return;
  }
  if (S.tool === 'shape') {
    const o = S.opts.shape;
    const item = { id: uid(), t: 'shape', k: o.kind, c: o.color, w: SHAPE_SIZES[o.size], x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
    active = { kind: 'shape', p, id: e.pointerId, item, start: pt };
    active.el = appendLive(p, item);
    return;
  }
  const t = S.tool;
  const o = S.opts[t];
  const item = {
    id: uid(), t, c: o.color,
    w: t === 'hl' ? MARKER_SIZES[o.size] : PEN_SIZES[o.size],
    sim: e.pointerType !== 'pen',
    ...(t === 'pen' ? { pen: o.style || 'fountain' } : {}),
    pts: [[r2(pt.x), r2(pt.y), pressure]],
    straight: t === 'hl' && e.shiftKey,
  };
  active = { kind: 'stroke', p, id: e.pointerId, item, lastMove: performance.now() };
  active.el = appendLive(p, item);
  armHold();
}

function appendLive(p, item) {
  const tmp = document.createElementNS(SVG_NS, 'svg');
  tmp.innerHTML = item.t === 'shape' ? shapeSvg(item) : itemSvg({ ...item, id: '__live' }, false);
  const el = tmp.firstChild;
  p.svg.appendChild(el);
  return el;
}

function drawLive() {
  if (!active || !active.el) return;
  const { item, p } = active;
  let html;
  if (active.snapShape) html = shapeSvg(active.snapShape);
  else if (item.t === 'shape') html = shapeSvg(item);
  else {
    const d = strokePath(item, false);
    html = item.t === 'hl'
      ? `<path class="hls" d="${d}" fill="${item.c}" fill-opacity=".42"/>`
      : `<path class="pen" d="${d}" fill="${item.c}"${penAttrs(item)}/>`;
  }
  const tmp = document.createElementNS(SVG_NS, 'svg');
  tmp.innerHTML = html;
  const el = tmp.firstChild;
  p.svg.replaceChild(el, active.el);
  active.el = el;
}

function armHold() {
  clearTimeout(active?.holdT);
  if (!active || active.kind !== 'stroke' || active.snapped) return;
  active.holdT = setTimeout(() => {
    if (!active || active.kind !== 'stroke') return;
    const shape = recognize(active.item.pts);
    if (!shape) return;
    active.snapped = true;
    if (active.item.t === 'hl') {
      if (shape.k !== 'line') return;
      active.item.straight = true;
      drawLive();
    } else {
      active.snapShape = { id: '__snap', t: 'shape', c: active.item.c, w: Math.max(1.2, active.item.w * 0.9), ...shape };
      drawLive();
    }
    active.el?.classList.add('snap');
    hintOnce('snap', 'Snapped to a clean shape. Keep moving to adjust.');
  }, HOLD_MS);
}

function onMove(e) {
  if (!active || e.pointerId !== active.id) return;
  e.preventDefault();
  let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  if (!evs.length) evs = [e];
  const { p } = active;
  if (active.kind === 'erase') {
    for (const ev of evs) eraseAt(S.viewer.toPage(p, ev.clientX, ev.clientY));
    return;
  }
  const last = evs[evs.length - 1] || e;
  const pt = S.viewer.toPage(p, last.clientX, last.clientY);
  if (active.kind === 'shape') {
    const it = active.item;
    let { x, y } = pt;
    if (e.shiftKey) {
      const dx = x - it.x1, dy = y - it.y1;
      if (it.k === 'rect' || it.k === 'ellipse') {
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        x = it.x1 + Math.sign(dx || 1) * m; y = it.y1 + Math.sign(dy || 1) * m;
      } else {
        const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
        const L = Math.hypot(dx, dy);
        x = it.x1 + L * Math.cos(a); y = it.y1 + L * Math.sin(a);
      }
    }
    it.x2 = x; it.y2 = y;
    drawLive();
    return;
  }
  // stroke
  if (active.snapShape) {
    // after a snap, a line keeps following the pointer; closed shapes stay put
    const s = active.snapShape;
    if (s.k === 'line') { s.x2 = pt.x; s.y2 = pt.y; drawLive(); }
    return;
  }
  for (const ev of evs) {
    const q = S.viewer.toPage(p, ev.clientX, ev.clientY);
    const prev = active.item.pts[active.item.pts.length - 1];
    if (Math.hypot(q.x - prev[0], q.y - prev[1]) < 0.35 / S.viewer.scale) continue;
    active.item.pts.push([r2(q.x), r2(q.y), ev.pointerType === 'pen' ? (ev.pressure || 0.5) : 0.5]);
  }
  if (!active.snapped) armHold();
  drawLive();
}

function onUp(e) {
  if (!active || e.pointerId !== active.id) return;
  const a = active;
  active = null;
  clearTimeout(a.holdT);
  try { a.p.ov.releasePointerCapture(e.pointerId); } catch {}
  a.el?.remove();

  if (a.kind === 'erase') {
    if (a.hits.size) removeItems([...a.hits.values()]);
    return;
  }
  if (a.kind === 'shape') {
    const it = a.item;
    if (Math.hypot(it.x2 - it.x1, it.y2 - it.y1) < 3) return;
    roundShape(it);
    addItems([{ page: a.p.n, item: it }]);
    return;
  }
  // stroke
  let item = a.item;
  if (a.snapShape) {
    item = { ...a.snapShape, id: uid() };
    roundShape(item);
  } else if (item.pts.length === 1) {
    const [x, y, pr] = item.pts[0];
    item.pts.push([x + 0.1, y + 0.1, pr]); // a dot
  }
  addItems([{ page: a.p.n, item }]);
}
function onCancel(e) {
  if (!active || e.pointerId !== active.id) return;
  clearTimeout(active.holdT);
  active.el?.remove();
  if (active.kind === 'erase') active.p.svg.querySelectorAll('.erasing').forEach(el => el.classList.remove('erasing'));
  active = null;
}
function roundShape(it) { ['x1', 'y1', 'x2', 'y2'].forEach(k => { it[k] = r2(it[k]); }); }

// ---------- eraser ----------
function eraseAt(pt) {
  const { p } = active;
  const r = eraserRadius();
  for (const item of pageItems(p.n)) {
    if (active.hits.has(item.id)) continue;
    let hit = false;
    if (item.t === 'text') {
      const el = p.notes.querySelector(`[data-id="${item.id}"]`);
      if (el) {
        const x = item.x, y = item.y, w = el.offsetWidth, h = el.offsetHeight;
        hit = pt.x > x - r && pt.x < x + w + r && pt.y > y - r && pt.y < y + h + r;
        if (hit) el.style.opacity = '.2';
      }
    } else {
      const pad = r + (item.t === 'hl' ? item.w / 2 : (item.w || 1));
      const [lx, ly] = toLocal(item, pt.x, pt.y);
      hit = samplePoints(item).some(([x, y]) => (x - lx) ** 2 + (y - ly) ** 2 < pad * pad);
      if (hit) p.svg.querySelector(`[data-id="${item.id}"]`)?.classList.add('erasing');
    }
    if (hit) active.hits.set(item.id, { page: p.n, item });
  }
}

export function clearPage(n) {
  const items = pageItems(n).slice();
  if (!items.length) { toast('Nothing to clear on this page'); return; }
  removeItems(items.map(item => ({ page: n, item })));
  toast('Page cleared. Press Ctrl Z to undo.');
}

// ---------- text notes ----------
function createText(p, pt) {
  const o = S.opts.text;
  const size = TEXT_SIZES[o.font][o.size];
  const it = { id: uid(), t: 'text', x: r2(pt.x), y: r2(pt.y - size * 0.6), text: '', font: o.font, c: o.color, size, _new: true };
  const el = textEl(it, p.n);
  el.dataset.new = '1';
  el._item = it;
  p.notes.appendChild(el);
  el.focus();
  placeCaretEnd(el);
}
function placeCaretEnd(el) {
  const sel = getSelection();
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(false);
  sel.removeAllRanges();
  sel.addRange(r);
}

function commitText(el) {
  const page = +el.dataset.page;
  const text = noteText(el).replace(/\s+$/, '');
  if (el.dataset.new) {
    const it = el._item;
    delete it._new;
    el.remove();
    if (!text.trim()) return;
    it.text = text;
    addItems([{ page, item: it }]);
    return;
  }
  const it = pageItems(page).find(i => i.id === el.dataset.id);
  if (!it) return;
  if (!text.trim()) {
    el.remove();
    removeItems([{ page, item: it }]);
  } else if (text !== it.text) {
    updateItem(page, it.id, { text: it.text }, { text });
  }
}

/** press on a note: drag moves it, a plain click opens it for editing */
function noteGesture(e, el) {
  const p = S.viewer.pageFromEl(el);
  const page = +el.dataset.page;
  const it = pageItems(page).find(i => i.id === el.dataset.id);
  if (!p || !it) return;
  const sx = e.clientX, sy = e.clientY;
  const ox = it.x, oy = it.y;
  let dragging = false;
  const move = ev => {
    if (ev.pointerId !== e.pointerId) return;
    if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
    dragging = true;
    el.classList.add('dragging');
    const s = S.viewer.scale;
    el.style.left = ox + (ev.clientX - sx) / s + 'px';
    el.style.top = oy + (ev.clientY - sy) / s + 'px';
  };
  const up = ev => {
    if (ev.pointerId !== e.pointerId) return;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    el.classList.remove('dragging');
    if (dragging) {
      const s = S.viewer.scale;
      const nx = r2(ox + (ev.clientX - sx) / s), ny = r2(oy + (ev.clientY - sy) / s);
      updateItem(page, it.id, { x: ox, y: oy }, { x: nx, y: ny });
      return;
    }
    editNote(el, ev.clientX, ev.clientY);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function editNote(el, x, y) {
  if (S.tool !== 'text') emit('request-tool', 'text');
  el.contentEditable = EDITABLE;
  el.focus();
  const r = document.caretRangeFromPoint?.(x, y);
  if (r && el.contains(r.startContainer)) {
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  } else placeCaretEnd(el);
}

function startTextDrag(e, el, p) {
  e.preventDefault();
  const page = +el.dataset.page;
  const it = pageItems(page).find(i => i.id === el.dataset.id);
  if (!it) return;
  const start = S.viewer.toPage(p, e.clientX, e.clientY);
  const ox = it.x, oy = it.y;
  const move = ev => {
    const q = S.viewer.toPage(p, ev.clientX, ev.clientY);
    el.style.left = ox + q.x - start.x + 'px';
    el.style.top = oy + q.y - start.y + 'px';
  };
  const up = ev => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    const q = S.viewer.toPage(p, ev.clientX, ev.clientY);
    const nx = r2(ox + q.x - start.x), ny = r2(oy + q.y - start.y);
    if (nx !== ox || ny !== oy) updateItem(page, it.id, { x: ox, y: oy }, { x: nx, y: ny });
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

// ---------- hints ----------
const shownHints = new Set();
function hintOnce(key, msg) {
  if (shownHints.has(key)) return;
  shownHints.add(key);
  toast(msg);
}

export function inkCount() {
  return Object.values(S.annots.ink).reduce((a, arr) => a + arr.length, 0);
}
export { commit, scheduleSave, emit };
