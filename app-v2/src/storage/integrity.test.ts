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

// The weekly reconciliation (V3 03 GO, check 3): it pulls everything and sends what the server lacks or holds
// older. It must never bring back what was removed, nor put an older copy over a newer one, and it must add no
// effect of its own beyond what an ordinary sync does with the same records.
describe('the reconciliation, against removals and newer copies', () => {
  const item = (id: string, note: string) => ({ id, type: 'library-item', kind: 'podcast', title: 'Pricing agents', url: 'https://podcast.example/ep/12', resumeAt: '', note, progress: 'not-started', createdAt: '2026-12-22T09:00:00.000Z', editedAt: '2026-12-22T09:00:00.000Z' });
  const reconcileNext = () => localStorage.removeItem('my-planning-sync-reconciled');
  const sentLive = (id: string) => pushes.flat().some(r => r.id === id && !r.deleted);
  const local = async (id: string) => ((await loadData()) as { content: Array<{ id: string; note?: string }> }).content.find(r => r.id === id);

  /** This device holds the item, synced; then the clock moves on. */
  async function holding(id: string, note = 'kept here') {
    const data = await syncedDevice(Date.parse('2026-12-22T09:00:00.000Z'));
    await saveData({ ...data, content: [...((data as { content?: unknown[] }).content || []), item(id, note)] });
    await syncData(SYNC_URL, SECRET);
    expect(onServer('content', id)?.deleted).toBe(false);
    clock = Date.parse('2026-12-22T12:00:00.000Z');
    vi.setSystemTime(clock);
    await syncData(SYNC_URL, SECRET); // the cursor moves past 09:00
    pushes.length = 0;
  }

  it('does not bring back a record removed on another device, even one this device never heard of', async () => {
    await holding('li:removed');
    // Removed elsewhere at 09:30, and listed from before server_at: an ordinary pull never brings it here.
    server.set('content:li:removed', { storeName: 'content', id: 'li:removed', deleted: true, payload: { id: 'li:removed' }, updatedAt: '2026-12-22T09:30:00.000Z', serverAt: null });
    await syncData(SYNC_URL, SECRET);
    expect((await local('li:removed'))).toBeDefined(); // the gap REL-12b describes
    reconcileNext();
    await syncData(SYNC_URL, SECRET);
    expect(onServer('content', 'li:removed')?.deleted).toBe(true);
    expect(onServer('content', 'li:removed')?.updatedAt).toBe('2026-12-22T09:30:00.000Z');
    expect(sentLive('li:removed')).toBe(false);
    expect(await local('li:removed')).toBeUndefined();
  });

  it('does not bring back a record removed on another device in the same sync', async () => {
    await holding('li:gone');
    server.set('content:li:gone', { storeName: 'content', id: 'li:gone', deleted: true, payload: { id: 'li:gone' }, updatedAt: at(clock + 1000), serverAt: at(clock + 1000) });
    clock += 60_000;
    vi.setSystemTime(clock);
    reconcileNext();
    await syncData(SYNC_URL, SECRET);
    expect(onServer('content', 'li:gone')?.deleted).toBe(true);
    expect(sentLive('li:gone')).toBe(false);
    expect(await local('li:gone')).toBeUndefined();
  });

  it('does not put this device\'s older copy over the server\'s newer one', async () => {
    await holding('li:edited', 'older, here');
    const newer = { storeName: 'content', id: 'li:edited', deleted: false, payload: item('li:edited', 'newer, elsewhere'), updatedAt: '2026-12-22T10:00:00.000Z', serverAt: null };
    server.set('content:li:edited', newer);
    reconcileNext();
    await syncData(SYNC_URL, SECRET);
    expect(onServer('content', 'li:edited')?.payload.note).toBe('newer, elsewhere');
    expect(onServer('content', 'li:edited')?.updatedAt).toBe('2026-12-22T10:00:00.000Z');
    expect(pushes.flat().some(r => r.id === 'li:edited')).toBe(false);
    expect((await local('li:edited'))?.note).toBe('newer, elsewhere');
  });

  it('sends a removal made here that never reached the server, and keeps it removed', async () => {
    await holding('li:dropped');
    const data = (await loadData()) as { content: Array<{ id: string }> };
    // Removed here at 12:00, the removal never sent (REL-12c); the server still holds the 09:00 copy.
    await saveData({ ...data, content: data.content.filter(r => r.id !== 'li:dropped') });
    localStorage.setItem('my-planning-sync-time', at(clock + 5_000)); // as if a later sync had not sent it
    clock += 10_000;
    vi.setSystemTime(clock);
    reconcileNext();
    await syncData(SYNC_URL, SECRET);
    expect(onServer('content', 'li:dropped')?.deleted).toBe(true);
    expect(await local('li:dropped')).toBeUndefined();
  });

  it('does the same as an ordinary sync when the same records are at stake', async () => {
    // One device reconciles, one syncs as usual: from the same start, the server ends the same.
    const run = async (reconcile: boolean) => {
      server.clear(); pushes.length = 0; localStorage.clear(); _resetForTest();
      const db = await initDB();
      const tx = db.transaction(Object.values(STORES), 'readwrite');
      for (const s of Object.values(STORES)) await tx.objectStore(s).clear();
      await tx.done;
      clock = Date.parse('2026-12-22T08:00:00.000Z');
      await holding('li:a', 'here');
      server.set('content:li:a', { storeName: 'content', id: 'li:a', deleted: true, payload: { id: 'li:a' }, updatedAt: at(clock + 1000), serverAt: at(clock + 1000) });
      clock += 60_000; vi.setSystemTime(clock);
      if (reconcile) reconcileNext();
      await syncData(SYNC_URL, SECRET);
      return JSON.stringify([...server.values()].filter(r => r.id.startsWith('li:')).map(r => [r.id, r.deleted, r.updatedAt]));
    };
    expect(await run(true)).toBe(await run(false));
  });
});
