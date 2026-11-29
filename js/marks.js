// Book-style marks: dog-eared corners, a silk ribbon bookmark, and colored index tabs.
import { t as tr } from './i18n.js';
import { S, on, emit, commit, uid } from './state.js';
import { F } from './features.js';
import { $, toast, togglePopover, closePopovers, escapeHtml, safeColor, safeNum, safeId } from './ui.js';

const TAB_COLORS = ['#e8b960', '#8cc8ff', '#ff9ecb', '#8fe3a0', '#c3a6ff', '#ff9f80'];
let tabColor = TAB_COLORS[0];

function A() {
  S.annots.dogears ||= [];
  S.annots.tabs ||= [];
  if (S.annots.ribbon === undefined) S.annots.ribbon = null;
  return S.annots;
}

// ================= rendering =================
export function renderMarks() {
  if (!S.doc || !S.viewer?.pages.length) return;
  A();
  S.viewer.pages.forEach(renderPageMarks);
  renderTabs();
  renderMarksList();
  updateRibbonBtn();
}

function renderPageMarks(p) {
  const a = A();
  let d = p.el.querySelector(':scope > .dogear');
  if (!d) {
    d = document.createElement('button');
    d.className = 'dogear';
    d.addEventListener('pointerdown', e => { e.stopPropagation(); S.inkGesture = true; });
    d.addEventListener('click', e => { e.stopPropagation(); toggleDogear(p.n); });
    p.el.appendChild(d);
  }
  const folded = a.dogears.includes(p.n);
  d.classList.toggle('on', folded);
  d.setAttribute('aria-label', tr(folded ? 'Unfold page corner' : 'Fold page corner'));
  d.title = tr(folded ? 'Unfold corner (D)' : 'Fold corner (D)');

  let r = p.el.querySelector(':scope > .ribbon');
  if (a.ribbon === p.n) {
    if (!r) {
      r = document.createElement('div');
      r.className = 'ribbon';
      r.setAttribute('aria-hidden', 'true');
      p.el.appendChild(r);
    }
  } else r?.remove();
}

// ================= dog-ears =================
export function toggleDogear(n = S.viewer.current) {
  if (!F.dogears) return;
  const a = A();
  const was = a.dogears.includes(n);
  const set = v => {
    const i = a.dogears.indexOf(n);
    if (v && i < 0) a.dogears.push(n);
    if (!v && i >= 0) a.dogears.splice(i, 1);
    a.dogears.sort((x, y) => x - y);
    renderPageMarks(S.viewer.pages[n - 1]);
    renderMarksList();
  };
  commit({ redo: () => set(!was), undo: () => set(was) });
  toast(tr(was ? 'Unfolded page {n}' : 'Folded the corner of page {n}', { n }), 1600);
}

// ================= ribbon =================
function setRibbon(n) {
  const a = A();
  const before = a.ribbon;
  if (before === n) return;
  const apply = v => {
    const old = a.ribbon;
    a.ribbon = v;
    if (old) renderPageMarks(S.viewer.pages[old - 1]);
    if (v) renderPageMarks(S.viewer.pages[v - 1]);
    renderMarksList();
    updateRibbonBtn();
  };
  commit({ redo: () => apply(n), undo: () => apply(before) });
}
export function ribbonHere() {
  if (!F.ribbon) return;
  const n = S.viewer.current;
  if (A().ribbon === n) { setRibbon(null); toast('Ribbon removed'); }
  else { setRibbon(n); toast(tr('Ribbon placed on page {n}', { n })); }
  closePopovers();
}
function updateRibbonBtn() {
  const a = A();
  const btn = $('#btn-ribbon');
  btn.classList.toggle('has-ribbon', !!a.ribbon);
  const here = a.ribbon === S.viewer?.current;
  $('#rb-place span').textContent = tr(here ? 'Remove the ribbon from this page' : 'Place the ribbon on this page');
  $('#rb-go').hidden = !a.ribbon || here;
  $('#rb-go span').textContent = a.ribbon ? tr('Go to the ribbon · page {n}', { n: a.ribbon }) : '';
}

// ================= index tabs =================
function addTab(label, color) {
  const a = A();
  const t = { id: uid(), page: S.viewer.current, label: label || tr('Page {n}', { n: S.viewer.current }), color };
  commit({
    redo() { a.tabs.push(t); a.tabs.sort((x, y) => x.page - y.page); renderTabs(); renderMarksList(); },
    undo() { const i = a.tabs.findIndex(x => x.id === t.id); if (i >= 0) a.tabs.splice(i, 1); renderTabs(); renderMarksList(); },
  });
  toast(tr('Tab added on page {n}', { n: t.page }));
}
function removeTab(id) {
  const a = A();
  const i = a.tabs.findIndex(x => x.id === id);
  if (i < 0) return;
  const t = a.tabs[i];
  commit({
    redo() { const j = a.tabs.findIndex(x => x.id === id); if (j >= 0) a.tabs.splice(j, 1); renderTabs(); renderMarksList(); },
    undo() { a.tabs.push(t); a.tabs.sort((x, y) => x.page - y.page); renderTabs(); renderMarksList(); },
  });
  toast('Tab removed. Press Ctrl Z to undo.');
}

function renderTabs() {
  const rail = $('#tabs-rail');
  const a = A();
  const cur = S.viewer?.current || 1;
  let activeId = null;
  a.tabs.forEach(t => { if (t.page <= cur) activeId = t.id; });
  rail.innerHTML = a.tabs.map(t => `
    <div class="itab${t.id === activeId ? ' current' : ''}" style="--c:${safeColor(t.color, '#e8b960')}" data-id="${safeId(t.id)}" data-page="${safeNum(t.page, 1)}" role="button" tabindex="0" aria-label="${escapeHtml(t.label)}, ${tr('Page {n}', { n: t.page })}">
      <span class="itab-label" dir="auto">${escapeHtml(t.label)}<small>${tr('p. {n}', { n: t.page })}</small></span>
      <button class="itab-x" data-x="${safeId(t.id)}" aria-label="${tr('Remove tab')}"><i class="ti ti-x"></i></button>
    </div>`).join('') + `<button class="itab add" id="tab-add" aria-label="${tr('Add an index tab here')}" data-tip="${tr('Add a tab on this page')}"><i class="ti ti-plus"></i></button>`;
}

function placeRail() {
  const rail = $('#tabs-rail');
  if (!S.doc || !F.tabs || document.body.dataset.view !== 'reader') { rail.hidden = true; return; }
  rail.hidden = false;
  const vp = S.viewer;
  let ref = null;
  if (document.body.classList.contains('book')) ref = vp.pages.find(p => p.el.classList.contains('spread-right') || p.el.classList.contains('spread-single'))
    || vp.pages.find(p => p.el.classList.contains('spread-left'));
  else ref = vp.pages[vp.current - 1];
  if (!ref) return;
  const r = ref.el.getBoundingClientRect();
  const left = Math.min(innerWidth - 34, r.right + (document.body.classList.contains('book') && F.edges ? 12 : 0));
  const top = Math.max(84, r.top + 36);
  rail.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}
function railLoop() {
  placeRail();
  requestAnimationFrame(railLoop);
}

// ================= notes panel list =================
function renderMarksList() {
  const el = $('#marks-list');
  if (!el || !S.doc) return;
  const a = A();
  const parts = [];
  if (F.ribbon && a.ribbon) parts.push(`<div class="mk-row"><span class="mk-title"><i class="ti ti-bookmark"></i>${tr('Ribbon')}</span><button class="chip-btn" data-go="${a.ribbon}">${tr('p. {n}', { n: a.ribbon })}</button></div>`);
  if (F.dogears && a.dogears.length) parts.push(`<div class="mk-row"><span class="mk-title"><i class="ti ti-file-symlink"></i>${tr('Folded pages')}</span><span class="mk-chips">${a.dogears.map(n => `<button class="chip-btn" data-go="${n}">${tr('p. {n}', { n })}</button>`).join('')}</span></div>`);
  if (F.tabs && a.tabs.length) parts.push(`<div class="mk-row"><span class="mk-title"><i class="ti ti-tags"></i>${tr('Tabs')}</span><span class="mk-chips">${a.tabs.map(t => `<button class="chip-btn" data-go="${safeNum(t.page, 1)}" style="--c:${safeColor(t.color, '#e8b960')}"><b class="dot-c"></b><span dir="auto">${escapeHtml(t.label)}</span></button>`).join('')}</span></div>`);
  el.innerHTML = parts.join('');
  el.hidden = !parts.length;
}

// ================= init =================
export function initMarks() {
  on('built', () => requestAnimationFrame(renderMarks));
  on('page', () => { if (S.doc) { renderTabs(); updateRibbonBtn(); } });
  on('feature', () => { if (S.doc) renderMarks(); });

  $('#btn-ribbon').addEventListener('click', () => { updateRibbonBtn(); togglePopover($('#ribbon-pop'), $('#btn-ribbon')); });
  $('#rb-place').addEventListener('click', ribbonHere);
  $('#rb-go').addEventListener('click', () => { const n = A().ribbon; if (n) S.viewer.goTo(n); closePopovers(); });

  const rail = $('#tabs-rail');
  rail.addEventListener('click', e => {
    const x = e.target.closest('[data-x]');
    if (x) { e.stopPropagation(); removeTab(x.dataset.x); return; }
    if (e.target.closest('#tab-add')) { openTabPop(); return; }
    const t = e.target.closest('.itab[data-page]');
    if (t) S.viewer.goTo(+t.dataset.page);
  });
  rail.addEventListener('keydown', e => {
    const t = e.target.closest('.itab[data-page]');
    if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); S.viewer.goTo(+t.dataset.page); }
  });

  $('#tab-colors').innerHTML = TAB_COLORS.map(c => `<button class="swatch${c === tabColor ? ' active' : ''}" data-c="${c}" style="background:${c}" aria-label="${tr('Tab color')}"></button>`).join('');
  $('#tab-colors').addEventListener('click', e => {
    const b = e.target.closest('.swatch');
    if (!b) return;
    tabColor = b.dataset.c;
    $('#tab-colors').querySelectorAll('.swatch').forEach(s => s.classList.toggle('active', s === b));
  });
  const submit = () => {
    addTab($('#tab-label').value.trim(), tabColor);
    closePopovers();
  };
  $('#tab-save').addEventListener('click', submit);
  $('#tab-label').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } if (e.key === 'Escape') closePopovers(); });

  $('#marks-list').addEventListener('click', e => {
    const b = e.target.closest('[data-go]');
    if (b) S.viewer.goTo(+b.dataset.go);
  });
  requestAnimationFrame(railLoop);
}

function openTabPop() {
  const pop = $('#tab-pop');
  $('#tab-page').textContent = tr('Page {n}', { n: S.viewer.current });
  $('#tab-label').value = '';
  $('#tab-label').placeholder = tr('Chapter or topic on page {n}', { n: S.viewer.current });
  togglePopover(pop, $('#tab-add'), true);
  setTimeout(() => $('#tab-label').focus(), 30);
}
