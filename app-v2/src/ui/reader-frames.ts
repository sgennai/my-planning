// The reader's frames, for the lens's tier (ui/liquid.ts: three slow reading sessions of the last five move a device
// to the lens at rest). While an article is open with the live lens, every frame in which its page moved with the
// controls in view is timed, the way the preview's measurements time them (ui/preview-perf.ts); when the article
// closes, its 95th percentile is the session's verdict. Every build: this is the slow-device fallback, not a
// measurement shown to anyone. Nothing kept but the verdict (liquid.ts's hint on this device).
//
// Light: one scroll listener on the article's scroller, one animation-frame loop only while it scrolls, a number
// pushed into an array; nothing runs while the page is still or once the article is closed.

let scroller: HTMLElement | null = null;
let frames: number[] | null = null;
let raf = 0, prev = 0, prevTop = 0, lastScroll = 0;

function tick(now: number) {
  const el = scroller;
  if (!el || !frames) { raf = 0; return; }
  const top = el.scrollTop;
  if (prev && top !== prevTop && !el.closest('.ikr')?.hasAttribute('data-immersed')) frames.push(now - prev);
  prev = now; prevTop = top;
  if (now - lastScroll < 1000) raf = requestAnimationFrame(tick);
  else { raf = 0; prev = 0; }
}
function onScroll() {
  lastScroll = performance.now();
  if (!raf && scroller) { prev = 0; prevTop = scroller.scrollTop; raf = requestAnimationFrame(tick); }
}

/** An article opened with the live lens: time its frames from now. */
export function startReaderSession(el: HTMLElement) {
  endReaderSession();
  scroller = el;
  frames = [];
  el.addEventListener('scroll', onScroll, { passive: true });
}

/** The article closed: its frames with the controls in view, as a count and their 95th percentile (ms). */
export function endReaderSession(): { p95: number; n: number } | null {
  const s = frames;
  scroller?.removeEventListener('scroll', onScroll);
  if (raf) cancelAnimationFrame(raf);
  scroller = null; frames = null; raf = 0; prev = 0;
  if (!s || !s.length) return null;
  const sorted = [...s].sort((a, b) => a - b);
  return { p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))], n: s.length };
}
