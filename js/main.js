import { Viewer } from './pdf-view.js';
import { store, hashBuffer, prefs } from './store.js';
import { S, on, emit, undo, redo, resetHistory, flushSave, saveToolPrefs, INK_COLORS, MARKER_COLORS } from './state.js';
import { $, toast, togglePopover, closePopovers, cycleTheme, initTheme, timeAgo, escapeHtml, safeId, safeNum } from './ui.js';
import { initInk, renderAll as renderAllInk, applyPageCursors, clearPage, PEN_SIZES, MARKER_SIZES, SHAPE_SIZES, PEN_STYLES, penPreview } from './ink.js';
import { initHighlights, renderAllHighlights, hideMenu } from './highlights.js';
import { initLamp, setLamp, isLampOn, nudgeLamp, lampHint } from './lamp.js';
import { initSidebar, setSidebar, showTab, buildOutline, resetSidebar } from './sidebar.js';
import { initSearch, resetSearch, applyHits, buildIndex } from './search.js';
import { initProgress, flushMeta } from './progress.js';
import { initFocus, toggleZen } from './focus.js';
import { initSelect, deselect } from './select.js';
import { F, initFeatures, toggleFeature } from './features.js';
import { initBook, enterBook, exitBook, detectArabic, refreshBook } from './book.js';
import { initMarks, renderMarks, toggleDogear, ribbonHere } from './marks.js';
import { shelfHTML } from './shelf.js';
import { t, tn, applyStaticLang, toggleLang, isAr, brandName } from './i18n.js';
import { initQuran } from './quran.js';
import { initStorage, updateStorageChip, requestPersist, checkFile } from './storage.js';

// Clickjacking guard: GitHub Pages can't send frame-blocking headers, so if another site
// embeds eqra2 in a (possibly invisible) frame, show a link to open it instead of the app.
if (window.top !== window.self) {
  document.body.textContent = '';
  const box = document.createElement('div');
  box.style.cssText = 'min-height:100vh;display:grid;place-items:center;font:16px system-ui;padding:24px;text-align:center';
  const a = document.createElement('a');
  a.href = location.origin + location.pathname;   // never echo the embedding page's hash or query
  a.target = '_top';
  a.rel = 'noopener';
  a.textContent = 'Open eqra2 in its own tab · افتح التطبيق في نافذته';
  box.appendChild(a);
  document.body.appendChild(box);
  throw new Error('eqra2 does not run inside frames');
}

const viewport = $('#viewport');
const pagesEl = $('#pages');

// ================= viewer =================
S.viewer = new Viewer(viewport, pagesEl, {
  onPage: n => { $('#page-input').value = n; emit('page', n); },
  onScroll: f => emit('scroll', f),
  onScale: s => {
    $('#zoom-val').textContent = Math.round(s * 100) + '%';
    if (S.doc && !S.viewer.bookCtl) { S.doc.scale = S.viewer.fitMode === 'width' ? 'fit' : S.viewer.fitMode === 'auto' ? 'auto' : s; }
    $('#btn-fit').classList.toggle('active', S.viewer.fitMode === 'width');
    $('#btn-fit').setAttribute('aria-pressed', S.viewer.fitMode === 'width');
  },
  onTextLayer: p => applyHits(p),
  onBuilt: pages => { applyPageCursors(); emit('built', pages); },
});

// ================= library =================
const isThumb = v => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
async function renderShelf() {
  let docs = [];
  try { docs = await store.listDocs(); } catch (e) { console.warn(e); }
  docs.sort((a, b) => (b.lastOpened || 0) - (a.lastOpened || 0));
  const shelf = $('#shelf');
  shelf.hidden = !docs.length;
  $('#shelf-count').textContent = docs.length ? tn(docs.length, '{n} document', '{n} documents') : '';
  updateStorageChip();
  const C = 2 * Math.PI * 9;
  if (F.shelf) {
    $('#shelf-grid').className = 'shelf-wrap';
    $('#shelf-grid').innerHTML = docs.length ? shelfHTML(docs) : '';
    emit('shelf-rendered');
    return;
  }
  $('#shelf-grid').className = 'shelf-grid';
  $('#shelf-grid').innerHTML = docs.map((d, i) => {
    const pct = d.numPages > 1 ? Math.round((((d.page || 1) - 1) / (d.numPages - 1)) * 100) : 0;
    return `
    <div class="book" role="button" tabindex="0" data-id="${safeId(d.id)}" style="animation-delay:${i * 40}ms">
      <button class="book-remove" data-remove="${safeId(d.id)}" aria-label="${t('Remove from library')}" data-tip="${t('Remove')}"><i class="ti ti-x"></i></button>
      <div class="book-cover">${isThumb(d.thumb) ? `<img src="${escapeHtml(d.thumb)}" alt="">` : ''}</div>
      <div class="book-title">${escapeHtml(d.name.replace(/\.pdf$/i, ''))}</div>
      <div class="book-meta">
        <svg class="ring" viewBox="0 0 22 22"><circle class="bg" cx="11" cy="11" r="9"/><circle class="fg" cx="11" cy="11" r="9" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}"/></svg>
        <span>${t('{pct}% · p. {page} of {total}', { pct, page: d.page || 1, total: d.numPages })}<br>${timeAgo(d.lastOpened || d.added || Date.now())}</span>
      </div>
    </div>`;
  }).join('');
  emit('shelf-rendered');
}

$('#shelf-grid').addEventListener('click', async e => {
  const rm = e.target.closest('[data-remove]');
  if (rm) {
    e.stopPropagation();
    const id = rm.dataset.remove;
    const doc = await store.getDoc(id);
    if (!confirm(t('Remove "{name}" and its notes from this browser? This can’t be undone.', { name: doc?.name || '' }))) return;
    await store.deleteDoc(id);
    renderShelf();
    toast('Removed from your library');
    return;
  }
  const b = e.target.closest('.book, .spine');
  if (b) openFromLibrary(b);
});
function openFromLibrary(el) {
  location.hash = '#/read/' + el.dataset.id;
}
$('#shelf-grid').addEventListener('keydown', e => {
  const b = e.target.closest('.book, .spine');
  if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openFromLibrary(b); }
});

// ================= opening files =================
async function importFile(file) {
  if (!file) return;
  if (file.type && file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) { toast('That file isn’t a PDF'); return; }
  // ask to keep the library safe right away, while this is still the user's own click or drop
  requestPersist();
  if (!(await checkFile(file))) return;
  try {
    const buf = await file.arrayBuffer();
    const id = await hashBuffer(buf);
    let doc = await store.getDoc(id);
    if (!doc) {
      await store.putBlob(id, new Blob([buf], { type: 'application/pdf' }));
      doc = { id, name: file.name, added: Date.now(), page: 1, numPages: 0 };
      await store.putDoc(doc);
    }
    if (location.hash === '#/read/' + id) openDoc(id); else location.hash = '#/read/' + id;
  } catch (err) {
    console.error(err);
    if (err?.name === 'QuotaExceededError') toast(t('Not enough storage for this PDF ({size}). Remove some books from your library to make room.', { size: (file.size / 1048576).toFixed(1) + ' MB' }), 6500);
    else toast(t('Couldn’t open that file.') + ' ' + (err?.message || ''));
  }
}

let opening = null;
async function openDoc(id) {
  const token = (opening = Symbol());
  await closeDoc();
  document.body.dataset.view = 'reader';
  $('#doc-title').textContent = t('Opening…');
  const doc = await store.getDoc(id);
  const blob = await store.getBlob(id);
  if (!doc || !blob) { toast('That document is no longer in your library'); location.hash = ''; return; }
  const data = new Uint8Array(await blob.arrayBuffer());
  let pdf;
  try {
    pdf = await S.viewer.open(data);
  } catch (err) {
    console.error(err);
    toast(err?.name === 'PasswordException' ? 'This PDF is password protected. Password PDFs aren’t supported yet.' : 'Couldn’t read this PDF.');
    location.hash = '';
    return;
  }
  if (token !== opening) return;
  doc.numPages = pdf.numPages;
  doc.lastOpened = Date.now();
  S.doc = doc;
  S.annots = (await store.getAnnots(id)) || { ink: {}, highlights: [] };
  S.annots.ink ||= {}; S.annots.highlights ||= []; S.annots.dogears ||= []; S.annots.tabs ||= [];
  if (S.annots.ribbon === undefined) S.annots.ribbon = null;
  resetHistory();
  document.title = doc.name.replace(/\.pdf$/i, '') + ' · ' + brandName();
  $('#doc-title').textContent = doc.name.replace(/\.pdf$/i, '');
  $('#page-total').textContent = '/ ' + pdf.numPages;

  // restore zoom + position
  if (F.book) { S.viewer.current = Math.min(doc.page || 1, pdf.numPages); enterBook(); }
  else if (innerWidth <= 720) S.viewer.fitWidth();
  else if (doc.scale && doc.scale !== 'fit') S.viewer.setScale(doc.scale);
  else if (doc.scale === 'fit') S.viewer.fitWidth();
  else S.viewer.fitAuto();   // new books: a comfortable size that keeps fitting the window
  $('#zoom-val').textContent = Math.round(S.viewer.scale * 100) + '%';
  requestAnimationFrame(() => {
    const page = Math.min(doc.page || 1, pdf.numPages);
    S.viewer.current = page;
    S.viewer.goTo(page, { smooth: false });
    $('#page-input').value = page;
    emit('page', page);
  });

  renderAllInk();
  renderAllHighlights();
  renderMarks();
  detectArabic(pdf).then(ar => { if (S.doc === doc) { doc.isArabic = ar; refreshBook(); } });
  resetSidebar();
  resetSearch();
  buildOutline();
  setTimeout(() => buildIndex(), 1200);
  if (!doc.thumb) makeCover(doc);
  store.putDoc(doc);
  viewport.focus({ preventScroll: true });
}

async function makeCover(doc) {
  try {
    const c = document.createElement('canvas');
    await S.viewer.renderThumb(1, c, 260);
    doc.thumb = c.toDataURL('image/jpeg', 0.82);
    store.putDoc(doc);
  } catch {}
}

async function closeDoc() {
  if (!S.doc) return;
  await flushSave();
  await flushMeta();
  exitBook(true);
  S.doc = null;
  deselect();
  S.viewer.destroy();
  hideMenu();
  closePopovers();
}

async function route() {
  const m = location.hash.match(/^#\/read\/([\w-]+)/);
  if (m) {
    if (S.doc?.id !== m[1]) openDoc(m[1]);
  } else {
    await closeDoc();
    document.body.dataset.view = 'library';
    document.title = isAr() ? `${brandName()} — ${t('read in a better light')}` : 'eqra2 — read in a better light';
    setLamp(false);
    renderShelf();
  }
}
addEventListener('hashchange', route);

// file input + drag & drop
$('#file-input').addEventListener('change', e => { importFile(e.target.files[0]); e.target.value = ''; });
$('#dropzone').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file-input').click(); } });
let dragDepth = 0;
addEventListener('dragenter', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { dragDepth++; document.body.classList.add('dragging'); $('#dropzone').classList.add('over'); } });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); $('#dropzone').classList.remove('over'); } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  $('#dropzone').classList.remove('over');
  const f = [...(e.dataTransfer?.files || [])].find(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
  if (f) importFile(f); else toast('Drop a PDF file');
});

// ================= tools + tray =================
const toolBtns = [...document.querySelectorAll('#tool-group .tool')];
function setTool(t) {
  if (S.tool === t && t !== 'read' && !$('#tray').hidden) { renderTray(); return; }
  S.tool = t;
  document.body.dataset.tool = t;
  toolBtns.forEach(b => b.classList.toggle('active', b.dataset.tool === t));
  const btn = toolBtns.find(b => b.dataset.tool === t);
  placePill();
  if (t !== 'read') { getSelection().removeAllRanges(); hideMenu(); }
  renderTray();
  updateToolDots();
  emit('tool', t);
}
toolBtns.forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
// the dark highlight behind the active tool; re-measured whenever the toolbar's size changes
// (icon fonts load late, and in Arabic the first tool sits at the far end)
function placePill() {
  const btn = toolBtns.find(b => b.dataset.tool === S.tool);
  if (btn) $('.tool-pill').style.transform = `translateX(${btn.offsetLeft}px)`;
}
new ResizeObserver(placePill).observe($('#tool-group'));
document.fonts?.ready.then(placePill);
on('request-tool', t => setTool(t));

function updateToolDots() {
  ['pen', 'hl', 'shape', 'text'].forEach(t => {
    const b = toolBtns.find(x => x.dataset.tool === t);
    let d = b.querySelector('.dot');
    if (!d) { d = document.createElement('span'); d.className = 'dot'; b.appendChild(d); }
    d.style.background = S.opts[t].color;
    d.style.display = S.tool === t ? 'none' : '';
  });
}

const SHAPES = [['rect', 'ti-square', 'Box'], ['ellipse', 'ti-circle', 'Circle'], ['line', 'ti-line', 'Line'], ['arrow', 'ti-arrow-up-right', 'Arrow']];
function renderTray() {
  const tray = $('#tray');
  const tool = S.tool;            // (named "tool" so it doesn't hide the translator t)
  if (tool === 'read') { tray.hidden = true; return; }
  const o = S.opts[tool];
  let html = '';
  if (tool === 'eraser') {
    html = `<span class="tray-label">${t('Drag across ink to erase')}</span><span class="tb-sep"></span><button class="opt-btn" data-act="clear" style="font-size:13px;font-weight:500;padding:0 10px;gap:4px;display:inline-flex;align-items:center"><i class="ti ti-trash" style="font-size:16px"></i>${t('Clear page')}</button>`;
  } else {
    if (tool === 'pen') {
      // pen styles, each shown as a small sample of its own stroke
      const style = o.style || 'fountain';
      html += `<div class="pen-picker">${PEN_STYLES.map(p => `<button class="pen-btn${p.id === style ? ' active' : ''}" data-pen="${p.id}" aria-label="${t(p.label)}" data-tip="${t(p.label)}">${penPreview(p.id, 'currentColor')}</button>`).join('')}</div><span class="tb-sep"></span>`;
    }
    const colors = tool === 'hl' ? MARKER_COLORS : INK_COLORS;
    html += colors.map(c => `<button class="swatch${c.c === o.color ? ' active' : ''}" data-color="${c.c}" style="background:${c.c}" aria-label="${t(c.name)}" data-tip="${t(c.name)}"></button>`).join('');
    html += '<span class="tb-sep"></span>';
    const sizes = tool === 'hl' ? MARKER_SIZES : tool === 'shape' ? SHAPE_SIZES : tool === 'pen' ? PEN_SIZES : [1, 2, 3];
    html += sizes.map((s, i) => {
      const dot = tool === 'text' ? [10, 14, 19][i] : tool === 'hl' ? [8, 12, 17][i] : [4, 7, 11][i];
      return `<button class="size-btn${i === o.size ? ' active' : ''}" data-size="${i}" aria-label="${t('Size {n}', { n: i + 1 })}" data-tip="${t(['Fine', 'Medium', 'Bold'][i])}">${tool === 'text' ? `<span style="font-size:${dot}px;font-weight:600">A</span>` : `<i style="width:${dot}px;height:${dot}px"></i>`}</button>`;
    }).join('');
    if (tool === 'shape') {
      html += '<span class="tb-sep"></span>' + SHAPES.map(([k, ic, name]) => `<button class="opt-btn${o.kind === k ? ' active' : ''}" data-kind="${k}" aria-label="${t(name)}" data-tip="${t(name)}"><i class="ti ${ic}"></i></button>`).join('');
    }
    if (tool === 'text') {
      html += `<span class="tb-sep"></span>
        <button class="opt-btn font-hand${o.font === 'hand' ? ' active' : ''}" data-font="hand" data-tip="${t('Handwriting')}">${isAr() ? 'أب' : 'Aa'}</button>
        <button class="opt-btn font-serif${o.font === 'serif' ? ' active' : ''}" data-font="serif" data-tip="${t('Serif')}">${isAr() ? 'أب' : 'Aa'}</button>`;
    }
    if (tool === 'pen') html += `<span class="tb-sep"></span><span class="snap-hint" title="${t('Hold still at the end to snap a shape')}"><span class="tray-label">${t('Hold still at the end to snap into')}</span><span class="snap-icons" aria-label="${t('Line')}, ${t('Box')}, ${t('Circle')}"><i class="ti ti-line"></i><i class="ti ti-rectangle"></i><i class="ti ti-circle"></i></span></span>`;
    if (tool === 'hl') html += `<span class="tb-sep hint-sep"></span><span class="tray-label">${t('Hold ⇧ for straight lines')}</span>`;
    if (tool === 'text') html += `<span class="tb-sep hint-sep"></span><span class="tray-label">${t('Click the page to write')}</span>`;
  }
  tray.innerHTML = html;
  tray.hidden = false;
  // the pen previews follow the chosen ink color
  tray.querySelectorAll('.pen-btn').forEach(b => { b.style.color = o.color; });
}
$('#tray').addEventListener('click', e => {
  const o = S.opts[S.tool];
  const b = e.target.closest('button');
  if (!b || !o && !b.dataset.act) return;   // no drawing tool active
  if (b.dataset.act === 'clear') { clearPage(S.viewer.current); return; }
  if (b.dataset.color) o.color = b.dataset.color;
  if (b.dataset.size) o.size = +b.dataset.size;
  if (b.dataset.kind) o.kind = b.dataset.kind;
  if (b.dataset.font) o.font = b.dataset.font;
  if (b.dataset.pen) { o.style = b.dataset.pen; toast(t(PEN_STYLES.find(p => p.id === o.style).label), 1200); }
  saveToolPrefs();
  renderTray();
  updateToolDots();
  emit('opts');
});

// undo / redo buttons
on('history', (u, r) => { $('#btn-undo').disabled = !u; $('#btn-redo').disabled = !r; });
$('#btn-undo').addEventListener('click', () => undo());
$('#btn-redo').addEventListener('click', () => redo());

// lamp + focus + search
// click toggles the lamp; long-press or right-click opens its settings
let lampPress = null;
$('#btn-lamp').addEventListener('contextmenu', e => { e.preventDefault(); togglePopover($('#lamp-pop'), $('#btn-lamp')); });
$('#btn-lamp').addEventListener('pointerdown', () => {
  clearTimeout(lampPress);
  lampPress = setTimeout(() => { lampPress = 'long'; togglePopover($('#lamp-pop'), $('#btn-lamp'), true); }, 450);
});
$('#btn-lamp').addEventListener('pointerleave', () => { if (lampPress !== 'long') clearTimeout(lampPress); });
$('#btn-lamp').addEventListener('click', () => {
  if (lampPress === 'long') { lampPress = null; return; }
  clearTimeout(lampPress);
  lampPress = null;
  setLamp();
  if (isLampOn()) {
    lampHint();
    if (!prefs.get('lampPopShown', false)) { prefs.set('lampPopShown', true); togglePopover($('#lamp-pop'), $('#btn-lamp'), true); }
  }
});
$('#btn-focus').addEventListener('click', () => togglePopover($('#focus-pop'), $('#btn-focus')));
$('#btn-zen').addEventListener('click', () => { closePopovers(); toggleZen(); });
$('#btn-search').addEventListener('click', openSearch);
function openSearch() {
  setSidebar(true);
  showTab('search');
  setTimeout(() => { $('#search-input').focus(); $('#search-input').select(); }, 60);
}

// ================= top bar =================
$('#btn-home').addEventListener('click', () => goHome());
function goHome() { location.hash = ''; }
document.querySelectorAll('#lib-lang, #btn-lang').forEach(b => b.addEventListener('click', toggleLang));
$('#btn-book').addEventListener('click', () => togglePopover($('#book-pop'), $('#btn-book')));
$('#lib-book').addEventListener('click', () => togglePopover($('#book-pop'), $('#lib-book')));
document.querySelectorAll('#shelf-view button').forEach(b => b.addEventListener('click', () => {
  if ((b.dataset.v === 'shelf') !== F.shelf) toggleFeature('shelf');
}));
on('feature', (id, v) => {
  if (id === 'book' && S.doc) { v ? enterBook() : exitBook(); }
  if (id === 'shelf' && document.body.dataset.view === 'library') renderShelf();
  if (id === 'rtlBooks') refreshBook();
});
$('#btn-sidebar').addEventListener('click', () => setSidebar());
$('#btn-prev').addEventListener('click', () => S.viewer.goTo(S.viewer.current - 1));
$('#btn-next').addEventListener('click', () => S.viewer.goTo(S.viewer.current + 1));
$('#page-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') { const n = parseInt(e.target.value, 10); if (n) S.viewer.goTo(n); e.target.blur(); }
  if (e.key === 'Escape') { e.target.value = S.viewer.current; e.target.blur(); }
});
$('#page-input').addEventListener('focus', e => e.target.select());
$('#page-input').addEventListener('blur', e => { e.target.value = S.viewer.current; });
const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
function zoomStep(dir) {
  const s = S.viewer.scale;
  const next = dir > 0 ? ZOOMS.find(z => z > s + 0.01) : [...ZOOMS].reverse().find(z => z < s - 0.01);
  if (next) S.viewer.setScale(next);
}
$('#zoom-in').addEventListener('click', () => zoomStep(1));
$('#zoom-out').addEventListener('click', () => zoomStep(-1));
$('#zoom-val').addEventListener('click', () => { S.viewer.fitWidth(); toast('Fit to screen'); });
$('#btn-fit').addEventListener('click', () => {
  // on: fill the screen width and keep fitting; off: back to the comfortable size (which also fits)
  if (S.viewer.fitMode === 'width') { S.viewer.fitAuto(); toast(t('Comfortable size')); }
  else { S.viewer.fitWidth(); toast(t('Fit to screen')); }
});
$('#btn-theme').addEventListener('click', cycleTheme);
$('#lib-theme').addEventListener('click', cycleTheme);
$('#btn-help').addEventListener('click', () => $('#help').showModal());
$('#help-close').addEventListener('click', () => $('#help').close());
$('#help').addEventListener('click', e => { if (e.target === $('#help')) $('#help').close(); });

// ctrl + wheel / trackpad pinch zoom
viewport.addEventListener('wheel', e => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  const f = Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022));
  S.viewer.setScale(S.viewer.scale * f, { x: e.clientX, y: e.clientY });
}, { passive: false });

// touch pinch zoom (two fingers)
let pinch = null;
viewport.addEventListener('touchstart', e => {
  if (e.touches.length === 2) {
    const [a, b] = e.touches;
    pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), s: S.viewer.scale };
  }
}, { passive: true });
viewport.addEventListener('touchmove', e => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const [a, b] = e.touches;
  const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  S.viewer.setScale(pinch.s * (d / pinch.d), { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
}, { passive: false });
viewport.addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; });

// ================= keyboard =================
const TOOL_KEYS = { v: 'read', p: 'pen', h: 'hl', s: 'shape', t: 'text', e: 'eraser' };
addEventListener('keydown', e => {
  const typing = e.target.closest?.('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]');
  const mod = e.ctrlKey || e.metaKey;
  if (document.body.dataset.view !== 'reader') return;

  if (mod && (e.key.toLowerCase() === 'f' || e.code === 'KeyF')) { e.preventDefault(); openSearch(); return; }
  if (typing) return;
  if (mod && (e.key.toLowerCase() === 'z' || e.code === 'KeyZ')) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && (e.key.toLowerCase() === 'y' || e.code === 'KeyY')) { e.preventDefault(); redo(); return; }
  if (mod && (e.key === '=' || e.key === '+')) { e.preventDefault(); zoomStep(1); return; }
  if (mod && e.key === '-') { e.preventDefault(); zoomStep(-1); return; }
  if (mod && e.key === '0') { e.preventDefault(); S.viewer.fitWidth(); return; }
  if (mod || e.altKey) return;

  // use the physical key so shortcuts also work on an Arabic keyboard layout
  const k = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : (e.code?.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase());
  if (TOOL_KEYS[k]) { setTool(TOOL_KEYS[k]); return; }
  if (k === 'l') { setLamp(); if (isLampOn()) lampHint(); return; }
  if (k === 'z') { toggleZen(); return; }
  if (k === 'f') { togglePopover($('#focus-pop'), $('#btn-focus')); return; }
  if (k === 'b') { setSidebar(); return; }
  if (k === 'k') { const on = toggleFeature('book'); toast(on ? 'Two-page book' : 'Scrolling pages'); return; }
  if (k === 'd' && F.dogears) { toggleDogear(); return; }
  if (k === 'm' && F.ribbon) { ribbonHere(); return; }
  if (k === '?') { $('#help').showModal(); return; }
  if (k === '+' || k === '=') { zoomStep(1); return; }
  if (k === '-') { zoomStep(-1); return; }
  if (k === '0') { S.viewer.fitWidth(); return; }
  if (k === ']' ) { S.viewer.goTo(S.viewer.current + 1); return; }
  if (k === '[') { S.viewer.goTo(S.viewer.current - 1); return; }
  if (e.key === 'Escape') {
    if (document.body.classList.contains('zen')) { toggleZen(false); return; }
    closePopovers(); hideMenu();
    if (S.tool !== 'read') setTool('read');
    return;
  }
  if (isLampOn() && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    nudgeLamp(e.key === 'ArrowDown' ? 1 : -1, viewport);
  }
});

// save on leave
addEventListener('visibilitychange', () => { if (document.hidden) { flushSave(); flushMeta(); } });
addEventListener('pagehide', () => { flushSave(); flushMeta(); });

// ================= boot =================
applyStaticLang();
initTheme();
initFeatures();
initInk(pagesEl);
initHighlights(pagesEl);
initSelect(pagesEl);
initBook();
initMarks();
initQuran();
initStorage();
initLamp();
initSidebar();
initSearch();
initProgress();
initFocus();
if (prefs.get('sidebar', false) && innerWidth > 980) document.body.classList.add('sb-open');
requestAnimationFrame(() => setTool('read'));
route();

// ================= installable app =================
// offline support for the installed app (needs https, or localhost while developing)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('offline support unavailable', err));
}
// Install button: the browser offers installation, we show our own button for it
let installPrompt = null;
const installBtn = $('#lib-install');
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installPrompt = e;
  installBtn.hidden = false;
});
installBtn.addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  const { outcome } = await installPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
  if (outcome === 'accepted') installBtn.hidden = true;
  installPrompt = null;
});
addEventListener('appinstalled', () => {
  installBtn.hidden = true;
  toast(t('eqra2 is installed. Find it with your other apps.'), 4500);
});
// opened from the file manager ("Open with eqra2"): read the PDF that was passed in
if ('launchQueue' in window) {
  window.launchQueue.setConsumer(async params => {
    const handle = params.files?.[0];
    if (handle) importFile(await handle.getFile());
  });
}
