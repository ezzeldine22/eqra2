// Text highlights (from selection), notes on highlights, notes list and Markdown export.
import { t, tn } from './i18n.js';
import { S, on, emit, uid, commit, HL_COLORS } from './state.js';
import { $, toast, escapeHtml, downloadText, safeColor, safeNum, safeId } from './ui.js';

const menu = $('#selmenu');
const card = $('#notecard');
let menuCtx = null;     // { kind: 'selection', range } | { kind: 'highlight', h }
let cardH = null;

// ---------- rendering ----------
export function renderHighlights(n) {
  const p = S.viewer?.pages[n - 1];
  if (!p) return;
  const hs = S.annots.highlights.filter(h => h.page === n);
  p.hl.innerHTML = hs.map(h => h.rects.map(([x, y, w, hh]) =>
    `<div class="hl" data-id="${safeId(h.id)}" style="left:${safeNum(x)}px;top:${safeNum(y)}px;width:${safeNum(w)}px;height:${safeNum(hh)}px;background:${safeColor(h.color, '#ffd84d')}"></div>`).join('')).join('');
  p.ov.querySelectorAll('.note-badge').forEach(b => b.remove());
  hs.filter(h => h.note).forEach(h => {
    const last = h.rects[h.rects.length - 1];
    const b = document.createElement('button');
    b.className = 'note-badge';
    b.innerHTML = '<i class="ti ti-message"></i>';
    b.title = h.note;
    b.style.left = Math.min(p.w - 10, last[0] + last[2] + 2) + 'px';
    b.style.top = last[1] - 12 + 'px';
    b.addEventListener('pointerdown', e => e.stopPropagation());
    b.addEventListener('click', e => { e.stopPropagation(); openCard(h, b); });
    p.ov.appendChild(b);
  });
}
export function renderAllHighlights() {
  S.viewer?.pages.forEach(p => renderHighlights(p.n));
  renderNotesList();
}

// ---------- mutations (undoable) ----------
function addHighlight(h) {
  commit({
    redo() { S.annots.highlights.push(h); changed(h.page); },
    undo() { removeFromList(h.id); changed(h.page); },
  });
}
function removeHighlight(h) {
  const idx = S.annots.highlights.indexOf(h);
  commit({
    redo() { removeFromList(h.id); changed(h.page); },
    undo() { S.annots.highlights.splice(Math.max(0, idx), 0, h); changed(h.page); },
  });
}
function editHighlight(h, patch) {
  const before = Object.fromEntries(Object.keys(patch).map(k => [k, h[k]]));
  commit({
    redo() { Object.assign(h, patch); changed(h.page); },
    undo() { Object.assign(h, before); changed(h.page); },
  });
}
function removeFromList(id) {
  const i = S.annots.highlights.findIndex(x => x.id === id);
  if (i >= 0) S.annots.highlights.splice(i, 1);
}
function changed(page) { renderHighlights(page); renderNotesList(); emit('highlights'); }

// ---------- selection -> rects ----------
function selectionRects(range) {
  const byPage = new Map();
  const viewer = S.viewer;
  const pageBoxes = viewer.pages.filter(p => p.visible).map(p => ({ p, r: p.el.getBoundingClientRect() }));
  for (const cr of range.getClientRects()) {
    if (cr.width < 1 || cr.height < 1) continue;
    const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
    const hit = pageBoxes.find(({ r }) => cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom);
    if (!hit) continue;
    const s = viewer.scale;
    const rect = [(cr.left - hit.r.left) / s, (cr.top - hit.r.top) / s, cr.width / s, cr.height / s];
    if (!byPage.has(hit.p.n)) byPage.set(hit.p.n, []);
    byPage.get(hit.p.n).push(rect);
  }
  for (const [n, rects] of byPage) byPage.set(n, mergeRects(rects));
  return byPage;
}
function mergeRects(rects) {
  rects.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const lines = [];
  for (const r of rects) {
    const line = lines.find(l => {
      const top = Math.max(l[1], r[1]), bot = Math.min(l[1] + l[3], r[1] + r[3]);
      return bot - top > Math.min(l[3], r[3]) * 0.5 && r[0] <= l[0] + l[2] + 4 && r[0] + r[2] >= l[0] - 4;
    });
    if (line) {
      const x = Math.min(line[0], r[0]), y = Math.min(line[1], r[1]);
      const x2 = Math.max(line[0] + line[2], r[0] + r[2]), y2 = Math.max(line[1] + line[3], r[1] + r[3]);
      line[0] = x; line[1] = y; line[2] = x2 - x; line[3] = y2 - y;
    } else lines.push([...r]);
  }
  // drop rects fully contained in others (duplicate spans)
  return lines.filter((a, i) => !lines.some((b, j) => j !== i && b[0] <= a[0] && b[1] <= a[1] && b[0] + b[2] >= a[0] + a[2] && b[1] + b[3] >= a[1] + a[3] && (j < i || b[2] * b[3] > a[2] * a[3])))
    .map(r => r.map(v => Math.round(v * 100) / 100));
}

function createFromSelection(color, withNote) {
  const sel = getSelection();
  if (!sel.rangeCount || sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  const text = sel.toString().replace(/\s+/g, ' ').trim();
  const byPage = selectionRects(range);
  sel.removeAllRanges();
  hideMenu();
  let first = null;
  for (const [page, rects] of byPage) {
    if (!rects.length) continue;
    const h = { id: uid(), page, rects, color, text: byPage.size > 1 ? text : text, note: '', created: Date.now() };
    addHighlight(h);
    first ||= h;
  }
  if (first && withNote) setTimeout(() => openCard(first), 30);
}

// ---------- menus ----------
function buildSwatches() {
  const wrap = $('#sel-swatches');
  wrap.innerHTML = HL_COLORS.map(c => `<button class="swatch" data-c="${c.c}" style="background:${c.c}" aria-label="${t('{name} highlight', { name: t(c.name) })}" data-tip="${t(c.name)}"></button>`).join('');
  wrap.addEventListener('click', e => {
    const b = e.target.closest('.swatch');
    if (!b) return;
    const c = b.dataset.c;
    if (menuCtx?.kind === 'highlight') { editHighlight(menuCtx.h, { color: c }); hideMenu(); }
    else createFromSelection(c, false);
  });
}

function showMenuAt(rect, ctx) {
  menuCtx = ctx;
  menu.hidden = false;
  $('#sel-delete').hidden = ctx.kind !== 'highlight';
  $('#sel-copy').hidden = false;
  menu.querySelectorAll('.swatch').forEach(s => s.classList.toggle('active', ctx.kind === 'highlight' && s.dataset.c === ctx.h.color));
  const w = menu.offsetWidth, h = menu.offsetHeight;
  let top = rect.top - h - 10;
  if (top < 76) top = rect.bottom + 10;
  menu.style.left = Math.min(innerWidth - w - 10, Math.max(10, rect.left + rect.width / 2 - w / 2)) + 'px';
  menu.style.top = top + 'px';
}
export function hideMenu() { menu.hidden = true; menuCtx = null; }

function openCard(h, anchorEl) {
  hideMenu();
  cardH = h;
  card.hidden = false;
  $('#nc-quote').textContent = h.text || t('Highlighted area');
  $('#nc-text').value = h.note || '';
  $('#nc-meta').textContent = t('Page {n}', { n: h.page });
  const p = S.viewer.pages[h.page - 1];
  let r;
  if (anchorEl) r = anchorEl.getBoundingClientRect();
  else {
    const pr = p.el.getBoundingClientRect(), s = S.viewer.scale, last = h.rects[h.rects.length - 1];
    r = { left: pr.left + last[0] * s, top: pr.top + last[1] * s, width: last[2] * s, height: last[3] * s, bottom: pr.top + (last[1] + last[3]) * s };
  }
  const w = card.offsetWidth, ch = card.offsetHeight;
  let top = r.bottom + 10;
  if (top + ch > innerHeight - 90) top = Math.max(80, r.top - ch - 10);
  card.style.left = Math.min(innerWidth - w - 12, Math.max(12, r.left + r.width / 2 - w / 2)) + 'px';
  card.style.top = top + 'px';
  setTimeout(() => $('#nc-text').focus(), 20);
}
function closeCard() {
  if (!cardH) { card.hidden = true; return; }
  const v = $('#nc-text').value.trim();
  if (v !== (cardH.note || '')) editHighlight(cardH, { note: v });
  cardH = null;
  card.hidden = true;
}

function highlightAt(p, pt) {
  const hs = S.annots.highlights.filter(h => h.page === p.n);
  for (let i = hs.length - 1; i >= 0; i--) {
    if (hs[i].rects.some(([x, y, w, h]) => pt.x >= x && pt.x <= x + w && pt.y >= y && pt.y <= y + h)) return hs[i];
  }
  return null;
}

// ---------- notes list ----------
export function renderNotesList() {
  const list = $('#notes-list');
  if (!list) return;
  const hs = [...S.annots.highlights].sort((a, b) => a.page - b.page || a.rects[0][1] - b.rects[0][1]);
  const inkPages = Object.entries(S.annots.ink).filter(([, arr]) => arr.length).map(([n, arr]) => ({ page: +n, count: arr.length }));
  const total = hs.length;
  const badge = $('#notes-count');
  badge.hidden = !total;
  badge.textContent = total;
  $('#notes-sub').textContent = total ? `${tn(total, '{n} highlight', '{n} highlights')} · ${t('{n} with notes', { n: hs.filter(h => h.note).length })}` : t('Highlights and notes');
  if (!total && !inkPages.length) {
    list.innerHTML = `<div class="empty"><i class="ti ti-highlight"></i><strong>${t('Nothing marked yet')}</strong>${t('Select text while reading to highlight it or add a note. Everything you mark shows up here.')}</div>`;
    return;
  }
  const groups = new Map();
  hs.forEach(h => { if (!groups.has(h.page)) groups.set(h.page, []); groups.get(h.page).push({ h }); });
  inkPages.forEach(ip => { if (!groups.has(ip.page)) groups.set(ip.page, []); groups.get(ip.page).push({ ink: ip.count }); });
  list.innerHTML = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([page, items]) => `
    <div class="note-group"><div class="ng-title">${t('Page {n}', { n: page })}</div>
      ${items.map(it => it.h
        ? `<button class="note-item" data-id="${safeId(it.h.id)}" style="--c:${safeColor(it.h.color, '#ffd84d')}"><q dir="auto">${escapeHtml(it.h.text || t('Highlighted area'))}</q>${it.h.note ? `<p dir="auto">${escapeHtml(it.h.note)}</p>` : ''}</button>`
        : `<button class="note-item" data-page="${page}" style="--c:var(--gold)"><span class="ink-tag"><i class="ti ti-scribble"></i>${tn(it.ink, '{n} drawing and text', '{n} drawings and text')}</span></button>`).join('')}
    </div>`).join('');
}

export function exportMarkdown() {
  const hs = [...S.annots.highlights].sort((a, b) => a.page - b.page || a.rects[0][1] - b.rects[0][1]);
  if (!hs.length) { toast('Highlight some text first, then export.'); return; }
  let md = `# ${S.doc.name}\n\n_Notes exported from eqra2 on ${new Date().toLocaleDateString()}_\n`;
  let lastPage = 0;
  for (const h of hs) {
    if (h.page !== lastPage) { md += `\n## Page ${h.page}\n`; lastPage = h.page; }
    md += `\n> ${(h.text || '').replace(/\n/g, ' ')}\n`;
    if (h.note) md += `\n${h.note}\n`;
  }
  const textNotes = Object.entries(S.annots.ink).flatMap(([n, arr]) => arr.filter(i => i.t === 'text').map(i => ({ page: +n, text: i.text })));
  if (textNotes.length) {
    md += `\n## Handwritten notes\n`;
    textNotes.sort((a, b) => a.page - b.page).forEach(t => { md += `\n- p. ${t.page}: ${t.text.replace(/\n/g, ' ')}`; });
    md += '\n';
  }
  downloadText(S.doc.name.replace(/\.pdf$/i, '') + ' — notes.md', md);
  toast('Notes exported as Markdown');
}

export function flashHighlight(id) {
  const h = S.annots.highlights.find(x => x.id === id);
  if (!h) return;
  S.viewer.revealPoint(h.page, h.rects[0][0], h.rects[0][1]);
  setTimeout(() => {
    S.viewer.pages[h.page - 1].hl.querySelectorAll(`[data-id="${id}"]`).forEach(el => {
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    });
  }, 450);
}

// ---------- init ----------
export function initHighlights(pagesEl) {
  buildSwatches();
  on('highlights-reset', renderAllHighlights);

  pagesEl.addEventListener('pointerdown', e => {
    const tl = e.target.closest('.textLayer');
    if (tl && S.tool === 'read') tl.classList.add('selecting');
  });
  document.addEventListener('pointerup', e => {
    document.querySelectorAll('.textLayer.selecting').forEach(t => t.classList.remove('selecting'));
    if (S.tool !== 'read' || menu.contains(e.target) || card.contains(e.target)) return;
    if (S.inkGesture) { S.inkGesture = false; return; }   // a drawing was clicked or dragged
    setTimeout(() => {
      const sel = getSelection();
      if (sel.rangeCount && !sel.isCollapsed && sel.toString().trim()) {
        const node = sel.anchorNode?.parentElement;
        if (!node?.closest('.textLayer')) return;
        const range = sel.getRangeAt(0);
        const rects = range.getClientRects();
        const r = rects[0] ? rects[0] : range.getBoundingClientRect();
        showMenuAt(r, { kind: 'selection' });
        return;
      }
      if (!pagesEl.contains(e.target)) return;
      // click on an existing highlight?
      const p = S.viewer?.pageFromEl(e.target);
      if (!p) { hideMenu(); return; }
      const h = highlightAt(p, S.viewer.toPage(p, e.clientX, e.clientY));
      if (h) {
        showMenuAt({ left: e.clientX - 10, top: e.clientY - 8, width: 20, bottom: e.clientY + 8 }, { kind: 'highlight', h });
      } else hideMenu();
    }, 10);
  });
  document.addEventListener('pointerdown', e => {
    if (!menu.hidden && !menu.contains(e.target)) hideMenu();
    if (!card.hidden && !card.contains(e.target) && !e.target.closest('.note-badge')) closeCard();
  });

  $('#sel-note').addEventListener('click', () => {
    if (menuCtx?.kind === 'highlight') openCard(menuCtx.h);
    else createFromSelection(HL_COLORS[0].c, true);
  });
  $('#sel-copy').addEventListener('click', async () => {
    const text = menuCtx?.kind === 'highlight' ? menuCtx.h.text : getSelection().toString();
    try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copy is blocked in this browser'); }
    hideMenu();
  });
  $('#sel-delete').addEventListener('click', () => {
    if (menuCtx?.kind === 'highlight') { removeHighlight(menuCtx.h); toast('Highlight removed. Press Ctrl Z to undo.'); }
    hideMenu();
  });
  $('#nc-done').addEventListener('click', closeCard);
  $('#nc-text').addEventListener('keydown', e => {
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); closeCard(); }
  });

  $('#notes-list').addEventListener('click', e => {
    const b = e.target.closest('.note-item');
    if (!b) return;
    if (b.dataset.id) flashHighlight(b.dataset.id);
    else S.viewer.goTo(+b.dataset.page);
  });
  $('#btn-export').addEventListener('click', exportMarkdown);
}
