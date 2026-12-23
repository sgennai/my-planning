// V3: the three briefings' state for a day, one reading for Today's card and the Briefings page (PRODUIT,
// "Briefings"; V3.1, 3 "Library"). Each feed shows its edition of the day, else why there is none, kept apart:
// not due yet, not scheduled today (Customer Engagement on a Tuesday: its latest stays, with its next day),
// late, missing, not checked with Drive since it was due, being written or imported incomplete, or Drive
// unreachable from this device. An absence never says the task is paused. Nothing here reads or marks.
import { FEEDS, type FeedId } from '../intelligence/feeds';
import { readingState, isArchive, type ReadingIndex, type ReadingState } from '../intelligence/reading';
import { readingMinutes } from '../intelligence/present';
import { runsOf, runsOn, nextRunDay, dayLabel } from '../intelligence/schedule';
import { conformanceOf } from '../intelligence/conformance';
import type { Edition } from '../intelligence/parse';
import type { DayKey } from '../routine/dates';

export interface BriefingRow {
  feedId: FeedId;
  label: string;
  /** Today's edition, else the latest on this device (or none). */
  edition: Edition | null;
  /** The edition is today's. */
  today: boolean;
  /** Scheduled today (an edition is due or expected). */
  due: boolean;
  /** For today's edition: where your reading stands. */
  reading: ReadingState | null;
  status: string;
  tone: 'done' | 'warn' | null;
  minutes: number | null;
  /** When the feed is not scheduled today: its next day. */
  next: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type States = Partial<Record<FeedId, any>>;

export function briefingRows(states: States, reading: ReadingIndex, day: DayKey, now: number): BriefingRow[] {
  return FEEDS.map(f => {
    const state = states[f.id];
    const editions: Edition[] = state?.editions ?? [];
    const latest = editions.find(e => !isArchive(e)) ?? editions[0] ?? null;
    const todays = editions.find(e => e.editionDate === day) ?? null;
    const base = { feedId: f.id, label: f.label, minutes: null as number | null, next: null as string | null };
    if (todays) {
      const s = readingState(todays, reading);
      const status = s === 'read' ? 'Read' : s === 'updated' ? 'Updated since read' : s === 'started' ? 'Started' : 'Unread';
      return { ...base, edition: todays, today: true, due: true, reading: s, status, tone: s === 'read' ? 'done' : null, minutes: readingMinutes(todays.markdownBody ?? '') };
    }
    const off = state && state.status !== 'ready' ? (state.status === 'offline' ? "You're offline" : "Couldn't reach Google Drive") : null;
    if (!runsOn(f.schedule, day)) {
      const next = dayLabel(nextRunDay(f.schedule, now));
      return { ...base, edition: latest, today: false, due: false, reading: null, status: `No edition today · next ${next}`, tone: null, next };
    }
    const flags = conformanceOf(editions, now).flags;
    const run = runsOf(f.id, editions, flags, now, 1, state?.refreshedAt ? Date.parse(state.refreshedAt) : null)[0];
    const status = off ?? (!state ? 'Loading…'
      : run?.state === 'upcoming' || run?.state === 'waiting' ? `Expected ${f.schedule.flexible ? 'around' : 'at'} ${f.schedule.at}`
        : run?.state === 'late' ? 'Late: not published yet'
          : run?.state === 'missing' ? 'Missing today'
            : run?.state === 'unchecked' ? 'Not checked with Drive since it was due'
              : run?.state === 'writing' ? 'Being written' : run?.state === 'incomplete' ? 'Imported incomplete' : 'Not published yet');
    const tone = off || run?.state === 'late' || run?.state === 'missing' || run?.state === 'incomplete' ? 'warn' : null;
    return { ...base, edition: latest, today: false, due: true, reading: null, status, tone };
  });
}

/** When this device last checked with Google Drive, as said on the page. */
export const checkedLine = (states: States, refreshing: boolean): string => {
  const at = FEEDS.map(f => states[f.id]?.refreshedAt).filter((x): x is string => !!x).sort().pop();
  if (refreshing) return 'Checking Google Drive…';
  if (!at) return 'Not checked with Google Drive on this device yet';
  const d = new Date(at);
  return `Drive checked on this device · ${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Paris' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}`;
};
