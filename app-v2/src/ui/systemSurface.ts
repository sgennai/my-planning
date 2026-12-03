// The colour of the system's area beside the page: the status bar's background in an app added to the iPhone's or the
// iPad's Home Screen and in Safari, and the bar a desktop browser tints. One writer for the whole app: while an article
// is open, its paper as you see it (dimming included); elsewhere the surface of the section on screen. Components only
// say what their surface is (setSurface); nothing else writes theme-color.
//
// How the colour reaches each platform (Navigation 2.2, 28 Nov; WebKit's source and the Sharp checks on an iPhone):
// - iOS and iPadOS 26 and later, installed or in Safari: WebKit fills the status bar's area with the background colour
//   of a fixed element it finds across the top of the page (one point at the top centre, 4 px down; the element at
//   least 90% as wide as the window and taller than 10 px), opaque, in place of its blur. So: one full-width fixed
//   element 12 px tall, above everything, holding the colour but painting none of it (its background is clipped to its
//   text, and it has none). It takes no taps and moves nothing. It is replaced rather than recoloured when the colour
//   changes, as WebKit may keep the colour it found for an element it has already seen.
// - iOS and iPadOS 15 to 25, and desktop browsers: one <meta name="theme-color">, updated in place.
// - The root's own background: the same colour, so whatever shows outside the page (a bounce, a rotation) matches.
// Not edge to edge: the status bar keeps its own area; this only makes that area the colour of what is under it.

export type SurfaceSource = 'reader' | 'section';

/** Who wins: the open article's paper, else the section's surface. */
const ORDER: readonly SurfaceSource[] = ['reader', 'section'];
const claims = new Map<SurfaceSource, string>();
let current = '';
let strip: HTMLElement | null = null;
let meta: HTMLMetaElement | null = null;

type Rgba = [number, number, number, number];

const toSrgb = (l: number) => (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
const clamp = (v: number) => Math.max(0, Math.min(255, v));

/** A computed CSS colour as sRGB 0–255 and alpha: rgb(), rgba(), #hex, color(srgb …) and color(srgb-linear …) (a dimmed
 *  paper is mixed in linear light). Null for anything else. */
export function parseColour(css: string): Rgba | null {
  const c = css.trim().toLowerCase();
  if (c === 'transparent') return [0, 0, 0, 0];
  let m = c.match(/^#([\da-f]{3}|[\da-f]{6})$/);
  if (m) {
    const h = m[1].length === 3 ? [...m[1]].map(d => d + d).join('') : m[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
  }
  m = c.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/);
  if (m) {
    const a = m[4] === undefined ? 1 : m[5] ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), a];
  }
  m = c.match(/^color\(\s*(srgb|srgb-linear)\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([\d.]+)(%?))?\s*\)$/);
  if (m) {
    const ch = [m[2], m[3], m[4]].map(Number).map(v => (m![1] === 'srgb-linear' ? toSrgb(Math.max(0, v)) : v) * 255);
    const a = m[5] === undefined ? 1 : m[6] ? parseFloat(m[5]) / 100 : parseFloat(m[5]);
    return [ch[0], ch[1], ch[2], a];
  }
  return null;
}

const hex = ([r, g, b]: Rgba) => '#' + [r, g, b].map(v => Math.round(clamp(v)).toString(16).padStart(2, '0')).join('');

/** The opaque colour an element is seen on: its own background, else its ancestors', translucent ones laid over
 *  the first opaque one below them (white if there is none, as a page with no background shows). */
export function surfaceOf(el: Element | null): string | null {
  if (!el) return null;
  const layers: Rgba[] = [];
  for (let n: Element | null = el; n; n = n.parentElement) {
    const c = parseColour(getComputedStyle(n).backgroundColor);
    if (!c || c[3] <= 0) continue;
    layers.push(c);
    if (c[3] >= 1) break;
  }
  let out: Rgba = [255, 255, 255, 1];
  for (const [r, g, b, a] of layers.reverse()) out = [r * a + out[0] * (1 - a), g * a + out[1] * (1 - a), b * a + out[2] * (1 - a), 1];
  return hex(out);
}

/** A component says what its surface is (an opaque colour), or that it no longer has one (null). */
export function setSurface(source: SurfaceSource, colour: string | null) {
  if (colour) claims.set(source, colour);
  else claims.delete(source);
  apply();
}

/** The colour the system area is given now (for the checks). */
export const systemSurface = () => current;

function apply() {
  const colour = ORDER.map(s => claims.get(s)).find(Boolean);
  if (!colour || colour === current) return;
  current = colour;
  // The strip WebKit reads: a fresh element for a new colour, put in before the old one leaves.
  const next = document.createElement('div');
  next.className = 'system-surface';
  next.setAttribute('aria-hidden', 'true');
  next.style.cssText = 'position:fixed;top:0;left:0;right:0;height:12px;margin:0;padding:0;border:0;z-index:2147483647;'
    + `pointer-events:none;color:transparent;background-color:${colour};-webkit-background-clip:text;background-clip:text;`;
  document.body.appendChild(next);
  strip?.remove();
  strip = next;
  // One theme-color, ours: the page's two static ones (light and dark, for before the app runs), and any other, give
  // way to it.
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) if (m !== meta) m.remove();
  meta.content = colour;
  document.documentElement.style.backgroundColor = colour;
}
