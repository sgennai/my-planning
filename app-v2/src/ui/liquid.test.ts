import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BB, EDGE_B, EDGE_B2, bezelOf, colourMatrix, displacementOf, lensTier, noteLensSession, SLOW_MIN_FRAMES, SLOW_P95 } from './liquid';

describe('Liquid Glass B+B: the frozen reference', () => {
  it('keeps the Studio values of 27 Nov', () => {
    expect(EDGE_B).toEqual({ top: 0.9, bot: 0.8, side: 0.6, opacity: 1, width: 0.75, soft: 0.45, bevel: 0.4, bevelWidth: 4, shadow: 0.6, darkWhite: 0.7 });
  });
  it('refines only the white rims, their width, the bevel and their strength on dark glass (27 Nov, evening)', () => {
    expect(EDGE_B2).toEqual({ ...EDGE_B, top: 1, bot: 0.95, width: 0.85, bevel: 0.5, darkWhite: 0.85 });
    expect(BB.edge).toEqual(EDGE_B2);
    expect(BB.light).toEqual({ blur: 7, sat: 1.7, con: 0.78, bri: 1.12, tint: [255, 255, 255, 0.24] });
    expect(BB.dark).toEqual({ blur: 7, sat: 1.5, con: 0.82, bri: 0.74, tint: [28, 32, 44, 0.3] });
    expect(BB.refraction).toBe(0.45);
  });
  it('bends 17 px in on a 44 or 48 px control, displacement 15.3, and stays inside a small one', () => {
    expect(bezelOf(204, 44)).toBe(17);
    expect(bezelOf(48, 48)).toBe(17);
    expect(displacementOf(bezelOf(48, 48))).toBeCloseTo(15.3, 5);
    expect(bezelOf(20, 20)).toBe(10);
    expect(bezelOf(300, 400)).toBeCloseTo(27.2, 5);
  });
  it('tones colour as saturate() contrast() brightness() in that order', () => {
    // A mid grey through the matrix, and through the three CSS functions by hand.
    const m = colourMatrix(1.7, 0.78, 1.12).split(' ').map(Number);
    const grey = 0.4;
    const viaMatrix = (m[0] + m[1] + m[2]) * grey + m[4];
    const viaCss = 1.12 * (0.78 * grey + (0.5 - 0.5 * 0.78));
    expect(viaMatrix).toBeCloseTo(viaCss, 4);
  });
});

describe('the lens tier on this device', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });
    vi.stubGlobal('CSS', { supports: () => true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('starts live, whatever the processor count says', () => {
    expect(lensTier()).toBe('live');
  });
  it('is flat where SVG filters on elements are not supported', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    expect(lensTier()).toBe('flat');
  });
  it('moves to the lens at rest after three slow sessions of the last five, not before', () => {
    const now = 1_800_000_000_000;
    noteLensSession(SLOW_P95 + 5, 400, now);
    noteLensSession(20, 400, now);
    noteLensSession(SLOW_P95 + 5, 400, now);
    expect(lensTier(now)).toBe('live');
    noteLensSession(SLOW_P95 + 5, 400, now);
    expect(lensTier(now)).toBe('rest');
  });
  it('ignores a session too short to judge', () => {
    const now = 1_800_000_000_000;
    for (let i = 0; i < 5; i++) noteLensSession(80, SLOW_MIN_FRAMES - 1, now);
    expect(lensTier(now)).toBe('live');
  });
  it('judges the device afresh after three weeks', () => {
    const now = 1_800_000_000_000;
    for (let i = 0; i < 3; i++) noteLensSession(80, 400, now);
    expect(lensTier(now + 20 * 86400000)).toBe('rest');
    expect(lensTier(now + 22 * 86400000)).toBe('live');
  });
});
