// ROUTINE V3.1, 1.1: at 10:00 on Tuesday 22 December 2026 in Paris, a habit at 11:00 and another activity at
// 21:00, nothing else starting between 10:00 and 11:00. Today's agenda, Routine, This week's Timeline, Day and
// Week find the 11:00 one, and Up next says 11:00. Made-up activities only.
// The days are Paris days: the clocks of the tests are Paris clocks, whatever the machine's.
(globalThis as unknown as { process: { env: Record<string, string> } }).process.env.TZ = 'Europe/Paris';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { CalendarScreen } from '../calendar/CalendarScreen';
import { agendaFor } from './agenda';
import { upcoming, inProgress, withSetAside, withDayExceptions, exceptionFor, clearDayException, leadHabit } from './day';
import { buildCompletionIndex, resolveActivity, activitiesForDay, setCompletion, dayProgressFromRows } from '../routine/engine';
import { makeOverrideKey } from '../helpers/calendar-utils';
import type { RoutineActivity } from '../routine/model';
import { parseICS } from '../helpers/ics-parser';

const base = { group: 'g', schedule: { type: 'daily' }, required: true, status: 'active' } as const;
const ACTIVITIES = [
  { ...base, id: 'focus-22', title: 'Focus session', category: 'work', calendarCategory: 'focus', surface: 'calendar', timing: { type: 'fixed', start: '08:45', durationMin: 120 }, order: 1 },
  { ...base, id: 'stack-22', title: 'Morning stack', category: 'nourishment', calendarCategory: 'supplement', surface: 'both', timing: { type: 'fixed', start: '11:00', durationMin: 10 }, order: 2 },
  { ...base, id: 'evening-22', title: 'Evening plan', category: 'work', calendarCategory: 'planning', surface: 'calendar', timing: { type: 'fixed', start: '21:00', durationMin: 10 }, order: 3 },
  { ...base, id: 'plank-22', title: 'Plank', category: 'body', surface: 'routine', timing: { type: 'flexible' }, order: 4 },
] as unknown as RoutineActivity[];
const TUESDAY_10 = new Date('2026-12-22T09:00:00.000Z');
const TUESDAY = '2026-12-22';
const at = (iso: string) => new Date(iso);
const minutes = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** The agenda's timed habits and its next activity, as a person reads them. */
const agendaAt = (data: Record<string, unknown>, now: Date, feeds = {}) => {
  const items = agendaFor(data as never, now, feeds, { work: false });
  const asTimed = items.map(i => ({ ...i, startMin: i.start, completed: i.done, allDay: i.start === null }));
  return { items, next: upcoming(asTimed, minutes(now))[0] ?? null };
};

describe('one reading of the day', () => {
  it('finds the 11:00 habit and announces it next at 10:00', () => {
    const { items, next } = agendaAt({ routineActivities: ACTIVITIES }, TUESDAY_10);
    expect(items.map(i => [i.id, i.start])).toEqual([['routine-focus-22', 525], ['routine-stack-22', 660], ['routine-evening-22', 1260]]);
    expect(next?.id).toBe('routine-stack-22');
    // The activity in progress (08:45 to 10:45) is not "next".
    expect(inProgress(items.map(i => ({ ...i, startMin: i.start })), 600).map(i => i.id)).toEqual(['routine-focus-22']);
  });

  it('was the cause: the Plan rule left supplements out of Up next and said 21:00', () => {
    const { items } = agendaAt({ routineActivities: ACTIVITIES }, TUESDAY_10);
    const legacy = items.filter(i => (i.start as number) > 600 && !i.done && !['supplement', 'elsewhere'].includes(ACTIVITIES.find(a => `routine-${a.id}` === i.id)?.calendarCategory || ''));
    expect(legacy[0].start).toBe(1260);
  });

  it('after a tick the habit stays in the day, done, and 21:00 comes next; after the untick 11:00 again', () => {
    const ticked = setCompletion([], 'stack-22', TUESDAY, 'done');
    const a = agendaAt({ routineActivities: ACTIVITIES, progressLog: ticked }, TUESDAY_10);
    expect(a.items.find(i => i.id === 'routine-stack-22')?.done).toBe(true);
    expect(a.next?.start).toBe(1260);
    const b = agendaAt({ routineActivities: ACTIVITIES, progressLog: [] }, TUESDAY_10);
    expect(b.next?.start).toBe(660);
  });

  it('a habit set aside in Routine leaves the agenda and Up next, and Routine keeps it as set aside', () => {
    const log = setCompletion([], 'stack-22', TUESDAY, 'skipped');
    const a = agendaAt({ routineActivities: ACTIVITIES, progressLog: log }, TUESDAY_10);
    expect(a.items.map(i => i.id)).not.toContain('routine-stack-22');
    expect(a.next?.start).toBe(1260);
    expect(withSetAside({}, log)[makeOverrideKey('stack-22', new Date(2026, 11, 22))]).toEqual({ type: 'skip' });
  });

  it("This week's exceptions of the day count in Routine too: skipped, moved away, a new time", () => {
    const index = buildCompletionIndex([]);
    const rows = () => activitiesForDay(ACTIVITIES, TUESDAY, 'routine').map(a => resolveActivity(a, index, TUESDAY));
    const key = makeOverrideKey('stack-22', new Date(2026, 11, 22));
    const skipped = withDayExceptions(rows(), TUESDAY, { [key]: { type: 'skip' } }, index);
    expect(skipped.find(r => r.activity.id === 'stack-22')).toMatchObject({ skipped: true, counts: false, done: false });
    expect(dayProgressFromRows(skipped).total).toBe(1);
    expect(exceptionFor('stack-22', TUESDAY, { [key]: { type: 'move', moveToDate: '2026-12-23' } }, index)).toEqual({ setAside: true, movedTo: '2026-12-23' });
    const moved = withDayExceptions(rows(), TUESDAY, { [key]: { type: 'edit', start: '11:30' } }, index);
    expect(moved.find(r => r.activity.id === 'stack-22')?.activity.timing).toMatchObject({ start: '11:30' });
    // And the agenda says the same new time.
    expect(agendaAt({ routineActivities: ACTIVITIES, overrides: { [key]: { type: 'edit', start: '11:30' } } }, TUESDAY_10).next?.start).toBe(690);
    // Done stays done whatever the day's exception.
    const doneIndex = buildCompletionIndex(setCompletion([], 'stack-22', TUESDAY, 'done'));
    const doneRows = activitiesForDay(ACTIVITIES, TUESDAY, 'routine').map(a => resolveActivity(a, doneIndex, TUESDAY));
    expect(withDayExceptions(doneRows, TUESDAY, { [key]: { type: 'skip' } }, doneIndex).find(r => r.activity.id === 'stack-22')?.done).toBe(true);
  });

  it('a habit without a time is never in the agenda nor next', () => {
    const { items } = agendaAt({ routineActivities: ACTIVITIES }, TUESDAY_10);
    expect(items.some(i => i.title === 'Plank')).toBe(false);
  });

  it('a Household appointment before 11:00 comes first; one at the same minute in progress is not next', () => {
    const ics = parseICS(['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:hh-22', 'SUMMARY:School meeting', 'DTSTART:20261222T093000Z', 'DTEND:20261222T100000Z', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'));
    const feeds = { household: { events: ics, lastFetched: new Date(), error: '' } };
    const { next } = agendaAt({ routineActivities: ACTIVITIES }, TUESDAY_10, feeds);
    expect([next?.source, next?.start]).toEqual(['Household', 630]);
    const later = agendaAt({ routineActivities: ACTIVITIES }, at('2026-12-22T09:30:00.000Z'), feeds);
    expect(later.next?.start).toBe(660);
  });

  it('at midnight the new day starts with its own occurrences, once each', () => {
    const late = agendaAt({ routineActivities: ACTIVITIES }, at('2026-12-22T22:59:00.000Z'));
    expect(late.next).toBeNull();
    const after = agendaAt({ routineActivities: ACTIVITIES }, at('2026-12-22T23:00:00.000Z'));
    expect(after.items.map(i => i.id)).toEqual(['routine-focus-22', 'routine-stack-22', 'routine-evening-22']);
    expect(after.next?.start).toBe(525);
  });

  it('on the days the clocks change in Paris, 11:00 is still 11:00 and the day keys still meet', () => {
    for (const [iso, day] of [['2027-03-28T08:00:00.000Z', '2027-03-28'], ['2026-10-25T09:00:00.000Z', '2026-10-25']] as const) {
      const now = at(iso);           // 10:00 in Paris both days (CEST after the change in March, CET after October's)
      expect(minutes(now)).toBe(600);
      const log = setCompletion([], 'stack-22', day, 'done');
      const a = agendaAt({ routineActivities: ACTIVITIES, progressLog: log }, now);
      expect(a.items.find(i => i.id === 'routine-stack-22')).toMatchObject({ start: 660, done: true });
      expect(a.next?.start).toBe(1260);
      const aside = agendaAt({ routineActivities: ACTIVITIES, progressLog: setCompletion([], 'stack-22', day, 'skipped') }, now);
      expect(aside.items.some(i => i.id === 'routine-stack-22')).toBe(false);
    }
  });
});

describe('This week (V3) at 10:00', () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });
  // A phone, 390 px wide: the media queries the screen asks answered for that width.
  const phone = (q: string) => {
    const min = /min-width:\s*(\d+)/.exec(q), max = /max-width:\s*(\d+)/.exec(q);
    const matches = (!min || 390 >= Number(min[1])) && (!max || 390 <= Number(max[1]));
    return { matches, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } as unknown as MediaQueryList;
  };
  const open = (data: Record<string, unknown>) => {
    window.matchMedia = phone;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TUESDAY_10);
    const noop = () => {};
    render(<CalendarScreen data={{ routineActivities: ACTIVITIES, overrides: {}, progressLog: [], weather: { source: 'declined' }, ...data } as never} saving={false} lastSyncedAt={null} error={null}
      onReload={noop} onSignOut={noop} onPersist={noop} onOpenPractice={noop} onOpenModules={noop} onOpenIntake={noop} onOpenCreate={noop}
      pendingCalAction={null} onClearPendingAction={noop} v3={{ onSettings: noop, onReview: noop, onInbox: noop }} />);
  };
  const timeline = () => [...document.querySelectorAll('.ag-item')].map(el => (el as HTMLElement).textContent || '');

  it('the Timeline has the 11:00 habit and Up next says 11:00', () => {
    open({});
    act(() => { screen.getByRole('button', { name: 'Timeline' }).click(); });
    expect(timeline().some(t => t.startsWith('11:00') && t.includes('Morning stack'))).toBe(true);
    const next = within(screen.getByRole('region', { name: 'Up next' }));
    expect(next.getByText(/Morning stack/)).toBeInTheDocument();
    expect(next.getByText(/^11:00/)).toBeInTheDocument();
  });

  it('with Routine hidden by its chip, Up next names what is shown and says what the filter hides', () => {
    open({});
    // The calendars' chips are under the week; what they hide stays hidden in the Timeline.
    act(() => { screen.getByRole('button', { name: 'Week' }).click(); });
    act(() => { screen.getByRole('button', { name: /^Routine/ }).click(); });
    act(() => { screen.getByRole('button', { name: 'Timeline' }).click(); });
    expect(timeline().some(t => t.includes('Morning stack'))).toBe(false);
    expect(screen.getByText(/Routine is hidden here by your filter/)).toBeInTheDocument();
    const next = within(screen.getByRole('region', { name: 'Up next' }));
    expect(next.getByText('Nothing else scheduled today.')).toBeInTheDocument();
    expect(next.getByRole('note')).toHaveTextContent('Hidden by your filters: Routine');
  });
});

describe('a habit in parts', () => {
  const stack = { ...ACTIVITIES[1], children: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] } as unknown as RoutineActivity;
  const acts = [ACTIVITIES[0], stack, ACTIVITIES[2]];
  it('is done in the agenda when its parts are, as Routine counts it, and 21:00 comes next', () => {
    let log = setCompletion([], 'stack-22/a', TUESDAY, 'done');
    expect(agendaAt({ routineActivities: acts, progressLog: log }, TUESDAY_10).next?.start).toBe(660);
    log = setCompletion(log, 'stack-22/b', TUESDAY, 'done');
    const a = agendaAt({ routineActivities: acts, progressLog: log }, TUESDAY_10);
    expect(a.items.find(i => i.id === 'routine-stack-22')?.done).toBe(true);
    expect(a.next?.start).toBe(1260);
  });
});

describe('a tap that brings back an occurrence This week had set aside', () => {
  it('removes that day\'s skip or move, nothing else', () => {
    const key = makeOverrideKey('stack-22', new Date(2026, 11, 22));
    const other = makeOverrideKey('stack-22', new Date(2026, 11, 23));
    const d = { overrides: { [key]: { type: 'skip' }, [other]: { type: 'skip' } } };
    expect(Object.keys(clearDayException(d, 'stack-22', TUESDAY).overrides)).toEqual([other]);
    const edited = { overrides: { [key]: { type: 'edit', start: '11:30' } } };
    expect(clearDayException(edited, 'stack-22', TUESDAY)).toBe(edited);
  });
});

describe("Today's lead habit", () => {
  const index = buildCompletionIndex([]);
  const rowsAt = (log: unknown[] = []) => { const ix = buildCompletionIndex(log); return activitiesForDay(ACTIVITIES, TUESDAY, 'routine').map(a => resolveActivity(a, ix, TUESDAY)); };
  it('is the next timed habit at 10:00, not an appointment, not the untimed one before it', () => {
    expect(leadHabit(rowsAt(), 600)).toMatchObject({ when: 'next', at: '11:00', row: { activity: { id: 'stack-22' } } });
  });
  it('is in progress at 11:05, due after its slot, and the first untimed one once it is done', () => {
    expect(leadHabit(rowsAt(), 665)?.when).toBe('now');
    expect(leadHabit(rowsAt(), 700)).toMatchObject({ when: 'due', row: { activity: { id: 'stack-22' } } });
    expect(leadHabit(rowsAt(setCompletion([], 'stack-22', TUESDAY, 'done')), 700)).toMatchObject({ when: 'todo', row: { activity: { id: 'plank-22' } } });
    expect(index.size).toBe(0);
  });
  it('is nothing when everything is done or set aside', () => {
    const log = setCompletion(setCompletion([], 'stack-22', TUESDAY, 'done'), 'plank-22', TUESDAY, 'skipped');
    expect(leadHabit(rowsAt(log), 700)).toBeNull();
  });
});
