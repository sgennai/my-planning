// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { fetchWithin, ANSWER_MS, BODY_MS, syncData, pullAndReplaceFromWorker, NEEDS_INITIAL_PULL_KEY, _resetForTest } from './db';

// A network that neither answers nor fails (Wi-Fi without Internet): a fetch that only ends when it is aborted.
const hanging = () => vi.fn((_url: string, opts: RequestInit) => new Promise<Response>((_, reject) => {
  opts.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError')));
}));

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('sync requests give up on a hanging network', () => {
  it('no answer: fails after ANSWER_MS, not before', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', hanging());
    let settled: unknown = null;
    fetchWithin('https://sync.example/sync/pull').catch(e => { settled = e; });
    await vi.advanceTimersByTimeAsync(ANSWER_MS - 1);
    expect(settled).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect((settled as DOMException)?.name).toBe('AbortError');
  });

  it('an answer whose body never comes: the body read fails after BODY_MS', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url: string, opts: RequestInit) => Promise.resolve({
      ok: true,
      json: () => new Promise((_, reject) => opts.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    } as unknown as Response)));
    const res = await fetchWithin('https://sync.example/sync/pull');
    let settled: unknown = null;
    res.json().catch(e => { settled = e; });
    await vi.advanceTimersByTimeAsync(BODY_MS - 1);
    expect(settled).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect((settled as DOMException)?.name).toBe('AbortError');
  });

  it('a prompt answer is untouched', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ records: [] }) } as unknown as Response)));
    const res = await fetchWithin('https://sync.example/sync/pull', { headers: { 'X-Sync-Secret': 's' } });
    expect(await res.json()).toEqual({ records: [] });
    expect((fetch as ReturnType<typeof vi.fn>).mock.calls[0][1]).toMatchObject({ headers: { 'X-Sync-Secret': 's' } });
  });

  it("a first launch's pull fails as offline does: the push stays gated until a pull succeeds", async () => {
    _resetForTest();
    vi.useFakeTimers();
    vi.stubGlobal('fetch', hanging());
    const first = pullAndReplaceFromWorker('https://sync.example', 's');
    await vi.advanceTimersByTimeAsync(ANSWER_MS + 1000); // and the local database's own timers before it
    expect((await first).ok).toBe(false);
    // As main-app does on a failed first pull: the next sync pulls first and pushes nothing.
    localStorage.setItem(NEEDS_INITIAL_PULL_KEY, 'true');
    const next = syncData('https://sync.example', 's');
    await vi.advanceTimersByTimeAsync(ANSWER_MS + 1000);
    const r = await next;
    expect(r.error).toBeTruthy();
    expect(localStorage.getItem(NEEDS_INITIAL_PULL_KEY)).toBe('true');
    const calls = (fetch as ReturnType<typeof vi.fn>).mock.calls.map(c => String(c[0]));
    expect(calls.every(u => u.includes('/sync/pull'))).toBe(true);
  });

  it('a sync that hangs ends, so the next one can start', async () => {
    _resetForTest();
    vi.useFakeTimers();
    vi.stubGlobal('fetch', hanging());
    const run = syncData('https://sync.example', 's');
    await vi.advanceTimersByTimeAsync(ANSWER_MS + 1000);
    const r = await run;
    expect(r.error).toBeTruthy();
    expect(r.pulledIds).toEqual([]);
  });
});
