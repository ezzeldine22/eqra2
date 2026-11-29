// "Book feel" features: each one can be switched on or off and is remembered.
import { t } from './i18n.js';
import { prefs } from './store.js';
import { emit } from './state.js';

export const FEATURES = [
  { group: 'Reading', id: 'book', icon: 'ti-book', label: 'Two-page book', desc: 'Open spreads with page turns. Drag a page corner or use the arrow keys.', key: 'K', def: false },
  { group: 'Reading', id: 'edges', icon: 'ti-stack-2', label: 'Page edges', desc: 'Stacks of pages on each side show how far you’ve read.', def: true, needs: 'book' },
  { group: 'Reading', id: 'turnSound', icon: 'ti-volume', label: 'Page-turn sound', desc: 'A soft paper sound when a page turns.', def: true, needs: 'book' },
  { group: 'Marking', id: 'dogears', icon: 'ti-file-symlink', label: 'Dog-ears', desc: 'Click a page’s top corner to fold it.', key: 'D', def: true },
  { group: 'Marking', id: 'ribbon', icon: 'ti-bookmark', label: 'Ribbon bookmark', desc: 'A silk ribbon that keeps your place.', key: 'M', def: true },
  { group: 'Marking', id: 'tabs', icon: 'ti-tags', label: 'Index tabs', desc: 'Colored tabs on the page edge that jump to sections.', def: true },
  { group: 'Reading', id: 'rtlBooks', icon: 'ti-text-direction-rtl', label: 'Arabic books open right to left', desc: 'PDFs written in Arabic turn their pages from right to left.', def: true, needs: 'book' },
  { group: 'Library', id: 'shelf', icon: 'ti-books', label: 'Bookshelf', desc: 'Show your library as book spines on a wooden shelf.', def: true },
];

export const F = Object.fromEntries(FEATURES.map(f => [f.id, f.def]));
Object.assign(F, prefs.get('features', {}));

export function setFeature(id, value) {
  if (F[id] === value) return;
  F[id] = value;
  prefs.set('features', F);
  applyClasses();
  syncSwitches();
  emit('feature', id, value);
}
export function toggleFeature(id) { setFeature(id, !F[id]); return F[id]; }

function applyClasses() {
  FEATURES.forEach(f => document.body.classList.toggle('f-' + f.id, !!F[f.id]));
}
function syncSwitches() {
  document.querySelectorAll('#book-pop input[data-feat]').forEach(i => {
    i.checked = !!F[i.dataset.feat];
    const f = FEATURES.find(x => x.id === i.dataset.feat);
    i.closest('.feat').classList.toggle('dim', !!(f.needs && !F[f.needs]));
  });
}

export function initFeatures() {
  applyClasses();
  const pop = document.getElementById('book-pop');
  let html = `<div class="pop-head"><strong>${t('Book feel')}</strong><span class="muted" style="font-size:12px">${t('Turn any of these on or off')}</span></div>`;
  let group = '';
  for (const f of FEATURES) {
    if (f.group !== group) { group = f.group; html += `<div class="sec-title feat-group">${t(group)}</div>`; }
    html += `
      <label class="feat">
        <i class="ti ${f.icon}" aria-hidden="true"></i>
        <span class="feat-text"><b>${t(f.label)}${f.key ? ` <span class="kbd">${f.key}</span>` : ''}</b><small>${t(f.desc)}${f.needs ? t(' Works in two-page book mode.') : ''}</small></span>
        <input type="checkbox" class="switch" data-feat="${f.id}" aria-label="${t(f.label)}">
      </label>`;
  }
  pop.innerHTML = html;
  pop.addEventListener('change', e => {
    const id = e.target.dataset.feat;
    if (id) setFeature(id, e.target.checked);
  });
  syncSwitches();
}
