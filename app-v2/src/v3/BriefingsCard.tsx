// V3 Today: the three briefings, at the same level, with the same commands (PRODUIT, "Briefings"). Each
// shows its edition of the day, else why there is none: not due yet, no run today (Customer Engagement on a
// Tuesday: its latest stays, with no alert), late, missing, not checked with Drive since it was due, or this
// device offline. An absence never says the task is paused. Opening an edition reads nothing; when every
// edition of the day has been marked read, the one briefings habit can be ticked from here, by a tap of yours.
import { useMemo } from 'react';
import type { FeedId } from '../intelligence/feeds';
import { useFeeds } from '../intelligence/useFeeds';
import { readingIndex, isRead } from '../intelligence/reading';
import { briefingRows, checkedLine } from './briefings';
import { useClock } from '../ui/useClock';
import { dayKeyOf, dayNameShort, formatDayCompact } from '../routine/dates';
import { SourceMark } from '../coaching/parts';
import { IconChevron } from './icons';

export const BRIEFINGS_HABIT = 'ra-chatgpt-tasks';

export default function BriefingsCard({ progressLog, habitDue, onTickHabit, onOpen }: {
  progressLog: unknown[] | undefined;
  /** The briefings habit is scheduled today and not yet ticked. */
  habitDue: boolean;
  onTickHabit: () => void;
  onOpen: (feedId: FeedId, driveFileId: string | null) => void;
}) {
  const { states, refreshing } = useFeeds();
  const reading = useMemo(() => readingIndex(progressLog), [progressLog]);
  const now = useClock(60_000);
  const day = dayKeyOf(new Date(now));

  const rows = useMemo(() => briefingRows(states, reading, day, now), [states, reading, day, now]);

  const todays = rows.filter(r => r.today && r.edition);
  const read = todays.filter(r => r.edition && isRead(r.edition, reading)).length;
  const allRead = todays.length > 0 && read === todays.length;

  return (
    <section className="v3-card v3t-briefs" aria-labelledby="v3t-briefs-title">
      <div className="v3-card-head">
        <h2 className="v3-card-title" id="v3t-briefs-title">Daily briefings</h2>
        <span className={`v3-pill${allRead ? ' is-done' : ''}`}>{todays.length ? `${read} of ${todays.length} read` : 'None today yet'}</span>
      </div>
      <ul className="v3-rows">
        {rows.map(r => (
          <li key={r.feedId}>
            <button type="button" className="v3t-brief" onClick={() => onOpen(r.feedId, r.edition?.driveFileId ?? null)}>
              <SourceMark feedId={r.feedId} />
              <span className="v3t-brief-text">
                <b>{r.label}</b>
                <span className="v3t-brief-title">{r.edition ? r.edition.title : 'No edition on this device yet'}</span>
                <small className={r.tone ? `is-${r.tone}` : undefined}>
                  {r.status}{!r.today && r.edition ? ` · latest ${dayNameShort(r.edition.editionDate)} ${formatDayCompact(r.edition.editionDate)}` : ''}
                </small>
              </span>
              {r.minutes ? <span className="v3t-brief-min">{r.minutes} min</span> : null}
              <IconChevron className="v3t-chev" />
            </button>
          </li>
        ))}
      </ul>
      {allRead && habitDue && (
        <div className="v3t-briefs-done">
          <p>Every briefing of today is marked read.</p>
          <button type="button" className="v3-btn is-primary" onClick={onTickHabit}>Tick “ChatGPT briefings”</button>
        </div>
      )}
      <p className="v3t-checked">{checkedLine(states, refreshing)}</p>
    </section>
  );
}
