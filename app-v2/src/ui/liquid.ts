// Navigation 2.2: Liquid Glass B+B, the reference chosen in the Liquid Glass Studio on 27 Nov 2026 (Edge B · Balanced,
// Material B · Balanced), refined to Edge B2 and approved on 28 Nov; accepted on the iPhone on 3 Dec.
//
// Every build draws it (`data-liquid="bb"` on the root, styles/liquid-bb.css, the lens of ui/lens.ts). A preview build
// (VITE_PREVIEW, the isolated preview) adds what only it offers: the Current/New switch beside the glass of
// Navigation 2.1 (ui/PreviewGlass.tsx), Solid controls, the measurements (ui/preview-perf.ts) and the engineering
// switches below. The 2.1 glass itself (ui/glass.ts, styles/glass.css) stays underneath, as it was.
//
// One material, three ways of drawing it, chosen per surface and device, never by you:
// - the lens (`live`): the reader's three small floating controls hold a copy of the page behind them, bent at the
//   rim, blurred and toned by an SVG filter (the Studio's C2 lens, ui/lens.ts);
// - the lens at rest (`rest`): the same, but while the page moves the controls show the same material without the
//   bend (a backdrop blur, drawn by the compositor), and the bend comes back when the page stops: for a device whose
//   frames showed the live lens is too much for it;
// - flat (`flat`): the same tint, blur and colour without the bend, for the dock, the menus and the sheets (their
//   background is any screen, or they hold text), and for a browser without SVG filters on elements.
// Every surface keeps the B+B edge: white along the top and the foot, grey at the sides, blended round the ends,
// an inner bevel and a contact shadow (one 9-slice rim image per corner radius, `rimImage`).

export const PREVIEW = !!import.meta.env.VITE_PREVIEW;

export interface Edge {
  /** Upper rim, lower rim, side grey: opacities of white, white and grey (112, 116, 124). */
  top: number; bot: number; side: number;
  /** Rim opacity, thickness (CSS px), angular softness (0–1). */
  opacity: number; width: number; soft: number;
  /** Inner bevel: intensity, width (CSS px). */
  bevel: number; bevelWidth: number;
  /** Contact shadow intensity. */
  shadow: number;
  /** The white parts on dark glass. */
  darkWhite: number;
}
/** Edge B as chosen in the Liquid Glass Studio (27 Nov 2026, 14:15 UTC, iPhone). Kept for comparison and rollback:
 *  `?edge=b` draws it (engineering checks only; never offered on screen). */
export const EDGE_B: Edge = { top: 0.9, bot: 0.8, side: 0.6, opacity: 1, width: 0.75, soft: 0.45, bevel: 0.4, bevelWidth: 4, shadow: 0.6, darkWhite: 0.7 };
/** Edge B, refined after the device test (27 Nov, evening), the white upper and lower rims made perceptible:
 *  at full strength (100% and 95%); a little wider (0.85 px: over light glass a white line can't get brighter than the
 *  glass under it, which is nearly white, so the extra part of a device row is what shows); the inner bevel a little
 *  stronger (50%); and kept brighter on dark glass (×0.85, was ×0.7), where the line has the most room to show. The grey
 *  sides, the softness round the ends, the bevel's width and the contact shadow as they were. */
export const EDGE_B2: Edge = { ...EDGE_B, top: 1, bot: 0.95, width: 0.85, bevel: 0.5, darkWhite: 0.85 };
/** Which edge this page draws: the refined one, or (engineering checks) B, or values given as top,bot,width,bevel,dark. */
function edgeAsked(): Edge {
  let q: string | null = null;
  try { q = PREVIEW ? new URLSearchParams(location.search).get('edge') : null; } catch { /* no address */ }
  if (q === 'b') return EDGE_B;
  if (q && /^[\d.]+(,[\d.]+){4}$/.test(q)) {
    const [top, bot, width, bevel, darkWhite] = q.split(',').map(Number);
    return { ...EDGE_B2, top, bot, width, bevel, darkWhite };
  }
  return EDGE_B2;
}

/** The reference: Liquid Glass Studio, 27 Nov 2026 (material B, unchanged), with Edge B refined (EDGE_B2). */
export const BB = {
  edge: edgeAsked(),
  /** Refraction: 45% of the rim; on a 44 px control the bend reaches 17 px in (displacement scale 15.3). */
  refraction: 0.45,
  light: { blur: 7, sat: 1.7, con: 0.78, bri: 1.12, tint: [255, 255, 255, 0.24] as const },
  dark: { blur: 7, sat: 1.5, con: 0.82, bri: 0.74, tint: [28, 32, 44, 0.3] as const },
} as const;

export type Material = typeof BB.light | typeof BB.dark;
export type Tone = 'light' | 'dark';

/** The bend's depth for a control of this size (the Studio's: 17 px on 44–48 px, growing to 1.6× on larger ones). */
export const bezelOf = (w: number, h: number) => Math.min(Math.min(w, h) / 2, 17 * Math.max(1, Math.min(1.6, Math.min(w, h) / 48)));
/** feDisplacementMap's scale for that depth. */
export const displacementOf = (bezel: number) => 2 * BB.refraction * bezel;

/** saturate() contrast() brightness() as one colour matrix (the order the CSS filter list applies them). */
export function colourMatrix(s: number, con: number, bri: number): string {
  const k = bri * con, o = bri * (0.5 - 0.5 * con);
  const m = [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s];
  return [m[0] * k, m[1] * k, m[2] * k, 0, o, m[3] * k, m[4] * k, m[5] * k, 0, o, m[6] * k, m[7] * k, m[8] * k, 0, o, 0, 0, 0, 1, 0].map(v => +v.toFixed(4)).join(' ');
}

// ── Which glass: Current (Navigation 2.1) or New (B+B) ────────────────────────
export type Look = 'current' | 'bb';
export type LensTier = 'live' | 'rest' | 'flat';
/** The benchmark's configurations (?bench=…, test harnesses only; never offered on screen). */
export type Bench = 'none' | 'current' | 'bb-flat' | 'bb-orig' | 'bb-opt';

const LOOK_KEY = 'routine-preview-glass';
/** The lens's tier on this device (every build; beside Navigation 2.1's own 'my-planning-glass'). */
const TIER_KEY = 'my-planning-lens';

interface Saved { look: Look; solid: boolean }
function recall(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(LOOK_KEY) ?? 'null') as Partial<Saved> | null;
    return { look: s?.look === 'current' ? 'current' : 'bb', solid: s?.solid === true };
  } catch { return { look: 'bb', solid: false }; }
}

const params = (() => { try { return new URLSearchParams(location.search); } catch { return new URLSearchParams(); } })();
const benchAsked = params.get('bench');
export const BENCH: Bench | null = PREVIEW && ['none', 'current', 'bb-flat', 'bb-orig', 'bb-opt'].includes(benchAsked ?? '') ? benchAsked as Bench : null;
/** The icons' local legibility (ui/legibility.ts): on, unless an engineering check asks for the approved B2 without it
 *  (`?legibility=off`, for comparison and rollback; never offered on screen). */
export const LEGIBILITY = !(PREVIEW && params.get('legibility') === 'off');
/** The lens follows the controls' slide (ui/lens.ts), unless an engineering comparison asks for the copies carried by
 *  it as before (`?slide=carry`; never offered on screen). */
export const SLIDE_FOLLOW = !(PREVIEW && params.get('slide') === 'carry');
/** Benchmarks only: the reader's controls stay in view while the page scrolls down (as the Studio's did). */
export const BENCH_HOLD = PREVIEW && params.get('hold') === '1';

let state: Saved = PREVIEW ? recall() : { look: 'bb', solid: false };
if (BENCH) state = { look: BENCH === 'current' || BENCH === 'none' ? 'current' : 'bb', solid: false };
const listeners = new Set<() => void>();

function apply() {
  const root = document.documentElement;
  if (state.look === 'bb') root.dataset.liquid = 'bb'; else delete root.dataset.liquid;
  if (state.solid) root.dataset.solid = ''; else delete root.dataset.solid;
  if (BENCH === 'none') root.dataset.bench = 'none';
}

export const getLook = (): Look => state.look;
export const isSolid = () => state.solid;
export function setLook(look: Look) {
  if (look === state.look) return;
  state = { ...state, look };
  persist();
}
export function setSolid(solid: boolean) {
  if (solid === state.solid) return;
  state = { ...state, solid };
  persist();
}
function persist() {
  apply();
  if (!BENCH) { try { localStorage.setItem(LOOK_KEY, JSON.stringify(state)); } catch { /* kept for this visit */ } }
  for (const l of listeners) l();
}
export function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

// ── The lens's tier on this device ─────────────────────────────────────────────
// Not from the processor's cores: WebKit reports a capped number (the iPhone 13 Pro, six cores, says 4), which
// is why Navigation 2.1's first guess puts every iPhone on its low-cost glass. From what the device can do (SVG
// filters on elements, the lens maps decoding) and then from its own frames while you read: three slow reading
// sessions of the last five (with the controls in view) move it to the lens at rest, for three weeks, then it is
// judged afresh. Never mid-article (the next article opens with it), never back and forth.
interface TierHint { tier: LensTier; at: number; runs: boolean[] }
const TIER_RUNS = 5, TIER_SLOW = 3, TIER_KEEP_MS = 21 * 24 * 3600 * 1000;
/** A session is slow when its frames with the controls in view are this slow at the 95th percentile (ms)… */
export const SLOW_P95 = 34;
/** …over at least this many such frames. */
export const SLOW_MIN_FRAMES = 120;

function recallTier(now: number): TierHint | null {
  try {
    const h = JSON.parse(localStorage.getItem(TIER_KEY) ?? 'null') as Partial<TierHint> | null;
    if (!h || (h.tier !== 'live' && h.tier !== 'rest')) return null;
    const hint = { tier: h.tier, at: typeof h.at === 'number' ? h.at : 0, runs: Array.isArray(h.runs) ? h.runs.filter(r => typeof r === 'boolean').slice(-TIER_RUNS) : [] };
    if (hint.tier === 'rest' && now - hint.at > TIER_KEEP_MS) { localStorage.removeItem(TIER_KEY); return null; }
    return hint;
  } catch { return null; }
}
const filtersOnElements = () => { try { return CSS.supports('filter', 'url(#a)'); } catch { return false; } };
/** Set when a lens map could not be decoded on this device: the flat material from then on, for this visit. */
let mapsFailed = false;
export const noteMapFailure = () => { mapsFailed = true; };

export function lensTier(now = Date.now()): LensTier {
  if (BENCH) return BENCH === 'bb-orig' || BENCH === 'bb-opt' ? 'live' : 'flat';
  if (!filtersOnElements() || mapsFailed) return 'flat';
  if (params.get('lens') === 'auto') { try { localStorage.removeItem(TIER_KEY); } catch { /* none */ } }
  return recallTier(now)?.tier ?? 'live';
}
/** Why the tier is what it is, for the results. */
export function tierReason(): string {
  if (!filtersOnElements()) return 'SVG filters on elements are not supported here: flat material';
  if (mapsFailed) return 'a lens map failed to decode: flat material';
  const h = recallTier(Date.now());
  if (h?.tier === 'rest') return `lens at rest since ${new Date(h.at).toISOString().slice(0, 16).replace('T', ' ')} UTC (three slow reading sessions of the last five)`;
  return `live lens${h?.runs.length ? ` (last sessions: ${h.runs.map(r => (r ? 'slow' : 'ok')).join(', ')})` : ''}`;
}
/** A reading session with the live lens ended: was it slow? */
export function noteLensSession(p95: number, frames: number, now = Date.now()) {
  if (BENCH || frames < SLOW_MIN_FRAMES) return;
  const hint = recallTier(now) ?? { tier: 'live' as LensTier, at: now, runs: [] };
  if (hint.tier !== 'live') return;
  const runs = [...hint.runs, p95 > SLOW_P95].slice(-TIER_RUNS);
  const next = runs.filter(Boolean).length >= TIER_SLOW ? { tier: 'rest' as LensTier, at: now, runs: [] } : { ...hint, runs };
  try { localStorage.setItem(TIER_KEY, JSON.stringify(next)); } catch { /* not kept */ }
}

// ── The edge: one 9-slice image per corner radius and tone ────────────────────
// Every device pixel of a rounded box knows which way its edge faces (white facing up or down, grey sideways,
// blended around the ends: the angular softness) and how much of it lies in a band of the rim's thickness, partial
// pixels included; just inside, the bevel fades over its width, strongest at the top. Drawn once at the screen's
// resolution for a box (2R + 1) wide with radius R, then stretched along the straight edges by border-image, so any
// box with that radius (a 48 px circle, a 226 px capsule, a menu) gets the same rim. The Studio drew four masks
// per size so its sliders could move each part; B+B is fixed, so its four parts are composed into one image.
const RIMS = new Map<string, Promise<string>>();
const RIM_CSS = new Map<string, string>();
let blobOk: Promise<boolean> | null = null;
const canBlob = () => blobOk ?? (blobOk = new Promise<boolean>(r => {
  const c = document.createElement('canvas'); c.width = c.height = 1;
  c.toBlob(b => { if (!b) return r(false); const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = URL.createObjectURL(b); });
}));
export const HEALTH = { maps: 0, mapFail: 0, rims: 0, rimFail: 0, blob: null as boolean | null };

export function rimKey(radius: number, tone: Tone, scale = window.devicePixelRatio || 1) {
  const E = BB.edge;
  return `${radius}|${tone}|${scale}|${E.top},${E.bot},${E.side},${E.width},${E.soft},${E.bevel},${E.bevelWidth},${E.darkWhite}`;
}

/** The border-image value for a box with this corner radius (CSS px), or null until it is drawn. */
export function rimCss(radius: number, tone: Tone): string | null {
  return RIM_CSS.get(rimKey(radius, tone)) ?? null;
}

export function rimImage(radius: number, tone: Tone): Promise<string> {
  const scale = window.devicePixelRatio || 1;
  const key = rimKey(radius, tone, scale);
  const had = RIMS.get(key);
  if (had) return had;
  const E = BB.edge;
  // The corners whole device pixels (rounded down, so the two never exceed the box: a 51 px circle at 3× would
  // otherwise get 77 + 77 px and be scaled), the arcs drawn at the box's true radius (the dock's 30.5 px at 3×).
  const slice = Math.max(2, Math.floor(radius * scale + 1e-6));
  const R = radius, N = 2 * slice + 1, size = N / scale;
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d')!;
  const im = x.createImageData(N, N), d = im.data;
  const hp = 0.5 / scale, t = E.width, bw = E.bevelWidth;
  const lo = 45 - 45 * Math.max(0.02, E.soft), hi = 45 + 45 * Math.max(0.02, E.soft);
  const wf = tone === 'dark' ? E.darkWhite : 1;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const X = (px + 0.5) / scale - size / 2, Y = (py + 0.5) / scale - size / 2;
    const qx = Math.abs(X) - (size / 2 - R), qy = Math.abs(Y) - (size / 2 - R);
    let sdf: number, nx: number, ny: number;
    if (qx > 0 && qy > 0) { const q = Math.hypot(qx, qy); sdf = q - R; nx = qx / q * Math.sign(X); ny = qy / q * Math.sign(Y); }
    else if (qx > qy) { sdf = qx - R; nx = Math.sign(X); ny = 0; } else { sdf = qy - R; nx = 0; ny = Math.sign(Y); }
    const din = -sdf;
    if (din <= -hp || din > t + bw + hp) continue;
    const rim = Math.max(0, Math.min(din + hp, t) - Math.max(din - hp, 0)) / (2 * hp);
    const deg = Math.atan2(Math.abs(ny), Math.abs(nx)) * 57.29578, u = Math.min(1, Math.max(0, (deg - lo) / (hi - lo))), wW = u * u * (3 - 2 * u);
    const inside = Math.min(1, Math.max(0, (din - t) / (2 * hp) + 0.5)), f = Math.max(0, 1 - Math.max(0, din - t) / bw);
    const bev = inside * f * f * (0.25 + 0.75 * wW) * (ny < 0 ? 1 : ny > 0 ? 0.65 : 0.8);
    // The Studio's four layers in their order (upper, lower, sides, bevel), each laid over the last.
    let r = 0, g = 0, b = 0, a = 0;
    const over = (cr: number, cg: number, cb: number, ca: number) => {
      if (ca <= 0) return;
      const na = ca + a * (1 - ca);
      r = (cr * ca + r * a * (1 - ca)) / na; g = (cg * ca + g * a * (1 - ca)) / na; b = (cb * ca + b * a * (1 - ca)) / na; a = na;
    };
    if (rim > 0) {
      if (ny < 0) over(255, 255, 255, rim * wW * E.top * E.opacity * wf);
      else if (ny > 0) over(255, 255, 255, rim * wW * E.bot * E.opacity * wf);
      over(112, 116, 124, rim * (1 - wW) * E.side * E.opacity);
    }
    if (bev > 0) over(255, 255, 255, bev * E.bevel * wf);
    const i = (py * N + px) * 4;
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = Math.round(a * 255);
  }
  x.putImageData(im, 0, 0);
  const made = canBlob().then(ok => {
    HEALTH.blob = ok;
    return ok ? new Promise<string>(res => c.toBlob(bl => res(bl ? URL.createObjectURL(bl) : c.toDataURL('image/png')), 'image/png')) : c.toDataURL('image/png');
  }).then(url => new Promise<string>(res => {
    const img = new Image();
    img.onload = () => { HEALTH.rims++; res(url); };
    img.onerror = () => { HEALTH.rimFail++; res(url); };
    img.src = url;
  })).then(url => {
    const css = `url("${url}") ${slice} / ${slice / scale}px stretch`;
    RIM_CSS.set(key, css);
    return css;
  });
  RIMS.set(key, made);
  return made;
}

/** The radii the app's glass uses, drawn at start: the reader's controls (24), Contents (22), the menus (26),
 *  Appearance (34); the dock's are drawn when it is measured. Exposed as --lq-rim-<R> and --lq-rim-<R>-d. */
const RADII = [22, 24, 26, 34];
async function drawRims() {
  const root = document.documentElement;
  await Promise.all(RADII.flatMap(R => (['light', 'dark'] as Tone[]).map(async tone => {
    const css = await rimImage(R, tone);
    root.style.setProperty(`--lq-rim-${R}${tone === 'dark' ? '-d' : ''}`, css);
  })));
}

/** At start, before anything is drawn (main.tsx). */
export function initLiquid() {
  apply();
  void drawRims();
  // A screen whose resolution changes (a window moved to another display) gets rims drawn for it.
  const mq = window.matchMedia?.(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  mq?.addEventListener?.('change', () => { void drawRims(); });
}
