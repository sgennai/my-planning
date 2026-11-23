import { describe, expect, it } from 'vitest';
import { scrollDirection } from './scroll-direction';

const run = (positions: number[], o?: Parameters<typeof scrollDirection>[0]) => {
  const d = scrollDirection(o);
  return positions.map(t => d.step(t));
};

describe('scrollDirection', () => {
  it('shows near the top, whatever came before', () => {
    expect(run([0])).toEqual(['show']);
    expect(run([300, 200, 5])).toEqual([null, 'show', 'show']);
  });

  it('hides after a few points down in one go, not before', () => {
    expect(run([100, 104, 107, 110])).toEqual([null, null, null, 'hide']);
  });

  it('shows after a slight move up', () => {
    expect(run([100, 130, 127])).toEqual([null, 'hide', 'show']);
  });

  it('ignores the jitter at the end of a momentum scroll', () => {
    expect(run([400, 440, 441, 440, 441, 442, 441])).toEqual([null, 'hide', 'hide', null, null, null, null]);
  });

  it('counts each direction from where it turned', () => {
    // Down 20 (hide), up 2 (not yet), up 1 more: 3 up from the turn shows.
    expect(run([100, 120, 118, 117])).toEqual([null, 'hide', null, 'show']);
  });

  it('a position the page was put at is not a direction', () => {
    const d = scrollDirection();
    d.step(500);
    d.rebase(900); // a jump from Contents, a place put back
    expect(d.step(902)).toBe(null);
    expect(d.step(898)).toBe('show');
  });

  it('takes its thresholds', () => {
    expect(run([100, 104], { hideAfter: 4 })).toEqual([null, 'hide']);
    expect(run([100, 120, 115], { showAfter: 6 })).toEqual([null, 'hide', null]);
  });
});
