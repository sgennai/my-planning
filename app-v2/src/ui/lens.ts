// The lens (Liquid Glass B+B, Navigation 2.2 preview, ui/liquid.ts): each of the reader's three small floating
// controls (Back, the toolbar, the foot's Finished and Keep offline) holds a copy of the article behind it, bent at
// the rim by an SVG displacement map, blurred and toned by the same filter, tinted, then edged
// (styles/liquid-bb.css). Safari refuses SVG filters inside backdrop-filter (WebKit bug 245510), so a copy it is.
//
// The Liquid Glass Studio's engine (navigation-2-2-lab/studio.html), made to live in the real reader:
// - The copy is an ordinary block moved by its margins inside a clipped window (`contain: paint`), never positioned
//   or transformed: given a layer of its own, WebKit paints the whole copied article into the filter every frame.
// - One alignment per frame at most, in the frame (requestAnimationFrame), the scroll position read once before
//   anything is written, so no layout is forced twice; and none at all while the page is still.
// - None while the controls are away (scrolling down sends them off the screen): the lens waits, and is aligned
//   again the moment they come back, before they are drawn. Most reading is scrolling down, so most of it costs
//   nothing more than the page itself.
// - The copy follows the article: a picture arriving, a "View full size" added, a highlight drawn by spans, the
//   header changing are copied block by block (never the whole article again for one picture); your highlights
//   drawn by the browser are drawn on the copies too; a new size, font, width or paper reflows the copies by the
//   same rules as the page.
// - The tone (light or dark glass) follows what lies under each control: the paper, or a picture's own brightness,
//   measured once when it arrives (24 × 16 samples), with some hysteresis.
// - The copies are invisible to everything but the eye: inert, hidden from assistive technology, unselectable, no
//   ids, no pointer events. The reader's own code never sees them (it looks inside its scroller only). Their words
//   are drawn as generated content (`<lq-t data-t="…">`, styles/liquid-bb.css), not text: WebKit's find in page
//   matches text even in inert, unselectable content, and would find every word three more times, in the glass.
//
// `mode: 'orig'` keeps the Studio's scheduling exactly (an alignment and a tone pass on every scroll event, a
// catch-up in every frame, never paused, the whole article copied again on any change), for the benchmark only.
import { BB, HEALTH, LEGIBILITY, SLIDE_FOLLOW, bezelOf, colourMatrix, displacementOf, noteMapFailure, type Tone } from './liquid';
import { HL, HL_FLASH, HL_NOTED, onHighlights, type HighlightNames } from '../intake/highlights';
import { legible, lumOfRgb, veilFor, type Choice } from './legibility';

const SVGNS = 'http://www.w3.org/2000/svg';
const XLINK = 'http://www.w3.org/1999/xlink';
/** The page copied around each control, so the blur has real content at its edges (the Studio's 20 px). */
export const LM = 20;
/** The controls' slide out of the way (intake-reader.css, --ikr-slide), and a little more: the lens keeps
 *  following the page while they are still leaving. */
const SLIDE_MS = 320;
/** Lens at rest (the fallback tier): the page has stopped for this long. */
const REST_MS = 140;
/** How long a raised legibility veil is held before it settles (ui/legibility.ts). */
const HOLD_MS = 700;

// ── Displacement maps: one per control size, kept for the visit ─────────────
const MAPS = new Map<string, Promise<string>>();
function lensMap(w: number, h: number, rad: number, bezel: number): Promise<string> {
  const key = [w, h, rad, bezel.toFixed(1)].join('|');
  const had = MAPS.get(key);
  if (had) return had;
  const W = Math.round(w + 2 * LM), H = Math.round(h + 2 * LM);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!, im = x.createImageData(W, H), d = im.data;
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const X = px + 0.5 - LM - w / 2, Y = py + 0.5 - LM - h / 2, qx = Math.abs(X) - (w / 2 - rad), qy = Math.abs(Y) - (h / 2 - rad);
    let sdf: number, nx: number, ny: number;
    if (qx > 0 && qy > 0) { const L = Math.hypot(qx, qy); sdf = L - rad; nx = qx / L * Math.sign(X); ny = qy / L * Math.sign(Y); }
    else if (qx > qy) { sdf = qx - rad; nx = Math.sign(X); ny = 0; } else { sdf = qy - rad; nx = 0; ny = Math.sign(Y); }
    const i = (py * W + px) * 4, din = -sdf;
    let R = 128, G = 128;
    // Inside the rim band, sample from further in, most at the very edge: a convex rim.
    if (din > 0 && din < bezel) { const t = 1 - din / bezel, m = t * t; R = 128 - 127 * nx * m; G = 128 - 127 * ny * m; }
    d[i] = R; d[i + 1] = G; d[i + 2] = 128; d[i + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const url = c.toDataURL('image/png'), pre = new Image();
  pre.src = url;
  // WebKit paints a filter whose map has not loaded without the filter, and does not repaint when it arrives.
  const p = pre.decode().then(() => { HEALTH.maps++; return url; }, () => { HEALTH.mapFail++; noteMapFailure(); return url; });
  MAPS.set(key, p);
  return p;
}

// ── A picture's brightness, measured once (linear light, 0–1, a 24 × 16 grid) ─
interface Lum { gx: number; gy: number; g: Float32Array }
const LUMS = new Map<string, Lum | null>();
const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
function lumOf(img: HTMLImageElement): Lum | null | undefined {
  const src = img.currentSrc || img.src;
  if (!src) return null;
  if (LUMS.has(src)) return LUMS.get(src);
  if (!img.complete || !img.naturalWidth) return undefined;
  const gx = 24, gy = 16;
  let out: Lum | null;
  try {
    const c = document.createElement('canvas'); c.width = gx; c.height = gy;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(img, 0, 0, gx, gy);
    const d = x.getImageData(0, 0, gx, gy).data, g = new Float32Array(gx * gy);
    for (let i = 0; i < gx * gy; i++) g[i] = 0.2126 * lin(d[i * 4]) + 0.7152 * lin(d[i * 4 + 1]) + 0.0722 * lin(d[i * 4 + 2]);
    out = { gx, gy, g };
  } catch { out = null; /* a picture from another site, unreadable: the paper's tone stands */ }
  LUMS.set(src, out);
  return out;
}
/** The glass's own brightness (linear light) over a page of brightness L: B+B's tone, then its tint. */
const toSrgb = (L: number) => (L <= 0.0031308 ? 12.92 * L : 1.055 * L ** (1 / 2.4) - 0.055);
function glassOver(L: number, tone: Tone): number {
  const m = tone === 'dark' ? BB.dark : BB.light, t = m.tint;
  const v = Math.min(1, Math.max(0, m.bri * (m.con * toSrgb(L) + 0.5 - 0.5 * m.con)));
  const tv = (0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]) / 255;
  return lin(((1 - t[3]) * v + t[3] * tv) * 255);
}
/** A CSS colour's brightness (linear light). */
function cssLum(colour: string): number {
  const c = colour.trim();
  const h = c.match(/^#([\da-f]{3}|[\da-f]{6})$/i);
  if (h) {
    const x = h[1].length === 3 ? h[1].split('').map(d => d + d).join('') : h[1];
    return 0.2126 * lin(parseInt(x.slice(0, 2), 16)) + 0.7152 * lin(parseInt(x.slice(2, 4), 16)) + 0.0722 * lin(parseInt(x.slice(4, 6), 16));
  }
  const m = c.match(/rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/);
  if (!m) return 1;
  return 0.2126 * lin(+m[1]) + 0.7152 * lin(+m[2]) + 0.0722 * lin(+m[3]);
}

interface Ctl {
  el: HTMLElement;
  lens: HTMLElement;
  inn: HTMLElement;
  x: number; y: number; w: number; h: number; rad: number; bezel: number;
  filterId: string;
  img: SVGFEImageElement; disp: SVGFEDisplacementMapElement; blur: SVGFEGaussianBlurElement; col: SVGFEColorMatrixElement;
  /** Appearance's brightness, in linear light (the page's own rule), before anything else. */
  dim: SVGElement[];
  mapKey: string;
  tone: Tone | '';
  copy: HTMLElement | null;
  /** Each icon's box in the control (at rest), and the ink it wears: from what lies under that icon itself. */
  icons: { el: HTMLElement; x: number; y: number; w: number; h: number; choice?: Choice; neededAt?: number }[];
  /** The legibility veil behind the icons (styles/liquid-bb.css), or null. */
  veil: HTMLElement | null;
}
interface Pic { el: HTMLImageElement; t: number; b: number; l: number; r: number }

export interface LensOptions {
  /** The reader's root (.ikr): its paper, its `data-immersed`. */
  root: HTMLElement;
  scroller: HTMLElement;
  /** What is copied: the article (.ikr-essay). */
  essay: HTMLElement;
  /** The glass controls, each holding .lq-lens > .lq-clip > .lq-in and .lq-tint (LensLayers). */
  controls: HTMLElement[];
  mode: 'opt' | 'orig';
  /** 'rest': the bend only while the page is still (the fallback tier). */
  tier: 'live' | 'rest';
  /** Benchmarks: the controls are kept in view, so the lens is never paused. */
  hold?: boolean;
}

/** What the lens did, for the benchmark and the validation results. */
export const LENS_COUNTS = { syncs: 0, tones: 0, copiesWhole: 0, copiesBlock: 0, jsMs: 0, mounts: 0, pausedFrames: 0 };

let uid = 0;
/** The lens on screen, if any (the preview's checks read it through window.__routinePreview). */
export let activeLens: ReaderLens | null = null;
export const markActive = (lens: ReaderLens | null) => { activeLens = lens; };

export class ReaderLens {
  private o: LensOptions;
  private ctl: Ctl[] = [];
  private fx: SVGSVGElement;
  private pics: Pic[] = [];
  private paperL = 1;
  private lastTop = Number.NaN;
  private frame = 0;
  private dirty: Set<Element> | 'all' | null = null;
  private immersedAt = 0;
  private restTimer = 0;
  private lastScroll = -1e9;
  private alive = true;
  private hls = new Map<HighlightNames, Range[]>();
  private offHl: () => void;
  private sizes: ResizeObserver;
  private changes: MutationObserver;
  private rootWatch: MutationObserver;
  private dark: boolean;
  private groups: HTMLElement[] = [];
  private settleTone = 0;
  private inkDark = 0.026;
  private inkLight = 0.92;
  /** Until when the controls are sliding (their 260 ms transition), so each frame follows them. */
  private slideUntil = 0;
  private slideFrame = 0;
  private onSlideEnd = (e: TransitionEvent) => {
    if (!this.alive || e.propertyName !== 'transform' || !this.groups.includes(e.target as HTMLElement)) return;
    this.slideUntil = 0;
    this.measure();
    this.sync(true);
    if (this.o.tier === 'rest') this.settle();
  };
  /** The lens at rest: shown again once nothing moves (the page, and the controls' slide). */
  private settle() {
    window.clearTimeout(this.restTimer);
    this.restTimer = window.setTimeout(() => {
      if (!this.alive) return;
      this.measure(); this.sync(true); this.o.root.removeAttribute('data-lq-moving');
    }, REST_MS);
  }
  /** The controls slide (hidden while reading, back on a tap or a scroll up): the copies follow them frame by frame, so
   *  the page stays still under the moving glass instead of sliding with it. Only during the slide; the live tier only. */
  private followSlide() {
    // The lens at rest is set aside while the controls slide, and comes back once they have landed (or 400 ms on).
    if (this.o.tier === 'rest') {
      this.o.root.setAttribute('data-lq-moving', '');
      window.clearTimeout(this.restTimer);
      this.restTimer = window.setTimeout(() => this.settle(), 400 - REST_MS);
      return;
    }
    if (this.o.tier !== 'live' || this.o.mode !== 'opt' || !SLIDE_FOLLOW) return;
    this.slideUntil = performance.now() + SLIDE_MS;
    if (this.slideFrame) return;
    const tick = () => {
      this.slideFrame = 0;
      if (!this.alive || !this.slideUntil) return;
      this.sync(true, false);
      if (performance.now() < this.slideUntil) this.slideFrame = requestAnimationFrame(tick);
    };
    this.slideFrame = requestAnimationFrame(tick);
  }
  /** How far a control's group is slid right now (px, down positive). */
  private slid(c: Ctl) {
    if (!this.slideUntil) return 0;
    const t = c.el.parentElement ? getComputedStyle(c.el.parentElement).transform : 'none';
    return t && t !== 'none' ? new DOMMatrixReadOnly(t).m42 : 0;
  }

  constructor(o: LensOptions) {
    this.o = o;
    LENS_COUNTS.mounts++;
    this.fx = document.createElementNS(SVGNS, 'svg');
    this.fx.setAttribute('class', 'lq-fx');
    this.fx.setAttribute('aria-hidden', 'true');
    this.fx.setAttribute('focusable', 'false');
    o.root.appendChild(this.fx);
    if (o.mode === 'orig') o.root.setAttribute('data-lq-orig', '');
    // The lens at rest keeps the compositor's blur under the lens all the time (liquid-bb.css): moving and stopping
    // then only fade the bend out and in, rather than creating and dropping layers at every start and stop of a
    // scroll, in the middle of the controls' slide (found 28 Nov: R2).
    if (o.tier === 'rest') o.root.setAttribute('data-lq-tier', 'rest');
    this.dark = o.root.dataset.theme === 'dark';
    for (const el of o.controls) this.add(el);
    this.readPaper();
    this.copyAll();
    this.measure();
    this.sync(true);
    this.offHl = onHighlights((name, ranges) => { this.hls.set(name, ranges); this.paintHighlights(); });

    o.scroller.addEventListener('scroll', this.onScroll, { passive: true });
    this.sizes = new ResizeObserver(() => { if (!this.alive) return; this.measure(); this.sync(true); });
    this.sizes.observe(o.scroller);
    this.sizes.observe(o.essay);
    for (const c of this.ctl) this.sizes.observe(c.el);
    this.changes = new MutationObserver(this.onChange);
    this.changes.observe(o.essay, { subtree: true, childList: true, attributes: true, characterData: true });
    // The controls coming back (no `data-immersed`), or the paper changing.
    this.rootWatch = new MutationObserver(recs => {
      for (const r of recs) {
        if (r.attributeName === 'data-immersed') {
          this.followSlide();
          if (o.root.hasAttribute('data-immersed')) this.immersedAt = performance.now();
          else { this.immersedAt = 0; this.sync(true); }
        } else { this.readPaper(); this.retone(); }
      }
    });
    this.rootWatch.observe(o.root, { attributes: true, attributeFilter: ['data-immersed', 'data-theme', 'data-paper', 'data-dim', 'style'] });
    // A slide of the controls ends: measured and aligned again, from where they now rest.
    this.groups = [...new Set(this.ctl.map(c => c.el.parentElement).filter((g): g is HTMLElement => !!g))];
    for (const g of this.groups) g.addEventListener('transitionend', this.onSlideEnd);
    if (o.root.hasAttribute('data-immersed')) this.immersedAt = performance.now() - SLIDE_MS;
  }

  destroy() {
    this.alive = false;
    cancelAnimationFrame(this.frame);
    window.clearTimeout(this.restTimer);
    this.o.scroller.removeEventListener('scroll', this.onScroll);
    this.sizes.disconnect();
    this.changes.disconnect();
    this.rootWatch.disconnect();
    this.offHl();
    for (const c of this.ctl) {
      c.inn.replaceChildren();
      c.inn.style.cssText = '';
      c.lens.style.cssText = '';
      c.el.classList.remove('lq-lensed');
      delete c.el.dataset.lqTone;
      for (const i of c.icons) delete i.el.dataset.lqInk;
      if (c.veil) { c.veil.style.background = ''; for (let k = 0; k < 8; k++) c.veil.style.removeProperty(`--lq-va${k}`); }
    }
    this.o.root.removeAttribute('data-lq-moving');
    this.o.root.removeAttribute('data-lq-orig');
    this.o.root.removeAttribute('data-lq-tier');
    for (const g of this.groups) g.removeEventListener('transitionend', this.onSlideEnd);
    cancelAnimationFrame(this.slideFrame);
    window.clearTimeout(this.settleTone);
    this.fx.remove();
  }

  // ── Building ─────────────────────────────────────────────────────────────
  private add(el: HTMLElement) {
    const lens = el.querySelector<HTMLElement>(':scope > .lq-lens');
    const inn = lens?.querySelector<HTMLElement>('.lq-in');
    if (!lens || !inn) return;
    const filterId = `lq${++uid}`;
    const f = document.createElementNS(SVGNS, 'filter');
    // The filter region is the lens's own box: WebKit places a userSpaceOnUse region from the page's origin.
    for (const [k, v] of Object.entries({ id: filterId, x: '0', y: '0', width: '1', height: '1', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) f.setAttribute(k, v);
    const fe = <T extends SVGElement>(tag: string, attrs: Record<string, string>) => {
      const n = document.createElementNS(SVGNS, tag) as T;
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      f.appendChild(n);
      return n;
    };
    // The page's brightness (Appearance): every colour scaled toward black in linear light by one factor, as the
    // page does it, so the copy itself stays undimmed and needs no filter on its pictures (see liquid-bb.css).
    const ct = fe<SVGElement>('feComponentTransfer', { in: 'SourceGraphic', result: 'page', 'color-interpolation-filters': 'linearRGB' });
    const dim = ['feFuncR', 'feFuncG', 'feFuncB'].map(tag => { const n = document.createElementNS(SVGNS, tag); n.setAttribute('type', 'linear'); n.setAttribute('slope', '1'); ct.appendChild(n); return n; });
    const img = fe<SVGFEImageElement>('feImage', { preserveAspectRatio: 'none', result: 'map' });
    const disp = fe<SVGFEDisplacementMapElement>('feDisplacementMap', { in: 'page', in2: 'map', scale: '0', xChannelSelector: 'R', yChannelSelector: 'G', result: 'bent' });
    const blur = fe<SVGFEGaussianBlurElement>('feGaussianBlur', { in: 'bent', stdDeviation: String(BB.light.blur), result: 'soft' });
    const col = fe<SVGFEColorMatrixElement>('feColorMatrix', { in: 'soft', type: 'matrix', values: colourMatrix(BB.light.sat, BB.light.con, BB.light.bri) });
    this.fx.appendChild(f);
    this.ctl.push({ el, lens, inn, x: 0, y: 0, w: 0, h: 0, rad: 0, bezel: 0, filterId, img, disp, blur, col, dim, mapKey: '', tone: '', copy: null, icons: [], veil: el.querySelector<HTMLElement>(':scope > .lq-veil') });
  }

  /** Where each control rests over the page (its slide set aside), its size and its map; the pictures' places. */
  private measure() {
    const sc = this.o.scroller, s = sc.getBoundingClientRect();
    const shift = (g: Element | null) => {
      const t = g ? getComputedStyle(g).transform : 'none';
      if (!t || t === 'none') return { x: 0, y: 0 };
      const m = new DOMMatrixReadOnly(t);
      return { x: m.m41, y: m.m42 };
    };
    for (const c of this.ctl) {
      const r = c.el.getBoundingClientRect();
      const d = shift(c.el.parentElement);
      // A control pressed (scaled) measures smaller: its layout box stands.
      const w = c.el.offsetWidth, h = c.el.offsetHeight;
      c.x = r.left + r.width / 2 - w / 2 - d.x - s.left - sc.clientLeft;
      c.y = r.top + r.height / 2 - h / 2 - d.y - s.top - sc.clientTop;
      if (!w || !h) continue;
      // Its icons: Back's own, each tool's.
      const holders = c.el.classList.contains('ikr-fab') ? [c.el] : [...c.el.querySelectorAll<HTMLElement>(':scope > .ikr-tool')];
      c.icons = holders.map(el => {
        const svg = el === c.el ? el.querySelector(':scope > svg') : el.querySelector('svg');
        const q = (svg ?? el).getBoundingClientRect();
        const old = c.icons.find(i => i.el === el);
        return { el, x: q.left - r.left, y: q.top - r.top, w: q.width, h: q.height, choice: old?.choice, neededAt: old?.neededAt };
      });
      // The veil's shape: a band whose strength is each icon's own at its centre, in between, between them.
      if (c.veil) {
        const col = (k: number) => `rgb(var(--lq-veil-rgb) / var(--lq-va${k}))`;
        c.veil.style.background = c.icons.length === 1
          ? `radial-gradient(circle at 50% 50%, ${col(0)} 0, ${col(0)} 52%, transparent 80%)`
          : `linear-gradient(to right, ${col(0)} 0, ${c.icons.map((i, k) => `${col(k)} ${(i.x - 3).toFixed(1)}px, ${col(k)} ${(i.x + i.w + 3).toFixed(1)}px`).join(', ')}, ${col(c.icons.length - 1)} 100%)`;
      }
      const rad = Math.min(w, h) / 2;
      const bezel = bezelOf(w, h);
      c.inn.style.width = `${sc.clientWidth}px`;
      if (c.w === w && c.h === h) continue;
      c.w = w; c.h = h; c.rad = rad; c.bezel = bezel;
      Object.assign(c.lens.style, { left: `${-LM}px`, top: `${-LM}px`, width: `${w + 2 * LM}px`, height: `${h + 2 * LM}px` });
      const key = [w, h, rad, bezel.toFixed(1)].join('|');
      c.mapKey = key;
      c.lens.style.filter = 'none';
      void lensMap(w, h, rad, bezel).then(url => {
        if (!this.alive || c.mapKey !== key) return;
        c.img.setAttribute('href', url);
        c.img.setAttributeNS(XLINK, 'xlink:href', url);
        c.disp.setAttribute('scale', displacementOf(bezel).toFixed(2));
        // Attached once the map is decoded, then repainted (see lensMap).
        requestAnimationFrame(() => {
          if (!this.alive || c.mapKey !== key) return;
          c.lens.style.filter = `url(#${c.filterId})`;
          c.el.classList.add('lq-lensed');
        });
      });
    }
    this.measurePics();
  }

  private measurePics() {
    const sc = this.o.scroller, s = sc.getBoundingClientRect(), top = sc.scrollTop;
    this.pics = [...this.o.essay.querySelectorAll<HTMLImageElement>('img')].filter(im => !im.hidden && im.offsetWidth).map(el => {
      const r = el.getBoundingClientRect();
      if (lumOf(el) === undefined) el.addEventListener('load', () => { if (this.alive) { lumOf(el); this.retone(); } }, { once: true });
      return { el, t: r.top - s.top + top, b: r.bottom - s.top + top, l: r.left - s.left, r: r.right - s.left };
    });
  }

  private readPaper() {
    this.dark = this.o.root.dataset.theme === 'dark';
    // The two inks an icon can wear (liquid-bb.css): the page's own, and the light one; on the dark theme its own
    // ink is the light one and the dark one is near black.
    const ink = cssLum(getComputedStyle(this.o.root).getPropertyValue('--ikr-ink-0') || '#2c2d35');
    this.inkDark = this.dark ? 0.012 : ink;
    this.inkLight = this.dark ? ink : 0.92;
    const paper = getComputedStyle(this.o.scroller).backgroundColor;
    this.paperL = cssLum(paper);
    // Brightness: --ikr-dim is how much black is mixed in (ArticleReader), so the factor is what is left.
    const mix = this.o.root.hasAttribute('data-dim') ? parseFloat(getComputedStyle(this.o.root).getPropertyValue('--ikr-dim')) : 0;
    const f = String(Math.round((1 - (Number.isFinite(mix) ? mix : 0) / 100) * 1000) / 1000);
    for (const c of this.ctl) {
      for (const fn of c.dim) if (fn.getAttribute('slope') !== f) fn.setAttribute('slope', f);
      // At full brightness the stage is skipped: it costs a pass over every pixel for nothing. (The Studio's engine
      // had no such stage.)
      const from = f === '1' || this.o.mode === 'orig' ? 'SourceGraphic' : 'page';
      if (c.disp.getAttribute('in') !== from) c.disp.setAttribute('in', from);
    }
  }

  // ── The copies ───────────────────────────────────────────────────────────
  private clean<T extends Element>(n: T): T {
    const c = n.cloneNode(true) as T;
    const strip = (el: Element) => { for (const a of ['id', 'name', 'for', 'tabindex', 'accesskey', 'autofocus']) el.removeAttribute(a); };
    strip(c);
    for (const el of c.querySelectorAll('[id], [name], [for], [tabindex], [accesskey], [autofocus]')) strip(el);
    for (const im of c.querySelectorAll('img')) im.loading = 'eager';
    // Words as generated content (see the top): each run of text becomes an empty inline element that draws it.
    // Spaces alone stay text (they only separate words, and are found by nothing). The Studio's own copies (the
    // benchmark's 'orig') kept their text.
    if (this.o.mode === 'orig') return c;
    const walk = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    const runs: Text[] = [];
    while (walk.nextNode()) runs.push(walk.currentNode as Text);
    for (const t of runs) {
      if (!/\S/.test(t.data)) continue;
      const e = document.createElement('lq-t');
      e.setAttribute('data-t', t.data);
      t.replaceWith(e);
    }
    return c;
  }
  private copyAll() {
    LENS_COUNTS.copiesWhole++;
    for (const c of this.ctl) {
      const cp = this.clean(this.o.essay);
      // The Studio's engine (benchmark only) copies the page as it is: none of the copy rules (liquid-bb.css).
      cp.classList.add(this.o.mode === 'orig' ? 'lq-copy-studio' : 'lq-copy');
      c.inn.replaceChildren(cp);
      c.copy = cp;
    }
    this.painted.clear();
    this.paintHighlights();
  }
  private onChange = (recs: MutationRecord[]) => {
    if (!this.alive) return;
    if (this.o.mode === 'orig') { this.copyAll(); this.measurePics(); return; }
    const essay = this.o.essay, body = essay.querySelector('.ikr-body');
    if (this.dirty === 'all') return;
    const dirty = this.dirty ?? new Set<Element>();
    for (const r of recs) {
      if (r.type === 'childList' && (r.target === essay || r.target === body)) { this.dirty = 'all'; this.schedule(); return; }
      let el: Element | null = r.target.nodeType === 1 ? r.target as Element : r.target.parentElement;
      while (el && el.parentElement !== essay && el.parentElement !== body) el = el.parentElement;
      if (!el) { this.dirty = 'all'; this.schedule(); return; }
      dirty.add(el);
    }
    this.dirty = dirty;
    this.schedule();
  };
  private flushCopies() {
    const d = this.dirty;
    this.dirty = null;
    if (!d) return;
    if (d === 'all') { this.copyAll(); this.measurePics(); return; }
    const essay = this.o.essay, body = essay.querySelector('.ikr-body');
    for (const el of d) {
      const inBody = el.parentElement === body;
      const list = inBody ? body!.children : essay.children;
      const i = Array.prototype.indexOf.call(list, el);
      if (i < 0) { this.copyAll(); this.measurePics(); return; }
      LENS_COUNTS.copiesBlock++;
      for (const c of this.ctl) {
        const parent = inBody ? c.copy?.querySelector('.ikr-body') : c.copy;
        const old = parent?.children[i];
        if (old) old.replaceWith(this.clean(el));
      }
    }
    for (const el of d) this.painted.delete(el);
    this.paintHighlights();
    this.measurePics();
  }

  /** Your highlights, drawn on every copy too. The copies' words are generated content, which no Range can reach,
   *  so a highlighted run is split there and marked (`data-k`: h a highlight, n with a note, f the moment one is
   *  gone to), styled as the page's highlights. The blocks painted before are copied afresh first. */
  private painted = new Set<Element>();
  private paintHighlights() {
    const essay = this.o.essay, body = essay.querySelector('.ikr-body');
    const kinds: [HighlightNames, string][] = [[HL, 'h'], [HL_NOTED, 'n'], [HL_FLASH, 'f']];
    const blockOf = (n: Node) => { let el: Element | null = n.nodeType === 1 ? n as Element : n.parentElement; while (el && el.parentElement !== body && el.parentElement !== essay) el = el.parentElement; return el; };
    // Every highlighted piece of text: the text node, from, to, kind.
    const pieces: { node: Text; a: number; b: number; k: string }[] = [];
    for (const [name, k] of kinds) for (const r of this.hls.get(name) ?? []) {
      if (!essay.contains(r.commonAncestorContainer)) continue;
      const root = r.commonAncestorContainer;
      const walk = document.createTreeWalker(root.nodeType === 3 ? root.parentNode! : root, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const t = walk.currentNode as Text;
        if (!r.intersectsNode(t)) continue;
        const a = t === r.startContainer ? r.startOffset : 0, b = t === r.endContainer ? r.endOffset : t.data.length;
        if (b > a) pieces.push({ node: t, a, b, k });
      }
    }
    const blocks = new Set(pieces.map(p => blockOf(p.node)).filter((e): e is Element => !!e));
    // Blocks painted before and blocks to paint now: copied afresh.
    const fresh = new Set([...this.painted, ...blocks]);
    for (const el of fresh) {
      const inBody = el.parentElement === body;
      const i = Array.prototype.indexOf.call(inBody ? body!.children : essay.children, el);
      if (i < 0) continue;
      for (const c of this.ctl) { const parent = inBody ? c.copy?.querySelector('.ikr-body') : c.copy; parent?.children[i]?.replaceWith(this.clean(el)); }
    }
    this.painted = blocks;
    if (!pieces.length) return;
    const path = (node: Node): number[] | null => {
      const p: number[] = [];
      let n: Node | null = node;
      while (n && n !== essay) { const up: Node | null = n.parentNode; if (!up) return null; p.push(Array.prototype.indexOf.call(up.childNodes, n)); n = up; }
      return n ? p.reverse() : null;
    };
    // Grouped by text node, last in the document first, so splitting one never moves the next one's path.
    const byNode = new Map<Text, { a: number; b: number; k: string }[]>();
    for (const p of pieces) byNode.set(p.node, [...(byNode.get(p.node) ?? []), p]);
    const nodes = [...byNode.keys()].sort((x, y) => (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1));
    for (const t of nodes) {
      const p = path(t);
      if (!p) continue;
      const segs = byNode.get(t)!, cuts = [...new Set([0, t.data.length, ...segs.flatMap(s => [s.a, s.b])])].sort((x, y) => x - y);
      for (const c of this.ctl) {
        let at: Node | null = c.copy;
        for (const i of p) { at = at?.childNodes[i] ?? null; if (!at) break; }
        if (!(at instanceof Element) || at.localName !== 'lq-t') continue;
        const parts: Element[] = [];
        for (let j = 0; j < cuts.length - 1; j++) {
          const a = cuts[j], b = cuts[j + 1];
          const e = document.createElement('lq-t');
          e.setAttribute('data-t', t.data.slice(a, b));
          const k = segs.filter(s => s.a <= a && s.b >= b).map(s => s.k).join(' ');
          if (k) e.setAttribute('data-k', k);
          parts.push(e);
        }
        at.replaceWith(...parts);
      }
    }
  }

  /** Where the lens believes each control rests over the page, beside where it measures now, and the copy's margin.
   *  For the checks. */
  geometry() {
    const sc = this.o.scroller, s = sc.getBoundingClientRect();
    return this.ctl.map(c => {
      const r = c.el.getBoundingClientRect(), g = c.el.parentElement ? getComputedStyle(c.el.parentElement).transform : 'none';
      const m = g && g !== 'none' ? new DOMMatrixReadOnly(g) : { m41: 0, m42: 0 };
      return { name: c.el.className.split(' ')[0], stored: [c.x, c.y], now: [r.left + r.width / 2 - c.el.offsetWidth / 2 - m.m41 - s.left - sc.clientLeft, r.top + r.height / 2 - c.el.offsetHeight / 2 - m.m42 - s.top - sc.clientTop], margin: c.inn.style.margin, top: sc.scrollTop, lastTop: this.lastTop, rect: [r.left, r.top, r.width, r.height], group: g, self: getComputedStyle(c.el).transform };
    });
  }

  /** What in a copy would paint on a layer of its own (see liquid-bb.css): none expected. For the checks. */
  layersInCopy(): string[] {
    const cp = this.ctl[0]?.copy;
    if (!cp) return [];
    const out: string[] = [];
    const bad = (s: CSSStyleDeclaration) => s.position !== 'static' || Number(s.opacity) < 1 || s.transform !== 'none' || s.filter !== 'none' || s.mixBlendMode !== 'normal' || s.isolation === 'isolate' || s.willChange !== 'auto' || (s.clipPath && s.clipPath !== 'none');
    for (const e of cp.querySelectorAll('*')) {
      for (const pseudo of [null, '::before', '::after']) {
        const s = getComputedStyle(e, pseudo);
        if (pseudo && (s.content === 'none' || s.content === 'normal')) continue;
        if (bad(s)) out.push(`${e.localName}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ').join('.') : ''}${pseudo ?? ''}`);
      }
    }
    return out;
  }

  // ── Alignment ────────────────────────────────────────────────────────────
  private paused() {
    return !this.o.hold && this.immersedAt > 0 && performance.now() - this.immersedAt > SLIDE_MS;
  }
  private onScroll = () => {
    if (!this.alive) return;
    this.lastScroll = performance.now();
    if (this.o.mode === 'orig') {
      // The Studio's: an alignment and a tone pass on the event itself, then a frame loop to catch up.
      this.sync(false);
      this.toneOrig();
      this.loopOrig();
      return;
    }
    if (this.o.tier === 'rest') {
      if (!this.o.root.hasAttribute('data-lq-moving')) this.o.root.setAttribute('data-lq-moving', '');
      this.settle();
      return;
    }
    if (this.paused()) { LENS_COUNTS.pausedFrames++; return; }
    this.schedule();
  };
  private schedule() {
    if (this.frame || !this.alive) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.alive) return;
      const t0 = performance.now();
      if (this.dirty) this.flushCopies();
      if (!this.paused()) this.sync(false);
      LENS_COUNTS.jsMs += performance.now() - t0;
    });
  }
  private orig = false;
  private loopOrig() {
    if (this.orig) return;
    this.orig = true;
    const tick = () => {
      if (!this.alive) { this.orig = false; return; }
      if (this.o.scroller.scrollTop !== this.lastTop) { this.sync(false); this.toneOrig(); }
      if (performance.now() - this.lastScroll < 1000) requestAnimationFrame(tick); else this.orig = false;
    };
    requestAnimationFrame(tick);
  }

  /** The copies placed under their controls for the page's position: read once, then written. */
  sync(force: boolean, tone = true) {
    const top = this.o.scroller.scrollTop;
    if (!force && top === this.lastTop && !this.slideUntil) return;
    this.lastTop = top;
    LENS_COUNTS.syncs++;
    for (const c of this.ctl) c.inn.style.margin = `${LM - c.y - this.slid(c) - top}px 0 0 ${LM - c.x}px`;
    if (this.o.mode === 'opt' && tone) this.tone(top);
  }

  // ── Tone: light or dark glass, from what lies under each control ─────────
  private lightUnder(c: Ctl, top: number, step: number) {
    return this.lightIn(c.x, c.y + top, c.w, c.h, step);
  }
  /** The brightness of the page in this box (page coordinates): the paper, or the pictures in it. */
  private lightIn(x: number, y: number, w: number, h: number, step: number) {
    const l = x, r = x + w, t = y, b = y + h, area = w * h;
    let sum = 0, cov = 0;
    for (const p of this.pics) {
      const ox = Math.max(0, Math.min(r, p.r) - Math.max(l, p.l)), oy = Math.max(0, Math.min(b, p.b) - Math.max(t, p.t));
      if (!(ox * oy)) continue;
      const lum = LUMS.get(p.el.currentSrc || p.el.src);
      if (!lum) continue;
      let s = 0, n = 0;
      for (let yy = Math.max(t, p.t); yy < Math.min(b, p.b); yy += step) for (let xx = Math.max(l, p.l); xx < Math.min(r, p.r); xx += step) {
        const gx = Math.min(lum.gx - 1, ((xx - p.l) / (p.r - p.l)) * lum.gx | 0), gy = Math.min(lum.gy - 1, ((yy - p.t) / (p.b - p.t)) * lum.gy | 0);
        s += lum.g[gy * lum.gx + gx]; n++;
      }
      if (n) { sum += (s / n) * ox * oy; cov += ox * oy; }
    }
    return (sum + this.paperL * Math.max(0, area - cov)) / area;
  }
  /** A selected tool's own ink (linear), read once per state and theme; null for a tool that wears the page's ink. */
  private owns = new Map<string, number>();
  private ownInk(el: HTMLElement): number | null {
    if (!el.matches('.is-active, .is-on, .is-open')) return null;
    const key = `${el.className}|${this.o.root.dataset.theme}|${this.o.root.dataset.paper}`;
    let L = this.owns.get(key);
    if (L === undefined) {
      const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/[\d.]+/g) ?? []).map(Number);
      L = lumOfRgb(r, g, b);
      this.owns.set(key, L);
    }
    return L;
  }
  /** The page's darkest and brightest in this box (page coordinates), every `step` px. */
  private rangeIn(x: number, y: number, w: number, h: number, step: number) {
    let min = 1, max = 0;
    for (let yy = y; yy <= y + h; yy += step) for (let xx = x; xx <= x + w; xx += step) {
      let L = this.paperL;
      for (const p of this.pics) {
        if (xx < p.l || xx >= p.r || yy < p.t || yy >= p.b) continue;
        const lum = LUMS.get(p.el.currentSrc || p.el.src);
        // A picture that can't be read (another site's): the worst either way.
        if (!lum) { min = Math.min(min, 0.01); max = Math.max(max, 0.95); L = Number.NaN; break; }
        const gx = Math.min(lum.gx - 1, ((xx - p.l) / (p.r - p.l)) * lum.gx | 0), gy = Math.min(lum.gy - 1, ((yy - p.t) / (p.b - p.t)) * lum.gy | 0);
        L = lum.g[gy * lum.gx + gx];
        break;
      }
      if (!Number.isNaN(L)) { min = Math.min(min, L); max = Math.max(max, L); }
    }
    return { min, max };
  }
  private toneOf(c: Ctl, L: number): Tone {
    if (this.dark || this.paperL < 0.2) return 'dark';
    return c.tone === 'dark' ? (L > 0.32 ? 'light' : 'dark') : (L < 0.24 ? 'dark' : 'light');
  }
  private tone(top: number) {
    for (const c of this.ctl) {
      const next = this.toneOf(c, this.lightUnder(c, top, 8));
      if (next !== c.tone) this.dress(c, next);
      // Each icon legible on its own (ui/legibility.ts): from the darkest and brightest of the page under that icon
      // alone, as this control's glass shows them, the ink that contrasts more and, only if that falls short of 3:1,
      // the glass's own tint thickened behind it. A control half over a dark picture keeps every icon legible.
      if (!LEGIBILITY) continue;
      const tone = c.tone || 'light';
      c.icons.forEach((i, k) => {
        const page = this.rangeIn(c.x + i.x - 2, c.y + top + i.y - 2, i.w + 4, i.h + 4, 3);
        const u = { min: glassOver(page.min, tone), max: glassOver(page.max, tone) };
        // A selected tool keeps its own colour (indigo, green): only the veil, for that colour.
        const own = this.ownInk(i.el);
        const next: Choice = own === null
          ? legible(u, { dark: this.inkDark, light: this.inkLight }, tone, i.choice)
          : { ink: i.choice?.ink ?? 'dark', veil: veilFor(u, own, tone, i.choice?.veil) };
        // A veil rises at once and settles only once it has not been needed for HOLD_MS (a thin dark line passing
        // under an icon doesn't make it blink); then one more pass, should the page have stopped.
        const now = performance.now();
        if (!i.choice || next.ink !== i.choice.ink || next.veil >= i.choice.veil) i.neededAt = now;
        else if (now - (i.neededAt ?? 0) < HOLD_MS) {
          next.veil = i.choice.veil;
          window.clearTimeout(this.settleTone);
          this.settleTone = window.setTimeout(() => { if (this.alive) this.sync(true); }, HOLD_MS);
        }
        if (next.ink !== i.choice?.ink) i.el.dataset.lqInk = next.ink;
        if (next.veil !== i.choice?.veil && c.veil) c.veil.style.setProperty(`--lq-va${k}`, String(next.veil));
        i.choice = next;
      });
    }
  }
  /** The Studio's tone pass: finer sampling, the scroll position read again. */
  private toneOrig() {
    const top = this.o.scroller.scrollTop;
    for (const c of this.ctl) {
      const next = this.toneOf(c, this.lightUnder(c, top, 5));
      if (next !== c.tone) this.dress(c, next);
    }
  }
  private retone() {
    for (const c of this.ctl) { c.tone = ''; for (const i of c.icons) i.choice = undefined; }
    this.tone(this.o.scroller.scrollTop);
  }
  private dress(c: Ctl, tone: Tone) {
    LENS_COUNTS.tones++;
    c.tone = tone;
    const m = tone === 'dark' ? BB.dark : BB.light;
    c.el.dataset.lqTone = tone;
    c.blur.setAttribute('stdDeviation', String(m.blur));
    c.col.setAttribute('values', colourMatrix(m.sat, m.con, m.bri));
  }
}
