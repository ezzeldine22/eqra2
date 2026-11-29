// Sidebar: outline (bookmarks), page thumbnails, notes and search tabs.
import { t } from './i18n.js';
import { S, on } from './state.js';
import { $, escapeHtml } from './ui.js';
import { prefs } from './store.js';
import { renderNotesList } from './highlights.js';

let thumbIO = null;
let activeTab = 'outline';

export function setSidebar(open) {
  document.body.classList.toggle('sb-open', open ?? !document.body.classList.contains('sb-open'));
  prefs.set('sidebar', document.body.classList.contains('sb-open'));
  setTimeout(() => S.viewer?.refit(), 460);   // keep the page fitting next to the sidebar
}
export function showTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.sb-tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.sb-panel').forEach(p => { p.hidden = p.dataset.panel !== tab; });
  if (tab === 'pages') buildThumbs();
  if (tab === 'notes') renderNotesList();
  prefs.set('sbTab', tab);
}

export function initSidebar() {
  document.querySelectorAll('.sb-tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  on('page', n => {
    if (activeTab !== 'pages') return;
    const panel = $('#thumbs-panel');
    panel.querySelectorAll('.thumb.current').forEach(t => t.classList.remove('current'));
    const t = panel.querySelector(`.thumb[data-n="${n}"]`);
    if (t) { t.classList.add('current'); t.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  });
  showTab(prefs.get('sbTab', 'outline') === 'search' ? 'outline' : prefs.get('sbTab', 'outline'));
}

// ---------- outline ----------
export async function buildOutline() {
  const panel = $('#outline-panel');
  panel.innerHTML = `<div class="empty muted">${t('Loading outline…')}</div>`;
  const pdf = S.viewer.pdf;
  let outline = null;
  try { outline = await pdf.getOutline(); } catch {}
  if (!outline || !outline.length) {
    panel.innerHTML = `<div class="empty"><i class="ti ti-list-tree"></i><strong>${t('No outline in this PDF')}</strong>${t('Use the Pages tab to jump around, or search for a chapter title.')}</div>`;
    return;
  }
  const resolve = async item => {
    try {
      let dest = item.dest;
      if (typeof dest === 'string') dest = await pdf.getDestination(dest);
      if (!Array.isArray(dest)) return null;
      const ref = dest[0];
      const idx = typeof ref === 'number' ? ref : await pdf.getPageIndex(ref);
      let y = null;
      if (dest[1]?.name === 'XYZ' && typeof dest[3] === 'number') y = dest[3];
      if (dest[1]?.name === 'FitH' && typeof dest[2] === 'number') y = dest[2];
      return { page: idx + 1, y };
    } catch { return null; }
  };
  const build = async (items, lvl) => {
    const parts = [];
    for (const it of items) {
      const d = await resolve(it);
      const kids = it.items?.length ? `<div class="ol-children">${await build(it.items, lvl + 1)}</div>` : '';
      parts.push(`<button class="ol-item lvl${Math.min(lvl, 2)}" ${d ? `data-page="${d.page}" data-y="${d.y ?? ''}"` : ''}><span class="t" dir="auto">${escapeHtml(it.title)}</span>${d ? `<span class="p">${d.page}</span>` : ''}</button>${kids}`);
    }
    return parts.join('');
  };
  panel.innerHTML = await build(outline, 0);
  panel.onclick = e => {
    const b = e.target.closest('.ol-item');
    if (!b || !b.dataset.page) return;
    const n = +b.dataset.page;
    const y = b.dataset.y;
    const p = S.viewer.pages[n - 1];
    if (y !== '' && p) S.viewer.revealPoint(n, 0, Math.max(0, p.h - +y) + 60);
    else S.viewer.goTo(n);
    if (innerWidth <= 720) setSidebar(false);
  };
}

// ---------- thumbnails ----------
function buildThumbs() {
  const panel = $('#thumbs-panel');
  if (panel.dataset.doc === S.doc?.id) return;
  panel.dataset.doc = S.doc.id;
  thumbIO?.disconnect();
  const pages = S.viewer.pages;
  panel.innerHTML = `<div class="thumbs">${pages.map(p => `
    <button class="thumb${p.n === S.viewer.current ? ' current' : ''}" data-n="${p.n}">
      <div class="thumb-img" style="aspect-ratio:${p.w}/${p.h}"><canvas></canvas></div><span>${p.n}</span>
    </button>`).join('')}</div>`;
  thumbIO = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const t = e.target;
      thumbIO.unobserve(t);
      S.viewer.renderThumb(+t.dataset.n, t.querySelector('canvas'), 130).catch(() => {});
    });
  }, { root: panel, rootMargin: '200px 0px' });
  panel.querySelectorAll('.thumb').forEach(t => thumbIO.observe(t));
  panel.onclick = e => {
    const t = e.target.closest('.thumb');
    if (!t) return;
    S.viewer.goTo(+t.dataset.n);
    if (innerWidth <= 720) setSidebar(false);
  };
  requestAnimationFrame(() => panel.querySelector('.thumb.current')?.scrollIntoView({ block: 'center' }));
}
export function resetSidebar() {
  const panel = $('#thumbs-panel');
  panel.dataset.doc = '';
  panel.innerHTML = '';
  if (activeTab === 'pages') buildThumbs();
}
