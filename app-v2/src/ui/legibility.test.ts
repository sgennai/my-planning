import { describe, expect, it } from 'vitest';
import { TARGET, VEIL_MAX, contrast, glassOver, legible, lin, lumOfRgb, over, toSrgb, veilFor, veilL, veilUnder } from './legibility';

/** The background a veil of strength a leaves over glass of brightness L (laid over in sRGB). */
const veiled = (L: number, a: number, tone: 'light' | 'dark') => lin(((1 - a) * toSrgb(L) + a * toSrgb(veilL(tone))) * 255);
const INK = 0.026, LIGHT = 0.92;

describe('local legibility: each icon at 3:1 or better', () => {
  it('leaves an icon over plain paper alone', () => {
    const u = { min: glassOver(0.95, 'light'), max: glassOver(0.95, 'light') };
    expect(legible(u, { dark: INK, light: LIGHT }, 'light')).toEqual({ ink: 'dark', veil: 0 });
  });
  it('veils just enough where an icon straddles a dark photograph and white paper', () => {
    const u = { min: glassOver(0.02, 'light'), max: glassOver(0.95, 'light') };
    const c = legible(u, { dark: INK, light: LIGHT }, 'light');
    expect(c.ink).toBe('dark');
    expect(c.veil).toBeGreaterThan(0);
    expect(c.veil).toBeLessThanOrEqual(VEIL_MAX);
    expect(contrast(veiled(u.min, c.veil, 'light'), INK)).toBeGreaterThanOrEqual(TARGET - 0.05);
    // and no more than needed: one step (0.05) less falls short
    expect(contrast(veiled(u.min, c.veil - 0.05, 'light'), INK)).toBeLessThan(TARGET);
  });
  it('wears the light ink over a wholly dark picture, with no veil', () => {
    const u = { min: glassOver(0.01, 'light'), max: glassOver(0.03, 'light') };
    expect(legible(u, { dark: INK, light: LIGHT }, 'light')).toEqual({ ink: 'light', veil: 0 });
  });
  it('keeps its ink and veil for small changes (no flicker), and moves for a clear one', () => {
    const at = (L: number) => ({ min: glassOver(L, 'light'), max: glassOver(0.95, 'light') });
    const first = legible(at(0.06), { dark: INK, light: LIGHT }, 'light');
    expect(legible(at(0.065), { dark: INK, light: LIGHT }, 'light', first)).toEqual(first);
    expect(legible(at(0.5), { dark: INK, light: LIGHT }, 'light', first).veil).toBe(0);
  });
  it('never thickens the glass beyond VEIL_MAX', () => {
    const u = { min: 0, max: 1 };
    expect(legible(u, { dark: INK, light: null }, 'light').veil).toBeLessThanOrEqual(VEIL_MAX);
    expect(veilFor(u, INK, 'light')).toBeLessThanOrEqual(VEIL_MAX);
  });
  it('needs no veil for the light ink on dark glass, even over white (its brightness 0.74 holds it down)', () => {
    const u = { min: glassOver(0, 'dark'), max: glassOver(1, 'dark') };
    expect(contrast(u.max, LIGHT)).toBeGreaterThanOrEqual(TARGET);
    expect(veilFor(u, LIGHT, 'dark')).toBe(0);
  });
  it('reaches 4.5:1 for the selected section\'s name through its partly opaque pill (composited in sRGB)', () => {
    const indigo = lumOfRgb(59, 76, 170), pill = { L: lumOfRgb(222, 231, 250), a: 0.7 };
    const glass = glassOver(0.03, 'light');
    const v = veilUnder(glass, indigo, 'light', 4.8, pill);
    expect(v).toBeGreaterThan(0);
    expect(contrast(over(pill.L, pill.a, over(veilL('light'), v, glass)), indigo)).toBeGreaterThanOrEqual(4.8);
    expect(veilUnder(glassOver(0.95, 'light'), indigo, 'light', 4.8, pill)).toBe(0);
  });
});
