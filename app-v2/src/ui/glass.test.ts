// @vitest-environment jsdom
// The glass's cost: a first guess from the device, then the dock's own frames decide, conservatively (three slow
// morphs of the last five), for three weeks; a hint about the device, kept on it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initGlass, noteFrames } from './glass';

const DAY = 24 * 3600 * 1000;
const smooth = Array(20).fill(16.7);
const slow = [...Array(10).fill(33), ...Array(6).fill(17)];
const quality = () => document.documentElement.dataset.glass;

describe('glass quality', () => {
  beforeEach(() => { localStorage.clear(); delete document.documentElement.dataset.glass; history.replaceState(null, '', '/'); });
  afterEach(() => vi.unstubAllGlobals());
  const device = (cores: number, touch: number) => vi.stubGlobal('navigator', { ...navigator, hardwareConcurrency: cores, maxTouchPoints: touch });

  it('starts low-cost on a four-core touch screen (an iPad 7th generation), full elsewhere', () => {
    device(4, 5); initGlass();
    expect(quality()).toBe('lite');
    device(6, 5); initGlass();
    expect(quality()).toBe('full');
    device(4, 0); initGlass();
    expect(quality()).toBe('full');
  });

  it('one slow morph, or two, is not enough: a passing slowdown never downgrades the device', () => {
    device(8, 5); initGlass();
    noteFrames(slow); noteFrames(smooth); noteFrames(slow); noteFrames(smooth); noteFrames(smooth);
    expect(quality()).toBe('full');
    initGlass();
    expect(quality()).toBe('full');
  });

  it('three slow of the last five switch it to low-cost, kept across launches', () => {
    device(8, 5); initGlass(0);
    noteFrames(slow, 0); noteFrames(smooth, 0); noteFrames(slow, 0);
    expect(quality()).toBe('full');
    noteFrames(slow, 0);
    expect(quality()).toBe('lite');
    initGlass(10 * DAY);
    expect(quality()).toBe('lite');
  });

  it('a low-cost hint from the frames is judged again after three weeks', () => {
    device(8, 5); initGlass(0);
    for (let i = 0; i < 3; i++) noteFrames(slow, 0);
    expect(quality()).toBe('lite');
    initGlass(22 * DAY);
    expect(quality()).toBe('full');
    expect(localStorage.getItem('my-planning-glass')).toBeNull();
  });

  it('?glass=auto forgets the hint; ?glass=full tries full on any device, the frames still judging it', () => {
    device(8, 5); initGlass(0);
    for (let i = 0; i < 3; i++) noteFrames(slow, 0);
    history.replaceState(null, '', '/?glass=auto');
    initGlass(1 * DAY);
    expect(quality()).toBe('full');
    device(4, 5);
    history.replaceState(null, '', '/?glass=full');
    initGlass(1 * DAY);
    expect(quality()).toBe('full');
    history.replaceState(null, '', '/');
    initGlass(2 * DAY);
    expect(quality()).toBe('full');
    for (let i = 0; i < 3; i++) noteFrames(slow, 2 * DAY);
    expect(quality()).toBe('lite');
  });

  it('a few frames are not enough to judge, and an unreadable hint is ignored', () => {
    device(8, 5); initGlass();
    noteFrames([40, 40, 40]);
    expect(quality()).toBe('full');
    localStorage.setItem('my-planning-glass', '{nonsense');
    initGlass();
    expect(quality()).toBe('full');
  });
});
