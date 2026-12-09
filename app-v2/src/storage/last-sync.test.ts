// @vitest-environment jsdom
// "Last synced" is the time of a sync that went both ways, and nothing else (O1 / U24 of the Phase 02 audit):
// loading, saving, a failed or half-done sync never move it, a device with no record of one says so, and a failed
// sync says whether changes saved here are still to be sent. Against a stand-in sync Worker whose pull and push
// can each be made to fail.
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { syncData, loadData, saveData, initDB, STORES, _resetForTest, lastSuccessfulSync, NEEDS_INITIAL_PULL_KEY, SYNC_CURSOR_KEY } from './db';
import { makeDefaultData } from '../main-app';

type Pushed = { storeName: string; id: string; payload: { value?: unknown }; updatedAt: string; deleted: boolean };
const server = new Map<string, Pushed>();
let failPull: Error | null = null;
let failPush: Error | null = null;
let pushes = 0;
let cursor = 0;

vi.stubGlobal('fetch', vi.fn(async (url: string, opts: RequestInit) => {
  if (url.includes('/sync/pull')) {
    if (failPull) throw failPull;
    return { ok: true, json: async () => ({ records: [...server.values()], cursor: `c${++cursor}` }) } as Response;
  }
  if (url.includes('/sync/push')) {
    if (failPush) throw failPush;
    pushes++;
    for (const r of JSON.parse(opts.body as string) as Pushed[]) server.set(`${r.storeName}:${r.id}`, r);
    return { ok: true, json: async () => ({}) } as Response;
  }
  return { ok: false, statusText: 'Not found' } as Response;
}));

const URL_ = 'http://localhost/sync';
const SECRET = 'test-secret';
const offline = () => new TypeError('Failed to fetch');
const tick = () => new Promise(r => setTimeout(r, 5));

beforeEach(async () => {
  server.clear();
  failPull = failPush = null;
  pushes = 0;
  localStorage.clear();
  _resetForTest();
  const db = await initDB();
  const tx = db.transaction(Object.values(STORES), 'readwrite');
  for (const store of Object.values(STORES)) await tx.objectStore(store).clear();
  await tx.done;
});

describe('the time of the last successful sync', () => {
  it('is unknown on a device that never synced, and when the record is unreadable', () => {
    expect(lastSuccessfulSync()).toBeNull();
    localStorage.setItem('my-planning-sync-time', 'not a date');
    expect(lastSuccessfulSync()).toBeNull();
  });

  it('an existing record is read as it was stored', () => {
    localStorage.setItem('my-planning-sync-time', '2026-12-09T09:12:00.000Z');
    expect(lastSuccessfulSync()?.toISOString()).toBe('2026-12-09T09:12:00.000Z');
  });

  it('is set by a sync that pulled and pushed, and says nothing is left to send', async () => {
    await saveData(makeDefaultData());
    const res = await syncData(URL_, SECRET);
    expect(res.error).toBeNull();
    expect(res.unsent).toBe(false);
    expect(pushes).toBe(1);
    expect(lastSuccessfulSync()).not.toBeNull();
  });

  it('is never moved by saving or loading on this device', async () => {
    const data = makeDefaultData();
    await saveData(data);
    await syncData(URL_, SECRET);
    const synced = lastSuccessfulSync()!.toISOString();
    await tick();
    await saveData({ ...data, featureFlags: { edited: true }, lastModified: new Date().toISOString() });
    await loadData();
    expect(lastSuccessfulSync()!.toISOString()).toBe(synced);
  });
});

describe('a sync that fails', () => {
  it('offline: an error, the time unmoved, and the change saved here still to be sent', async () => {
    const data = makeDefaultData();
    await saveData(data);
    await syncData(URL_, SECRET);
    const synced = lastSuccessfulSync()!.toISOString();
    await tick();
    await saveData({ ...data, featureFlags: { offlineEdit: true }, lastModified: new Date().toISOString() });
    failPull = offline();
    const res = await syncData(URL_, SECRET);
    expect(res.error).toBeInstanceOf(TypeError);
    expect(res.unsent).toBe(true);
    expect(lastSuccessfulSync()!.toISOString()).toBe(synced);
  });

  it('with nothing saved here since the last sync: nothing said to be waiting', async () => {
    await saveData(makeDefaultData());
    await syncData(URL_, SECRET);
    failPull = offline();
    const res = await syncData(URL_, SECRET);
    expect(res.error).not.toBeNull();
    expect(res.unsent).toBe(false);
  });

  it('half done (pulled, push refused): the time and the cursor unmoved, the change still to be sent', async () => {
    const data = makeDefaultData();
    await saveData(data);
    await syncData(URL_, SECRET);
    const synced = lastSuccessfulSync()!.toISOString();
    const cursorBefore = localStorage.getItem(SYNC_CURSOR_KEY);
    await tick();
    await saveData({ ...data, featureFlags: { partial: true }, lastModified: new Date().toISOString() });
    failPush = new Error('Push failed: Internal Server Error');
    const res = await syncData(URL_, SECRET);
    expect(res.error?.message).toBe('Push failed: Internal Server Error');
    expect(res.unsent).toBe(true);
    expect(lastSuccessfulSync()!.toISOString()).toBe(synced);
    expect(localStorage.getItem(SYNC_CURSOR_KEY)).toBe(cursorBefore);
  });

  it('then succeeds once the network is back: the change reaches the server, the time moves on', async () => {
    const data = makeDefaultData();
    await saveData(data);
    await syncData(URL_, SECRET);
    const synced = lastSuccessfulSync()!.getTime();
    await tick();
    await saveData({ ...data, featureFlags: { retried: true }, lastModified: new Date().toISOString() });
    failPull = offline();
    expect((await syncData(URL_, SECRET)).unsent).toBe(true);
    failPull = null;
    await tick();
    const res = await syncData(URL_, SECRET);
    expect(res.error).toBeNull();
    expect(res.unsent).toBe(false);
    expect(lastSuccessfulSync()!.getTime()).toBeGreaterThan(synced);
    expect(server.get(`${STORES.SINGLETONS}:featureFlags`)?.payload.value).toEqual({ retried: true });
  });

  it("a fresh device whose first pull fails: no time, and nothing claimed about what it holds", async () => {
    await saveData(makeDefaultData());
    localStorage.setItem(NEEDS_INITIAL_PULL_KEY, 'true');
    failPull = offline();
    const res = await syncData(URL_, SECRET);
    expect(res.error).not.toBeNull();
    expect(res.unsent).toBeUndefined();
    expect(lastSuccessfulSync()).toBeNull();
    failPull = null;
    expect((await syncData(URL_, SECRET)).error).toBeNull();
    expect(lastSuccessfulSync()).not.toBeNull();
  });

  it('sync not set up: no attempt, nothing claimed', async () => {
    const res = await syncData('', '');
    expect(res).toEqual({ pulledIds: [], error: null });
    expect(lastSuccessfulSync()).toBeNull();
  });
});
