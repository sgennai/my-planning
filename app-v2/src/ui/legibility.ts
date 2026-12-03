// Navigation 2.2 preview: keeping every icon on B+B glass legible (3:1 at least) without making the glass less glassy.
//
// B+B is translucent (24% veil, 7 px blur), so what passes behind an icon shows through: a dark photograph's edge
// under a toolbar icon, dark text behind the dock, a dark thumbnail under a tucked circle. Per icon, from what lies
// under that icon only (its darkest and its brightest point, as the glass will show them):
//   1. the ink that contrasts more (where the surface allows a second ink: the reader's controls);
//   2. if that still falls short, a veil: the glass's own tint thickened locally, just enough to reach 3:1 at the
//      worst point, as a soft band behind the row of icons (interpolated between icons, feathered towards the rim),
//      faded in and out (registered custom properties, styles/liquid-bb.css), changed only for a clear step.
// Nothing is sampled per frame: the reader's lens asks once per alignment from its brightness model (the paper, each
// picture's 24 × 16 grid); the dock asks at most every 120 ms while something scrolls, from what the page is made of
// under each icon (background colours, text and its size, pictures), since no page can read the pixels behind it.
import { BB, type Tone } from './liquid';

/** WCAG relative luminance of an sRGB channel (0–255), and back. */
export const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export const toSrgb = (L: number) => (L <= 0.0031308 ? 12.92 * L : 1.055 * L ** (1 / 2.4) - 0.055);
export const lumOfRgb = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** The aim: 3:1 for icons (WCAG 1.4.11), with room for what the estimates can't see (a picture read as a 24 × 16
 *  grid has no sharp edges or darkest specks; a page's text is estimated from its size and weight). */
export const TARGET = 3.5;
/** The most the veil may thicken the glass under an icon (beyond it the glass would stop reading as glass). */
export const VEIL_MAX = 0.6;
/** A new veil strength is applied only for a step at least this large (no flicker while content drifts). */
export const VEIL_STEP = 0.08;

/** The page (brightness L, linear) seen through B+B glass of this tone: toned, then veiled by its tint. */
export function glassOver(L: number, tone: Tone): number {
  const m = tone === 'dark' ? BB.dark : BB.light, t = m.tint;
  const v = Math.min(1, Math.max(0, m.bri * (m.con * toSrgb(L) + 0.5 - 0.5 * m.con)));
  const tv = toSrgb(lumOfRgb(t[0], t[1], t[2]));
  return lin(((1 - t[3]) * v + t[3] * tv) * 255);
}
/** The colour the veil thickens with: the glass's own tint, light or dark. */
export const veilL = (tone: Tone) => { const t = (tone === 'dark' ? BB.dark : BB.light).tint; return lumOfRgb(t[0], t[1], t[2]); };

/** How much veil (0–1) brings a background of brightness L to `target` against an ink, laid over in sRGB. */
function veilNeeded(L: number, ink: number, veil: number, target = TARGET): number {
  if (contrast(L, ink) >= target) return 0;
  const v0 = toSrgb(L), vv = toSrgb(veil);
  // The background the ink needs: brighter than it (dark ink) or darker (light ink), at TARGET.
  const want = ink < veil ? target * (ink + 0.05) - 0.05 : (ink + 0.05) / target - 0.05;
  if (want < 0 || want > 1) return 1;
  const w = toSrgb(want);
  if ((vv - v0) === 0) return 1;
  const a = (w - v0) / (vv - v0);
  return a < 0 || a > 1 ? 1 : a;
}

export interface Under { min: number; max: number }
export interface Choice { ink: 'dark' | 'light'; veil: number }

/**
 * The ink and veil for one icon, given the darkest and brightest glass under it (linear, as the glass shows them),
 * the inks the surface offers (`light: null`: only its dark one), and the glass's tone. The veil is always the glass's
 * own tint, so it helps the ink that contrasts with it: a dark ink on light glass, a light ink on dark glass; the other
 * ink is taken only where it is enough without a veil. The current ink is kept unless the other needs clearly less.
 */
export function legible(u: Under, inks: { dark: number; light: number | null }, tone: Tone, current?: Choice): Choice {
  const own = veilL(tone);
  const helped: Choice['ink'] = tone === 'light' ? 'dark' : 'light';
  const need = (k: Choice['ink']) => {
    const ink = k === 'dark' ? inks.dark : inks.light;
    if (ink === null) return Infinity;
    const worst = k === 'dark' ? u.min : u.max;
    if (contrast(worst, ink) >= TARGET) return 0;
    return k === helped ? veilNeeded(worst, ink, own) : Infinity;
  };
  const nDark = need('dark'), nLight = need('light');
  let ink: Choice['ink'] = nDark === nLight ? helped : nDark < nLight ? 'dark' : 'light';
  if (current && current.ink !== ink && Number.isFinite(need(current.ink)) && Math.abs(need(current.ink) - need(ink)) < 0.12) ink = current.ink;
  const n = need(ink);
  let veil = Number.isFinite(n) ? Math.min(VEIL_MAX, Math.ceil(n * 20) / 20) : VEIL_MAX;
  if (current && current.ink === ink && Math.abs(veil - current.veil) < VEIL_STEP && veil !== 0) veil = current.veil;
  return { ink, veil };
}

/**
 * The veil one fixed ink needs (a surface whose inks are its design: the dock), from the glass under it: against its
 * darkest point when the ink is darker than the glass's tint, its brightest when lighter. Rounded to 0.05, at most
 * VEIL_MAX, held unless the change is a clear step.
 */
export function veilFor(u: Under, ink: number, tone: Tone, current = 0, target = TARGET): number {
  const own = veilL(tone);
  const worst = ink < own ? u.min : u.max;
  let v = Math.min(VEIL_MAX, Math.ceil(veilNeeded(worst, ink, own, target) * 20) / 20);
  if (Math.abs(v - current) < VEIL_STEP && v !== 0) v = current;
  return v;
}

/** sRGB alpha compositing, as browsers do: brightness `top` at alpha `a` over `under` (all linear). */
export const over = (top: number, a: number, under: number) => lin(((1 - a) * toSrgb(under) + a * toSrgb(top)) * 255);

/**
 * The least veil (0.05 steps, at most VEIL_MAX) that brings glass of brightness `glass` to `target` against an ink,
 * as seen through a cover laid over the glass (a selected item's own pill, partly opaque).
 */
export function veilUnder(glass: number, ink: number, tone: Tone, target: number, cover?: { L: number; a: number }, max = VEIL_MAX): number {
  const own = veilL(tone);
  for (let k = 0; k * 0.05 <= max + 1e-9; k++) {
    let bg = over(own, k * 0.05, glass);
    if (cover) bg = over(cover.L, cover.a, bg);
    if (contrast(bg, ink) >= target) return k * 0.05;
  }
  return max;
}

// ── What lies under a point of the page, from the DOM (for surfaces with no picture of the page behind them) ──
type Rgba = [number, number, number, number];
function parseColour(c: string): Rgba | null {
  const m = c.match(/rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+%?))?/);
  if (!m) return null;
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return [+m[1], +m[2], +m[3], a];
}
/** The solid colour behind an element: its own background, else its ancestors', composited, down to the page. */
function backdropOf(el: Element | null, canvas: number): number {
  const layers: Rgba[] = [];
  for (let n = el; n; n = n.parentElement) {
    const c = parseColour(getComputedStyle(n).backgroundColor);
    if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.99) break; }
  }
  let r = toSrgb(canvas) * 255, g = r, b = r;
  for (const [cr, cg, cb, ca] of layers.reverse()) { r = cr * ca + r * (1 - ca); g = cg * ca + g * (1 - ca); b = cb * ca + b * (1 - ca); }
  return lumOfRgb(r, g, b);
}
const PICTURE = new Set(['IMG', 'VIDEO', 'CANVAS', 'PICTURE', 'IFRAME']);

export interface Probe {
  /** Elements to look through (the surface itself and anything floating with it). */
  skip: (el: Element) => boolean;
  /** The page's base colour (linear), under everything. */
  canvas: number;
  /** A picture's brightness at a point, when it can be read; null when it can't (another site's picture). */
  picture?: (img: HTMLImageElement, x: number, y: number) => number | null;
}

/** The darkest and brightest of the page at these points, from what it is made of there. */
export function pageUnder(points: [number, number][], probe: Probe): Under {
  let min = 1, max = 0;
  const note = (L: number) => { min = Math.min(min, L); max = Math.max(max, L); };
  for (const [x, y] of points) {
    const stack = document.elementsFromPoint(x, y).filter(e => !probe.skip(e));
    let el: Element | null = stack[0] ?? null;
    if (!el) { note(probe.canvas); continue; }
    // A picture under a transparent cover (a row's link, a card's button) still shows: the first picture before
    // anything with a background of its own.
    for (const e of stack) {
      if (PICTURE.has(e.tagName) || /url\(/.test(getComputedStyle(e).backgroundImage)) { el = e; break; }
      const bg = parseColour(getComputedStyle(e).backgroundColor);
      if (bg && bg[3] > 0.5) break;
    }
    if (PICTURE.has(el.tagName) || /url\(/.test(getComputedStyle(el).backgroundImage)) {
      const L = el instanceof HTMLImageElement && probe.picture ? probe.picture(el, x, y) : null;
      // A picture that can't be read could be anything: the worst on either side.
      if (L === null) { note(0.01); note(0.95); } else note(L);
      continue;
    }
    const bg = backdropOf(el, probe.canvas);
    note(bg);
    // Text right there: its strokes, blurred by the glass, darken (or lighten) the backdrop by a share that grows with
    // the type's size and weight (estimates: 30% for body text, 55% for large or bold type).
    const hasText = [...el.childNodes].some(n => n.nodeType === 3 && /\S/.test(n.textContent ?? ''));
    if (hasText) {
      const s = getComputedStyle(el), ink = parseColour(s.color);
      if (ink) {
        const big = parseFloat(s.fontSize) >= 20 || parseInt(s.fontWeight, 10) >= 600;
        const share = (big ? 0.55 : 0.3) * ink[3];
        note(bg + (lumOfRgb(ink[0], ink[1], ink[2]) - bg) * share);
      }
    }
  }
  return { min, max };
}

/** Points over a box: a 3 × 3 grid, inset a little. */
export function gridOver(x: number, y: number, w: number, h: number): [number, number][] {
  const out: [number, number][] = [];
  for (const fy of [0.2, 0.5, 0.8]) for (const fx of [0.2, 0.5, 0.8]) out.push([x + w * fx, y + h * fy]);
  return out;
}

/** A picture's brightness at a point, from a 24 × 16 reading of it made once (null if it can't be read). */
const GRIDS = new Map<string, Float32Array | null>();
export function pictureAt(img: HTMLImageElement, x: number, y: number): number | null {
  const src = img.currentSrc || img.src;
  if (!src || !img.complete || !img.naturalWidth) return null;
  let g = GRIDS.get(src);
  if (g === undefined) {
    try {
      const c = document.createElement('canvas'); c.width = 24; c.height = 16;
      const cx = c.getContext('2d', { willReadFrequently: true })!;
      cx.drawImage(img, 0, 0, 24, 16);
      const d = cx.getImageData(0, 0, 24, 16).data, out = new Float32Array(24 * 16);
      for (let i = 0; i < out.length; i++) out[i] = lumOfRgb(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      g = out;
    } catch { g = null; }
    GRIDS.set(src, g);
  }
  if (!g) return null;
  const r = img.getBoundingClientRect();
  const gx = Math.min(23, Math.max(0, ((x - r.left) / r.width) * 24 | 0)), gy = Math.min(15, Math.max(0, ((y - r.top) / r.height) * 16 | 0));
  return g[gy * 24 + gx];
}

