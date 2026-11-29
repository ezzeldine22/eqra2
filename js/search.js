// Full-text search: background index, results list and in-page hit highlighting.
// Matching ignores whitespace, so phrases that wrap across lines still match.
import { t } from './i18n.js';
import { S, emit } from './state.js';
import { $, escapeHtml } from './ui.js';

let index = [];        // per page: { disp, stripped, map }
let indexing = null;
let state = { q: '', results: [], cur: -1 };
let words = 0;

// Matching ignores spaces, case, Arabic diacritics (tashkeel) and tatweel,
// and treats letter variants alike (أ إ آ ٱ → ا, ى → ي, ة → ه, ؤ → و, ئ → ي).
const AR_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
function normCh(ch) {
  if (/\s/.test(ch)) return '';
  return ch.normalize('NFKC').toLowerCase()
    .replace(AR_MARKS, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/\s/g, '');
}
const norm = s => [...s].map(normCh).join('');

function buildEntry(items) {
  let disp = '';
  let stripped = '';
  const map = [];
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    for (const ch of it.str) {
      if (/\s/.test(ch)) { disp += ' '; continue; }
      for (const c of normCh(ch)) { map.push(disp.length); stripped += c; }
      disp += ch;
    }
    if (it.hasEOL) disp += ' ';
  }
  return { disp, stripped, map };
}

export function resetSearch() {
  index = []; indexing = null; words = 0;
  state = { q: '', results: [], cur: -1 };
  $('#search-input').value = '';
  renderResults();
}


export function buildIndex() {
  if (indexing) return indexing;
  const doc = S.doc;
  indexing = (async () => {
    const pages = S.viewer.pages;
    for (let i = 0; i < pages.length; i++) {
      if (S.doc !== doc) return;
      const p = pages[i];
      const tc = p.textContent || await p.page.getTextContent();
      index[i] = buildEntry(tc.items);
      words += index[i].disp.split(/\s+/).filter(Boolean).length;
      if (i % 20 === 0) {
        if (state.q) $('#search-meta').textContent = t('Indexing… {pct}%', { pct: Math.round((i / pages.length) * 100) });
        await new Promise(r => setTimeout(r, 0));
      }
    }
    emit('indexed', words);
  })();
  return indexing;
}

export async function runSearch(q) {
  state.q = q;
  const needle = norm(q.replace(/\s+/g, ''));
  if (!needle) {
    state.results = []; state.cur = -1;
    renderResults(); applyAllHits();
    return;
  }
  await buildIndex();
  if (state.q !== q) return;
  const results = [];
  index.forEach((e, i) => {
    if (!e) return;
    let from = 0, k = 0, at;
    while ((at = e.stripped.indexOf(needle, from)) !== -1) {
      const s = e.map[at], end = e.map[at + needle.length - 1] + 1;
      results.push({ page: i + 1, k: k++, s, end });
      from = at + needle.length;
      if (results.length > 2000) break;
    }
  });
  state.results = results;
  state.cur = results.length ? firstFromCurrentPage(results) : -1;
  renderResults();
  applyAllHits();
  if (state.cur >= 0) revealCurrent();
}
function firstFromCurrentPage(results) {
  const i = results.findIndex(r => r.page >= S.viewer.current);
  return i < 0 ? 0 : i;
}

export function step(dir) {
  if (!state.results.length) return;
  state.cur = (state.cur + dir + state.results.length) % state.results.length;
  renderResults(true);
  applyAllHits();
  revealCurrent();
}

function renderResults(onlyCurrent = false) {
  const meta = $('#search-meta');
  const list = $('#search-results');
  if (!state.q.trim()) {
    meta.textContent = '';
    list.innerHTML = `<div class="empty"><i class="ti ti-text-scan-2"></i><strong>${t('Find anything')}</strong>${t('Search words or phrases across every page.')}</div>`;
    return;
  }
  const n = state.results.length;
  meta.textContent = n ? t('{cur} of {n} results', { cur: state.cur + 1, n: n + (n > 2000 ? '+' : '') }) : t('No results. Check the spelling, or this PDF may be a scan without text.');
  if (onlyCurrent) {
    list.querySelectorAll('.sr-item.current').forEach(el => el.classList.remove('current'));
    const el = list.querySelector(`[data-i="${state.cur}"]`);
    el?.classList.add('current');
    el?.scrollIntoView({ block: 'nearest' });
    return;
  }
  list.innerHTML = state.results.slice(0, 300).map((r, i) => {
    const d = index[r.page - 1].disp;
    const a = Math.max(0, r.s - 50), b = Math.min(d.length, r.end + 70);
    return `<button class="sr-item${i === state.cur ? ' current' : ''}" data-i="${i}"><b>${t('Page {n}', { n: r.page })}</b>${a > 0 ? '…' : ''}${escapeHtml(d.slice(a, r.s))}<mark>${escapeHtml(d.slice(r.s, r.end))}</mark>${escapeHtml(d.slice(r.end, b))}${b < d.length ? '…' : ''}</button>`;
  }).join('');
}

function revealCurrent() {
  const r = state.results[state.cur];
  if (!r) return;
  const p = S.viewer.pages[r.page - 1];
  const el = p.tl.querySelector('.hit.current');
  if (el) {
    const rr = el.getBoundingClientRect(), pr = p.el.getBoundingClientRect();
    S.viewer.revealPoint(r.page, 0, (rr.top - pr.top) / S.viewer.scale);
  } else {
    S.viewer.goTo(r.page, { smooth: false });
    state.pendingReveal = true;
  }
}

// ---------- hits inside text layers ----------
export function applyHits(p) {
  const tl = p.textLayer;
  if (!tl) return;
  const divs = tl.textDivs, strs = tl.textContentItemsStr;
  if (!divs || !strs) return;
  // restore
  if (p._hasHits) { divs.forEach((d, i) => { d.textContent = strs[i]; }); p._hasHits = false; }
  const needle = norm(state.q.replace(/\s+/g, ''));
  if (!needle || !state.results.some(r => r.page === p.n)) return;

  let stripped = '';
  const map = []; // stripped index -> [divIndex, charIndex]
  strs.forEach((s, di) => {
    for (let ci = 0; ci < s.length; ci++) {
      for (const c of normCh(s[ci])) { stripped += c; map.push([di, ci]); }
    }
  });
  const cur = state.results[state.cur];
  const ranges = new Map(); // div -> [[s,e,current]]
  let from = 0, k = 0, at;
  while ((at = stripped.indexOf(needle, from)) !== -1) {
    const isCur = cur && cur.page === p.n && cur.k === k;
    for (let j = at; j < at + needle.length; j++) {
      const [di, ci] = map[j];
      const arr = ranges.get(di) || [];
      const last = arr[arr.length - 1];
      if (last && last[1] >= ci - 1 && last[2] === isCur && last[3] === k) last[1] = ci + 1;
      else arr.push([ci, ci + 1, isCur, k]);
      ranges.set(di, arr);
    }
    from = at + needle.length; k++;
  }
  for (const [di, arr] of ranges) {
    const s = strs[di];
    const div = divs[di];
    const frag = document.createDocumentFragment();
    let pos = 0;
    for (const [a, b, isCur] of arr) {
      if (a > pos) frag.append(s.slice(pos, a));
      const span = document.createElement('span');
      span.className = 'hit' + (isCur ? ' current' : '');
      span.textContent = s.slice(a, b);
      frag.append(span);
      pos = b;
    }
    if (pos < s.length) frag.append(s.slice(pos));
    div.textContent = '';
    div.append(frag);
  }
  p._hasHits = true;
  if (state.pendingReveal && cur && cur.page === p.n) {
    state.pendingReveal = false;
    setTimeout(revealCurrent, 30);
  }
}
function applyAllHits() { S.viewer.pages.forEach(p => { if (p.textLayer) applyHits(p); }); }

export function initSearch() {
  const input = $('#search-input');
  let t;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => runSearch(input.value), 180); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); if (state.q !== input.value) runSearch(input.value); else step(e.shiftKey ? -1 : 1); }
    if (e.key === 'Escape') { input.blur(); }
  });
  $('#search-next').addEventListener('click', () => step(1));
  $('#search-prev').addEventListener('click', () => step(-1));
  $('#search-results').addEventListener('click', e => {
    const b = e.target.closest('.sr-item');
    if (!b) return;
    state.cur = +b.dataset.i;
    renderResults(true);
    applyAllHits();
    revealCurrent();
  });
  renderResults();
}
