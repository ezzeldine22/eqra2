// Keeping the library safe: ask the browser not to clear eqra2's storage, show how much
// space the books use, and warn before a PDF that won't fit or is too heavy for the device.
import { $, toast, togglePopover } from './ui.js';
import { t } from './i18n.js';

const sm = navigator.storage;

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isPhone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;

export async function isPersisted() {
  try { return !!(await sm?.persisted?.()); } catch { return false; }
}
/**
 * Ask the browser to keep our data even under storage pressure.
 * Call it straight from a click or drop: some browsers only grant it during a user action.
 */
export function requestPersist() {
  try {
    if (!sm?.persist) return Promise.resolve(false);
    return sm.persisted().then(p => p || sm.persist()).catch(() => false);
  } catch { return Promise.resolve(false); }
}
export async function estimate() {
  try {
    const e = await sm?.estimate?.();
    return e ? { usage: e.usage || 0, quota: e.quota || 0 } : null;
  } catch { return null; }
}

export function fmtBytes(b) {
  if (!Number.isFinite(b) || b < 0) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b < 10 && i ? b.toFixed(1) : Math.round(b)} ${u[i]}`;
}

/** before importing a PDF: is there room for it, and is it heavy for this device? */
export async function checkFile(file) {
  const est = await estimate();
  if (est && est.quota) {
    const free = est.quota - est.usage;
    if (file.size * 1.1 > free) {
      toast(t('Not enough storage for this PDF ({size}). Remove some books from your library to make room.', { size: fmtBytes(file.size) }), 6500);
      return false;
    }
  }
  const mem = navigator.deviceMemory;   // in GB, where the browser shares it
  const heavy = isPhone() ? 120e6 : mem && mem <= 4 ? 250e6 : 600e6;
  if (file.size > heavy) {
    return confirm(t('This PDF is large ({size}) and may be slow or close the tab on this device. Open it anyway?', { size: fmtBytes(file.size) }));
  }
  return true;
}

// ---------- the storage indicator in the library ----------
export async function updateStorageChip() {
  const chip = $('#storage-chip');
  if (!chip) return;
  const [est, safe] = await Promise.all([estimate(), isPersisted()]);
  chip.classList.toggle('safe', safe);
  chip.querySelector('i').className = 'ti ' + (safe ? 'ti-shield-check' : 'ti-shield-exclamation');
  chip.querySelector('span').textContent = est ? `${fmtBytes(est.usage)} · ${t(safe ? 'Protected' : 'Not protected')}` : t(safe ? 'Protected' : 'Not protected');
}

async function renderPanel() {
  const pop = $('#storage-pop');
  const [est, safe] = await Promise.all([estimate(), isPersisted()]);
  const pct = est && est.quota ? Math.min(100, (est.usage / est.quota) * 100) : 0;
  const ios = isIOS() && !isStandalone();
  pop.innerHTML = `
    <div class="pop-head"><strong>${t('Your library storage')}</strong></div>
    ${est ? `
      <div class="st-bar"><i style="width:${Math.max(1.5, pct).toFixed(1)}%"></i></div>
      <div class="st-meta"><span>${t('{used} used', { used: fmtBytes(est.usage) })}</span><span>${t('{free} available', { free: fmtBytes(est.quota - est.usage) })}</span></div>` : ''}
    <div class="st-status ${safe ? 'safe' : ''}">
      <i class="ti ${safe ? 'ti-shield-check' : 'ti-shield-exclamation'}" aria-hidden="true"></i>
      <span><b>${t(safe ? 'Your library is protected' : 'Your library is not protected yet')}</b>
      <small>${t(safe
        ? 'Your browser will keep your books even when the device runs low on space.'
        : 'Your browser may clear your books if the device runs low on space, or after a while without a visit.')}</small></span>
    </div>
    ${safe ? '' : `<button class="btn primary st-protect" id="st-protect"><i class="ti ti-shield-check"></i> ${t('Protect my library')}</button>`}
    ${ios ? `<p class="hint st-ios"><i class="ti ti-device-mobile" aria-hidden="true"></i> ${t('On iPhone and iPad, Safari can clear websites after 7 days without a visit. Add eqra2 to your Home Screen (Share, then Add to Home Screen) to keep your books safe.')}</p>` : ''}
    <p class="hint">${t('Your books are stored only in this browser, on this device.')}</p>`;
  $('#st-protect')?.addEventListener('click', async () => {
    const ok = await requestPersist();
    toast(t(ok ? 'Your library is protected' : 'Your browser didn’t allow it yet. Visiting eqra2 more often, or bookmarking or installing it, helps.'), 5000);
    renderPanel();
    updateStorageChip();
  });
}

export function initStorage() {
  const chip = $('#storage-chip');
  chip?.addEventListener('click', async () => {
    await renderPanel();
    togglePopover($('#storage-pop'), chip);
  });
}
