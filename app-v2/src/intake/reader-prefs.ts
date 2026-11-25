// How the reader looks, on this device only (D11): an iPad and an iPhone want different sizes. The ranges are
// the approved prototype's (intake-reader.html): size 15–25px, line spacing 1.4–2.05, measure 520–870px.
//
// The theme is Paper Sanctuary's Light until you choose another in Aa, whatever the app's own theme (2.1).
// Phase 2 started the reader in the app's theme and saved it with any other setting, so a saved Dark can't
// say whether it was yours: only a theme chosen since then is marked as chosen (`themeChosen`) and kept.
// A saved Sepia was always chosen (the app has none), and stays.
//
// The complete Appearance (Navigation 2.1, after Matter): Auto / Light / Dark (`mode`; Auto follows the
// device's appearance), a paper for each side (`paper`: White, Sepia, Dawn, Paper in light; Night, Dusk,
// Plum, Graphite in dark, each side keeping its own, so going back to Light finds the paper you left), the
// reader's brightness (`brightness`, 50–100%: its colours, never the screen's) and justified text (`justify`).
// They are kept beside the older settings, under their own key (`LOOK_KEY`), and the older `theme` is still
// written as the nearest of the three it knew: a version from before them reads its settings exactly as it
// wrote them and ignores the rest. When the two disagree, that older version changed the theme meanwhile
// (a rollback), and its theme is taken, brightness, justification and the other side's paper kept.
export type ReaderTheme = 'light' | 'sepia' | 'dark';
export type ReaderFont = 'serif' | 'sans';
export type ReaderMode = 'auto' | 'light' | 'dark';
export type LightPaper = 'white' | 'sepia' | 'dawn' | 'paper';
export type DarkPaper = 'night' | 'dusk' | 'plum' | 'graphite';
export type Paper = LightPaper | DarkPaper;
export interface ReaderPrefs {
  /** The nearest of the first three themes to what you chose, written for a version that knows only those. */
  theme: ReaderTheme;
  /** The theme was chosen in Aa, so it is kept. */
  themeChosen: boolean;
  mode: ReaderMode;
  paper: { light: LightPaper; dark: DarkPaper };
  /** 50–100: the reader's own brightness. */
  brightness: number;
  justify: boolean;
  font: ReaderFont;
  size: number;
  line: number;
  measure: number;
  /** Active Reading open; null until chosen (open where there is room for it beside the text). */
  panel: boolean | null;
}

export const RANGES = {
  size: { min: 15, max: 25, step: 1 },
  line: { min: 1.4, max: 2.05, step: 0.05 },
  measure: { min: 520, max: 870, step: 10 },
  brightness: { min: 50, max: 100, step: 1 },
} as const;

export const LIGHT_PAPERS: readonly LightPaper[] = ['white', 'sepia', 'dawn', 'paper'];
export const DARK_PAPERS: readonly DarkPaper[] = ['night', 'dusk', 'plum', 'graphite'];

const KEY = 'my-planning-intake-reader';
const LOOK_KEY = 'my-planning-intake-reader-look';
export const DEFAULT_PREFS: ReaderPrefs = {
  theme: 'light', themeChosen: false, mode: 'light', paper: { light: 'white', dark: 'night' }, brightness: 100, justify: false,
  font: 'serif', size: 19, line: 1.75, measure: 690, panel: null,
};

const within = (v: unknown, r: { min: number; max: number }, d: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : d;
const THEMES: readonly unknown[] = ['light', 'sepia', 'dark'];
const MODES: readonly unknown[] = ['auto', 'light', 'dark'];

/** The device's appearance, for Auto. */
export const systemDark = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;

/** The side the reader shows: Auto takes the device's. */
export const sideOf = (p: Pick<ReaderPrefs, 'mode'>, dark = systemDark()): 'light' | 'dark' =>
  p.mode === 'auto' ? (dark ? 'dark' : 'light') : p.mode;

/** The paper shown, and the family of rules it belongs to (Sepia's own; the light and dark papers share theirs). */
export function lookOf(p: Pick<ReaderPrefs, 'mode' | 'paper'>, dark = systemDark()): { theme: ReaderTheme; paper: Paper } {
  if (sideOf(p, dark) === 'dark') return { theme: 'dark', paper: p.paper.dark };
  return { theme: p.paper.light === 'sepia' ? 'sepia' : 'light', paper: p.paper.light };
}

interface Look { mode?: unknown; paper?: { light?: unknown; dark?: unknown }; brightness?: unknown; justify?: unknown; theme?: unknown; themeChosen?: unknown }
const read = <T>(key: string): Partial<T> => {
  try { return (JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}) as Partial<T>; } catch { return {}; }
};

/** The device's choice; Light until a theme is chosen. */
export function recallPrefs(): ReaderPrefs {
  const p = read<ReaderPrefs>(KEY);
  const look = read<Look>(LOOK_KEY) as Look;
  const chosen = THEMES.includes(p.theme) && (p.themeChosen === true || p.theme === 'sepia');
  const theme = chosen ? p.theme! : DEFAULT_PREFS.theme;
  let paper: ReaderPrefs['paper'] = {
    light: LIGHT_PAPERS.includes(look.paper?.light as LightPaper) ? look.paper!.light as LightPaper : DEFAULT_PREFS.paper.light,
    dark: DARK_PAPERS.includes(look.paper?.dark as DarkPaper) ? look.paper!.dark as DarkPaper : DEFAULT_PREFS.paper.dark,
  };
  let mode: ReaderMode = MODES.includes(look.mode) ? look.mode as ReaderMode : DEFAULT_PREFS.mode;
  // The look stands while the older settings are as it left them; else they were changed without it.
  const inStep = MODES.includes(look.mode) && look.theme === p.theme && (look.themeChosen === true) === (p.themeChosen === true);
  if (!inStep) {
    mode = theme === 'dark' ? 'dark' : 'light';
    paper = theme === 'dark' ? paper : { ...paper, light: theme === 'sepia' ? 'sepia' : 'white' };
  }
  return {
    theme,
    themeChosen: chosen,
    mode,
    paper,
    brightness: Math.round(within(look.brightness, RANGES.brightness, DEFAULT_PREFS.brightness)),
    justify: look.justify === true,
    font: p.font === 'sans' ? 'sans' : 'serif',
    size: within(p.size, RANGES.size, DEFAULT_PREFS.size),
    line: Math.round(within(p.line, RANGES.line, DEFAULT_PREFS.line) * 100) / 100,
    measure: within(p.measure, RANGES.measure, DEFAULT_PREFS.measure),
    panel: typeof p.panel === 'boolean' ? p.panel : null,
  };
}

export type PrefsPatch = Partial<Omit<ReaderPrefs, 'paper' | 'theme' | 'themeChosen'>> & { paper?: Partial<ReaderPrefs['paper']> };

/** A change of settings. A mode or paper set here is a theme you chose; the older `theme` follows what is shown. */
export function withPrefs(p: ReaderPrefs, patch: PrefsPatch, dark = systemDark()): ReaderPrefs {
  const next: ReaderPrefs = { ...p, ...patch, paper: { ...p.paper, ...patch.paper } };
  if (patch.mode === undefined && patch.paper === undefined) return next;
  return { ...next, theme: lookOf(next, dark).theme, themeChosen: true };
}

export function rememberPrefs(p: ReaderPrefs) {
  const { theme, themeChosen, font, size, line, measure, panel, mode, paper, brightness, justify } = p;
  try {
    // The older settings in their own shape, then the rest beside them, with the theme they were written with.
    localStorage.setItem(KEY, JSON.stringify({ theme, themeChosen, font, size, line, measure, panel }));
    localStorage.setItem(LOOK_KEY, JSON.stringify({ v: 1, mode, paper, brightness, justify, theme, themeChosen }));
  } catch { /* private browsing: not remembered */ }
}
