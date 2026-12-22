import { mergeActivityLists, mergeContentRecord, mergeLogRecord, removalWins } from './merge';
import { openDB } from 'idb';
import type { IDBPDatabase } from 'idb';

const DB_NAME = 'my-planning-db';
const DB_VERSION = 1;

export const STORES = {
  PROJECTS: 'projects',
  TODOS: 'todos',
  SCHEDULED_BLOCKS: 'scheduledBlocks',
  PRACTICE_ITEMS: 'practiceItems',
  STORIES: 'stories',
  REVIEWS: 'reviews',
  PROGRESS_LOG: 'progressLog',
  MODULES: 'modules',
  LEARNING: 'learning',
  CONTENT: 'content',
  CREATE_IDEAS: 'create_ideas',
  CREATE_POSTS: 'create_posts',
  SINGLETONS: 'singletons' // prefs, routine, userProfile, featureFlags, etc.
};

let dbPromise: Promise<IDBPDatabase> | null = null;
let currentSnapshot: any = null;

export function _resetForTest() {
  currentSnapshot = null;
  latestMark = '';
}

export async function initDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        Object.values(STORES).forEach(storeName => {
          if (!db.objectStoreNames.contains(storeName)) {
            const store = db.createObjectStore(storeName, { keyPath: 'id' });
            store.createIndex('updatedAt', 'updatedAt');
          }
        });
      },
    });
  }
  return dbPromise;
}

// Helpers for generic deep equality to check if a record changed
function deepEqual(a: any, b: any) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keysA = Object.keys(a), keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    // Ignore updatedAt for diff purposes
    if (k === 'updatedAt') continue;
    if (!deepEqual(a[k], b[k])) return false;
  }
  return true;
}

/** What the database holds now, and the baseline the next save is measured against. */
export async function loadData() {
  const data = await readData();
  if (data) currentSnapshot = JSON.parse(JSON.stringify(data));
  return data;
}

/**
 * Make `data` the baseline the next save is measured against: `saveData`
 * writes only what differs from it, and marks as deleted what it holds that
 * `data` lacks. Call it only together with handing `data` to the screen.
 */
export function adoptSnapshot(data: any) {
  currentSnapshot = JSON.parse(JSON.stringify(data));
}

/** What the database holds now, leaving the save baseline alone. */
export async function readData() {
  const db = await initDB();
  const tx = db.transaction(Object.values(STORES), 'readonly');
  
  // Singletons
  const [
    schemaVersionRec, createdAtRec, lastModifiedRec,
    prefsRec, featureFlagsRec, userProfileRec,
    routineRec, routineActivitiesRec, routineArchiveRec, overridesRec, routineCompletionsRec, calendarsRec,
    elsewhereTogglesRec, weatherRec,
    inboxRec, referenceLibraryRec, practiceContentRec, interviewPrepRec,
    completedActionsRec, todoistRec, todoistSlotsRec, todoistPendingRec
  ] = await Promise.all([
    tx.objectStore(STORES.SINGLETONS).get('schemaVersion'),
    tx.objectStore(STORES.SINGLETONS).get('createdAt'),
    tx.objectStore(STORES.SINGLETONS).get('lastModified'),
    tx.objectStore(STORES.SINGLETONS).get('prefs'),
    tx.objectStore(STORES.SINGLETONS).get('featureFlags'),
    tx.objectStore(STORES.SINGLETONS).get('userProfile'),
    tx.objectStore(STORES.SINGLETONS).get('routine'),
    tx.objectStore(STORES.SINGLETONS).get('routineActivities'),
    tx.objectStore(STORES.SINGLETONS).get('routineArchive'),
    tx.objectStore(STORES.SINGLETONS).get('overrides'),
    tx.objectStore(STORES.SINGLETONS).get('routineCompletions'),
    tx.objectStore(STORES.SINGLETONS).get('calendars'),
    tx.objectStore(STORES.SINGLETONS).get('elsewhereToggles'),
    tx.objectStore(STORES.SINGLETONS).get('weather'),
    tx.objectStore(STORES.SINGLETONS).get('inbox'),
    tx.objectStore(STORES.SINGLETONS).get('referenceLibrary'),
    tx.objectStore(STORES.SINGLETONS).get('practiceContent'),
    tx.objectStore(STORES.SINGLETONS).get('interviewPrep'),
    tx.objectStore(STORES.SINGLETONS).get('completedActions'),
    tx.objectStore(STORES.SINGLETONS).get('todoist'),
    tx.objectStore(STORES.SINGLETONS).get('todoistSlots'),
    tx.objectStore(STORES.SINGLETONS).get('todoistPending')
  ]);

  // If no schema version, DB is empty
  if (!schemaVersionRec) {
    return null;
  }

  // Load collections
  const loadList = async (store: string) => {
    const all = await tx.objectStore(store).getAll();
    // Filter out tombstones
    return all.filter(r => !r._deleted);
  };

  const projects = await loadList(STORES.PROJECTS);
  const todos = await loadList(STORES.TODOS);
  const scheduledBlocks = await loadList(STORES.SCHEDULED_BLOCKS);
  const practiceItems = await loadList(STORES.PRACTICE_ITEMS);
  const stories = await loadList(STORES.STORIES);
  const reviews = await loadList(STORES.REVIEWS);
  const progressLog = await loadList(STORES.PROGRESS_LOG);
  const modules = await loadList(STORES.MODULES);
  const learning = await loadList(STORES.LEARNING);
  const content = await loadList(STORES.CONTENT);
  const createIdeas = await loadList(STORES.CREATE_IDEAS);
  const createPosts = await loadList(STORES.CREATE_POSTS);

  const data = {
    schemaVersion: schemaVersionRec.value,
    createdAt: createdAtRec ? createdAtRec.value : new Date().toISOString(),
    lastModified: lastModifiedRec ? lastModifiedRec.value : new Date().toISOString(),
    prefs: prefsRec ? prefsRec.value : undefined,
    featureFlags: featureFlagsRec ? featureFlagsRec.value : undefined,
    userProfile: userProfileRec ? userProfileRec.value : undefined,
    
    routine: routineRec ? routineRec.value : [],
    routineActivities: routineActivitiesRec ? routineActivitiesRec.value : [],
    routineArchive: routineArchiveRec ? routineArchiveRec.value : undefined,
    overrides: overridesRec ? overridesRec.value : {},
    routineCompletions: routineCompletionsRec ? routineCompletionsRec.value : {},
    calendars: calendarsRec ? calendarsRec.value : {},
    elsewhereToggles: elsewhereTogglesRec ? elsewhereTogglesRec.value : {},
    weather: weatherRec ? weatherRec.value : {},
    inbox: inboxRec ? inboxRec.value : [],
    referenceLibrary: referenceLibraryRec ? referenceLibraryRec.value : [],
    practiceContent: practiceContentRec ? practiceContentRec.value : undefined,
    interviewPrep: interviewPrepRec ? interviewPrepRec.value : undefined,
    completedActions: completedActionsRec ? completedActionsRec.value : [],
    todoist: todoistRec ? todoistRec.value : undefined,
    todoistSlots: todoistSlotsRec ? todoistSlotsRec.value : {},
    todoistPending: todoistPendingRec ? todoistPendingRec.value : [],

    projects,
    todos,
    scheduledBlocks,
    practiceItems,
    stories,
    weeklyResets: reviews,
    progressLog,
    modules,
    learning,
    content,
    create: { ideas: createIdeas, posts: createPosts }
  };

  return data;
}

// A sync's mark (syncData), kept where every tab of the app sees it: a save is always stamped after the
// latest one, so whatever a running sync didn't gather is newer than the sync and goes with the next (REL-12:
// a day plan saved in the same millisecond as the launch's sync mark was never sent).
const MARK_KEY = 'my-planning-sync-mark';
function noteMark(mark: string) {
  try { localStorage.setItem(MARK_KEY, mark); } catch { /* storage blocked: this tab only */ }
  latestMark = mark > latestMark ? mark : latestMark;
}
let latestMark = '';
export function stampAfterMark(now: string): string {
  let mark = latestMark;
  try { const kept = localStorage.getItem(MARK_KEY); if (kept && kept > mark) mark = kept; } catch { /* storage blocked */ }
  return now > mark ? now : new Date(new Date(mark).getTime() + 1).toISOString();
}

export async function saveData(nextData: any) {
  const db = await initDB();
  const tx = db.transaction(Object.values(STORES), 'readwrite');
  const now = stampAfterMark(new Date().toISOString());
  
  if (!currentSnapshot) {
    currentSnapshot = {};
  }

  // Helper to diff and persist collections
  const syncCollection = (storeName: string, nextList: any[], prevList: any[]) => {
    const store = tx.objectStore(storeName);
    const nextMap = new Map((nextList || []).map(r => [r.id, r]));
    const prevMap = new Map((prevList || []).map(r => [r.id, r]));

    // Check for additions and updates
    for (const [id, nextRecord] of nextMap.entries()) {
      const prevRecord = prevMap.get(id);
      if (!prevRecord || !deepEqual(nextRecord, prevRecord)) {
        const recordToSave = { ...nextRecord, updatedAt: now };
        store.put(recordToSave);
      }
    }

    // Check for deletions (tombstoning)
    for (const id of prevMap.keys()) {
      if (!nextMap.has(id)) {
        store.put({ id, _deleted: true, updatedAt: now });
      }
    }
  };

  // Helper to sync singletons
  const syncSingleton = (key: string, nextVal: any, prevVal: any) => {
    if (!deepEqual(nextVal, prevVal)) {
      tx.objectStore(STORES.SINGLETONS).put({ id: key, value: nextVal, updatedAt: now });
    }
  };

  syncSingleton('schemaVersion', nextData.schemaVersion, currentSnapshot.schemaVersion);
  syncSingleton('createdAt', nextData.createdAt, currentSnapshot.createdAt);
  syncSingleton('lastModified', nextData.lastModified, currentSnapshot.lastModified);
  syncSingleton('prefs', nextData.prefs, currentSnapshot.prefs);
  syncSingleton('featureFlags', nextData.featureFlags, currentSnapshot.featureFlags);
  syncSingleton('userProfile', nextData.userProfile, currentSnapshot.userProfile);
  syncSingleton('routine', nextData.routine, currentSnapshot.routine);
  syncSingleton('routineActivities', nextData.routineActivities, currentSnapshot.routineActivities);
  syncSingleton('routineArchive', nextData.routineArchive, currentSnapshot.routineArchive);
  syncSingleton('overrides', nextData.overrides, currentSnapshot.overrides);
  syncSingleton('routineCompletions', nextData.routineCompletions, currentSnapshot.routineCompletions);
  syncSingleton('calendars', nextData.calendars, currentSnapshot.calendars);
  syncSingleton('elsewhereToggles', nextData.elsewhereToggles, currentSnapshot.elsewhereToggles);
  syncSingleton('weather', nextData.weather, currentSnapshot.weather);
  syncSingleton('inbox', nextData.inbox, currentSnapshot.inbox);
  syncSingleton('referenceLibrary', nextData.referenceLibrary, currentSnapshot.referenceLibrary);
  
  // These objects might be removed eventually once everything is in practiceItems and stories
  syncSingleton('practiceContent', nextData.practiceContent, currentSnapshot.practiceContent);
  syncSingleton('interviewPrep', nextData.interviewPrep, currentSnapshot.interviewPrep);

  // Project action history + Todoist config/state (token, project, AM/PM slots,
  // pending tasks). Previously omitted here, so they were lost on reload/sync.
  syncSingleton('completedActions', nextData.completedActions, currentSnapshot.completedActions);
  syncSingleton('todoist', nextData.todoist, currentSnapshot.todoist);
  syncSingleton('todoistSlots', nextData.todoistSlots, currentSnapshot.todoistSlots);
  syncSingleton('todoistPending', nextData.todoistPending, currentSnapshot.todoistPending);

  syncCollection(STORES.PROJECTS, nextData.projects, currentSnapshot.projects);
  syncCollection(STORES.TODOS, nextData.todos, currentSnapshot.todos);
  syncCollection(STORES.SCHEDULED_BLOCKS, nextData.scheduledBlocks, currentSnapshot.scheduledBlocks);
  syncCollection(STORES.PRACTICE_ITEMS, nextData.practiceItems, currentSnapshot.practiceItems);
  syncCollection(STORES.STORIES, nextData.stories, currentSnapshot.stories);
  syncCollection(STORES.REVIEWS, nextData.weeklyResets, currentSnapshot.weeklyResets);
  syncCollection(STORES.PROGRESS_LOG, nextData.progressLog, currentSnapshot.progressLog);
  syncCollection(STORES.MODULES, nextData.modules, currentSnapshot.modules);
  syncCollection(STORES.LEARNING, nextData.learning, currentSnapshot.learning);
  syncCollection(STORES.CONTENT, nextData.content, currentSnapshot.content);
  
  if (nextData.create) {
    syncCollection(STORES.CREATE_IDEAS, nextData.create.ideas, currentSnapshot.create?.ideas);
    syncCollection(STORES.CREATE_POSTS, nextData.create.posts, currentSnapshot.create?.posts);
  }

  await tx.done;
  currentSnapshot = JSON.parse(JSON.stringify(nextData));
}

// For the import/export functionality
export function exportDataBlob(data: any) {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `my-planning-backup-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importDataBlob(file: File): Promise<any> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target?.result as string);
        // Wipe existing DB for a clean import
        const db = await initDB();
        const tx = db.transaction(Object.values(STORES), 'readwrite');
        for (const storeName of Object.values(STORES)) {
          tx.objectStore(storeName).clear();
        }
        await tx.done;
        
        // Reset snapshot and save
        currentSnapshot = null;
        await saveData(data);
        resolve(data);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

export interface SyncResult {
  pulledIds: { id: string; storeName: string }[];
  error: Error | null;
  /**
   * Whether changes this device held when the sync began are still not on the server (one saved while it ran
   * goes with the next). Left out when it can't be said: sync not set up, or a fresh device whose first pull
   * failed (what it holds is replaced by that pull, not sent).
   */
  unsent?: boolean;
}

// Set on a fresh device (empty IndexedDB) when the initial pull from the Worker
// fails (offline, Worker down, auth error). Cleared after the first successful pull.
// While set, syncData() skips push and force-applies all remote records, preventing
// local defaults (stamped updatedAt=now) from overwriting the Worker's authoritative
// data via last-write-wins. Trade-off: offline edits made before this first sync are
// overwritten on next online sync — correct for a personal single-user app.
export const NEEDS_INITIAL_PULL_KEY = 'my-planning-needs-initial-pull';

/** How long a sync request waits for an answer, then for its body. */
export const ANSWER_MS = 20_000;
export const BODY_MS = 120_000;

/**
 * A sync request that can't hang. On a network that neither answers nor fails (Wi-Fi without Internet, a captive
 * portal) a plain fetch waited for minutes, and with it the first launch of a device with nothing stored yet, and
 * every later sync, which joins the one still running, edits included. No answer within ANSWER_MS, or the body not in
 * within BODY_MS more, and it fails as an offline request does: the changes stay to be sent next time.
 */
export function fetchWithin(url: string, init: RequestInit = {}): Promise<Response> {
  const stop = new AbortController();
  let timer = setTimeout(() => stop.abort(), ANSWER_MS);
  return fetch(url, { ...init, signal: stop.signal }).then(
    res => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), BODY_MS); return res; },
    e => { clearTimeout(timer); throw e; },
  );
}

export async function pullAndReplaceFromWorker(
  syncUrl: string,
  secret: string
): Promise<{ ok: boolean; error: Error | null }> {
  if (!syncUrl || !secret) return { ok: false, error: null };
  const normalizedUrl = syncUrl.replace(/\/+$/, '');
  const db = await initDB();
  try {
    const res = await fetchWithin(`${normalizedUrl}/sync/pull?since=1970-01-01T00:00:00.000Z`, {
      headers: { 'X-Sync-Secret': secret }
    });
    if (!res.ok) throw new Error(`Pull failed: ${res.statusText}`);
    const { records = [], cursor } = await res.json();
    if (typeof cursor === 'string') localStorage.setItem(SYNC_CURSOR_KEY, cursor);
    if (records.length > 0) {
      const tx = db.transaction(Object.values(STORES), 'readwrite');
      for (const rec of records) {
        if (!Object.values(STORES).includes(rec.storeName)) continue;
        const store = tx.objectStore(rec.storeName);
        if (rec.deleted) {
          await store.put({ id: rec.id, _deleted: true, updatedAt: rec.updatedAt });
        } else {
          // Unconditional write — no LWW check. On initial device boot the Worker is
          // authoritative regardless of local timestamps.
          await store.put({ ...rec.payload, updatedAt: rec.updatedAt });
        }
      }
      await tx.done;
    }
    console.info('[sync] first-load pull from Worker:', { records: records.length });
    return { ok: true, error: null };
  } catch (e) {
    console.warn('[sync] first-load pull failed, will retry; offline edits at risk', e);
    return { ok: false, error: e as Error };
  }
}

// The server's own marker of what this device has already pulled. Records are
// listed by when they reached the server, not by the time the sending device
// stamped on them: a device that was offline uploads changes stamped hours
// ago, and a cursor made of those stamps let a device that synced meanwhile
// skip them for good. An older Worker sends no marker, and the device falls
// back to its own last-sync time as before.
export const SYNC_CURSOR_KEY = 'my-planning-sync-cursor';
const SYNC_TIME_KEY = 'my-planning-sync-time';

// A full reconciliation (REL-12): every so often a sync lists the whole server, not only what arrived since
// the cursor, and sends whatever this device holds that the server lacks or holds older. A record could stay
// on one side for good before: one on the server from before it stamped arrivals, older than the cursor, was
// never listed; one saved here in the very millisecond of a sync's mark, after it gathered, was never sent.
// Only additions and newer copies move; nothing is removed or replaced by an older copy.
export const RECONCILED_KEY = 'my-planning-sync-reconciled';
export const RECONCILE_EVERY_MS = 7 * 24 * 60 * 60 * 1000;
const EPOCH = '1970-01-01T00:00:00.000Z';

function reconcileDue(now: number): boolean {
  const last = Date.parse(localStorage.getItem(RECONCILED_KEY) || '');
  return !Number.isFinite(last) || now - last >= RECONCILE_EVERY_MS || last > now;
}

/**
 * When this device last synced with the server in both directions (or took a fresh device's first full pull),
 * as `syncData` records it; null when it never has, or the record is unreadable. Loading and saving on this
 * device never set it, so it is the only time the app may call "last synced".
 */
export function lastSuccessfulSync(): Date | null {
  let stored: string | null = null;
  try { stored = localStorage.getItem(SYNC_TIME_KEY); } catch { /* storage blocked: unknown */ }
  const at = stored ? new Date(stored) : null;
  return at && !Number.isNaN(at.getTime()) ? at : null;
}

const ACTIVITY_LIST_ID = 'routineActivities';

/** One millisecond later than an ISO time: a merged record has to beat both sides. */
function after(iso: string): string {
  return new Date(new Date(iso).getTime() + 1).toISOString();
}

export async function syncData(syncUrl: string, secret: string): Promise<SyncResult> {
  if (!syncUrl || !secret) return { pulledIds: [], error: null };

  // Fresh-device guard: flag is set when the initial pull on first boot failed
  // (offline, Worker down). Skip push entirely and force-apply all remote records.
  // Prevents local defaults (updatedAt=now) from overwriting the Worker's canonical
  // data via last-write-wins. Cleared after first successful pull.
  if (localStorage.getItem(NEEDS_INITIAL_PULL_KEY) === 'true') {
    const { ok, error } = await pullAndReplaceFromWorker(syncUrl, secret);
    if (!ok) return { pulledIds: [], error };
    localStorage.removeItem(NEEDS_INITIAL_PULL_KEY);
    localStorage.setItem(SYNC_TIME_KEY, new Date().toISOString());
    return { pulledIds: [{ id: 'initial', storeName: STORES.SINGLETONS }], error: null, unsent: false };
  }

  const normalizedUrl = syncUrl.replace(/\/+$/, '');
  const db = await initDB();
  const lastSyncStr = localStorage.getItem(SYNC_TIME_KEY) || EPOCH;
  // Taken before gathering: anything saved after this point stays dirty for the next sync. A save can't be
  // stamped in the mark's own millisecond once it is taken (saveData), or, made after the gather, it would be
  // neither in this sync nor newer than it, and never sent (REL-12).
  const mark = new Date().toISOString();
  noteMark(mark);
  const full = reconcileDue(Date.parse(mark));
  const since = full ? EPOCH : (localStorage.getItem(SYNC_CURSOR_KEY) || lastSyncStr);

  // What this device changed since it last synced, keyed store:id.
  const dirty = new Map<string, { storeName: string; id: string; payload: any; updatedAt: string; deleted: boolean }>();
  const toPush = (storeName: string, r: any) => {
    const payload = { ...r };
    delete payload.updatedAt;
    delete payload._deleted;
    return { storeName, id: r.id, payload, updatedAt: r.updatedAt, deleted: !!r._deleted };
  };
  // Every record held here, for a reconciliation: what the server lacks or holds older goes up with the rest.
  const held = new Map<string, { storeName: string; r: Parameters<typeof toPush>[1] }>();
  const txGather = db.transaction(Object.values(STORES), 'readonly');
  for (const storeName of Object.values(STORES)) {
    for (const r of await txGather.objectStore(storeName).getAll()) {
      if (r.updatedAt > lastSyncStr) dirty.set(`${storeName}:${r.id}`, toPush(storeName, r));
      if (full) held.set(`${storeName}:${r.id}`, { storeName, r });
    }
  }
  await txGather.done;

  // What the pull changed on this device, told to the screen even when the push then fails (REL-02).
  const changedEntities: {id: string, storeName: string}[] = [];

  try {
    // Pull first, so a change made elsewhere is seen before this device's
    // copy goes up: pushing first let a device that had not caught up
    // overwrite the other's newer work.
    const pullRes = await fetchWithin(`${normalizedUrl}/sync/pull?since=${encodeURIComponent(since)}`, {
      headers: { 'X-Sync-Secret': secret }
    });
    if (!pullRes.ok) throw new Error(`Pull failed: ${pullRes.statusText}`);
    const pullData = await pullRes.json();
    const remoteRecords = pullData.records || [];

    if (remoteRecords.length > 0) {
      const txApply = db.transaction(Object.values(STORES), 'readwrite');
      for (const rec of remoteRecords) {
        if (!Object.values(STORES).includes(rec.storeName)) continue;
        const store = txApply.objectStore(rec.storeName);
        const key = `${rec.storeName}:${rec.id}`;
        const localRec = await store.get(rec.id);
        const mine = dirty.get(key);

        // Both sides changed the activity list: keep each activity's newest
        // edit from either side, and send the result up.
        if (mine && rec.storeName === STORES.SINGLETONS && rec.id === ACTIVITY_LIST_ID
          && localRec && !localRec._deleted && !rec.deleted
          && Array.isArray(localRec.value) && Array.isArray(rec.payload?.value)) {
          const value = mergeActivityLists(localRec.value, rec.payload.value);
          const stamp = [mark, after(rec.updatedAt), after(localRec.updatedAt)].sort().pop()!;
          const merged = { ...localRec, value, updatedAt: stamp };
          await store.put(merged);
          dirty.set(key, toPush(rec.storeName, merged));
          changedEntities.push({ id: rec.id, storeName: rec.storeName });
          continue;
        }

        // An edition's reading, a takeaway's review and an Intake website
        // combine rather than the later copy replacing the other (merge.ts);
        // the result, when it is neither copy as it was, goes up stamped
        // after both.
        if ((rec.storeName === STORES.PROGRESS_LOG || rec.storeName === STORES.CONTENT) && localRec && !localRec._deleted && !rec.deleted) {
          const localPayload = { ...localRec };
          delete localPayload.updatedAt;
          delete localPayload._deleted;
          const merged = rec.storeName === STORES.PROGRESS_LOG ? mergeLogRecord(localPayload, rec.payload) : mergeContentRecord(localPayload, rec.payload);
          if (merged) {
            if (deepEqual(merged, rec.payload)) {
              if (!deepEqual(localPayload, rec.payload)) {
                await store.put({ ...rec.payload, updatedAt: rec.updatedAt });
                changedEntities.push({ id: rec.id, storeName: rec.storeName });
              }
              dirty.delete(key);
            } else {
              const stamp = [mark, after(rec.updatedAt), after(localRec.updatedAt)].sort().pop()!;
              const next = { ...(merged as object), updatedAt: stamp };
              await store.put(next);
              dirty.set(key, toPush(rec.storeName, next));
              if (!deepEqual(merged, localPayload)) changedEntities.push({ id: rec.id, storeName: rec.storeName });
            }
            continue;
          }
        }

        // Intake's highlights and notes: a removal stands over any copy (merge.ts). One that arrives is
        // applied over this device's copy, edited or not; a copy that arrives for one removed here leaves the
        // removal in place and sends it up again, stamped after both, so the server holds it too.
        if (removalWins(rec.storeName, rec.id) && (rec.deleted || localRec?._deleted)) {
          if (rec.deleted) {
            if (localRec && !localRec._deleted) changedEntities.push({ id: rec.id, storeName: rec.storeName });
            if (!localRec?._deleted || rec.updatedAt > localRec.updatedAt) {
              await store.put({ id: rec.id, _deleted: true, updatedAt: rec.updatedAt });
            }
            dirty.delete(key);
          } else {
            const stamp = [mark, after(rec.updatedAt), after(localRec.updatedAt)].sort().pop()!;
            const removal = { id: rec.id, _deleted: true, updatedAt: stamp };
            await store.put(removal);
            dirty.set(key, toPush(rec.storeName, removal));
          }
          continue;
        }

        if (!localRec || rec.updatedAt > localRec.updatedAt) {
          if (rec.deleted) {
            await store.put({ id: rec.id, _deleted: true, updatedAt: rec.updatedAt });
          } else {
            await store.put({ ...rec.payload, updatedAt: rec.updatedAt });
          }
          // The newer remote copy replaces whatever this device had pending.
          dirty.delete(key);
          changedEntities.push({ id: rec.id, storeName: rec.storeName });
        }
      }
      await txApply.done;
    }

    if (full) {
      // The whole server was listed: whatever this device holds that it lacks, or holds older, goes up too.
      const listed = new Map<string, string>(remoteRecords.map((r: { storeName: string; id: string; updatedAt: string }) => [`${r.storeName}:${r.id}`, r.updatedAt]));
      for (const [key, { storeName, r }] of held) {
        const there = listed.get(key);
        if (there === undefined || there < r.updatedAt) {
          if (!dirty.has(key)) dirty.set(key, toPush(storeName, r));
        }
      }
    }

    // Push what is still this device's newest.
    if (dirty.size > 0) {
      const pushRes = await fetchWithin(`${normalizedUrl}/sync/push`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Sync-Secret': secret },
        body: JSON.stringify([...dirty.values()])
      });
      if (!pushRes.ok) throw new Error(`Push failed: ${pushRes.statusText}`);
    }

    // Both directions succeeded: record where this device stands.
    localStorage.setItem(SYNC_TIME_KEY, mark);
    if (typeof pullData.cursor === 'string') localStorage.setItem(SYNC_CURSOR_KEY, pullData.cursor);
    if (full) localStorage.setItem(RECONCILED_KEY, mark);
    return { pulledIds: changedEntities, error: null, unsent: false };
  } catch (e) {
    // Fail silently (offline or server error). Changes remain dirty for next sync; what the pull already
    // changed here is still reported, so the screen shows it before anything is edited on top (REL-02).
    console.warn('Sync failed silently (will retry next time):', e);
    return { pulledIds: changedEntities, error: e as Error, unsent: dirty.size > 0 };
  }
}

