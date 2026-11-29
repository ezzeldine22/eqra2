// Reading progress: remembers the last page and drives the top progress bar.
import { S, on } from './state.js';
import { store } from './store.js';
import { $ } from './ui.js';

let saveT;

export function initProgress() {
  on('page', n => {
    const d = S.doc;
    if (!d) return;
    d.page = n;
    d.maxPage = Math.max(d.maxPage || 1, n);
    scheduleSaveMeta();
  });
  on('scroll', frac => {
    $('#progress i').style.width = (frac * 100).toFixed(2) + '%';
    if (S.doc) { S.doc.frac = frac; scheduleSaveMeta(); }
  });
}

export function scheduleSaveMeta() {
  clearTimeout(saveT);
  const d = S.doc;
  saveT = setTimeout(() => { if (d) store.putDoc({ ...d }).catch(console.error); }, 800);
}
export function flushMeta() {
  clearTimeout(saveT);
  if (S.doc) return store.putDoc({ ...S.doc }).catch(console.error);
}
