// Navigation 2.2: the reader's side of Liquid Glass B+B. Which glass is on (B+B; the preview's switch can show the
// current one), whether its controls get the lens on this device (ui/liquid.ts), the lens itself once the article is
// drawn (ui/lens.ts), the light of a touch, and each reading session's frames for the lens's tier (ui/reader-frames.ts).
import { useEffect, useMemo, useSyncExternalStore, type RefObject } from 'react';
import { BENCH, BENCH_HOLD, getLook, isSolid, lensTier, noteLensSession, subscribe } from './liquid';
import { ReaderLens, markActive } from './lens';
import { endReaderSession, startReaderSession } from './reader-frames';

const plainQuery = '(prefers-reduced-transparency: reduce), (prefers-contrast: more)';
const subscribePlain = (f: () => void) => {
  const q = window.matchMedia?.(plainQuery);
  q?.addEventListener('change', f);
  return () => q?.removeEventListener('change', f);
};
const isPlain = () => !!window.matchMedia?.(plainQuery).matches;

interface Options {
  root: RefObject<HTMLElement | null>;
  scroller: RefObject<HTMLElement | null>;
  controls: RefObject<HTMLElement | null>[];
  /** The article is drawn (its copy can be taken). */
  drawn: unknown;
  articleId: number;
}

export function useReaderLens({ root, scroller, controls, drawn, articleId }: Options) {
  const look = useSyncExternalStore(subscribe, getLook);
  const solid = useSyncExternalStore(subscribe, isSolid);
  const plain = useSyncExternalStore(subscribePlain, isPlain);
  const bb = look === 'bb';
  // Judged when an article opens (or the glass is switched), never in the middle of one.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tier = useMemo(() => lensTier(), [articleId, bb]);
  const lensOn = bb && tier !== 'flat' && !solid && !plain;

  useEffect(() => {
    const r = root.current, sc = scroller.current, essay = sc?.querySelector<HTMLElement>('.ikr-essay');
    const ctls = controls.map(c => c.current).filter((c): c is HTMLElement => !!c);
    if (!lensOn || !drawn || !r || !sc || !essay || !ctls.length) return;
    let lens: ReaderLens | null = null;
    // After the article's first frame: the controls show the same material without the bend until then.
    const f = requestAnimationFrame(() => {
      lens = new ReaderLens({ root: r, scroller: sc, essay, controls: ctls, mode: BENCH === 'bb-orig' ? 'orig' : 'opt', tier: tier === 'rest' ? 'rest' : 'live', hold: BENCH_HOLD });
      markActive(lens);
    });
    return () => { cancelAnimationFrame(f); lens?.destroy(); markActive(null); };
    // The controls' refs are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lensOn, drawn, tier]);

  // Each article read with the live lens: were its frames with the controls in view slow? (The slow-device fallback.)
  useEffect(() => {
    const sc = scroller.current;
    if (!sc || !lensOn || tier !== 'live') return;
    startReaderSession(sc);
    return () => {
      const s = endReaderSession();
      if (s) noteLensSession(s.p95, s.n);
    };
    // The scroller's ref is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [articleId, lensOn, tier]);

  // A touch lights the glass from where it lands.
  useEffect(() => {
    const r = root.current;
    if (!bb || !r) return;
    let pressed: HTMLElement | null = null;
    const up = () => { pressed?.classList.remove('lq-pressed'); pressed = null; };
    const down = (e: PointerEvent) => {
      const g = (e.target as Element | null)?.closest<HTMLElement>('.ikr-fab.glass, .ikr-capsule.glass');
      if (!g) return;
      const b = g.getBoundingClientRect();
      g.style.setProperty('--px', `${((e.clientX - b.left) / b.width * 100).toFixed(1)}%`);
      g.style.setProperty('--py', `${((e.clientY - b.top) / b.height * 100).toFixed(1)}%`);
      g.classList.add('lq-pressed');
      pressed = g;
    };
    r.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => { up(); r.removeEventListener('pointerdown', down); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, [bb, root]);

  // The flat glass (no SVG filters on elements here): no lens, but the icons still kept legible (useFlatLegibility).
  const flatOn = bb && tier === 'flat' && !solid && !plain;
  return { bb, lensOn, tier, flatOn };
}
