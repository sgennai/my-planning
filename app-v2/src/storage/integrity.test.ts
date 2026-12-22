// REL-12 and REL-02 (routine-future-improvements.md), replayed with one device and a stand-in Worker that
// lists records as the real one does (COALESCE(server_at, updated_at) > since) and keeps the newer copy.
//
// REL-12, three ways a record could stay on one side for good:
//   a. saved in the very millisecond a sync took its mark, after the sync had gathered what to send (the
//      first launch of the day: Routine writes the day plan as the launch's sync starts);
//   b. on the server from before server_at existed, older than this device's cursor, so never pulled;
//   c. on this device only, older than its last sync (what a. left behind), so never sent.
// REL-02: the pull brings a newer copy, the push then fails: the screen must still be told what changed.
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { syncData, saveData, loadData, initDB, STORES, _resetForTest } from './db';
import { makeDefaultData } from '../main-app';

type Row = { storeName: string; id: string; payload: Record<string, unknown>; updatedAt: string; deleted: boolean; serverAt: string | null };
const server = new Map<string, Row>();
let clock = Date.parse('2026-12-22T08:00:00.000Z');
const at = (ms: number) => new Date(ms).toISOString();
const refusePush = { value: false };
const pushes: Row[][] = [];

(globalThis as unknown as { fetch: unknown }).fetch = vi.fn(async (url: string, opts: { body?: string; method?: string }) => {
  if (url.includes('/sync/push')) {
    if (refusePush.value) return { ok: false, status: 500, statusText: 'Refused', json: async () => ({}) };
    const now = at(Date.now());
    const sent = JSON.parse(opts.body!) as Row[];
    pushes.push(sent);
    for (const r of sent) {
      const key = `${r.storeName}:${r.id}`;
      const held = server.get(key);
      if (!held || r.updatedAt > held.updatedAt) server.set(key, { ...r, serverAt: now });
    }
    return { ok: true, json: async () => ({ ok: true }) };
  }
  if (url.includes('/sync/pull')) {
    const since = new URL(url, 'http://x').searchParams.get('since') || '1970-01-01T00:00:00.000Z';
    const records = [...server.values()].filter(r => (r.serverAt ?? r.updatedAt) > since)
      .map(r => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'serverAt')));
    return { ok: true, json: async () => ({ records, cursor: at(Date.now() - 60_000) }) };
  }
  return { ok: false, statusText: 'Not found' };
});

const SYNC_URL = 'http://localhost/sync';
const SECRET = 'test-secret';
const onServer = (store: string, id: string) => server.get(`${store}:${id}`);
const dayPlan = (day: string) => ({ id: `rp:${day}`, type: 'routine-day-plan', refId: day, value: { date: day, items: [], source: 'live' } });

/** A device with the defaults, synced once; the clock then stands still at `then`. */
async function syncedDevice(then: number) {
  vi.setSystemTime(clock);
  await saveData(makeDefaultData());
  await syncData(SYNC_URL, SECRET);
  clock = then;
  vi.setSystemTime(clock);
  return (await loadData()) as Record<string, unknown> & { progressLog: unknown[] };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  server.clear();
  pushes.length = 0;
  refusePush.value = false;
  localStorage.clear();
  _resetForTest();
  const db = await initDB();
  const tx = db.transaction(Object.values(STORES), 'readwrite');
  for (const s of Object.values(STORES)) await tx.objectStore(s).clear();
  await tx.done;
  clock = Date.parse('2026-12-22T08:00:00.000Z');
});

describe('REL-12a: a record saved in the millisecond of a sync\'s mark', () => {
  it('reaches the server with the next sync', async () => {
    const data = await syncedDevice(Date.parse('2026-12-22T09:00:00.000Z'));
    // The launch: the sync starts, then Routine's day plan is saved in the same millisecond, after the gather.
    const running = syncData(SYNC_URL, SECRET);
    const saved = saveData({ ...data, progressLog: [...data.progressLog, dayPlan('2026-12-22')] });
    await Promise.all([running, saved]);
    expect(onServer('progressLog', 'rp:2026-12-22')).toBeUndefined(); // not part of the sync that was running
    clock += 5_000;
    vi.setSystemTime(clock);
    await syncData(SYNC_URL, SECRET);
    expect(onServer('progressLog', 'rp:2026-12-22')).toBeDefined();
  });
});

describe('REL-12b: a server record from before server_at, older than the cursor', () => {
  it('is pulled by the reconciliation', async () => {
    await syncedDevice(Date.parse('2026-12-22T09:00:00.000Z'));
    // A device from before the reconciliation existed: it never made one.
    localStorage.removeItem('my-planning-sync-reconciled');
    // Written on 26 October by another device, before the server stamped arrivals.
    server.set('progressLog:rc:ra-magnesium:2026-10-26', {
      storeName: 'progressLog', id: 'rc:ra-magnesium:2026-10-26', deleted: false, serverAt: null,
      updatedAt: '2026-10-26T21:30:00.000Z', payload: { id: 'rc:ra-magnesium:2026-10-26', refId: 'ra-magnesium', value: { date: '2026-10-26', state: 'done' } },
    });
    clock += 5_000;
    vi.setSystemTime(clock);
    await syncData(SYNC_URL, SECRET);
    const log = ((await loadData()) as { progressLog: { id: string }[] }).progressLog;
    expect(log.some(r => r.id === 'rc:ra-magnesium:2026-10-26')).toBe(true);
  });
});

describe('REL-12c: a record on this device only, older than its last sync', () => {
  it('is sent by the reconciliation, and nothing the server holds newer is replaced', async () => {
    const data = await syncedDevice(Date.parse('2026-12-22T09:00:00.000Z'));
    await saveData({ ...data, progressLog: [...data.progressLog, dayPlan('2026-12-13')] });
    // What REL-12a left on the Mac: a record its last sync never sent, stamped before that sync.
    const db = await initDB();
    const rec = await db.get(STORES.PROGRESS_LOG, 'rp:2026-12-13');
    await db.put(STORES.PROGRESS_LOG, { ...rec, updatedAt: '2026-12-13T16:54:17.838Z' });
    localStorage.setItem('my-planning-sync-time', at(clock));
    localStorage.removeItem('my-planning-sync-reconciled');
    // And a record the server holds newer than this device's copy.
    const local = await db.get(STORES.SINGLETONS, 'prefs');
    server.set('singletons:prefs', { storeName: 'singletons', id: 'prefs', deleted: false, serverAt: at(clock), updatedAt: at(clock + 1), payload: { id: 'prefs', value: { ...(local.value as object), theme: 'dark' } } });
    clock += 5_000;
    vi.setSystemTime(clock);
    await syncData(SYNC_URL, SECRET);
    expect(onServer('progressLog', 'rp:2026-12-13')?.updatedAt).toBe('2026-12-13T16:54:17.838Z');
    expect((onServer('singletons', 'prefs')?.payload.value as { theme: string }).theme).toBe('dark');
  });
});

describe('the reconciliation', () => {
  it('runs on the first sync of a device that never made one, then once a week', async () => {
    await syncedDevice(Date.parse('2026-12-22T09:00:00.000Z'));
    expect(localStorage.getItem('my-planning-sync-reconciled')).toBe('2026-12-22T08:00:00.000Z');
    const pulls = () => (fetch as unknown as { mock: { calls: [string][] } }).mock.calls.filter(([u]) => u.includes('/sync/pull')).map(([u]) => new URL(u, 'http://x').searchParams.get('since'));
    const before = pulls().length;
    await syncData(SYNC_URL, SECRET);
    expect(pulls().slice(before)[0]).not.toBe('1970-01-01T00:00:00.000Z');
    clock += 7 * 24 * 60 * 60 * 1000;
    vi.setSystemTime(clock);
    await syncData(SYNC_URL, SECRET);
    expect(pulls().at(-1)).toBe('1970-01-01T00:00:00.000Z');
  });

  it('never sends a copy older than the server\'s, nor takes one older than this device\'s', async () => {
    const data = await syncedDevice(Date.parse('2026-12-22T09:00:00.000Z'));
    await saveData({ ...data, prefs: { ...(data.prefs as object), theme: 'dark' } });
    const mine = await (await initDB()).get(STORES.SINGLETONS, 'prefs');
    server.set('singletons:prefs', { storeName: 'singletons', id: 'prefs', deleted: false, serverAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', payload: { id: 'prefs', value: { theme: 'light' } } });
    localStorage.removeItem('my-planning-sync-reconciled');
    clock += 5_000;
    vi.setSystemTime(clock);
    await syncData(SYNC_URL, SECRET);
    expect(((await (await initDB()).get(STORES.SINGLETONS, 'prefs')).value as { theme: string }).theme).toBe('dark');
    expect(onServer('singletons', 'prefs')?.updatedAt).toBe(mine.updatedAt);
  });
});

describe('a save made while a sync runs', () => {
  it('is stamped after the sync\'s mark, whatever the clock says', async () => {
    const data = await syncedDevice(Date.parse('2026-12-22T09:00:00.000Z'));
    const running = syncData(SYNC_URL, SECRET);
    await saveData({ ...data, progressLog: [...data.progressLog, dayPlan('2026-12-22')] });
    await running;
    const rec = await (await initDB()).get(STORES.PROGRESS_LOG, 'rp:2026-12-22');
    expect(rec.updatedAt > '2026-12-22T09:00:00.000Z').toBe(true);
  });
});

describe('REL-02: the pull brings a change, then the push fails', () => {
  it('still reports what the pull changed, so the screen refreshes before anything is edited', async () => {
    const data = await syncedDevice(Date.parse('2026-12-22T09:00:00.000Z'));
    // Another device changed the calendars; this one has an unrelated edit waiting.
    const local = (await initDB()).get(STORES.SINGLETONS, 'calendars');
    server.set('singletons:calendars', { storeName: 'singletons', id: 'calendars', deleted: false, serverAt: at(clock), updatedAt: at(clock + 1), payload: { id: 'calendars', value: { ...((await local).value as object), householdColor: '#123456' } } });
    clock += 2_000;
    vi.setSystemTime(clock);
    await saveData({ ...data, progressLog: [...data.progressLog, dayPlan('2026-12-22')] });
    refusePush.value = true;
    clock += 2_000;
    vi.setSystemTime(clock);
    const result = await syncData(SYNC_URL, SECRET);
    expect(result.error).toBeTruthy();
    expect(result.unsent).toBe(true);
    expect(result.pulledIds.map(p => p.id)).toContain('calendars');
  });
});
