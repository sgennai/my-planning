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
