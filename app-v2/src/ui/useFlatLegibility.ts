// Navigation 2.2 preview: the reader's controls on the flat B+B glass, where there is no lens (a browser that cannot
// put SVG filters on elements). Each icon kept legible as the lens keeps it (ui/legibility.ts): the ink that contrasts
// more, then, only if needed, the glass's own tint thickened behind it, in the same veil band. With no lens to model
// the page, its brightness under each icon comes from what the page is made of there (the paper, the text, a picture
// read once; another site's picture counts as the worst either way). Asked while the page scrolls at most every
// 120 ms and once more when it rests, and when the paper or the controls change; never per frame.
import { useEffect, type RefObject } from 'react';
import type { Tone } from './liquid';
import { glassOver, gridOver, legible, lumOfRgb, pageUnder, pictureAt, veilFor, type Choice } from './legibility';
import { parseColour } from './systemSurface';

interface Options {
  on: boolean;
  root: RefObject<HTMLElement | null>;
  scroller: RefObject<HTMLElement | null>;
  controls: RefObject<HTMLElement | null>[];
}

/** How far round an icon the page shows through the flat glass's blur (px). */
const REACH = 12;

const lumOf = (css: string) => {
  const [r, g, b] = parseColour(css) ?? [44, 45, 53, 1];
  return lumOfRgb(r, g, b);
};

export function useFlatLegibility({ on, root, scroller, controls }: Options) {
  useEffect(() => {
    const r = root.current, sc = scroller.current;
    const ctls = controls.map(c => c.current).filter((c): c is HTMLElement => !!c);
    if (!on || !r || !sc || !ctls.length) return;
    const choices = new Map<HTMLElement, Choice>();
    let last = 0, trail = 0, frame = 0;

    const evaluate = () => {
      frame = 0;
      last = performance.now();
      // The flat glass is dark on the reader's dark theme and light otherwise (liquid-bb.css); its two inks as the lens
      // gives them: the page's own, and the light one (or near black on the dark theme).
      const dark = r.dataset.theme === 'dark';
      const tone: Tone = dark ? 'dark' : 'light';
      const ink = lumOf(getComputedStyle(r).getPropertyValue('--ikr-ink-0') || '#2c2d35');
      const inks = { dark: dark ? 0.012 : ink, light: dark ? ink : 0.92 };
      const probe = {
        // Looking through the controls themselves (and anything floating with them) to the page.
        skip: (el: Element) => ctls.some(c => c.contains(el)) || !!el.closest('.ikr-top, .ikr-bottom, .ikr-float, .system-surface, .pv-glass, .pv-note'),
        canvas: lumOf(getComputedStyle(sc).backgroundColor),
        picture: (img: HTMLImageElement, x: number, y: number) => pictureAt(img, x, y),
      };
      for (const c of ctls) {
        const veil = c.querySelector<HTMLElement>(':scope > .lq-veil');
        const holders = c.classList.contains('ikr-fab') ? [c] : [...c.querySelectorAll<HTMLElement>(':scope > .ikr-tool')];
        // Where the controls rest, even while they slide in or out (their group's transform set aside, as the lens
        // does): so the ink and the veil are ready as they arrive, not after.
        const t = c.parentElement ? getComputedStyle(c.parentElement).transform : 'none';
        const slid = t && t !== 'none' ? new DOMMatrixReadOnly(t).m42 : 0;
        const rest = (r: DOMRect) => new DOMRect(r.x, r.y - slid, r.width, r.height);
        const box = rest(c.getBoundingClientRect());
        const icons = holders.map(h => rest(((h === c ? c.querySelector(':scope > svg') : h.querySelector('svg')) ?? h).getBoundingClientRect()));
        if (veil) {
          const col = (k: number) => `rgb(var(--lq-veil-rgb) / var(--lq-va${k}))`;
          veil.style.background = icons.length === 1
            ? `radial-gradient(circle at 50% 50%, ${col(0)} 0, ${col(0)} 52%, transparent 80%)`
            : `linear-gradient(to right, ${col(0)} 0, ${icons.map((q, k) => `${col(k)} ${(q.left - box.left - 3).toFixed(1)}px, ${col(k)} ${(q.right - box.left + 3).toFixed(1)}px`).join(', ')}, ${col(icons.length - 1)} 100%)`;
        }
        holders.forEach((h, k) => {
          const q = icons[k];
          // As far round the icon as the glass's blur reaches (7 px, about 12 px of influence): a dark picture's edge
          // just beside an icon greys the glass behind it.
          const page = pageUnder(gridOver(q.left - REACH, q.top - REACH, q.width + 2 * REACH, q.height + 2 * REACH), probe);
          const u = { min: glassOver(page.min, tone), max: glassOver(page.max, tone) };
          const before = choices.get(h);
          // A selected tool keeps its own colour (indigo, green): only the veil, for that colour.
          const next: Choice = h.matches('.is-active, .is-on, .is-open')
            ? { ink: before?.ink ?? 'dark', veil: veilFor(u, lumOf(getComputedStyle(h).color), tone, before?.veil) }
            : legible(u, inks, tone, before);
          if (next.ink !== before?.ink) h.dataset.lqInk = next.ink;
          if (next.veil !== before?.veil) veil?.style.setProperty(`--lq-va${k}`, String(next.veil));
          choices.set(h, next);
        });
      }
    };
    const soon = () => { if (!frame) frame = requestAnimationFrame(evaluate); };
    const onScroll = () => {
      if (performance.now() - last > 120) soon();
      window.clearTimeout(trail);
      trail = window.setTimeout(soon, 160);
    };
    sc.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', soon);
    // A change of paper or theme, or the controls sliding away and back: asked now, and again once a slide (260 ms)
    // has ended, since mid-slide they are not where they will rest.
    let landed = 0;
    const changes = new MutationObserver(() => { soon(); window.clearTimeout(landed); landed = window.setTimeout(soon, 340); });
    changes.observe(r, { attributes: true, attributeFilter: ['data-theme', 'data-paper', 'data-dim', 'data-immersed'] });
    for (const c of ctls) changes.observe(c, { subtree: true, attributes: true, attributeFilter: ['class'] });
    soon();
    // The pictures may still be arriving.
    const later = window.setTimeout(soon, 900);
    return () => {
      sc.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', soon);
      changes.disconnect();
      window.clearTimeout(trail);
      window.clearTimeout(later);
      window.clearTimeout(landed);
      cancelAnimationFrame(frame);
      for (const c of ctls) {
        for (const h of [c, ...c.querySelectorAll<HTMLElement>(':scope > .ikr-tool')]) delete h.dataset.lqInk;
        const veil = c.querySelector<HTMLElement>(':scope > .lq-veil');
        if (veil) { veil.style.background = ''; for (let k = 0; k < 10; k++) veil.style.removeProperty(`--lq-va${k}`); }
      }
    };
    // The controls' refs are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
}
