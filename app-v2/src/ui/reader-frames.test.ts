// @vitest-environment jsdom
// The reader's frames for the slow-device fallback (every build): only frames in which the article's page moved with
// the controls in view are timed, and the session's verdict is their 95th percentile.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { endReaderSession, startReaderSession } from './reader-frames';

let queue: FrameRequestCallback[] = [];
let clock = 0;
beforeEach(() => {
  queue = []; clock = 1000; // a frame's time is never 0
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { queue.push(f); return queue.length; });
  vi.stubGlobal('cancelAnimationFrame', () => { queue = []; });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
/** One frame `ms` after the last, the page at `top`. */
function frame(el: HTMLElement, ms: number, top?: number) {
  clock += ms;
  if (top !== undefined) { el.scrollTop = top; el.dispatchEvent(new Event('scroll')); }
  const run = queue; queue = [];
  for (const f of run) f(clock);
}
function reader() {
  const root = document.createElement('div'); root.className = 'ikr';
  const sc = document.createElement('div'); root.append(sc); document.body.append(root);
  let top = 0;
  Object.defineProperty(sc, 'scrollTop', { get: () => top, set: v => { top = v; }, configurable: true });
  return { root, sc };
}

describe('reader frames', () => {
  it('times the frames in which the page moved with the controls in view', () => {
    const { sc } = reader();
    startReaderSession(sc);
    frame(sc, 0, 10);
    for (let i = 1; i <= 20; i++) frame(sc, i === 20 ? 40 : 16, 10 + i * 20);
    const s = endReaderSession();
    expect(s?.n).toBe(20);
    expect(s?.p95).toBe(40);
  });

  it('leaves out the frames with the controls away, and the still ones', () => {
    const { root, sc } = reader();
    startReaderSession(sc);
    frame(sc, 0, 10);
    frame(sc, 16, 30);
    root.setAttribute('data-immersed', '');
    frame(sc, 16, 50);
    frame(sc, 16, 70);
    root.removeAttribute('data-immersed');
    frame(sc, 16, 90);
    frame(sc, 16);
    expect(endReaderSession()?.n).toBe(2);
  });

  it('has no verdict for a session without movement, and stops listening once ended', () => {
    const { sc } = reader();
    startReaderSession(sc);
    expect(endReaderSession()).toBeNull();
    frame(sc, 16, 40);
    expect(queue.length).toBe(0);
  });
});
