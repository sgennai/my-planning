// @vitest-environment jsdom
// The Morphing Dock's outline: the dock itself at the start, two circles on its first and last controls at the
// end, one continuous shape through the waist; and the spring that turns round mid-way without a jump.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dockOutline, morphDriver, PINCH, type DockShape } from './dock-morph';

const PORTRAIT: DockShape = { w: 420, h: 61, vertical: false, start: 32, end: 388, r0: 30.5, r1: 25.5 };
const LANDSCAPE: DockShape = { w: 58, h: 430, vertical: true, start: 30, end: 400, r0: 29, r1: 24 };

/** Every point an outline passes through (the commands' end points). */
const points = (d: string) => [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)(?= [A-Z]|$| Z)/g)].map(m => [+m[1], +m[2]]);
const subpaths = (d: string) => d.split('M').length - 1;

describe('dockOutline', () => {
  it('at rest is the dock: one pill, its full size', () => {
    const d = dockOutline(PORTRAIT, 0);
    expect(subpaths(d)).toBe(1);
    const xs = points(d).map(p => p[0]), ys = points(d).map(p => p[1]);
    // The long edges run from one end's arc to the other's, at the top and the foot of the dock.
    expect(Math.min(...xs)).toBeCloseTo(30.5, 1);
    expect(Math.max(...xs)).toBeCloseTo(389.5, 1);
    expect(Math.min(...ys)).toBeCloseTo(0, 1);
    expect(Math.max(...ys)).toBeCloseTo(61, 1);
    expect(d).toContain('A 30.5 30.5 0 0 1');
  });

  it('tucked, two circles on the first and last controls, their radius the small controls\'', () => {
    const d = dockOutline(PORTRAIT, 1);
    expect(subpaths(d)).toBe(2);
    const pts = points(d);
    // Each circle's top, its far side, and its foot.
    expect(pts).toContainEqual([32, 30.5 - 25.5]);
    expect(pts).toContainEqual([32 + 25.5, 30.5]);
    expect(pts).toContainEqual([388, 30.5 + 25.5]);
    expect(pts).toContainEqual([388 - 25.5, 30.5]);
    expect(d).toContain('A 25.5 25.5');
  });

  it('pinches through the waist: the same shape either side of it', () => {
    const before = points(dockOutline(PORTRAIT, PINCH)), after = points(dockOutline(PORTRAIT, PINCH + 1e-9));
    // Just before, the waist is closed at the middle; just after, the two tips meet there.
    expect(before.some(([, y]) => Math.abs(y - 30.5) < 0.6)).toBe(true);
    expect(after.filter(([, y]) => Math.abs(y - 30.5) < 0.01).length).toBeGreaterThanOrEqual(2);
  });

  it('down the left in landscape: the same, across and along swapped', () => {
    const d = dockOutline(LANDSCAPE, 1);
    const pts = points(d);
    expect(pts).toContainEqual([29 - 24, 30]);
    expect(pts).toContainEqual([29, 30 + 24]);
    expect(pts).toContainEqual([29, 400 - 24]);
    const rest = points(dockOutline(LANDSCAPE, 0)).map(p => p[0]);
    expect(Math.min(...rest)).toBeCloseTo(0, 1);
    expect(Math.max(...rest)).toBeCloseTo(58, 1);
  });

  it('never leaves the dock\'s box on the way', () => {
    for (let p = 0; p <= 1; p += 0.05) {
      for (const [x, y] of points(dockOutline(PORTRAIT, p))) {
        expect(x).toBeGreaterThanOrEqual(-0.01);
        expect(x).toBeLessThanOrEqual(420.01);
        expect(y).toBeGreaterThanOrEqual(-0.01);
        expect(y).toBeLessThanOrEqual(61.01);
      }
    }
  });
});

describe('morphDriver', () => {
  afterEach(() => vi.unstubAllGlobals());
  // Frames on a hand-held clock.
  const clock = () => {
    let queue: FrameRequestCallback[] = [], t = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queue.push(cb); return queue.length; });
    vi.stubGlobal('cancelAnimationFrame', () => { queue = []; });
    return (n: number) => { for (let i = 0; i < n; i++) { t += 1000 / 60; const q = queue; queue = []; q.forEach(cb => cb(t)); } };
  };

  it('settles in about a third of a second, never past its target', () => {
    const step = clock();
    const seen: number[] = [];
    const m = morphDriver(p => seen.push(p));
    m.to(1);
    step(40);
    expect(seen.at(-1)).toBe(1);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1);
    expect(seen.findIndex(p => p > 0.95)).toBeLessThan(24);
  });

  it('turned round mid-way, goes back from where it was, no jump', () => {
    const step = clock();
    const seen: number[] = [];
    const m = morphDriver(p => seen.push(p));
    m.to(1);
    step(7);
    const at = seen.at(-1)!;
    m.to(0);
    step(40);
    const after = seen.slice(7);
    expect(at).toBeGreaterThan(0.3);
    expect(Math.abs(after[0] - at)).toBeLessThan(0.15);
    expect(after.at(-1)).toBe(0);
    expect(Math.max(...after.map((v, i) => (i ? Math.abs(v - after[i - 1]) : 0)))).toBeLessThan(0.15);
  });

  it('jumps when asked (Reduce Motion), and reports its frames once it settles', () => {
    const step = clock();
    const frames: number[][] = [];
    const seen: number[] = [];
    const m = morphDriver(p => seen.push(p), ms => frames.push(ms));
    m.to(1, true);
    expect(seen).toEqual([1]);
    m.to(0);
    step(40);
    expect(frames).toHaveLength(1);
    expect(frames[0].length).toBeGreaterThan(8);
  });
});
