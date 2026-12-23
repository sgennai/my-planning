// V3: one reading of the day for every view (ROUTINE V3.1, 1.1). Today's agenda, the Routine dashboard and
// This week's Timeline, Day, Week and Up next answer the same questions the same way: which of a day's
// occurrences are still in it, at what time, and what comes next.
//
// Before V3.1 This week kept the rule of the Plan screen it was: a supplement (Routine's nourishment and
// recovery habits, such as "Creatine + Vitamin D" at 11:00) was counted in its own band and left out of the
// timeline, the grids and Up next, so at 10:00 Up next skipped 11:00 and said 21:00 while Today and Routine
// said 11:00. In V3 every timed habit is an activity of the day like any other.
//
// The day's exceptions are read the same way everywhere, whichever screen made them: an occurrence set aside
// in Routine, or skipped or moved away in This week, leaves the day's agenda; Routine keeps it under "set
// aside"; a new time given to one occurrence in This week is its time in Routine too. Nothing here writes.
import { makeOverrideKey } from '../helpers/calendar-utils';
import { buildCompletionIndex, resolveActivity, stateOf, type CompletionIndex, type ResolvedActivity } from '../routine/engine';
import { legacyCompletionMap } from '../routine/derive';
import type { RoutineActivity } from '../routine/model';
import { legacyDateKey, toLocalDate, type DayKey } from '../routine/dates';

type Overrides = Record<string, { type?: string; start?: string; title?: string; duration?: number; moveToDate?: string } | null | undefined>;

/** A place for part of the day ("at the coworking"), drawn as a band beside the hours: never "next". */
export const isPlaceMarker = (category?: string) => category === 'elsewhere';

export interface Timed {
  startMin: number | null;
  duration?: number;
  completed?: boolean;
  category?: string;
  allDay?: boolean;
}

/**
 * What the agenda shows as done, as Routine counts it: a habit in parts (a supplement stack) is done when its
 * parts are, a habit in sets when its last set is. The map before V3.1 read the parent's own record only, so
 * a stack ticked in Today or Routine stayed "to do" in This week and was still announced next.
 */
export function doneMap(activities: RoutineActivity[] | undefined, progressLog: unknown[] | undefined): Record<string, true> {
  const index = buildCompletionIndex(progressLog);
  const out = legacyCompletionMap(index);
  const days = new Set([...index.values()].map(r => r.value.date));
  for (const a of activities || []) {
    if (!a.children?.length && !(a.sets && a.sets > 1)) continue;
    for (const day of days) if (resolveActivity(a, index, day).done) out[`${a.id}:${legacyDateKey(day)}`] = true;
  }
  return out;
}

const plannable = (it: Timed) => it.startMin !== null && !it.allDay && !isPlaceMarker(it.category);

/** What is still ahead today, soonest first: not done, a real slot, not started yet. */
export function upcoming<T extends Timed>(items: T[], nowMin: number): T[] {
  return items.filter(it => plannable(it) && !it.completed && (it.startMin as number) > nowMin)
    .sort((a, b) => (a.startMin as number) - (b.startMin as number));
}

/** Started and not over: in progress, so not "next". */
export function inProgress<T extends Timed>(items: T[], nowMin: number): T[] {
  return items.filter(it => plannable(it) && !it.completed && (it.startMin as number) <= nowMin && (it.startMin as number) + (it.duration || 0) > nowMin);
}

/**
 * The overrides This week reads, with Routine's "set aside" added as a skip of that day's occurrence. Read
 * only: what is stored stays as each screen wrote it, so the app before V3 reads exactly what it did.
 */
export function withSetAside(overrides: Overrides | undefined, progressLog: unknown[] | undefined): Overrides {
  const index = buildCompletionIndex(progressLog);
  let out: Overrides | null = null;
  for (const rec of index.values()) {
    if (rec.value.state !== 'skipped' || rec.refId.includes('/')) continue;
    const key = makeOverrideKey(rec.refId, toLocalDate(rec.value.date));
    const own = (overrides || {})[key];
    // A day's own exception made in This week stays as it is (a new time, a move).
    if (own && own.type !== 'skip') continue;
    out ??= { ...(overrides || {}) };
    out[key] = { type: 'skip' };
  }
  return out ?? (overrides || {});
}

export interface DayException {
  /** Not in the day's agenda: set aside in Routine, or skipped or moved away in This week. */
  setAside: boolean;
  /** Where it went, when This week moved it to another day. */
  movedTo?: string;
  /** Its time that day, when This week gave that occurrence a new one. */
  start?: string;
}

/** An activity's exception for a day, whichever screen made it. */
export function exceptionFor(activityId: string, date: DayKey, overrides: Overrides | undefined, index: CompletionIndex): DayException {
  const ov = (overrides || {})[makeOverrideKey(activityId, toLocalDate(date))];
  if (stateOf(index, activityId, date) === 'skipped') return { setAside: true };
  if (ov?.type === 'skip') return { setAside: true };
  if (ov?.type === 'move') return { setAside: true, movedTo: ov.moveToDate };
  if (ov?.type === 'edit' && ov.start) return { setAside: false, start: ov.start };
  return { setAside: false };
}

/**
 * Routine's rows for a day with This week's exceptions applied: skipped or moved away reads as set aside
 * (counted as Routine counts it: not a failure, not a completion), a new time is the row's time. A row
 * already done or already set aside in Routine keeps its state.
 */
export function withDayExceptions(rows: ResolvedActivity[], date: DayKey, overrides: Overrides | undefined, index: CompletionIndex): ResolvedActivity[] {
  if (!overrides || !Object.keys(overrides).length) return rows;
  return rows.map(r => {
    const ex = exceptionFor(r.activity.id, date, overrides, index);
    if (ex.setAside && !r.done && !r.skipped) return { ...r, skipped: true, counts: false };
    if (ex.start && r.activity.timing?.type === 'fixed') {
      return { ...r, activity: { ...r.activity, timing: { ...r.activity.timing, start: ex.start } } };
    }
    return r;
  });
}

/**
 * A tap on a habit This week set aside for the day (skipped or moved away) marks it as a tap does and brings
 * that occurrence back to the day, so no view keeps it away while Routine says done.
 */
export function clearDayException<T extends object>(d: T, activityId: string, date: DayKey): T {
  const all = ((d as { overrides?: unknown }).overrides || {}) as Overrides;
  const key = makeOverrideKey(activityId, toLocalDate(date));
  const ov = all[key];
  if (!ov || (ov.type !== 'skip' && ov.type !== 'move')) return d;
  const next = { ...all };
  delete next[key];
  return { ...d, overrides: next };
}

/**
 * The habit Today's Routine leads with (V3.1, 3): the one in progress, else the next timed one, else one whose
 * time has passed and is still to do, else the first still to do. Never an appointment: habits only.
 */
export function leadHabit(rows: ResolvedActivity[], nowMin: number): { row: ResolvedActivity; when: 'now' | 'next' | 'due' | 'todo'; at?: string } | null {
  const pending = rows.filter(r => !r.done && !r.skipped);
  const timed = pending
    .filter(r => r.activity.timing?.type === 'fixed')
    .map(r => { const t = r.activity.timing as { start: string; durationMin?: number }; const [h, m] = t.start.split(':').map(Number); return { r, start: h * 60 + m, end: h * 60 + m + (t.durationMin || 0), at: t.start }; })
    .sort((a, b) => a.start - b.start);
  const now = timed.find(t => t.start <= nowMin && nowMin < Math.max(t.end, t.start + 1));
  if (now) return { row: now.r, when: 'now', at: now.at };
  const next = timed.find(t => t.start > nowMin);
  if (next) return { row: next.r, when: 'next', at: next.at };
  const due = timed.find(t => t.end <= nowMin);
  if (due) return { row: due.r, when: 'due', at: due.at };
  const first = pending.find(r => r.activity.required !== false) || pending[0];
  return first ? { row: first, when: 'todo' } : null;
}
