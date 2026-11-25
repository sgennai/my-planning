// The glass's cost (styles/glass.css): full, or low-cost ("lite": a smaller blur, a tighter shadow; the rim, the
// relief and the sheen kept) for a device that can't draw it smoothly, such as the iPad 7th generation (A10). A
// first guess from the processor's cores on a touch screen, then the truth from the dock's own morph. Kept on
// this device only, as a hint about the device, not a setting of yours.
//
// Conservative both ways: one slow morph (a busy moment, a sync, a page still loading) never decides; three
// slow of the last five do. A hint from the frames lasts three weeks, then the device is judged afresh, so a
// passing slowdown never downgrades it for good. `?glass=auto` forgets the hint at once, `?glass=full` or
// `?glass=lite` starts from that quality (the frames still judge a full one): for a device check, not a setting.
const KEY = 'my-planning-glass';
type Quality = 'full' | 'lite';
interface Hint { q: Quality; at: number; runs: boolean[] }

/** A morph whose frames mostly took longer than this (ms) was struggling. */
const SLOW_FRAME = 24;
/** Of the last RUNS morphs, this many slow ones send the device to low-cost. */
const RUNS = 5;
const SLOW_RUNS = 3;
/** A hint from the frames is judged again after this long. */
const KEEP_MS = 21 * 24 * 3600 * 1000;

function set(q: Quality) {
  document.documentElement.dataset.glass = q;
}

function recall(): Hint | null {
  try {
    const h = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Hint> | null;
    if (!h || (h.q !== 'full' && h.q !== 'lite')) return null;
    return { q: h.q, at: typeof h.at === 'number' ? h.at : 0, runs: Array.isArray(h.runs) ? h.runs.filter(r => typeof r === 'boolean').slice(-RUNS) : [] };
  } catch { return null; }
}
function remember(h: Hint | null) {
  try { if (h) localStorage.setItem(KEY, JSON.stringify(h)); else localStorage.removeItem(KEY); } catch { /* not remembered */ }
}

const guess = (): Quality => ((navigator.hardwareConcurrency || 8) <= 4 && navigator.maxTouchPoints > 1 ? 'lite' : 'full');

export function initGlass(now = Date.now()) {
  let asked: string | null = null;
  try { asked = new URLSearchParams(location.search).get('glass'); } catch { /* no address */ }
  if (asked === 'auto') remember(null);
  if (asked === 'full' || asked === 'lite') remember({ q: asked, at: now, runs: [] });
  let hint = recall();
  if (hint && hint.q === 'lite' && now - hint.at > KEEP_MS) { remember(null); hint = null; }
  set(hint?.q ?? guess());
}

/** A run of animation frames (ms each): three slow runs of the last five switch this device to lite, for a while. */
export function noteFrames(ms: number[], now = Date.now()) {
  if (ms.length < 8 || document.documentElement.dataset.glass === 'lite') return;
  const sorted = [...ms].sort((a, b) => a - b);
  const slow = sorted[Math.floor(sorted.length * 0.75)] > SLOW_FRAME;
  const hint = recall() ?? { q: 'full', at: now, runs: [] };
  const runs = [...hint.runs, slow].slice(-RUNS);
  if (runs.filter(Boolean).length >= SLOW_RUNS) {
    set('lite');
    remember({ q: 'lite', at: now, runs: [] });
    return;
  }
  remember({ ...hint, runs });
}
