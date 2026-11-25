// The Morphing Dock (Navigation 2.1): in Intake › Articles, scrolling down turns the dock into two round controls
// and scrolling up turns them back into the dock, as one piece of glass. Its outline is drawn for every point of
// the way (`dockOutline`): the pill pinches in the middle, parts there, and each half draws itself into a circle
// centred on the dock's first and last controls, so the circles never travel: the left one sits where the first
// icon was, the right one where More was. A spring (`morphDriver`) moves along the way, so turning round in the
// middle simply sets off back from wherever it is, at the speed it had.

export interface DockShape {
  /** The dock's box, expanded. */
  w: number;
  h: number;
  /** Down the left in landscape; across the foot in portrait. */
  vertical: boolean;
  /** Along the dock: the centres of its first and last controls, where the two circles settle. */
  start: number;
  end: number;
  /** Half the dock's thickness, expanded; the circles' radius, tucked. */
  r0: number;
  r1: number;
}

/** Where the waist closes: before it, one piece of glass; after it, two. */
export const PINCH = 0.55;
/** A quarter circle as one cubic. */
const ARC = 0.5523;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** The glass's outline at `p` (0 the dock, 1 the two circles), in px inside the dock's box, as an SVG path. */
export function dockOutline(s: DockShape, p: number): string {
  p = clamp(p);
  const len = s.vertical ? s.h : s.w;
  const c = (s.vertical ? s.w : s.h) / 2;
  const e = ease(p);
  const r = lerp(s.r0, s.r1, e);
  const cl = lerp(s.r0, s.start, e);
  const cr = lerp(len - s.r0, s.end, e);
  const mid = (cl + cr) / 2;
  const d = mid - cl;
  // Along the dock (u) and across it (v); down the left, the two swap, and so does every arc's direction.
  const P = (u: number, v: number) => (s.vertical ? `${n(v)} ${n(u)}` : `${n(u)} ${n(v)}`);
  const arc = (u: number, v: number, sweep: 0 | 1) => `A ${n(r)} ${n(r)} 0 0 ${s.vertical ? 1 - sweep : sweep} ${P(u, v)}`;

  if (p <= PINCH) {
    // One piece: the long edges drawn in towards a waist (m), straight while it is still the dock.
    const m = r * (1 - ease(p / PINCH));
    return [
      `M ${P(cl, c - r)}`,
      `C ${P(cl + d / 2, c - r)} ${P(mid - d / 2, c - m)} ${P(mid, c - m)}`,
      `C ${P(mid + d / 2, c - m)} ${P(cr - d / 2, c - r)} ${P(cr, c - r)}`,
      arc(cr, c + r, 1),
      `C ${P(cr - d / 2, c + r)} ${P(mid + d / 2, c + m)} ${P(mid, c + m)}`,
      `C ${P(mid - d / 2, c + m)} ${P(cl + d / 2, c + r)} ${P(cl, c + r)}`,
      arc(cl, c - r, 1),
      'Z',
    ].join(' ');
  }
  // Two pieces: each a circle with a tail where they parted, drawn back in until it is round.
  const t = ease((p - PINCH) / (1 - PINCH));
  const reach = lerp(d / 2, ARC * r, t);
  const back = lerp(d / 2, 0, t);
  const k = lerp(0, ARC * r, t);
  const tipL = lerp(mid, cl + r, t);
  const tipR = lerp(mid, cr - r, t);
  return [
    `M ${P(cl, c - r)}`,
    `C ${P(cl + reach, c - r)} ${P(tipL - back, c - k)} ${P(tipL, c)}`,
    `C ${P(tipL - back, c + k)} ${P(cl + reach, c + r)} ${P(cl, c + r)}`,
    arc(cl, c - r, 1),
    'Z',
    `M ${P(cr, c - r)}`,
    `C ${P(cr - reach, c - r)} ${P(tipR + back, c - k)} ${P(tipR, c)}`,
    `C ${P(tipR + back, c + k)} ${P(cr - reach, c + r)} ${P(cr, c + r)}`,
    arc(cr, c - r, 0),
    'Z',
  ].join(' ');
}

/** The spring: settles in about a third of a second, never past its target. */
const STIFF = 230;
const DAMP = 2 * Math.sqrt(STIFF);

/**
 * Moves `p` towards 0 or 1 frame by frame, calling `apply` each time. A new target mid-way keeps the speed it has,
 * so a reversal turns round smoothly. `onFrames` hears each run's frame times (ms), once it settles.
 */
export function morphDriver(apply: (p: number) => void, onFrames?: (ms: number[]) => void) {
  let p = 0, v = 0, target = 0, raf = 0, last = 0;
  let frames: number[] = [];
  const tick = (now: number) => {
    const ms = last ? now - last : 16.7;
    last = now;
    frames.push(ms);
    const dt = Math.min(1 / 30, ms / 1000);
    v += (STIFF * (target - p) - DAMP * v) * dt;
    p += v * dt;
    if (Math.abs(target - p) < 0.002 && Math.abs(v) < 0.02) {
      p = target; v = 0; raf = 0; last = 0;
      apply(p);
      onFrames?.(frames);
      frames = [];
      return;
    }
    apply(clamp(p));
    raf = requestAnimationFrame(tick);
  };
  return {
    /** Sets off towards `to`; `now` jumps there (Reduce Motion). */
    to(to: number, now = false) {
      target = to;
      if (now) { cancelAnimationFrame(raf); raf = 0; last = 0; p = to; v = 0; frames = []; apply(p); return; }
      if (!raf) raf = requestAnimationFrame(tick);
    },
    /** Draws again where it is (the dock changed size). */
    redraw: () => apply(clamp(p)),
    stop: () => { cancelAnimationFrame(raf); raf = 0; },
  };
}
