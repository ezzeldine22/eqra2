// Library as a wooden bookshelf of book spines.
import { t } from './i18n.js';
import { escapeHtml, safeId } from './ui.js';

const LEATHER = ['#24408e', '#8e2438', '#2f6b48', '#7a5230', '#5b3fa8', '#1f2a44', '#6d2a5e', '#2d5a6b', '#9a4a1e', '#3d4a2a'];

function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
export function spineColor(doc) { return LEATHER[hash(doc.id) % LEATHER.length]; }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const title = d => d.name.replace(/\.pdf$/i, '');

export function shelfHTML(docs) {
  return `<div class="bookshelf">${docs.map((d, i) => {
    const h = hash(d.id);
    const pct = d.numPages > 1 ? Math.round((((d.page || 1) - 1) / (d.numPages - 1)) * 100) : 0;
    const height = 150 + (h % 6) * 8;
    const width = clamp(26 + Math.round(Math.sqrt(d.numPages || 1) * 2.4), 30, 64);
    return `
      <div class="spine-slot" style="animation-delay:${i * 35}ms">
        <div class="spine" role="button" tabindex="0" data-id="${safeId(d.id)}" title="${escapeHtml(title(d))} · ${t('{pct}% read', { pct })}"
             style="--c:${spineColor(d)};height:${height}px;width:${width}px">
          <span class="spine-band top"></span>
          <span class="spine-title">${escapeHtml(title(d))}</span>
          <span class="spine-band bottom"><i style="width:${pct}%"></i></span>
          <button class="spine-remove" data-remove="${safeId(d.id)}" aria-label="${t('Remove from library')}"><i class="ti ti-x"></i></button>
        </div>
      </div>`;
  }).join('')}<div class="spine-slot bookend" aria-hidden="true"><div class="bookend-shape"></div></div></div>`;
}
