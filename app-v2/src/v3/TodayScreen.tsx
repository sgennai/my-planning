// V3 Today, the Routine dashboard grown into the home (PRODUIT, "Today et Routine"): today's focus (the
// daily lesson, prepared, never timed), the three briefings, the routine and the agenda. The routine card uses
// the Routine engine as the dashboard does: the day's progress, the week's regularity, sets, optional
// activities; a simple habit is ticked and unticked with one tap, a set keeps its Undo, and opening a
// lesson, a brief or a link ticks nothing. The full dashboard (photos, timers, links, the editor) is one tap
// away. Days are Paris days, across the clock changes. Today keeps the day plans as the dashboard does.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  buildCompletionIndex, resolveActivity, activitiesForDay, dayProgressFromRows, weekProgress, toggleActivity, setSetCount,
  type ResolvedActivity,
} from '../routine/engine';
import type { RoutineActivity } from '../routine/model';
import { withDayPlans } from '../routine/day-plan';
import { ActivityIcon } from '../routine/activity-icons';
import { iconFor } from '../routine/photo-manifest';
import { dayKeyOf, type DayKey } from '../routine/dates';
import { useClock } from '../ui/useClock';
import { IconSun, IconMoon } from '../ui/icons';
import { LessonPanel } from '../coaching/LessonPanel';
import { useCalendarFeeds, useShownOnDevice, agendaFor, clock, lasting } from './agenda';
import { withDayExceptions, clearDayException, leadHabit } from './day';
import { AccountMenu, type MenuActions } from './Shell';
import { syncLine, type SyncState } from './sync-line';
import { IconArrowRight, IconChevronDown, IconMenu, IconPlus, IconCoaching, IconCheckCircle } from './icons';
import type { FeedId } from '../intelligence/feeds';
import type { Route } from './routes';
import './today.css';

const BriefingsCard = lazy(() => import('./BriefingsCard'));
const BRIEFINGS_HABIT = 'ra-chatgpt-tasks';
const EMPTY: unknown[] = [];

type Data = Record<string, unknown> & {
  routineActivities?: RoutineActivity[];
  progressLog?: unknown[];
  content?: unknown[];
  calendars?: Record<string, string>;
};

const parisMinutes = (d: Date) => { const [h, m] = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Paris' }).format(d).split(':').map(Number); return h * 60 + m; };
const parisHour = (d: Date) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Paris' }).format(d));
const greeting = (d: Date) => { const h = parisHour(d); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const longDate = (d: Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).format(d);
const WEEK_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

interface Props {
  data: Data;
  onPersist: (mutator: (d: Data) => Data) => unknown;
  onRoute: (r: Route) => void;
  onOpenBriefing: (feedId: FeedId, driveFileId: string | null) => void;
  onInbox: () => void;
  wide: boolean;
  dark: boolean;
  sync: SyncState;
  actions: MenuActions;
  /** Settings on a calendar's page (Personal set up, a calendar that couldn't be read). */
  onCalendarSettings: (k: 'personal' | 'household' | 'work') => void;
}

/** A habit's tile takes its category's tone, as on the design board, each of the six with its own (V3.1). */
const TONE: Partial<Record<string, string>> = {
  nourishment: 'var(--v3-amber)', body: 'var(--v3-sky)', recovery: 'var(--v3-success)', mind: 'var(--v3-accent)',
  work: 'var(--v3-slate)', open: 'var(--v3-teal)',
};
const CATEGORY_NAME: Record<string, string> = { nourishment: 'Nourishment', body: 'Body', recovery: 'Recovery', mind: 'Mind', work: 'Work', open: 'Open' };
const PHONE = '(max-width: 760px)';
function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => { const m = window.matchMedia(PHONE); const f = () => setPhone(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return phone;
}

export function TodayScreen({ data, onPersist, onRoute, onOpenBriefing, onInbox, wide, dark, sync, actions, onCalendarSettings }: Props) {
  const minute = useClock(60_000);
  const now = useMemo(() => new Date(minute), [minute]);
  const today: DayKey = dayKeyOf(now);
  const activities = (data.routineActivities || EMPTY) as RoutineActivity[];
  const log = (data.progressLog || EMPTY) as unknown[];
  const index = useMemo(() => buildCompletionIndex(log), [log]);
  const [lesson, setLesson] = useState(false);
  const [menu, setMenu] = useState(false);

  // Today's plan, kept for reporting as the dashboard keeps it (day-plan.ts).
  useEffect(() => {
    if (withDayPlans(log, activities, today) === log) return;
    onPersist(current => {
      const currentLog = (current.progressLog || EMPTY) as unknown[];
      const next = withDayPlans(currentLog, (current.routineActivities || EMPTY) as RoutineActivity[], today);
      return next === currentLog ? current : { ...current, progressLog: next, lastModified: new Date().toISOString() };
    });
  }, [log, activities, today, onPersist]);

  // This week's exceptions for the day count here as they do in the agenda (day.ts).
  const overrides = data.overrides as Parameters<typeof withDayExceptions>[2];
  const rows: ResolvedActivity[] = useMemo(() => {
    const all = withDayExceptions(activitiesForDay(activities, today, 'routine').map(a => resolveActivity(a, index, today)), today, overrides, index);
    return [...all.filter(r => r.activity.required !== false), ...all.filter(r => r.activity.required === false)];
  }, [activities, index, today, overrides]);
  const progress = useMemo(() => dayProgressFromRows(rows), [rows]);
  const week = useMemo(() => weekProgress(activities, index, today, today), [activities, index, today]);

  const toggle = useCallback((a: RoutineActivity) => {
    onPersist(current => {
      const currentLog = (current.progressLog || EMPTY) as unknown[];
      return clearDayException({ ...current, progressLog: toggleActivity(currentLog, a, today, buildCompletionIndex(currentLog)), lastModified: new Date().toISOString() }, a.id, today);
    });
  }, [onPersist, today]);

  // A set's tap, with its Undo for five seconds (as on the dashboard).
  const [setNote, setSetNote] = useState<{ a: RoutineActivity; undoTo: number; text: string; key: number } | null>(null);
  useEffect(() => { if (!setNote) return; const t = setTimeout(() => setSetNote(null), 5000); return () => clearTimeout(t); }, [setNote]);
  const tap = (row: ResolvedActivity) => {
    toggle(row.activity);
    if (!row.sets) return;
    const after = row.done ? 0 : row.setsDone + 1;
    setSetNote({ a: row.activity, undoTo: row.done ? row.sets : row.setsDone, key: Date.now(), text: after === 0 ? 'Started again' : after === row.sets ? `All ${row.sets} sets done` : `Set ${after} of ${row.sets}` });
  };
  const undo = () => {
    if (!setNote) return;
    const { a, undoTo } = setNote;
    onPersist(current => {
      const currentLog = (current.progressLog || EMPTY) as unknown[];
      return { ...current, progressLog: setSetCount(currentLog, a, today, undoTo, buildCompletionIndex(currentLog)), lastModified: new Date().toISOString() };
    });
    setSetNote(null);
  };

  const habit = rows.find(r => r.activity.id === BRIEFINGS_HABIT);
  const line = syncLine(sync);
  const phone = usePhone();

  const hero = (
    <section className="v3t-hero" aria-labelledby="v3t-focus" style={{ '--v3t-photo': 'url(/routine/summit.webp)' } as CSSProperties}>
      <p className="v3t-eyebrow"><IconCoaching />Today's focus</p>
      <h2 id="v3t-focus" className="v3t-hero-title">Executive English</h2>
      <p className="v3t-hero-sub">Your adaptive lesson, in ChatGPT</p>
      <button type="button" className="v3-btn is-light" onClick={() => setLesson(true)}>Prepare lesson<IconArrowRight /></button>
    </section>
  );
  const briefs = (
    <Suspense key="briefs" fallback={<section className="v3-card v3t-briefs"><h2 className="v3-card-title">Daily briefings</h2><p className="v3-empty">Loading…</p></section>}>
      <BriefingsCard
        progressLog={log}
        habitDue={!!habit && !habit.done && !habit.skipped}
        onTickHabit={() => habit && toggle(habit.activity)}
        onOpen={onOpenBriefing}
      />
    </Suspense>
  );
  const agenda = <AgendaCard key="agenda" data={data} now={now} onWeek={() => onRoute('week')} onSettings={actions.onSettings} onCalendarSettings={onCalendarSettings} />;
  const routine = <RoutineCard key="routine" rows={rows} progress={progress} week={week.days} today={today} nowMin={parisMinutes(now)} onTap={tap} onOpen={() => onRoute('routine')} />;

  return (
    <div className="v3p v3t">
      <header className="v3p-head v3t-head">
        <div>
          <h1 className="v3p-title">{greeting(now)}</h1>
          <p className="v3p-sub">{longDate(now)}</p>
        </div>
        <div className="v3p-tools">
          <button type="button" className="v3-icon-btn" onClick={actions.onToggleTheme} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}>{dark ? <IconSun /> : <IconMoon />}</button>
          {!wide && (
            <>
              <button type="button" className={`v3-icon-btn${line.alert || sync.unsent ? ' has-dot' : ''}`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}
                aria-label={`Menu${line.alert ? ', sync needs a look' : sync.unsent ? ', changes waiting to sync' : ''}`}><IconMenu /></button>
              <AccountMenu open={menu} onClose={() => setMenu(false)} actions={actions} dark={dark} sync={sync} go={onRoute} anchor="top" />
            </>
          )}
          <button type="button" className="v3-btn is-primary v3t-add" onClick={onInbox} aria-label="Add to the Inbox"><IconPlus />{wide && <span>Add</span>}</button>
        </div>
      </header>

      {/* One reading order, the one you see: on a phone hero, Routine, briefings, agenda; wider, the focus,
          briefings and agenda in the first column and Routine beside them (V3.1). */}
      <div className={`v3t-grid${phone ? ' is-phone' : ''}`}>
        {phone ? (
          <>{hero}{routine}{briefs}{agenda}</>
        ) : (
          <>
            <div className="v3t-col">{hero}{briefs}{agenda}</div>
            <div className="v3t-col">{routine}</div>
          </>
        )}
      </div>

      {setNote && (
        <div className="v3t-toast" role="status" key={setNote.key}>
          <span>{setNote.a.title}: {setNote.text}</span>
          <button type="button" onClick={undo}>Undo</button>
        </div>
      )}
      {lesson && <LessonPanel onClose={() => setLesson(false)} />}
    </div>
  );
}

function Ring({ pct }: { pct: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <svg className="v3t-ring" viewBox="0 0 64 64" aria-hidden>
      <circle cx="32" cy="32" r={r} className="v3t-ring-track" />
      <circle cx="32" cy="32" r={r} className="v3t-ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform="rotate(-90 32 32)" />
      <text x="32" y="36.5" textAnchor="middle">{pct}%</text>
    </svg>
  );
}

function metaOf(row: ResolvedActivity): string | null {
  if (row.sets) return `${row.setsDone} of ${row.sets}`;
  if (row.children.length > 1 && row.childrenDone > 0 && !row.done) return `${row.childrenDone} of ${row.children.length}`;
  return null;
}

function RoutineCard({ rows, progress, week, today, nowMin, onTap, onOpen }: {
  rows: ResolvedActivity[]; progress: ReturnType<typeof dayProgressFromRows>; week: { key: string; completed: number; total: number; isFuture: boolean }[];
  today: DayKey; nowMin: number; onTap: (r: ResolvedActivity) => void; onOpen: () => void;
}) {
  const phone = usePhone();
  const [showDone, setShowDone] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const lead = useMemo(() => leadHabit(rows, nowMin), [rows, nowMin]);
  // The lead habit first, once: never listed again below it (V3.1).
  const pending = rows.filter(r => !r.done && !r.skipped && r !== lead?.row);
  const done = rows.filter(r => r.done || r.skipped);
  // A phone shows the lead and two more; the whole list, optional ones included, is one tap away.
  const compact = phone && !showAll;
  const shownPending = compact ? pending.filter(r => r.activity.required !== false).slice(0, 2) : pending;
  const hidden = pending.length - shownPending.length;
  const row = (r: ResolvedActivity, cls = '') => {
    const meta = metaOf(r);
    const optional = r.activity.required === false;
    const state = r.done ? 'Done' : r.skipped ? 'Set aside' : 'Not done';
    return (
      <li key={r.activity.id} className={`v3t-habit${r.done ? ' is-done' : ''}${cls}`}>
        <span className="v3t-habit-ico" style={{ '--t': TONE[r.activity.category] } as CSSProperties}>
          <ActivityIcon name={r.activity.icon} fallback={iconFor(r.activity)} /><span className="v3-vh">{CATEGORY_NAME[r.activity.category] || r.activity.category}</span>
        </span>
        <span className="v3t-habit-text">
          {cls && lead && <small className="v3t-lead-when">{lead.when === 'now' ? 'Now' : lead.when === 'next' ? 'Up next' : lead.when === 'due' ? 'Still to do' : 'Next'}{lead.at ? ` · ${lead.at}` : ''}</small>}
          <span>{r.activity.title}</span>
          {optional && <small>Optional</small>}
          {r.skipped && !r.done && <small>Set aside</small>}
        </span>
        {meta && <span className="v3t-habit-meta">{meta}</span>}
        <button
          type="button"
          className="v3t-check"
          aria-pressed={r.done}
          aria-label={`${r.activity.title}: ${state}${r.sets ? `, ${r.setsDone} of ${r.sets} sets` : ''}. ${r.sets && !r.done ? `Tap to log set ${r.setsDone + 1}.` : r.done ? 'Tap to untick.' : 'Tap to tick.'}`}
          onClick={() => onTap(r)}
        >
          {r.done ? <IconCheckCircle /> : <span className="v3t-circle" />}
        </button>
      </li>
    );
  };
  return (
    <section className="v3-card v3t-routine" aria-labelledby="v3t-routine-title">
      <div className="v3t-routine-head">
        <Ring pct={progress.pct} />
        <div className="v3t-routine-sum">
          <h2 className="v3-card-title" id="v3t-routine-title">Routine</h2>
          <p className="v3-muted">{progress.total ? `${progress.completed} of ${progress.total} completed` : 'Nothing required today'}{progress.optionalDone ? ` · ${progress.optionalDone} optional` : ''}</p>
        </div>
        <button type="button" className="v3-icon-btn v3t-open" onClick={onOpen} aria-label="Open the Routine dashboard"><IconArrowRight /></button>
      </div>
      <ol className="v3t-week" aria-label="This week">
        {week.map((d, i) => {
          const pct = d.total ? d.completed / d.total : 0;
          return (
            <li key={d.key} className={`${d.key === today ? 'is-today' : ''}${d.isFuture ? ' is-future' : ''}`}
              aria-label={`${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]}${d.key === today ? ', today' : ''}: ${d.isFuture ? 'to come' : `${d.completed} of ${d.total}`}`}>
              <span className="v3t-week-bar"><span style={{ height: `${d.isFuture ? 0 : Math.round(pct * 100)}%` }} /></span>
              <span aria-hidden>{WEEK_LETTERS[i]}</span>
            </li>
          );
        })}
      </ol>
      {lead ? (
        <ul className="v3-rows v3t-habits" aria-label="Up next in Routine">{row(lead.row, ' is-lead')}</ul>
      ) : <p className="v3-empty v3t-all">Everything required today is done.</p>}
      {shownPending.length > 0 && <ul className="v3-rows v3t-habits">{shownPending.map(r => row(r))}</ul>}
      {phone && (hidden > 0 || showAll) && (
        <button type="button" className="v3t-more is-all" aria-expanded={showAll} onClick={() => setShowAll(s => !s)}>
          {showAll ? 'Show fewer' : `Show all habits (${hidden} more${pending.some(r => r.activity.required === false) ? ', optional included' : ''})`}
          <IconChevronDown className={showAll ? 'is-open' : undefined} />
        </button>
      )}
      {done.length > 0 && (!phone || showAll) && (
        <>
          <button type="button" className="v3t-more" aria-expanded={showDone} onClick={() => setShowDone(s => !s)}>
            <IconChevronDown className={showDone ? 'is-open' : undefined} />{showDone ? 'Hide completed' : `Show completed (${done.length})`}
          </button>
          {showDone && <ul className="v3-rows v3t-habits">{done.map(r => row(r))}</ul>}
        </>
      )}
    </section>
  );
}

function AgendaCard({ data, now, onWeek, onSettings, onCalendarSettings }: {
  data: Data; now: Date; onWeek: () => void; onSettings: () => void; onCalendarSettings: Props['onCalendarSettings'];
}) {
  const feeds = useCalendarFeeds(data.calendars, data.content);
  const onDevice = useShownOnDevice();
  const items = useMemo(() => agendaFor(data as never, now, feeds.cache, { ...onDevice, personalColor: feeds.personal?.color }), [data, now, feeds.cache, onDevice, feeds.personal]);
  const failed = (['household', 'personal'] as const).filter(k => feeds.cache[k]?.error && onDevice[k]);
  const shown = items.slice(0, 7);
  return (
    <section className="v3-card v3t-agenda" aria-labelledby="v3t-agenda-title">
      <div className="v3-card-head">
        <h2 className="v3-card-title" id="v3t-agenda-title">Agenda</h2>
        <button type="button" className="v3-link" onClick={onWeek}>This week</button>
      </div>
      {shown.length ? (
        <ul className="v3-rows">
          {shown.map(it => (
            <li key={it.id} className={`v3t-event${it.done ? ' is-done' : ''}`}>
              <span className="v3t-event-time">{it.start === null ? 'All day' : clock(it.start)}</span>
              <span className="v3t-event-bar" style={{ background: it.color }} aria-hidden />
              <span className="v3t-event-text"><b>{it.title}</b><small>{it.source}{it.duration ? ` · ${lasting(it.duration)}` : ''}{it.done ? ' · done' : ''}</small></span>
            </li>
          ))}
        </ul>
      ) : <p className="v3-empty">Nothing scheduled today.</p>}
      {items.length > shown.length && <button type="button" className="v3-link" onClick={onWeek}>{items.length - shown.length} more in This week</button>}
      {failed.map(k => (
        <p key={k} className="v3-note is-warn" role="status">
          {k === 'household' ? 'Household' : 'Personal'} calendar couldn't be refreshed{feeds.cache[k]?.lastFetched ? ` · as of ${feeds.cache[k]!.lastFetched.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}.{' '}
          <button type="button" className="v3-link" onClick={() => onCalendarSettings(k)}>Check in Settings</button>
        </p>
      ))}
      {!feeds.configured.proxy ? (
        <p className="v3-note">Calendars are set up in Settings. <button type="button" className="v3-link" onClick={onSettings}>Open Settings</button></p>
      ) : !feeds.configured.personal && (
        <button type="button" className="v3-link" onClick={() => onCalendarSettings('personal')}>Set up your personal calendar</button>
      )}
    </section>
  );
}
