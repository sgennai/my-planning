// Which way you are scrolling, for controls that step aside as you read down and come back as you go up
// (the dock in Intake › Articles, the reader's controls). A small accumulator rather than a distance to travel:
// a few points down hides, fewer up shows, so a slight move up is answered at once while the jitter at the
// end of a momentum scroll (a point or two either way) changes nothing. Near the top always shows.
//
// Only your own moves are fed to `step`; a position the page was put at (a place put back, a jump, a picture
// arriving) goes to `rebase`, so it never counts as a direction.
export interface DirectionOptions {
  /** Down this far in one go (px) hides. */
  hideAfter?: number;
  /** Up this far in one go (px) shows. */
  showAfter?: number;
  /** Within this of the top, always shown. */
  top?: number;
}
export type Direction = 'hide' | 'show' | null;

export function scrollDirection({ hideAfter = 8, showAfter = 3, top = 8 }: DirectionOptions = {}) {
  let last: number | null = null;
  let run = 0;
  return {
    /** A position the page was put at, not moved to by you: the next move counts from here. */
    rebase(t: number) { last = t; run = 0; },
    /** You moved to `t` (clamped to the scroll range by the caller): hide, show, or nothing to change. */
    step(t: number): Direction {
      const from = last;
      last = t;
      if (t <= top) { run = 0; return 'show'; }
      if (from === null) return null;
      const dy = t - from;
      if (!dy) return null;
      if (dy > 0 !== run > 0) run = 0;
      run += dy;
      return run >= hideAfter ? 'hide' : run <= -showAfter ? 'show' : null;
    },
  };
}

/** A scroller's position, inside its range (an elastic overscroll on iOS goes past both ends). */
export const clampedTop = (el: HTMLElement) => Math.min(Math.max(el.scrollTop, 0), Math.max(0, el.scrollHeight - el.clientHeight));

export interface ScrollWatchOptions extends DirectionOptions {
  /** Hide or show, as you scroll. */
  onDirection: (d: 'hide' | 'show') => void;
  /** While true (a menu open, words selected), moves change nothing; the next counts from where they ended. */
  held?: () => boolean;
}

export interface ScrollWatch {
  /** The app just put the page where it is (a place, a jump, a picture arriving): not a direction. */
  quiet(): void;
  stop(): void;
}

/** A finger still moving this recently leads; the scrolling it causes only follows. */
const FINGER_MS = 120;
/** After a resize or a rotation, the browser moves the page itself for a moment. */
const CALM_MS = 400;

const watches = new WeakMap<HTMLElement, ScrollWatch>();

/** For code that moves a watched scroller (or might): that move is the app's, not yours. */
export const appScrolled = (el: HTMLElement) => watches.get(el)?.quiet();

/**
 * Hides and shows as you scroll `el`, answering a change of direction at once, momentum or not.
 *
 * Every scroll is yours unless the app said it moved the page (`quiet`, `appScrolled`) or the page was resized:
 * iOS sends no touch events at all for a touch that catches a page still coasting (WebKit bug 174300), so a
 * rule that waited for touches would miss every flick that catches the one before. When a touch does arrive, the
 * finger leads: a new gesture starts from where the page is, and its direction counts from its first points,
 * ahead of any momentum still arriving. A second finger, or words selected, and the scrolling decides.
 */
export function watchScroll(el: HTMLElement, o: ScrollWatchOptions): ScrollWatch {
  const direction = scrollDirection(o);
  const finger = scrollDirection({ ...o, top: -Infinity });
  const top = o.top ?? 8;
  let quietAt: number | null = null;
  let calmUntil = 0;
  let touching = false, fingerY = 0, fingerAt = 0, travel = 0;
  // Every answer, even the same as the last: the controls may have come back meanwhile (a tap, Tab).
  const emit = (d: Direction) => { if (d) o.onDirection(d); };

  const onScroll = () => {
    const t = clampedTop(el);
    if (quietAt !== null && Math.abs(el.scrollTop - quietAt) < 1) { quietAt = null; direction.rebase(t); return; }
    // The top always shows them: there they sit above the text.
    if (t <= top) { direction.rebase(t); emit('show'); return; }
    if (performance.now() < calmUntil || o.held?.()) { direction.rebase(t); return; }
    if (touching && performance.now() - fingerAt < FINGER_MS) { direction.rebase(t); return; }
    emit(direction.step(t));
  };
  const onTouchStart = (e: TouchEvent) => {
    touching = e.touches.length === 1 && document.getSelection()?.isCollapsed !== false;
    if (!touching) return;
    fingerY = e.touches[0].clientY;
    fingerAt = 0;
    travel = 0;
    finger.rebase(0);
    direction.rebase(clampedTop(el));
  };
  const onTouchMove = (e: TouchEvent) => {
    if (!touching) return;
    if (e.touches.length !== 1) { touching = false; return; }
    const y = e.touches[0].clientY;
    // The finger going up moves the page down.
    travel += fingerY - y;
    fingerY = y;
    fingerAt = performance.now();
    if (o.held?.()) { finger.rebase(travel); return; }
    if (clampedTop(el) <= top && travel <= 0) { emit('show'); return; }
    emit(finger.step(travel));
  };
  const onTouchEnd = () => {
    if (!touching) return;
    touching = false;
    direction.rebase(clampedTop(el));
  };
  const onResize = () => { calmUntil = performance.now() + CALM_MS; };
  const sizes = new ResizeObserver(onResize);
  sizes.observe(el);
  el.addEventListener('scroll', onScroll, { passive: true });
  el.addEventListener('touchstart', onTouchStart, { passive: true });
  el.addEventListener('touchmove', onTouchMove, { passive: true });
  el.addEventListener('touchend', onTouchEnd, { passive: true });
  el.addEventListener('touchcancel', onTouchEnd, { passive: true });
  window.addEventListener('resize', onResize);
  direction.rebase(clampedTop(el));

  const watch: ScrollWatch = {
    quiet() {
      // From here, only what you do next counts: a picture arriving mid-fling moves the page under your finger.
      direction.rebase(clampedTop(el));
      const at = el.scrollTop;
      quietAt = at;
      requestAnimationFrame(() => requestAnimationFrame(() => { if (quietAt === at) quietAt = null; }));
    },
    stop() {
      sizes.disconnect();
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('resize', onResize);
      if (watches.get(el) === watch) watches.delete(el);
    },
  };
  watches.set(el, watch);
  return watch;
}
