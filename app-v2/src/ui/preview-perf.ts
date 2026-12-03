// Navigation 2.2 preview: the frames measured while you use the app, kept apart for each glass (Current, New), and
// the one text "Copy validation results" hands over. Nothing to start or stop: every frame in which a page moved is
// timed, and nothing runs once everything is still.
//
// Light by design: one scroll listener for the whole app (capture), one animation-frame loop while something
// scrolls, the position read first in the frame (before the lens writes its own), a number pushed into an array.
// A web page cannot see the compositor: how far the glass trailed a fast flick, the GPU's time, battery and heat
// are for the eye, and the results say so.
import { BB, BENCH, HEALTH, PREVIEW, getLook, isSolid, lensTier, tierReason, SLOW_P95, SLOW_MIN_FRAMES, type Look } from './liquid';
import { LENS_COUNTS, activeLens } from './lens';

const KEY = 'routine-preview-perf';
const CAP = 4000;

/** Where the frames were: the reader with its controls in view, or away; the library with the dock out, or tucked
 *  into its circles; any other screen. And the dock's own morph. */
type Surface = 'reader-controls' | 'reader-away' | 'library-dock' | 'library-tucked' | 'other' | 'morph';
interface Store { v: 1; since: string; f: Record<string, number[]>; idle: number[] }

let store: Store = { v: 1, since: new Date().toISOString(), f: {}, idle: [] };
if (PREVIEW && !BENCH) {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Store | null;
    if (s?.v === 1 && s.f) store = s;
  } catch { /* a fresh record */ }
}
let saveTimer = 0;
function save() {
  if (BENCH) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* not kept */ } }, 400);
}

/** The glass as measured: Current, or New with the lens's tier. */
export const lookKey = (look: Look = getLook()) => (look === 'current' ? 'current' : `bb-${lensTier()}`);
const push = (key: string, ms: number) => {
  const a = store.f[key] ?? (store.f[key] = []);
  a.push(Math.round(ms * 10) / 10);
  if (a.length > CAP) a.splice(0, a.length - CAP);
};

function surfaceOf(el: Element): Surface {
  if (el.classList.contains('ikr-scroll')) return el.closest('.ikr')?.hasAttribute('data-immersed') ? 'reader-away' : 'reader-controls';
  if (el.classList.contains('ik-scroll') || el.closest('.ik-library')) {
    return document.querySelector('.shell-nav.is-tucked') ? 'library-tucked' : 'library-dock';
  }
  return 'other';
}

// ── The frame loop ───────────────────────────────────────────────────────────
let target: Element | null = null;
let running = false, prev = 0, prevTop = 0, lastScroll = -1e9, idleLeft = 60;
let session: number[] | null = null;

function tick(now: number) {
  const el = target;
  if (!el) { running = false; return; }
  const top = el.scrollTop;
  if (prev) {
    const dt = now - prev;
    if (top !== prevTop) {
      const surface = surfaceOf(el);
      push(`${lookKey()}|${surface}`, dt);
      if (session && surface === 'reader-controls') session.push(dt);
    } else if (idleLeft > 0 && now - lastScroll > 300) { store.idle.push(Math.round(dt * 10) / 10); idleLeft--; }
  }
  prev = now; prevTop = top;
  if (now - lastScroll < 1000 || idleLeft > 0) requestAnimationFrame(tick);
  else { running = false; prev = 0; if (store.idle.length > 240) store.idle.splice(0, store.idle.length - 240); save(); }
}
function onScroll(e: Event) {
  const el = e.target instanceof Element ? e.target : document.scrollingElement;
  if (!el) return;
  lastScroll = performance.now();
  if (el !== target) { target = el; prev = 0; prevTop = el.scrollTop; }
  if (!running) { running = true; prev = 0; requestAnimationFrame(tick); }
}

/** The dock's morph (ui/dock-morph.ts): its frames, as they come. */
export function noteMorph(ms: number[]) {
  if (!PREVIEW) return;
  for (const m of ms) push(`${lookKey()}|morph`, m);
  save();
}

/** A reading session (an article open): its frames with the controls in view, for the lens's tier. */
export function startReaderSession() { session = []; }
export function endReaderSession(): { p95: number; n: number } | null {
  const s = session;
  session = null;
  if (!s || !s.length) return null;
  const sorted = [...s].sort((a, b) => a - b);
  return { p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))], n: s.length };
}

export function initPreviewPerf() {
  if (!PREVIEW) return;
  // For the preview's own checks and benchmarks (test harnesses read it; nothing on screen uses it).
  (window as unknown as { __routinePreview: unknown }).__routinePreview = { counts: LENS_COUNTS, health: HEALTH, results: resultsText, tier: lensTier, frames: () => store, layers: () => activeLens?.layersInCopy() ?? null, geometry: () => activeLens?.geometry() ?? null };
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  // A first look at the resting frame rate.
  lastScroll = performance.now() - 400;
  target = document.scrollingElement;
  running = true;
  requestAnimationFrame(tick);
}

/** Forget what was measured (the results' "Start the measurements again"). */
export function clearMeasurements() {
  store = { v: 1, since: new Date().toISOString(), f: {}, idle: [] };
  idleLeft = 60;
  save();
}

// ── The results ──────────────────────────────────────────────────────────────
interface Stats { n: number; secs: number; med: number; p95: number; p99: number; longest: number; over25: number; over34: number; over50: number; rel: number; missed: number }
function stats(a: number[] | undefined, refresh: number): Stats | null {
  if (!a || a.length < 20) return null;
  const s = [...a].sort((x, y) => x - y), q = (p: number) => s[Math.min(s.length - 1, Math.floor(s.length * p))], med = q(0.5);
  return {
    n: a.length, secs: a.reduce((x, y) => x + y, 0) / 1000, med, p95: q(0.95), p99: q(0.99), longest: s[s.length - 1],
    over25: a.filter(v => v > 25).length, over34: a.filter(v => v > 34).length, over50: a.filter(v => v > 50).length,
    rel: a.filter(v => v > med * 1.5).length,
    missed: a.reduce((m, v) => m + Math.max(0, Math.round(v / refresh) - 1), 0),
  };
}
const f1 = (v: number) => v.toFixed(1);
const rate = (n: number, secs: number) => (secs > 0 ? (n / secs).toFixed(1) : '–');
const LABEL: Record<Surface, string> = {
  'reader-controls': 'Reader, scrolling with the controls in view',
  'reader-away': 'Reader, scrolling with the controls away',
  'library-dock': 'Articles library, dock out',
  'library-tucked': 'Articles library, dock tucked into its circles',
  other: 'Other screens',
  morph: 'Dock morph (tucking and coming back)',
};
/** Below this, a measurement is noted as too short to judge from. */
const ENOUGH: Partial<Record<Surface, { n: number; secs: number }>> = {
  'reader-controls': { n: 300, secs: 8 }, 'reader-away': { n: 300, secs: 8 }, 'library-dock': { n: 200, secs: 5 }, 'library-tucked': { n: 200, secs: 5 },
};

const known = (q: string) => { try { return window.matchMedia(q).matches; } catch { return false; } };
const sup = (p: string, v: string) => { try { return CSS.supports(p, v); } catch { return false; } };

function device() {
  const ua = navigator.userAgent, ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const kind = /iPhone/.test(ua) ? 'iPhone' : ipad ? 'iPad' : /Android/.test(ua) ? 'Android' : 'desktop';
  const safari = (ua.match(/Version\/([\d.]+)/) || [])[1], os = (ua.match(/OS (\d+)_(\d+)/) || []).slice(1).join('.');
  const standalone = known('(display-mode: standalone)') || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return { ua, kind, safari, os, standalone };
}

export function resultsText(): string {
  const dv = device();
  const idle = stats(store.idle, 16.7);
  const refresh = idle ? idle.med : 16.7;
  const mat = (m: typeof BB.light | typeof BB.dark) => `blur ${m.blur} px, tint rgba(${m.tint.join(', ')}) (translucency ${Math.round(100 - m.tint[3] * 100)}%), saturation ${m.sat}, contrast ${m.con}, brightness ${m.bri}`;
  const E = BB.edge;
  const looks = [...new Set(Object.keys(store.f).map(k => k.split('|')[0]))].sort();
  const name = (k: string) => (k === 'current' ? 'Current Glass (Navigation 2.1)' : `New Liquid Glass (B+B, ${k === 'bb-live' ? 'live lens' : k === 'bb-rest' ? 'lens at rest' : 'flat'})`);
  const issues: string[] = [];
  const lines: (string | null)[] = [
    'ROUTINE · Navigation 2.2 · Liquid Glass B+B preview · validation results',
    `${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC · measuring since ${store.since.replace('T', ' ').slice(0, 16)} UTC`,
    `Glass on screen now: ${getLook() === 'bb' ? 'New Liquid Glass (B+B)' : 'Current Glass (Navigation 2.1)'}${isSolid() ? ' · Solid controls on' : ''}`,
    '',
    'New Liquid Glass, B+B (the frozen reference):',
    `  Edge B · Balanced: upper rim ${E.top * 100}%, lower rim ${E.bot * 100}%, side grey ${E.side * 100}%, rim opacity ${E.opacity * 100}%, thickness ${E.width} px, angular softness ${E.soft * 100}%, inner bevel ${E.bevel * 100}% over ${E.bevelWidth} px, contact shadow ${E.shadow * 100}%, colours fixed (white parts ×${E.darkWhite} on dark glass).`,
    `  Material B · Balanced, refraction ${BB.refraction * 100}% of the rim (17 px in on a 44–48 px control, displacement scale ${(2 * BB.refraction * 17).toFixed(1)}).`,
    `    Light glass: ${mat(BB.light)}.`,
    `    Dark glass: ${mat(BB.dark)}.`,
    `  Lens on this device: ${tierReason()}. The lens is on the reader's Back, toolbar and foot controls; the dock, menus and sheets wear the same material and edge without the page copy (menus and sheets keep their stronger tint, for their text).`,
    `Current Glass, Navigation 2.1, on this device: ${document.documentElement.dataset.glass === 'lite' ? 'low-cost glass (blur 10 px; Navigation 2.1 puts a touch screen reporting 4 cores or fewer there)' : 'full glass (blur 18 px)'}.`,
    '',
    `Device: ${dv.kind}${dv.os ? ` · OS ${dv.os} (as the browser reports it; it may be frozen)` : ''}${dv.safari ? ` · Safari ${dv.safari}` : ''} · screen ${screen.width}×${screen.height} @${window.devicePixelRatio}x · window ${innerWidth}×${innerHeight} · ${navigator.hardwareConcurrency || '?'} cores reported · ${dv.standalone ? 'opened from the Home Screen' : 'in the browser'}`,
    `User agent: ${dv.ua}`,
    idle ? `At rest: median frame ${f1(idle.med)} ms (≈${Math.round(1000 / idle.med)} Hz), over ${idle.n} frames.` : 'At rest: not measured yet.',
    '',
    'Measured on this device, while you used the app (frames in which a page moved):',
    '  Each line: frames, seconds; median, p95, p99, longest (ms); frames over 25 ms (a 60 Hz frame missed) and over 50 ms; stutters (over 1.5× the median); estimated missed frames.',
  ];
  for (const lk of looks) {
    lines.push(`  ${name(lk)}:`);
    for (const surface of Object.keys(LABEL) as Surface[]) {
      const s = stats(store.f[`${lk}|${surface}`], refresh);
      const n = store.f[`${lk}|${surface}`]?.length ?? 0;
      if (!s) { if (n) lines.push(`    ${LABEL[surface]}: too few frames (${n}).`); continue; }
      const enough = ENOUGH[surface];
      const short = enough && (s.n < enough.n || s.secs < enough.secs);
      lines.push(`    ${LABEL[surface]}: ${s.n} frames, ${f1(s.secs)} s; ${f1(s.med)} / ${f1(s.p95)} / ${f1(s.p99)} / ${Math.round(s.longest)} ms; >25 ms ${s.over25} (${rate(s.over25, s.secs)}/s), >50 ms ${s.over50}; stutters ${s.rel} (${rate(s.rel, s.secs)}/s); missed ≈${s.missed}${short ? ' · TOO SHORT to judge: keep reading and scrolling' : ''}`);
      if (!short && surface !== 'morph' && s.over25 / s.secs > 2) issues.push(`${name(lk)}, ${LABEL[surface].toLowerCase()}: ${rate(s.over25, s.secs)} frames over 25 ms per second.`);
      if (!short && s.over50) issues.push(`${name(lk)}, ${LABEL[surface].toLowerCase()}: ${s.over50} frame(s) over 50 ms (a visible jump).`);
    }
  }
  if (!looks.length) lines.push('  Nothing yet: open an article and scroll it, with each glass.');
  for (const need of ['current', 'bb-live']) if (!looks.includes(need)) lines.push(`  No measurement yet for ${name(need)}.`);
  lines.push(
    `  The lens's work: ${LENS_COUNTS.mounts} article(s) opened with it; ${LENS_COUNTS.syncs} alignments, ${LENS_COUNTS.pausedFrames} scroll events with the controls away (no work); ${LENS_COUNTS.copiesWhole} whole copies, ${LENS_COUNTS.copiesBlock} block copies; ${LENS_COUNTS.tones} tone changes; ${f1(LENS_COUNTS.jsMs)} ms of script in all.`,
    `  A fallback for slow devices moves the lens to "at rest" after three reading sessions of the last five whose frames with the controls in view were over ${SLOW_P95} ms at p95 (at least ${SLOW_MIN_FRAMES} frames each).`,
    'Not available to a web page: GPU and compositor time, whether the glass visibly trailed the page in a fast flick, memory used by the copies, battery and temperature. Judge those by eye.',
    '',
    'Rendering checks:',
    `  SVG filters on elements: ${sup('filter', 'url(#a)') ? 'supported' : 'NOT supported'} · backdrop-filter: ${sup('-webkit-backdrop-filter', 'blur(1px)') || sup('backdrop-filter', 'blur(1px)') ? 'supported' : 'NOT supported'} · lens maps decoded ${HEALTH.maps}, failed ${HEALTH.mapFail} · edge images drawn ${HEALTH.rims}, failed ${HEALTH.rimFail} (${HEALTH.blob === false ? 'data images' : 'blob images'})`,
    `  Reduce Motion ${known('(prefers-reduced-motion: reduce)') ? 'on' : 'off'} · Increase Contrast ${known('(prefers-contrast: more)') ? 'on' : 'off'} · Reduce Transparency ${known('(prefers-reduced-transparency: reduce)') ? 'on' : known('(prefers-reduced-transparency: no-preference)') ? 'off' : 'not readable here'} · colour gamut ${known('(color-gamut: p3)') ? 'P3' : 'sRGB'}`,
  );
  if (!sup('filter', 'url(#a)')) issues.push('SVG filters on elements are not supported: the lens cannot bend or blur here (flat material instead).');
  if (HEALTH.mapFail) issues.push(`${HEALTH.mapFail} lens map(s) failed to decode: the flat material was used.`);
  if (HEALTH.rimFail) issues.push(`${HEALTH.rimFail} edge image(s) failed: those rims may be missing.`);
  if (lensTier() === 'rest') issues.push('The lens moved to "at rest" on this device after slow reading sessions.');
  if (known('(prefers-contrast: more)')) issues.push('Increase Contrast is on: the new glass shows solid controls.');
  lines.push(`Detected issues: ${issues.length ? '\n  - ' + issues.join('\n  - ') : 'none detected by the page.'}`);
  return lines.filter(l => l !== null).join('\n');
}
