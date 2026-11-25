// The reader's settings on this device: Light until a theme is chosen (2.1), whatever Phase 2 saved; then the
// complete Appearance (mode, paper, brightness, justify) beside the older settings, which keep their shape.
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, lookOf, recallPrefs, rememberPrefs, sideOf, withPrefs } from './reader-prefs';

const KEY = 'my-planning-intake-reader';
const LOOK_KEY = 'my-planning-intake-reader-look';
const saved = (v: unknown) => localStorage.setItem(KEY, JSON.stringify(v));
const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');

describe('the reading theme', () => {
  beforeEach(() => localStorage.clear());

  it('is Light on a device that never chose one', () => {
    expect(recallPrefs()).toEqual(DEFAULT_PREFS);
    expect(recallPrefs()).toMatchObject({ theme: 'light', mode: 'light', paper: { light: 'white' }, brightness: 100, justify: false });
  });

  it("is Light when Phase 2 saved a Dark it can't tell from the app's, the other settings kept", () => {
    saved({ theme: 'dark', font: 'sans', size: 21, line: 1.6, measure: 640, panel: false });
    expect(recallPrefs()).toEqual({ ...DEFAULT_PREFS, font: 'sans', size: 21, line: 1.6, measure: 640, panel: false });
  });

  it('keeps a Sepia saved by Phase 2 (only ever chosen) and any theme chosen since', () => {
    saved({ theme: 'sepia' });
    expect(recallPrefs()).toMatchObject({ theme: 'sepia', themeChosen: true, mode: 'light', paper: { light: 'sepia' } });
    saved({ theme: 'dark', themeChosen: true });
    expect(recallPrefs()).toMatchObject({ theme: 'dark', themeChosen: true, mode: 'dark', paper: { dark: 'night' } });
    saved({ theme: 'light', themeChosen: true });
    expect(recallPrefs()).toMatchObject({ theme: 'light', themeChosen: true, mode: 'light', paper: { light: 'white' } });
  });

  it('marks a mode or paper set as chosen, and nothing else does', () => {
    const p = recallPrefs();
    expect(withPrefs(p, { size: 22 }).themeChosen).toBe(false);
    expect(withPrefs(p, { brightness: 70, justify: true }).themeChosen).toBe(false);
    const dark = withPrefs(p, { mode: 'dark' });
    expect(dark).toMatchObject({ theme: 'dark', themeChosen: true });
    rememberPrefs(withPrefs(dark, { panel: true }));
    expect(recallPrefs()).toMatchObject({ theme: 'dark', themeChosen: true, mode: 'dark', panel: true });
  });

  it("falls back to the defaults for what it can't read", () => {
    localStorage.setItem(KEY, '{not json');
    localStorage.setItem(LOOK_KEY, '{not json');
    expect(recallPrefs()).toEqual(DEFAULT_PREFS);
    saved({ theme: 'purple', themeChosen: true, size: 99 });
    localStorage.setItem(LOOK_KEY, JSON.stringify({ mode: 'sideways', paper: { light: 'gold', dark: 7 }, brightness: 12, justify: 'yes' }));
    expect(recallPrefs()).toMatchObject({ theme: 'light', themeChosen: false, size: 25, mode: 'light', paper: { light: 'white', dark: 'night' }, brightness: 50, justify: false });
  });
});

describe('the complete Appearance', () => {
  beforeEach(() => localStorage.clear());

  it('keeps each side its own paper, so switching back finds the one left', () => {
    let p = withPrefs(recallPrefs(), { mode: 'light', paper: { light: 'dawn' } });
    p = withPrefs(p, { mode: 'dark', paper: { dark: 'plum' } });
    expect(lookOf(p, false)).toEqual({ theme: 'dark', paper: 'plum' });
    p = withPrefs(p, { mode: 'light' });
    expect(lookOf(p, false)).toEqual({ theme: 'light', paper: 'dawn' });
    rememberPrefs(p);
    expect(recallPrefs().paper).toEqual({ light: 'dawn', dark: 'plum' });
  });

  it('gives each paper its family of rules: Sepia its own, the others light or dark', () => {
    const light = (paper: 'white' | 'sepia' | 'dawn' | 'paper') => lookOf({ mode: 'light', paper: { light: paper, dark: 'night' } }, false).theme;
    expect(['white', 'sepia', 'dawn', 'paper'].map(x => light(x as 'white'))).toEqual(['light', 'sepia', 'light', 'light']);
    for (const dark of ['night', 'dusk', 'plum', 'graphite'] as const)
      expect(lookOf({ mode: 'dark', paper: { light: 'white', dark } }, false)).toEqual({ theme: 'dark', paper: dark });
  });

  it('follows the device in Auto, and writes the theme it shows for an older version', () => {
    const auto = withPrefs(recallPrefs(), { mode: 'auto', paper: { light: 'sepia', dark: 'graphite' } }, true);
    expect(sideOf(auto, true)).toBe('dark');
    expect(sideOf(auto, false)).toBe('light');
    expect(lookOf(auto, true)).toEqual({ theme: 'dark', paper: 'graphite' });
    expect(lookOf(auto, false)).toEqual({ theme: 'sepia', paper: 'sepia' });
    expect(auto).toMatchObject({ theme: 'dark', themeChosen: true });
    rememberPrefs(auto);
    expect(recallPrefs()).toMatchObject({ mode: 'auto', paper: { light: 'sepia', dark: 'graphite' } });
  });

  it('leaves the older settings exactly in their own shape, the rest beside them', () => {
    rememberPrefs(withPrefs(recallPrefs(), { mode: 'light', paper: { light: 'paper' }, brightness: 72, justify: true, size: 21 }));
    expect(stored(KEY)).toEqual({ theme: 'light', themeChosen: true, font: 'serif', size: 21, line: 1.75, measure: 690, panel: null });
    expect(stored(LOOK_KEY)).toEqual({ v: 1, mode: 'light', paper: { light: 'paper', dark: 'night' }, brightness: 72, justify: true, theme: 'light', themeChosen: true });
    expect(recallPrefs()).toMatchObject({ mode: 'light', paper: { light: 'paper' }, brightness: 72, justify: true, size: 21 });
  });

  it("takes an older version's theme after a rollback, keeping brightness, justification and the other paper", () => {
    rememberPrefs(withPrefs(recallPrefs(), { mode: 'dark', paper: { light: 'dawn', dark: 'dusk' }, brightness: 80, justify: true }));
    // The older version rewrites its own key (and only it): Sepia chosen there.
    saved({ ...stored(KEY), theme: 'sepia', themeChosen: true });
    expect(recallPrefs()).toMatchObject({ theme: 'sepia', mode: 'light', paper: { light: 'sepia', dark: 'dusk' }, brightness: 80, justify: true });
    // Its other settings changed, its theme not: the look still stands.
    rememberPrefs(withPrefs(recallPrefs(), { mode: 'dark' }));
    saved({ ...stored(KEY), size: 23, panel: true });
    expect(recallPrefs()).toMatchObject({ mode: 'dark', paper: { light: 'sepia', dark: 'dusk' }, size: 23, panel: true });
  });

  it('keeps the size it stores as it was: a setting, not a conversion', () => {
    saved({ theme: 'light', themeChosen: true, size: 17 });
    expect(recallPrefs().size).toBe(17);
    rememberPrefs(withPrefs(recallPrefs(), { mode: 'dark', brightness: 60 }));
    expect(stored(KEY).size).toBe(17);
  });
});
