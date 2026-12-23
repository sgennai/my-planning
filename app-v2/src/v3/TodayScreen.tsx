// V3 Today, the Routine dashboard grown into the home (PRODUIT, "Today et Routine"): today's focus (the
// daily lesson, prepared, never timed), the three briefings, the routine and the agenda. The routine card uses
// the Routine engine as the dashboard does: the day's progress, the week's regularity, sets, optional
// activities; a simple habit is ticked and unticked with one tap, a set keeps its Undo, and opening a
// lesson, a brief or a link ticks nothing. The full dashboard (photos, timers, links, the editor) is one tap
// away. Days are Paris days, across the clock changes. Today keeps the day plans as the dashboard does.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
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
import { useCalendarFeeds, useWorkShown, agendaFor, clock, lasting, withPersonal } from './agenda';
import { AccountMenu, type MenuActions } from './Shell';
import { syncLine, type SyncState } from './sync-line';
import { IconArrowRight, IconChevronDown, IconMenu, IconPlus, IconCoaching, IconCheckCircle } from './icons';
import { Panel } from '../coaching/parts';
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
}

/** A habit's tile takes its category's tone, as on the design board; the others keep the accent. */
const TONE: Partial<Record<string, string>> = {
  nourishment: 'var(--v3-amber)', body: 'var(--v3-sky)', recovery: 'var(--v3-success)', mind: 'var(--v3-accent)',
};

export function TodayScreen({ data, onPersist, onRoute, onOpenBriefing, onInbox, wide, dark, sync, actions }: Props) {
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

  const rows: ResolvedActivity[] = useMemo(() => {
    const all = activitiesForDay(activities, today, 'routine').map(a => resolveActivity(a, index, today));
    return [...all.filter(r => r.activity.required !== false), ...all.filter(r => r.activity.required === false)];
  }, [activities, index, today]);
  const progress = useMemo(() => dayProgressFromRows(rows), [rows]);
  const week = useMemo(() => weekProgress(activities, index, today, today), [activities, index, today]);

  const toggle = useCallback((a: RoutineActivity) => {
    onPersist(current => {
      const currentLog = (current.progressLog || EMPTY) as unknown[];
      return { ...current, progressLog: toggleActivity(currentLog, a, today, buildCompletionIndex(currentLog)), lastModified: new Date().toISOString() };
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

      <div className="v3t-grid">
        <div className="v3t-col">
          <section className="v3t-hero" aria-labelledby="v3t-focus" style={{ '--v3t-photo': 'url(/routine/summit.webp)' } as CSSProperties}>
            <p className="v3t-eyebrow"><IconCoaching />Today's focus</p>
            <h2 id="v3t-focus" className="v3t-hero-title">Executive English</h2>
            <p className="v3t-hero-sub">Your adaptive lesson, in ChatGPT</p>
            <button type="button" className="v3-btn is-light" onClick={() => setLesson(true)}>Prepare lesson<IconArrowRight /></button>
          </section>
          <Suspense fallback={<section className="v3-card v3t-briefs"><h2 className="v3-card-title">Daily briefings</h2><p className="v3-empty">Loading…</p></section>}>
            <BriefingsCard
              progressLog={log}
              habitDue={!!habit && !habit.done && !habit.skipped}
              onTickHabit={() => habit && toggle(habit.activity)}
              onOpen={onOpenBriefing}
            />
          </Suspense>
        </div>
        <div className="v3t-col">
          <RoutineCard rows={rows} progress={progress} week={week.days} today={today} onTap={tap} onOpen={() => onRoute('routine')} />
          <AgendaCard data={data} now={now} onPersist={onPersist} onWeek={() => onRoute('week')} onSettings={actions.onSettings} />
        </div>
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

function RoutineCard({ rows, progress, week, today, onTap, onOpen }: {
  rows: ResolvedActivity[]; progress: ReturnType<typeof dayProgressFromRows>; week: { key: string; completed: number; total: number; isFuture: boolean }[];
  today: DayKey; onTap: (r: ResolvedActivity) => void; onOpen: () => void;
}) {
  const [showDone, setShowDone] = useState(false);
  const pending = rows.filter(r => !r.done && !r.skipped);
  const done = rows.filter(r => r.done || r.skipped);
  const row = (r: ResolvedActivity) => {
    const meta = metaOf(r);
    const optional = r.activity.required === false;
    const state = r.done ? 'Done' : r.skipped ? 'Set aside' : 'Not done';
    return (
      <li key={r.activity.id} className={`v3t-habit${r.done ? ' is-done' : ''}`}>
        <span className="v3t-habit-ico" style={{ '--t': TONE[r.activity.category] } as CSSProperties} aria-hidden><ActivityIcon name={r.activity.icon} fallback={iconFor(r.activity)} /></span>
        <span className="v3t-habit-text">
          <span>{r.activity.title}</span>
          {optional && <small>Optional</small>}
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
      {pending.length ? <ul className="v3-rows v3t-habits">{pending.map(row)}</ul> : <p className="v3-empty v3t-all">Everything required today is done.</p>}
      {done.length > 0 && (
        <>
          <button type="button" className="v3t-more" aria-expanded={showDone} onClick={() => setShowDone(s => !s)}>
            <IconChevronDown className={showDone ? 'is-open' : undefined} />{showDone ? 'Hide completed' : `Show completed (${done.length})`}
          </button>
          {showDone && <ul className="v3-rows v3t-habits">{done.map(row)}</ul>}
        </>
      )}
    </section>
  );
}

function AgendaCard({ data, now, onPersist, onWeek, onSettings }: {
  data: Data; now: Date; onPersist: Props['onPersist']; onWeek: () => void; onSettings: () => void;
}) {
  const feeds = useCalendarFeeds(data.calendars, data.content);
  const work = useWorkShown();
  const items = useMemo(() => agendaFor(data as never, now, feeds.cache, { work, personalColor: feeds.personal?.color }), [data, now, feeds.cache, work, feeds.personal]);
  const [adding, setAdding] = useState(false);
  const failed = (['household', 'personal'] as const).filter(k => feeds.cache[k]?.error);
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
          {k === 'household' ? 'Household' : 'Personal'} calendar couldn't be refreshed{feeds.cache[k]?.lastFetched ? ` · as of ${feeds.cache[k]!.lastFetched.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}.
        </p>
      ))}
      {!feeds.configured.proxy ? (
        <p className="v3-note">Calendars are set up in Settings. <button type="button" className="v3-link" onClick={onSettings}>Open Settings</button></p>
      ) : !feeds.configured.personal && (
        <button type="button" className="v3-link" onClick={() => setAdding(true)}>Set up your personal calendar</button>
      )}
      {adding && <PersonalCalendarPanel onClose={() => setAdding(false)} onSave={url => { onPersist(d => ({ ...d, content: withPersonal(d.content as unknown[], url), lastModified: new Date().toISOString() })); setAdding(false); }} />}
    </section>
  );
}

function PersonalCalendarPanel({ onClose, onSave }: { onClose: () => void; onSave: (url: string) => void }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const field = useRef<HTMLInputElement | null>(null);
  const save = () => {
    const v = url.trim();
    if (!/^(https|webcal):\/\//i.test(v)) { setError('Paste the calendar\'s private address (iCal, https or webcal).'); field.current?.focus(); return; }
    onSave(v.replace(/^webcal:/i, 'https:'));
  };
  return (
    <Panel eyebrow="This week" title="Personal calendar" onClose={onClose}>
      <p className="v3c-meta">Its events show in Today and This week, beside Household. Work stays hidden unless you show it in This week. Your Todoist tasks are not a calendar and never show here.</p>
      <label className="v3c-label" htmlFor="v3t-personal">Calendar address (iCal)</label>
      <input id="v3t-personal" ref={field} className="v3c-field" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
        placeholder="https://…/basic.ics" value={url} onChange={e => { setUrl(e.target.value); setError(''); }} aria-invalid={!!error || undefined} aria-describedby="v3t-personal-help" />
      <p className={`v3c-help${error ? ' is-error' : ''}`} id="v3t-personal-help">{error || 'Read through the calendar proxy, like your other calendars. It syncs to your devices.'}</p>
      <div className="v3c-row">
        <button type="button" className="v3c-btn is-primary" onClick={save}>Save calendar</button>
        <button type="button" className="v3c-btn" onClick={onClose}>Cancel</button>
      </div>
    </Panel>
  );
}
