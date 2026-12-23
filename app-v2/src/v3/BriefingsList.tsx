// V3.1 Briefings (3, "Library"; the audit's "Ouvrir le brief dès le premier écran"): one list by date, each
// edition opened from the first screen. Today's editions first, at the same weight (AI Challenge and Enterprise
// AI every day, Customer Engagement on Monday, Wednesday and Friday), with what stands in for a missing one;
// then the latest of a feed not scheduled today, with its next day. Reading stays yours: opening an edition
// never marks it read, "Mark as read" does; the one briefings habit is ticked here only by your tap, once every
// edition of the day is read. Edition history, search, refresh and Takeaways stay in Intelligence's bar above.
import { useMemo } from 'react';
import type { FeedId } from '../intelligence/feeds';
import type { Edition } from '../intelligence/parse';
import { isRead, type ReadingIndex } from '../intelligence/reading';
import { briefingRows, checkedLine, type BriefingRow } from './briefings';
import './briefings.css';
import { SourceMark } from '../coaching/parts';
import { IconChevron } from './icons';
import { dayNameShort, formatDayCompact, type DayKey } from '../routine/dates';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface BriefingsListProps {
  states: Partial<Record<FeedId, any>>;
  reading: ReadingIndex;
  refreshing: boolean;
  today: DayKey;
  now: number;
  onOpen: (e: Edition) => void;
  onToggleRead: (e: Edition) => void;
  /** A feed's past editions (its view, the history beside the reader). */
  onHistory: (feedId: FeedId) => void;
  onRetry: () => void;
  onStatus: () => void;
  habit?: { due: boolean; onTick: () => void } | null;
  /** Back to the Library, where there is no sidebar. */
  onBack?: (() => void) | null;
}

const longDay = (day: DayKey) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export default function BriefingsList({ states, reading, refreshing, today, now, onOpen, onToggleRead, onHistory, onRetry, onStatus, habit, onBack }: BriefingsListProps) {
  const rows = useMemo(() => briefingRows(states, reading, today, now), [states, reading, today, now]);
  const due = rows.filter(r => r.due);
  const later = rows.filter(r => !r.due);
  const published = due.filter(r => r.today && r.edition);
  const read = published.filter(r => isRead(r.edition!, reading)).length;
  const off = rows.some(r => r.tone === 'warn' && /offline|reach Google Drive/.test(r.status));
  const allRead = published.length > 0 && read === published.length;

  const card = (r: BriefingRow) => {
    const e = r.edition;
    const readNow = !!e && r.today && isRead(e, reading);
    return (
      <li key={r.feedId} className={`v3b-card${readNow ? ' is-read' : ''}`}>
        <div className="v3b-card-head">
          <SourceMark feedId={r.feedId} />
          <span className="v3b-feed">{r.label}</span>
          {r.minutes ? <span className="v3b-min">{r.minutes} min</span> : null}
        </div>
        {r.today && e ? (
          <>
            <h3 className="v3b-title">{e.title}</h3>
            <p className={`v3b-status${r.tone ? ` is-${r.tone}` : ''}`}>{r.status}</p>
            <div className="v3b-actions">
              <button type="button" className="v3-btn is-primary" onClick={() => onOpen(e)}>{r.reading === 'started' ? 'Continue reading' : 'Open edition'}</button>
              <button type="button" className="v3-btn" aria-pressed={readNow} onClick={() => onToggleRead(e)}>{readNow ? 'Read · mark unread' : 'Mark as read'}</button>
              <button type="button" className="v3-link v3b-history" onClick={() => onHistory(r.feedId)}>Past editions</button>
            </div>
          </>
        ) : (
          <>
            <p className={`v3b-status is-lead${r.tone ? ` is-${r.tone}` : ''}`}>{r.status}</p>
            {e && (
              <button type="button" className="v3b-latest" onClick={() => onOpen(e)}>
                <span><small>Latest · {dayNameShort(e.editionDate)} {formatDayCompact(e.editionDate)}</small><b>{e.title}</b></span>
                <IconChevron className="v3b-chev" />
              </button>
            )}
            {!e && <p className="v3b-status">No edition on this device yet.</p>}
            <button type="button" className="v3-link v3b-history" onClick={() => onHistory(r.feedId)}>Past editions</button>
          </>
        )}
      </li>
    );
  };

  return (
    <div className="v3b">
      <header className="v3b-head">
        {onBack && <button type="button" className="v3p-back" onClick={onBack}><IconChevron />Library</button>}
        <h1 className="v3p-title">Briefings</h1>
        <p className="v3p-sub">{longDay(today)} · {published.length ? `${published.length} edition${published.length === 1 ? '' : 's'} today · ${read} read` : 'none published yet today'}</p>
      </header>
      <section aria-labelledby="v3b-today">
        <h2 className="v3b-group" id="v3b-today">Today</h2>
        <ul className="v3b-list">{due.map(card)}</ul>
      </section>
      {allRead && habit?.due && (
        <div className="v3b-done" role="status">
          <p>Every briefing of today is marked read.</p>
          <button type="button" className="v3-btn is-primary" onClick={habit.onTick}>Tick “ChatGPT briefings”</button>
        </div>
      )}
      {later.length > 0 && (
        <section aria-labelledby="v3b-later">
          <h2 className="v3b-group" id="v3b-later">Latest available</h2>
          <ul className="v3b-list">{later.map(card)}</ul>
        </section>
      )}
      <p className="v3b-checked">{checkedLine(states, refreshing)}{off && <> · <button type="button" className="v3-link" onClick={onRetry}>Try again</button></>}</p>
      <button type="button" className="v3-link" onClick={onStatus}>Feed status: runs and Drive checks</button>
    </div>
  );
}
