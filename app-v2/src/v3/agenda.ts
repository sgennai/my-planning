// V3: reading the agenda, apart from Plan (PRODUIT, "This week et réglages"). One store of the calendars
// fetched through the calendar proxy (the same request Plan makes: helpers/ics-parser.ts), shared by Today,
// This week's Settings and the shell: fetched when first asked for and again after ten minutes, kept with the
// time it was fetched and any error, so a calendar that couldn't be loaded says so rather than looking empty
// (REL-03). Reading the agenda never touches Todoist.
//
// The calendars: Household and Work (Settings, as before) and Personal, set up here: its address is kept in
// its own record (`cal:personal` in `content`), never added to the calendars settings object that older
// versions rewrite whole. Work is hidden unless shown on this device. Routine is the only source of habits:
// its timed activities come from the activity list, with each day's skips, moves and edits (Plan's overrides)
// and what Routine set aside (day.ts: one reading of the day for every view).
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { fetchICS, proxyKeyFor, expandEventsForWindow } from '../helpers/ics-parser';
import { resolvedRoutineForDate, blocksForDate, startOfDay, addDays, toMinutes } from '../helpers/calendar-utils';
import { routineItemsFromActivities, mergeLegacyCompletions } from '../routine/derive';
import { parseColorVal } from '../storage/data';
import { withSetAside, doneMap } from './day';

export type FeedKey = 'household' | 'personal' | 'work';
export interface FeedState { events: unknown[]; lastFetched: Date; error: string }
export type FeedCache = Partial<Record<FeedKey, FeedState | null>>;

interface Calendars { proxyUrl?: string; syncUrl?: string; syncSecret?: string; workIcs?: string; householdIcs?: string; workColor?: string; householdColor?: string }

export const PERSONAL_ID = 'cal:personal';
export const CALENDAR_SOURCE = 'calendar-source';
export interface PersonalCalendar { id: typeof PERSONAL_ID; type: typeof CALENDAR_SOURCE; url: string; label: string; color: string; updatedAt?: string }

export const personalOf = (content: unknown[] | undefined): PersonalCalendar | null => {
  const r = (content || []).find(x => (x as { id?: string })?.id === PERSONAL_ID) as PersonalCalendar | undefined;
  return r && r.type === CALENDAR_SOURCE && typeof r.url === 'string' && r.url ? r : null;
};

export function withPersonal(content: unknown[] | undefined, url: string, label = 'Personal', color = '#6E8BD6'): unknown[] {
  const list = (content || []).filter(x => (x as { id?: string })?.id !== PERSONAL_ID);
  return url.trim() ? [...list, { id: PERSONAL_ID, type: CALENDAR_SOURCE, url: url.trim(), label: label.trim() || 'Personal', color }] : list;
}

// ── Each calendar shown or not in the agenda, on this device ───────────────
// A device's own choice (V3.1, 1.2): kept in this browser, never synced, so hiding a calendar on the iPhone
// leaves the Mac as it was. Work is hidden until shown; Household and Personal are shown until hidden.
const SHOW_KEY = (k: FeedKey) => `my-planning-v3-show-${k}`;
const showListeners = new Set<() => void>();
export const shownOnDevice = (k: FeedKey): boolean => {
  try { const v = localStorage.getItem(SHOW_KEY(k)); return v === null ? k !== 'work' : v === 'shown'; } catch { return k !== 'work'; }
};
export function setShownOnDevice(k: FeedKey, on: boolean) {
  try { localStorage.setItem(SHOW_KEY(k), on ? 'shown' : 'hidden'); } catch { /* not kept: this session only */ }
  showSnapshot = readShown();
  showListeners.forEach(f => f());
}
const readShown = () => ({ household: shownOnDevice('household'), personal: shownOnDevice('personal'), work: shownOnDevice('work') });
let showSnapshot = readShown();
export const useShownOnDevice = () => useSyncExternalStore(f => { showListeners.add(f); return () => showListeners.delete(f); }, () => showSnapshot);
export const workShown = () => shownOnDevice('work');
export const setWorkShown = (on: boolean) => setShownOnDevice('work', on);
export const useWorkShown = () => useShownOnDevice().work;

// ── The calendar store ────────────────────────────────────────────────────
const FRESH_MS = 10 * 60 * 1000;
let cache: FeedCache = {};
let cacheKey = '';
let refreshing = false;
let fetchedAt = 0;
const listeners = new Set<() => void>();
let snapshot = { cache, refreshing };
const emit = () => { snapshot = { cache, refreshing }; listeners.forEach(f => f()); };

const urlsOf = (calendars: Calendars | undefined, personal: PersonalCalendar | null): Record<FeedKey, string> => ({
  household: calendars?.householdIcs || '',
  personal: personal?.url || '',
  work: calendars?.workIcs || '',
});

let queued: [Calendars | undefined, PersonalCalendar | null] | null = null;
export async function refreshCalendars(calendars: Calendars | undefined, personal: PersonalCalendar | null) {
  const proxy = calendars?.proxyUrl || '';
  const urls = urlsOf(calendars, personal);
  const key = `${proxy}|${urls.household}|${urls.personal}|${urls.work}`;
  // A calendar changed or removed while a fetch runs: fetched again with the new settings once it ends.
  if (refreshing) { queued = [calendars, personal]; return; }
  if (!proxy) { cache = {}; cacheKey = key; emit(); return; }
  refreshing = true;
  emit();
  const next: FeedCache = {};
  await Promise.all((Object.keys(urls) as FeedKey[]).map(async k => {
    if (!urls[k]) return;
    try {
      next[k] = { events: await fetchICS(proxy, urls[k], proxyKeyFor(proxy, calendars?.syncUrl, calendars?.syncSecret)), lastFetched: new Date(), error: '' };
    } catch (e) {
      // What was fetched before stays shown, with the error beside it (the same address only: a calendar's
      // events never stand for another address's).
      const same = cacheKey.split('|')[(['household', 'personal', 'work'] as FeedKey[]).indexOf(k) + 1] === urls[k];
      next[k] = { events: same ? (cache[k]?.events ?? []) : [], lastFetched: same ? (cache[k]?.lastFetched ?? new Date()) : new Date(), error: (e as Error).message || 'Fetch failed' };
    }
  }));
  cache = next;
  cacheKey = key;
  fetchedAt = Date.now();
  refreshing = false;
  emit();
  const again = queued;
  queued = null;
  if (again) {
    const u = urlsOf(again[0], again[1]);
    if (`${again[0]?.proxyUrl || ''}|${u.household}|${u.personal}|${u.work}` !== key) await refreshCalendars(...again);
  }
}

/** The calendars, fetched now if never fetched with these settings or not for ten minutes. */
export function useCalendarFeeds(calendars: Calendars | undefined, content?: unknown[]) {
  const personal = useMemo(() => personalOf(content), [content]);
  const urls = urlsOf(calendars, personal);
  const key = `${calendars?.proxyUrl || ''}|${urls.household}|${urls.personal}|${urls.work}`;
  const state = useSyncExternalStore(f => { listeners.add(f); return () => listeners.delete(f); }, () => snapshot);
  useEffect(() => {
    if (!calendars?.proxyUrl || !(urls.household || urls.personal || urls.work)) return;
    if (key !== cacheKey || Date.now() - fetchedAt > FRESH_MS) refreshCalendars(calendars, personal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return {
    cache: key === cacheKey ? state.cache : {},
    refreshing: state.refreshing,
    personal,
    configured: { household: !!urls.household, personal: !!urls.personal, work: !!urls.work, proxy: !!calendars?.proxyUrl },
    refresh: () => refreshCalendars(calendars, personal),
  };
}

// ── A day's agenda ────────────────────────────────────────────────────────
export interface AgendaItem {
  id: string;
  kind: 'routine' | 'event' | 'block';
  title: string;
  /** Minutes from midnight; null for an all-day event. */
  start: number | null;
  duration: number;
  source: 'Routine' | 'Household' | 'Personal' | 'Work' | 'Plan';
  color: string;
  done?: boolean;
}

interface AgendaData {
  routineActivities?: unknown[];
  overrides?: Record<string, unknown>;
  progressLog?: unknown[];
  routineCompletions?: Record<string, unknown>;
  scheduledBlocks?: unknown[];
  calendars?: Calendars;
}

const SOURCE: Record<FeedKey, AgendaItem['source']> = { household: 'Household', personal: 'Personal', work: 'Work' };

export function agendaFor(data: AgendaData, date: Date, feeds: FeedCache, opts: { work: boolean; household?: boolean; personal?: boolean; personalColor?: string }): AgendaItem[] {
  const out: AgendaItem[] = [];
  const routine = routineItemsFromActivities(data.routineActivities as never);
  const completions = mergeLegacyCompletions(doneMap(data.routineActivities as never, data.progressLog), data.routineCompletions as never);
  for (const r of resolvedRoutineForDate(routine, withSetAside(data.overrides as never, data.progressLog), date, completions)) {
    out.push({ id: `routine-${r.id}`, kind: 'routine', title: r.title, start: toMinutes(r.start), duration: r.duration || r.durationMin || 0, source: 'Routine', color: '#8A8FA3', done: !!r._completed });
  }
  for (const b of blocksForDate((data.scheduledBlocks || []) as never[], date) as Array<Record<string, unknown>>) {
    const at = new Date((b.date || b.start) as string);
    out.push({ id: `block-${b.id}`, kind: 'block', title: String(b.title || 'Block'), start: at.getHours() * 60 + at.getMinutes(), duration: Number(b.durationMin || b.duration || 30), source: 'Plan', color: '#5B46DE', done: b.status === 'completed' });
  }
  const from = startOfDay(date);
  const to = startOfDay(addDays(date, 1));
  const colours: Record<FeedKey, string> = { household: parseColorVal(data.calendars?.householdColor || '#7896AF').hex || '#7896AF', personal: opts.personalColor || '#6E8BD6', work: '#8C8C96' };
  for (const k of ['household', 'personal', 'work'] as FeedKey[]) {
    if (k === 'work' && !opts.work) continue;
    if ((k === 'household' && opts.household === false) || (k === 'personal' && opts.personal === false)) continue;
    const feed = feeds[k];
    if (!feed?.events?.length) continue;
    for (const o of expandEventsForWindow(feed.events as never[], from, to, k) as Array<{ uid: string; title: string; start: Date; end: Date; allDay?: boolean }>) {
      const start = o.allDay ? null : o.start.getHours() * 60 + o.start.getMinutes();
      out.push({
        id: `ics-${k}-${o.uid}-${o.start.getTime()}`, kind: 'event',
        title: k === 'work' && o.title.trim().toLowerCase() === 'busy' ? 'Busy · Work' : o.title || (k === 'work' ? 'Work' : '(untitled)'),
        start, duration: Math.max(0, Math.round((o.end.getTime() - o.start.getTime()) / 60000)), source: SOURCE[k], color: colours[k],
      });
    }
  }
  return out.sort((a, b) => (a.start ?? -1) - (b.start ?? -1) || a.title.localeCompare(b.title));
}

export const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
/** "45 min", "1 hour", "2 hours", "1 h 30": as the design board says it. */
export const lasting = (min: number) => (min < 60 ? `${min} min`
  : min % 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min / 60} hour${min === 60 ? '' : 's'}`);
