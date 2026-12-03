// Navigation 2.2 preview: the dock's icons kept legible on B+B glass (ui/legibility.ts). No page can read the pixels
// behind the dock, so each icon's darkest and brightest background comes from what the page is made of there (its
// background colours, text and its size, pictures; a picture that can't be read counts as the worst either way),
// seen through the dock's glass; a veil of the dock's own tint thickens behind the icons that need it, as one soft
// band along the dock (styles/liquid-bb.css). Asked when the section, the theme, the size or the tuck change, and
// while something scrolls or the page's content changes at most every 120 ms, then once more when it rests: never per
// frame. A veil rises as soon as
// it is needed and settles only once it has not been for HOLD_MS, so rows passing under a circle don't make it pulse.
import { useEffect, type RefObject } from 'react';
import { TARGET, VEIL_STEP, glassOver, gridOver, lumOfRgb, pageUnder, pictureAt, veilL, veilUnder } from './legibility';
import { PREVIEW, type Tone } from './liquid';

interface Options {
  on: boolean;
  dock: RefObject<HTMLElement | null>;
  nav: RefObject<HTMLElement | null>;
  caps: RefObject<HTMLElement | null>;
  glass: RefObject<HTMLElement | null>;
  veil: RefObject<HTMLElement | null>;
  tucked: boolean;
  /** Anything that changes what lies behind the dock (the section, the theme). */
  context: string;
}

const rgbOf = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
const lumOf = (c: string) => { const [r = 0, g = 0, b = 0] = rgbOf(c); return lumOfRgb(r, g, b); };
/** The selected item's own pill (shell.css --dock-on-bg): on light glass a pale blue, 94% opaque at the top, 70% at the
 *  bottom (where the label is); on dark glass a blue at 24–36%. The least covering part is taken for each. */
const ON = {
  light: { icon: { L: lumOfRgb(222, 231, 250), a: 0.85 }, label: { L: lumOfRgb(222, 231, 250), a: 0.7 } },
  dark: { icon: { L: lumOfRgb(98, 122, 190), a: 0.36 }, label: { L: lumOfRgb(98, 122, 190), a: 0.36 } },
};
/** Text (the selected section's name) needs 4.5:1; a little room, as for the icons. Under the selected pill the veil
 *  may go further (80%): the pill covers most of it, so it never shows as a patch. */
const TEXT_TARGET = 4.8, LABEL_VEIL_MAX = 0.8;
const HOLD_MS = 900;

export function useDockLegibility({ on, dock, nav, caps, glass, veil, tucked, context }: Options) {
  useEffect(() => {
    const d = dock.current, n = nav.current, g = glass.current, v = veil.current;
    if (!on || !d || !n || !g || !v) return;
    let last = 0, trail = 0, frame = 0, settle = 0;
    const held: number[] = [], neededAt: number[] = [];
    const evaluate = () => {
      frame = 0;
      last = performance.now();
      const holders = tucked
        ? [...(caps.current?.querySelectorAll<HTMLElement>('.shell-mini-btn') ?? [])]
        : [...n.querySelectorAll<HTMLElement>(':scope > button')].filter(b => b.getClientRects().length);
      if (!holders.length) return;
      // Preview only: the last estimate, for the engineering checks (window.__routinePreview.dock).
      const debug: Record<number, unknown> | null = PREVIEW ? {} : null;
      if (debug) (window as unknown as { __lqDock?: unknown }).__lqDock = debug;
      const vertical = getComputedStyle(n).flexDirection === 'column';
      const box = d.getBoundingClientRect();
      const tone: Tone = lumOf(getComputedStyle(g).backgroundColor) > 0.4 ? 'light' : 'dark';
      const canvas = lumOf(getComputedStyle(d.closest('.shell') ?? document.body).backgroundColor);
      const probe = {
        skip: (el: Element) => !!el.closest('.shell-dock, .pv-glass, .pv-note, .shell-more-menu, .shell-more-scrim, .system-surface'),
        canvas,
        // A picture of this site's own (Routine's photographs, an article's pictures kept on the device) can be read;
        // the library's thumbnails come from other sites in ROUTINE (here they are the preview's own, but are taken as
        // ROUTINE would see them), so they could be anything.
        picture: (img: HTMLImageElement, x: number, y: number) => {
          if (img.closest('.ik-library')) return null;
          try { if (new URL(img.currentSrc || img.src, location.href).origin !== location.origin && !img.src.startsWith('blob:')) return null; } catch { return null; }
          return pictureAt(img, x, y);
        },
      };
      // The band's shape: each icon's strength at its centre along the dock.
      // Each icon's strength held across its own width (and a little), then blended to the next; across the selected
      // section's name too, which is wider than its icon.
      const at = holders.map(h => {
        const r = (h.querySelector('svg') ?? h).getBoundingClientRect();
        const lab = h.querySelector('.shell-nav-label')?.getBoundingClientRect();
        const l = lab && lab.width > 2 ? Math.min(r.left, lab.left) : r.left, rr = lab && lab.width > 2 ? Math.max(r.right, lab.right) : r.right;
        return vertical ? [r.top - box.top - 3, (lab && lab.width > 2 ? lab.bottom : r.bottom) - box.top + 3] : [l - box.left - 3, rr - box.left + 3];
      });
      const col = (k: number) => `rgb(var(--lq-veil-rgb) / var(--lq-va${k}))`;
      v.style.setProperty('--lq-veil-rgb', tone === 'dark' ? '28 32 44' : '255 255 255');
      v.style.background = `linear-gradient(${vertical ? 'to bottom' : 'to right'}, ${col(0)} 0, ${at.map(([a, b], k) => `${col(k)} ${a.toFixed(1)}px, ${col(k)} ${b.toFixed(1)}px`).join(', ')}, ${col(at.length - 1)} 100%)`;
      const fade = vertical ? 'to right' : 'to bottom';
      v.style.setProperty('-webkit-mask-image', `linear-gradient(${fade}, transparent 0, #000 20%, #000 80%, transparent 100%)`);
      v.style.setProperty('mask-image', `linear-gradient(${fade}, transparent 0, #000 20%, #000 80%, transparent 100%)`);
      holders.forEach((h, k) => {
        const hs = getComputedStyle(h), ink = lumOf(hs.color);
        // Selected: the item wears its pill (the current section; More holding a folded one, where it shows one).
        const selected = hs.backgroundImage !== 'none';
        // The worst glass for this ink: the darkest under a dark ink, the brightest under a light one.
        const worst = (box: DOMRect) => {
          const page = pageUnder(gridOver(box.left - 2, box.top - 2, box.width + 4, box.height + 4), probe);
          return glassOver(ink < veilL(tone) ? page.min : page.max, tone);
        };
        const icon = (h.querySelector('svg') ?? h).getBoundingClientRect();
        const glass = worst(icon);
        let need = veilUnder(glass, ink, tone, TARGET, selected ? ON[tone].icon : undefined);
        if (debug) debug[k] = { label: h.dataset.label, ink, glass, need, selected };
        // The selected section's name, under its icon, is text.
        const label = selected ? h.querySelector('.shell-nav-label')?.getBoundingClientRect() : undefined;
        if (label && label.width > 2) need = Math.max(need, veilUnder(worst(label), ink, tone, TEXT_TARGET, ON[tone].label, LABEL_VEIL_MAX));
        // Held unless the change is a clear step (no flicker while content drifts).
        let next = Math.abs(need - (held[k] ?? 0)) < VEIL_STEP && need !== 0 ? held[k] ?? 0 : need;
        if (next >= (held[k] ?? 0)) neededAt[k] = last;
        else if (last - (neededAt[k] ?? 0) < HOLD_MS) { next = held[k]; window.clearTimeout(settle); settle = window.setTimeout(soon, HOLD_MS); }
        if (next !== held[k]) { held[k] = next; v.style.setProperty(`--lq-va${k}`, String(next)); }
      });
      for (let k = holders.length; k < 10; k++) if (held[k]) { held[k] = 0; v.style.setProperty(`--lq-va${k}`, '0'); }
    };
    const soon = () => { if (!frame) frame = requestAnimationFrame(evaluate); };
    const ask = () => {
      if (performance.now() - last > 120) soon();
      window.clearTimeout(trail);
      trail = window.setTimeout(soon, 160);
    };
    const onScroll = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('.shell-dock')) return;
      ask();
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    // Content arriving or changing under the dock (a section's data, a card opening) without any scrolling.
    const main = d.closest('.shell')?.querySelector('.shell-main');
    const changes = new MutationObserver(ask);
    if (main) changes.observe(main, { subtree: true, childList: true, characterData: true });
    window.addEventListener('resize', soon);
    soon();
    // The section's content may still be arriving.
    const later = window.setTimeout(soon, 700);
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      changes.disconnect();
      window.removeEventListener('resize', soon);
      window.clearTimeout(trail); window.clearTimeout(later); window.clearTimeout(settle); cancelAnimationFrame(frame);
      v.style.background = '';
      for (let k = 0; k < 10; k++) v.style.removeProperty(`--lq-va${k}`);
    };
  }, [on, dock, nav, caps, glass, veil, tucked, context]);
}
