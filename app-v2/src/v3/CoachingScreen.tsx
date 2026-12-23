// V3 Coaching (PRODUIT, "Coaching"): the daily lesson, prepared for the ChatGPT project and never timed; the
// drills under way on this device; and every correction kept, whatever became of its takeaway or its source,
// with its history, the retest dates you chose, and what changed on two devices. Unlinking from Interview
// Prep, archiving and deleting are three different things: the first two are new revisions (nothing lost),
// deleting removes that correction's saves only, after asking. Nothing here writes to a takeaway, the meeting
// kit, Interview Prep, a lesson or a habit.
import { useMemo, useState } from 'react';
import { LessonPanel } from '../coaching/LessonPanel';
import { holdSpot } from '../coaching/hold-spot';
import {
  attemptsOf, correctionsIn, historyOf, interviewOptions, findOption, longDay, revise, withCorrection, withoutAttempt, refLabel, keepHead,
  type Attempt, type CorrectionRecord,
} from '../coaching/corrections';
import { readDraft } from '../coaching/drafts';
import { savedOf, originOf, isFromArticle, type SavedInsight } from '../intelligence/saved';
import { listTextOf } from '../intelligence/notebook';
import { roleInfo } from '../intelligence/kit';
import { generateId } from '../ui/helpers';
import { dayKeyOf, dayNameShort, formatDayCompact } from '../routine/dates';
import { IconArrowRight, IconChevronDown } from './icons';
import { IconCoaching } from './icons';
import type { FeedId } from '../intelligence/feeds';
import type { Route } from './routes';
import '../coaching/coaching.css';
import './coaching-page.css';

type Data = { content?: unknown[]; practiceItems?: unknown[]; stories?: unknown[] };
type Persist = (mutator: (d: Data & Record<string, unknown>) => Data & Record<string, unknown>) => unknown;
type Filter = 'all' | 'retest' | 'conflict' | 'archived';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'retest', label: 'To retest' }, { id: 'conflict', label: 'Changed on two devices' }, { id: 'archived', label: 'Archived' },
];
const dayText = (d: string) => `${dayNameShort(d)} ${formatDayCompact(d)}`;

export function CoachingScreen({ data, onPersist, onRoute, onOpenBriefing, onOpenArticle }: {
  data: Data; onPersist: Persist; onRoute: (r: Route) => void; onOpenBriefing: (feedId: FeedId, edition: string | null, section?: string | null) => void;
  /** An article in Articles, at the passage when its place was kept (V3.1). */
  onOpenArticle: (target: { bookmarkId: number; annotationId: string | null; anchor: unknown }) => void;
}) {
  const [lesson, setLesson] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const saved = useMemo(() => savedOf(data.content), [data.content]);
  const records = useMemo(() => correctionsIn(data.content), [data.content]);
  const attempts = useMemo(() => attemptsOf(records), [records]);
  const options = useMemo(() => interviewOptions(data.practiceItems, data.stories), [data.practiceItems, data.stories]);
  const today = dayKeyOf(new Date());
  // Drills begun on this device and not yet logged.
  const drafts = saved.map(s => ({ item: s, draft: readDraft(s.id) })).filter(x => x.draft);

  const shown = attempts.filter(a =>
    filter === 'archived' ? !!a.latest.archived
      : a.latest.archived ? false
        : filter === 'retest' ? !!a.latest.retestOn
          : filter === 'conflict' ? a.conflict : true)
    .sort((a, b) => (filter === 'retest' ? (a.latest.retestOn ?? '').localeCompare(b.latest.retestOn ?? '') : 0));
  const write = (f: (c: unknown[] | undefined) => unknown[]) => onPersist(d => ({ ...d, content: f(d.content), lastModified: new Date().toISOString() }));

  return (
    <div className="v3p v3co">
      <header className="v3p-head"><div><h1 className="v3p-title">Coaching</h1><p className="v3p-sub">Your English lesson stays in ChatGPT. Drills from what you kept, and the corrections you keep from them, are here.</p></div></header>

      <section className="v3co-lesson" aria-labelledby="v3co-lesson">
        <span className="v3co-lesson-ico" aria-hidden><IconCoaching /></span>
        <div className="v3co-lesson-text">
          <h2 id="v3co-lesson" className="v3-card-title">Executive English</h2>
          <p className="v3-muted">Today's lesson, in the Executive English &amp; Verbal Mastery project.</p>
        </div>
        <button type="button" className="v3-btn is-primary" onClick={() => setLesson(true)}>Prepare lesson<IconArrowRight /></button>
      </section>

      {drafts.length > 0 && (
        <section className="v3-card v3co-drafts" aria-labelledby="v3co-drafts">
          <h2 className="v3-card-title" id="v3co-drafts">Drills in progress</h2>
          <ul className="v3-rows">
            {drafts.map(({ item, draft }) => (
              <li key={item.id} className="v3co-draft">
                <span><b>{listTextOf(item)}</b><small>{roleInfo(draft!.role).label} · {draft!.step === 'return' ? 'logging your return' : 'ready to copy'} · on this device</small></span>
                <button type="button" className="v3-btn" onClick={() => onRoute('takeaways')}>Resume in Takeaways</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="v3co-corrections" className="v3co-corrections">
        <div className="v3-card-head">
          <h2 className="v3-card-title" id="v3co-corrections">Corrections</h2>
          <button type="button" className="v3-link" onClick={() => onRoute('takeaways')}>Start a drill from a takeaway</button>
        </div>
        <div className="v3-chips" role="group" aria-label="Show">
          {FILTERS.map(f => <button key={f.id} type="button" className="v3-chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}
        </div>
        {shown.length ? (
          <ul className="v3co-list">
            {shown.map(a => (
              <CorrectionCard key={a.attemptId} attempt={a} records={records} item={saved.find(s => s.id === a.takeawayId) ?? null}
                optionLabel={a.latest.interview ? findOption(options, a.latest.interview)?.label ?? null : null} today={today}
                onOpenTakeaway={() => onRoute('takeaways')}
                onSource={item => item && onOpenBriefing(item.feedId as FeedId, item.driveFileId, item.sectionId)}
                onArticle={item => item?.source && onOpenArticle({ bookmarkId: item.source.bookmarkId, annotationId: item.source.annotationId ?? null, anchor: item.source.anchor ?? null })}
                onKeep={head => write(c => withCorrection(c, keepHead(a, head, generateId())))}
                onRevise={change => write(c => withCorrection(c, revise(a, change, generateId())))}
                onDelete={() => write(c => withoutAttempt(c, a.attemptId))} />
            ))}
          </ul>
        ) : (
          <p className="v3-empty v3-card">
            {filter === 'all' ? 'No correction yet. Keep a question from a brief, then use ChatGPT drill and Log my return: the correction you keep shows here.'
              : filter === 'retest' ? 'No retest date chosen.' : filter === 'conflict' ? 'Nothing was changed on two devices.' : 'Nothing archived.'}
          </p>
        )}
      </section>
      {lesson && <LessonPanel onClose={() => setLesson(false)} />}
    </div>
  );
}

function CorrectionCard({ attempt, records, item, optionLabel, today, onOpenTakeaway, onSource, onArticle, onKeep, onRevise, onDelete }: {
  attempt: Attempt; records: ReturnType<typeof correctionsIn>; item: SavedInsight | null; optionLabel: string | null; today: string;
  onOpenTakeaway: () => void; onSource: (item: SavedInsight | null) => void; onArticle: (item: SavedInsight | null) => void;
  onKeep: (head: CorrectionRecord) => void;
  onRevise: (change: Parameters<typeof revise>[1]) => void; onDelete: () => void;
}) {
  const [history, setHistory] = useState(false);
  // One choice per conflict: a second tap (a double click) before the list redraws writes nothing.
  const [chosen, setChosen] = useState<string | null>(null);
  const article = item && isFromArticle(item) ? item.source! : null;
  const earlier = historyOf(records, attempt);
  const c = attempt.latest;
  const due = c.retestOn && c.retestOn <= today;
  return (
    <li className="v3-card v3co-card">
      <p className="v3co-meta">{dayText(attempt.day)} · {roleInfo(c.role).label}{c.archived ? ' · archived' : ''}</p>
      {attempt.conflict ? (
        <div className="v3co-conflict" role="group" aria-label="Changed on two devices">
          <p className="v3co-warn">Changed on two devices. Both versions are kept until you choose; the other stays in the earlier versions.</p>
          {attempt.heads.map(h => (
            <div key={h.revId} className="v3co-version">
              <p className="v3co-text">{h.correction}</p>
              <p className="v3co-meta">Saved {dayText(h.day)}, {new Date(h.savedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}</p>
              <button type="button" className="v3-btn" disabled={!!chosen} onClick={e => { if (chosen) return; holdSpot(e); setChosen(h.revId); onKeep(h); }}>Keep this version</button>
            </div>
          ))}
        </div>
      ) : <p className="v3co-text">{c.correction}</p>}
      <p className="v3co-meta">
        {item ? <>From “{listTextOf(item)}” · {originOf(item)}</> : 'Its takeaway is no longer in Takeaways: the correction stays here.'}
      </p>
      {article && !article.anchor && <p className="v3co-meta">Its passage has no saved place: the article opens at its start.</p>}
      {c.retestOn && <p className={`v3co-retest${due ? ' is-due' : ''}`}>{due ? 'Retest due · ' : 'Retest on '}{longDay(c.retestOn)}</p>}
      {c.interview && <p className="v3co-meta">Interview Prep · {refLabel(c.interview)} · {optionLabel ?? 'not on this device'}</p>}
      <div className="v3co-actions">
        {item && <button type="button" className="v3-btn" onClick={onOpenTakeaway}>Open the takeaway</button>}
        {item && !isFromArticle(item) && <button type="button" className="v3-btn" onClick={() => onSource(item)}>{item.sectionId ? 'Back to section' : 'Back to the brief'}</button>}
        {article && article.anchor && <button type="button" className="v3-btn" onClick={() => onArticle(item)}>Back to the passage</button>}
        {article && !article.anchor && <button type="button" className="v3-btn" onClick={() => onArticle(item)}>Open the article</button>}
        {c.interview && <button type="button" className="v3-link" onClick={() => onRevise({ interview: null })}>Unlink from Interview Prep</button>}
        <button type="button" className="v3-link" onClick={() => onRevise({ archived: !c.archived })}>{c.archived ? 'Bring back' : 'Archive'}</button>
        <button type="button" className="v3-link v3co-delete" onClick={() => {
          if (window.confirm(`Delete this correction for good, with its ${earlier.length + attempt.heads.length} saved version${earlier.length + attempt.heads.length === 1 ? '' : 's'}? It can't be brought back. Archive keeps it out of the way instead.`)) onDelete();
        }}>Delete</button>
      </div>
      {earlier.length > 0 && (
        <>
          <button type="button" className="v3t-more" aria-expanded={history} onClick={() => setHistory(h => !h)}>
            <IconChevronDown className={history ? 'is-open' : undefined} />{history ? 'Hide earlier versions' : `Earlier versions (${earlier.length})`}
          </button>
          {history && (
            <ol className="v3co-history">
              {earlier.map(r => <li key={r.id}><small>{dayText(r.day)}, {new Date(r.savedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}{r.archived ? ' · archived' : ''}</small><span>{r.correction}</span></li>)}
            </ol>
          )}
        </>
      )}
    </li>
  );
}
