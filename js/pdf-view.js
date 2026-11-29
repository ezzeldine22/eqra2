// PDF viewer: lazy page rendering, zoom with anchoring, page tracking.
// PDF.js is self-hosted (vendor/) so no third-party server can change the code that reads your files
import * as pdfjsLib from '../vendor/pdfjs-4.10.38/pdf.min.mjs';

const PDFJS = new URL('../vendor/pdfjs-4.10.38/', import.meta.url).href;
pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
export { pdfjsLib };

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAX_CANVAS_PX = 16e6;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Viewer {
  constructor(scroller, pagesEl, hooks = {}) {
    this.sc = scroller;
    this.el = pagesEl;
    this.hooks = hooks;
    this.scale = 1;
    this.pages = [];
    this.queue = new Set();
    this.running = 0;
    this.current = 1;
    this._onScroll = this._onScroll.bind(this);
    this.sc.addEventListener('scroll', this._onScroll, { passive: true });
    this.bookCtl = null;   // set by book mode; takes over navigation and fitting
    // fitMode: 'width' (fill the screen width), 'auto' (comfortable size that still fits), or false (a zoom you chose)
    this.fitMode = 'auto';
    this._ro = new ResizeObserver(() => { if (this.bookCtl) this.bookCtl.fit(); else this.refit(); });
    this._ro.observe(this.sc);
  }

  async open(data) {
    this.destroy();
    const task = pdfjsLib.getDocument({
      data,
      cMapUrl: PDFJS + 'cmaps/',
      cMapPacked: true,
      standardFontDataUrl: PDFJS + 'standard_fonts/',
      isEvalSupported: false,
    });
    this.task = task;
    const pdf = await task.promise;
    this.pdf = pdf;
    const n = pdf.numPages;

    // read every page size (fast; no rendering)
    const sizes = new Array(n);
    const batch = 24;
    for (let i = 0; i < n; i += batch) {
      const chunk = [];
      for (let j = i; j < Math.min(n, i + batch); j++) {
        chunk.push(pdf.getPage(j + 1).then(p => {
          const vp = p.getViewport({ scale: 1 });
          sizes[j] = { w: vp.width, h: vp.height, page: p };
        }));
      }
      await Promise.all(chunk);
    }
    this._build(sizes);
    return pdf;
  }

  _build(sizes) {
    this.el.innerHTML = '';
    this.pages = sizes.map((sz, i) => {
      const n = i + 1;
      const el = document.createElement('div');
      el.className = 'pv-page';
      el.dataset.n = n;
      el.innerHTML = `
        <div class="paper">
          <div class="skeleton"><i class="ti ti-file-text"></i></div>
          <div class="hl-layer scaled" style="width:${sz.w}px;height:${sz.h}px"></div>
          <div class="textLayer"></div>
          <div class="ov scaled" style="width:${sz.w}px;height:${sz.h}px">
            <svg class="ink" xmlns="${SVG_NS}" viewBox="0 0 ${sz.w} ${sz.h}" preserveAspectRatio="none"></svg>
            <div class="tnotes"></div>
          </div>
        </div>
        <div class="pnum">${n}</div>`;
      this.el.appendChild(el);
      return {
        n, el, w: sz.w, h: sz.h, page: sz.page,
        paper: el.querySelector('.paper'),
        tl: el.querySelector('.textLayer'),
        hl: el.querySelector('.hl-layer'),
        ov: el.querySelector('.ov'),
        svg: el.querySelector('svg.ink'),
        notes: el.querySelector('.tnotes'),
        renderedScale: 0, task: null, textLayer: null, canvas: null,
      };
    });
    this.io?.disconnect();
    this.io = new IntersectionObserver(entries => this._onIntersect(entries), {
      root: this.sc, rootMargin: '120% 0px',
    });
    this.pages.forEach(p => this.io.observe(p.el));
    this.hooks.onBuilt?.(this.pages);
  }

  destroy() {
    this.io?.disconnect();
    this.pages.forEach(p => { try { p.task?.cancel(); } catch {} });
    this.pages = [];
    this.queue.clear();
    this.el.innerHTML = '';
    try { this.pdf?.destroy(); } catch {}
    this.pdf = null;
  }

  // ---------- layout ----------
  layout() {
    const s = this.scale;
    this.el.style.setProperty('--s', s);
    this.el.style.setProperty('--scale-factor', s);
    for (const p of this.pages) {
      p.el.style.width = Math.round(p.w * s) + 'px';
      p.el.style.height = Math.round(p.h * s) + 'px';
      p.el.style.setProperty('--s', s);
    }
  }

  fitWidthScale(maxScale = 4) {
    const p = this.pages[this.current - 1] || this.pages[0];
    if (!p) return 1;
    const pad = window.innerWidth < 720 ? 20 : 56;
    const sbOpen = document.body.classList.contains('sb-open') && window.innerWidth >= 980 ? 330 : 0;
    const avail = this.sc.clientWidth - pad - sbOpen;
    return clamp(avail / p.w, 0.25, maxScale);
  }
  fitWidth() {
    if (this.bookCtl) return this.bookCtl.fit();
    this.fitMode = 'width';
    this.setScale(this.fitWidthScale(), null, true);
  }
  autoScale() {
    // comfortable default: fit width, but never larger than ~1.45 on big screens
    return Math.min(this.fitWidthScale(), 1.45);
  }
  /** comfortable size that keeps fitting when the window or sidebar changes */
  fitAuto() {
    if (this.bookCtl) return this.bookCtl.fit();
    this.fitMode = 'auto';
    this.setScale(this.autoScale(), null, true);
  }
  /** re-apply the current fit after the window, sidebar or layout changed */
  refit() {
    if (!this.pages.length || this.bookCtl) return;
    if (this.fitMode === 'width') this.setScale(this.fitWidthScale(), null, true);
    else if (this.fitMode === 'auto') this.setScale(this.autoScale(), null, true);
  }

  setScale(s, anchor = null, keepFit = false) {
    if (!keepFit) this.fitMode = false;
    s = clamp(s, 0.25, 5);
    if (Math.abs(s - this.scale) < 1e-4 && this.pages[0]?.el.style.width) return;
    const a = this.bookCtl ? null : this._anchor(anchor);
    this.scale = s;
    this.layout();
    this._restore(a);
    clearTimeout(this._rz);
    this._rz = setTimeout(() => this._refreshVisible(), 140);
    this.hooks.onScale?.(s);
  }

  _top(p) { return p.el.offsetTop + this.el.offsetTop; }

  _anchor(pt) {
    if (!this.pages.length) return null;
    const r = this.sc.getBoundingClientRect();
    const cy = pt ? pt.y - r.top : this.sc.clientHeight * 0.3;
    const cx = pt ? pt.x - r.left : this.sc.clientWidth / 2;
    const y = this.sc.scrollTop + cy;
    const p = this._pageAtY(y);
    const h = p.el.offsetHeight || 1;
    return {
      p, cy, cx,
      fy: (y - this._top(p)) / h,
      fx: (this.sc.scrollLeft + cx) / Math.max(1, this.sc.scrollWidth),
    };
  }
  _restore(a) {
    if (!a) return;
    this.sc.scrollTop = this._top(a.p) + a.fy * a.p.el.offsetHeight - a.cy;
    if (this.sc.scrollWidth > this.sc.clientWidth) this.sc.scrollLeft = a.fx * this.sc.scrollWidth - a.cx;
  }

  _pageAtY(y) {
    const ps = this.pages;
    let lo = 0, hi = ps.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this._top(ps[mid]) <= y) lo = mid; else hi = mid - 1;
    }
    return ps[lo];
  }

  // ---------- navigation ----------
  goTo(n, { frac = 0, smooth = true, offset = 90 } = {}) {
    if (this.bookCtl) return this.bookCtl.show(n);
    const p = this.pages[clamp(n, 1, this.pages.length) - 1];
    if (!p) return;
    const top = this._top(p) + frac * p.el.offsetHeight - (frac ? this.sc.clientHeight * 0.35 : offset - 8);
    this.sc.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
  }
  /** scroll so that a point (page coords) is in view */
  revealPoint(n, x, y, smooth = true) {
    if (this.bookCtl) return this.bookCtl.show(n);
    const p = this.pages[n - 1];
    if (!p) return;
    const top = this._top(p) + y * this.scale - this.sc.clientHeight * 0.38;
    this.sc.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
  }

  _onScroll() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      if (!this.pages.length || this.bookCtl) return;
      const y = this.sc.scrollTop + this.sc.clientHeight * 0.35;
      const p = this._pageAtY(y);
      if (p.n !== this.current) {
        this.current = p.n;
        this.hooks.onPage?.(p.n);
      }
      const max = this.sc.scrollHeight - this.sc.clientHeight;
      this.hooks.onScroll?.(max > 0 ? this.sc.scrollTop / max : 1);
    });
  }

  // ---------- rendering ----------
  _onIntersect(entries) {
    for (const e of entries) {
      const p = this.pages[+e.target.dataset.n - 1];
      if (!p) continue;
      p.visible = e.isIntersecting;
      if (e.isIntersecting) this._enqueue(p);
      else this._release(p);
    }
  }
  _refreshVisible() {
    this.pages.forEach(p => { if (p.visible && p.renderedScale !== this.scale) this._enqueue(p); });
  }
  _enqueue(p) {
    if (p.renderedScale === this.scale && p.canvas) return;
    this.queue.add(p);
    this._pump();
  }
  _pump() {
    while (this.running < 2 && this.queue.size) {
      // nearest page to the current one first
      let best = null;
      for (const p of this.queue) if (!best || Math.abs(p.n - this.current) < Math.abs(best.n - this.current)) best = p;
      this.queue.delete(best);
      if (!best.visible && !best.force) continue;
      this.running++;
      this._render(best).catch(err => {
        if (err?.name !== 'RenderingCancelledException') console.warn('render', err);
      }).finally(() => { this.running--; this._pump(); });
    }
  }

  async _render(p) {
    const s = this.scale;
    const vp = p.page.getViewport({ scale: s });
    let ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    if (vp.width * vp.height * ratio * ratio > MAX_CANVAS_PX) ratio = Math.sqrt(MAX_CANVAS_PX / (vp.width * vp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(vp.width * ratio);
    canvas.height = Math.floor(vp.height * ratio);
    const ctx = canvas.getContext('2d', { alpha: false });
    try { p.task?.cancel(); } catch {}
    const task = p.page.render({
      canvasContext: ctx, viewport: vp,
      transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null,
    });
    p.task = task;
    await task.promise;
    p.task = null;
    if (!p.el.isConnected) return;

    // swap canvases only after the new one is ready (no flash while zooming)
    if (p.canvas) { p.canvas.width = 0; p.canvas.remove(); }
    p.paper.insertBefore(canvas, p.paper.firstChild);
    p.canvas = canvas;
    p.renderedScale = s;
    p.el.classList.add('rendered');

    if (!p.textLayer) {
      const textContent = await p.page.getTextContent();
      p.textContent = textContent;
      const tl = new pdfjsLib.TextLayer({ textContentSource: textContent, container: p.tl, viewport: vp });
      p.textLayer = tl;
      await tl.render();
      const eoc = document.createElement('div');
      eoc.className = 'endOfContent';
      p.tl.appendChild(eoc);
      this.hooks.onTextLayer?.(p);
    } else {
      try { p.textLayer.update({ viewport: vp }); } catch {}
    }
    if (this.scale !== s) this._enqueue(p);
  }

  /** render a page now even if it isn't on screen (used to prepare page turns) */
  renderNow(p) {
    if (!p) return Promise.resolve();
    if (p.canvas && p.renderedScale === this.scale) return Promise.resolve();
    if (!p._rp) {
      p._rp = this._render(p).catch(() => {}).finally(() => { p._rp = null; });
    }
    return p._rp;
  }

  _release(p) {
    this.queue.delete(p);
    try { p.task?.cancel(); } catch {}
    p.task = null;
    // keep memory bounded on long documents
    if (p.canvas && Math.abs(p.n - this.current) > 6) {
      p.canvas.width = 0;
      p.canvas.remove();
      p.canvas = null;
      p.renderedScale = 0;
      p.el.classList.remove('rendered');
    }
  }

  /** render a small thumbnail into the given canvas */
  async renderThumb(n, canvas, width) {
    const page = this.pages[n - 1]?.page;
    if (!page) return;
    const base = page.getViewport({ scale: 1 });
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const vp = page.getViewport({ scale: (width / base.width) * ratio });
    canvas.width = Math.floor(vp.width);
    canvas.height = Math.floor(vp.height);
    await page.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport: vp }).promise;
  }

  /** client point -> page coordinates (unscaled PDF points) */
  toPage(p, clientX, clientY) {
    const r = p.el.getBoundingClientRect();
    return { x: (clientX - r.left) / this.scale, y: (clientY - r.top) / this.scale };
  }
  pageFromEl(el) {
    const pe = el?.closest?.('.pv-page');
    return pe ? this.pages[+pe.dataset.n - 1] : null;
  }
}
