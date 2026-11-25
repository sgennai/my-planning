// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { appScrolled, scrollDirection, watchScroll } from './scroll-direction';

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

// A scroller 5000 high in an 800 window, its scroll events and touches sent by hand, as the browser would.
describe('watchScroll', () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  });
  let stops: (() => void)[] = [];
  afterEach(() => { stops.forEach(s => s()); stops = []; });

  const page = (o: Partial<Parameters<typeof watchScroll>[1]> = {}, start = 1000) => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'scrollHeight', { value: 5000 });
    Object.defineProperty(el, 'clientHeight', { value: 800 });
    document.body.append(el);
    el.scrollTop = start;
    const said: string[] = [];
    const watch = watchScroll(el, { onDirection: d => said.push(d), ...o });
    stops.push(() => { watch.stop(); el.remove(); });
    const to = (...tops: number[]) => { for (const t of tops) { el.scrollTop = t; el.dispatchEvent(new Event('scroll')); } };
    const touch = (type: string, y?: number) => {
      const e = new Event(type);
      Object.defineProperty(e, 'touches', { value: y === undefined ? [] : [{ clientY: y }] });
      el.dispatchEvent(e);
    };
    const last = () => said.at(-1);
    return { el, said, to, touch, last, watch };
  };

  it('counts scrolling with no touch events at all (iOS, a touch that catches a page still coasting)', () => {
    const p = page();
    p.to(1000, 1040, 1100); // momentum down
    expect(p.last()).toBe('hide');
    p.to(1096, 1090); // caught and pushed back up: no touch event came
    expect(p.last()).toBe('show');
    p.to(1100, 1120); // and down again
    expect(p.last()).toBe('hide');
  });

  it('answers a reversal on its first move, however long the scroll before it', () => {
    const p = page();
    const tops = Array.from({ length: 200 }, (_, i) => 1000 + i * 15);
    p.to(...tops);
    expect(p.last()).toBe('hide');
    p.to(tops.at(-1)! - 4);
    expect(p.last()).toBe('show');
  });

  it("lets a finger lead: its direction counts from its first points, ahead of momentum still arriving", () => {
    const p = page();
    p.to(1000, 1050); // hidden, coasting down
    p.touch('touchstart', 500);
    p.touch('touchmove', 504); // the finger goes down (the page will go up)
    p.to(1070); // a late frame of the old momentum
    expect(p.last()).toBe('show');
    p.touch('touchmove', 520);
    p.touch('touchend');
    p.to(1040, 1010); // its own momentum, up
    expect(p.last()).toBe('show');
  });

  it("doesn't take the app's own moves for yours", () => {
    const p = page();
    p.to(1002);
    p.el.scrollTop = 2400; appScrolled(p.el); p.el.dispatchEvent(new Event('scroll')); // a jump from Contents
    p.el.scrollTop = 2100; appScrolled(p.el); p.el.dispatchEvent(new Event('scroll')); // a place put back, above
    expect(p.said).toEqual([]);
    p.to(2097);
    expect(p.last()).toBe('show');
  });

  it('a picture arriving mid-fling moves the page, not the direction', () => {
    const p = page();
    p.to(1000, 1012, 1030); // hidden
    p.el.scrollTop = 1330; appScrolled(p.el); // a picture of 300 above the reading line
    p.to(1350, 1372); // the fling goes on, down
    expect(p.said.filter(d => d === 'show')).toEqual([]);
  });

  it('always shows at the top, and holds while asked', () => {
    let held = false;
    const p = page({ held: () => held }, 400);
    p.to(450);
    expect(p.last()).toBe('hide');
    held = true;
    p.to(420, 380);
    expect(p.last()).toBe('hide');
    held = false;
    p.to(370);
    expect(p.last()).toBe('show');
    p.to(500, 520, 2);
    expect(p.last()).toBe('show');
  });

  it('leaves words being selected, and two fingers, to the scrolling', () => {
    const p = page();
    p.to(1000);
    p.touch('touchstart', 500);
    const e = new Event('touchmove');
    Object.defineProperty(e, 'touches', { value: [{ clientY: 300 }, { clientY: 600 }] });
    p.el.dispatchEvent(e); // a pinch
    expect(p.said).toEqual([]);
  });
});
