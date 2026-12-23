// One edition at reading size: the run's feed, date and time (Paris), its
// title and topics, an index of its sections that stays at the top of the
// reader, then every section of the document in its order and its words.
// The AI Challenge, the Sales Brief and the Customer Engagement Brief read
// as executive memos instead (`MemoArticle`, `SalesMemo`, `EngagementMemo`),
// with the same reading place, progress and Takeaways.
//
// What you do with it is yours and syncs: how far you have read (reported
// as you scroll), Mark as read, and Takeaways, where a section, a question,
// a term, the whole edition or text you select can be kept.
import { Component, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Markdown } from './Markdown';
import { splitSections, type Edition, type Section } from './parse';
import { presentSection, shortTitle, copyText, readingMinutes, type Presentation } from './present';
import type { Part } from './briefs';
import { feedById } from './feeds';
import { EditionActionsContext, useEditionActions, type EditionActions } from './context';
import { useEdgeFade } from './useEdgeFade';
import { findSaved, type SaveInput, type SavedInsight } from './saved';
import type { Place, ReadingIndex } from './reading';
import { noticeOf, type EditionFlag } from './conformance';
import type { Related } from './related';
import { asideNote } from './artifacts';
import { MemoArticle } from './MemoArticle';
import { memoOrder } from './memo';
import { SalesMemo } from './SalesMemo';
import { salesMemo } from './sales-memo';
import { EngagementMemo } from './EngagementMemo';
import { engagementMemo } from './engagement-memo';
import { formatDayAnchor, dayNameShort, formatDayCompact } from '../routine/dates';
import { IconExternal, IconCopy, IconCheck, IconBookmark, IconChevronDown } from '../ui/icons';

type Note = (text: string) => void;

/** How far below a memo's bar an in-page jump or a resumed place lands. */
const MEMO_GAP = 26;

function copy(markdown: string, onNote: Note) {
  const text = copyText(markdown);
  if (!navigator.clipboard) { onNote("Couldn't copy"); return; }
  navigator.clipboard.writeText(text).then(() => onNote('Copied'), () => onNote("Couldn't copy"));
}

interface ToolsProps {
  edition: Edition;
  read: boolean;
  saved: boolean;
  onToggleRead?: () => void;
  onToggleSave?: () => void;
}

/** The edition's actions: in the hero on an iPad, in the top bar on a phone. */
export function EditionTools({ edition, read, saved, onToggleRead, onToggleSave }: ToolsProps) {
  return (
    <div className="intel-tools">
      {onToggleRead && (
        <button
          type="button"
          className={`intel-tool${read ? ' on' : ''}`}
          aria-pressed={read}
          aria-label={read ? 'Read. Mark as unread' : 'Mark as read'}
          title={read ? 'Mark as unread' : 'Mark as read'}
          onClick={onToggleRead}
        ><IconCheck /></button>
      )}
      {onToggleSave && (
        <button
          type="button"
          className={`intel-tool intel-tool--save${saved ? ' on' : ''}`}
          aria-pressed={saved}
          aria-label={saved ? 'Saved to Takeaways. Remove' : 'Save edition to Takeaways'}
          title={saved ? 'Saved to Takeaways' : 'Save to Takeaways'}
          onClick={onToggleSave}
        ><IconBookmark /></button>
      )}
      <a
        className="intel-tool"
        href={edition.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Open original in Google Docs"
        title="Open original"
      ><IconExternal /></a>
    </div>
  );
}

function CopyButton({ markdown, label }: { markdown: string; label: string }) {
  const { note } = useEditionActions();
  return (
    <button type="button" className="intel-chipbtn" onClick={() => copy(markdown, note)} aria-label={`Copy: ${label}`}>
      <IconCopy /><span>Copy</span>
    </button>
  );
}

function SaveButton({ input, name }: { input: SaveInput; name: string }) {
  const { savedItem, toggleSave, keptHere } = useEditionActions();
  const saved = !!savedItem(input);
  return (
    <>
    <button
      type="button"
      className={`intel-chipbtn intel-chipbtn--save${saved ? ' on' : ''}`}
      aria-pressed={saved}
      aria-label={saved ? `${name}: saved to Takeaways. Remove` : `Save ${name} to Takeaways`}
      onClick={() => toggleSave(input)}
    >
      <IconBookmark /><span>{saved ? 'Saved' : 'Save'}</span>
    </button>
    {keptHere?.(input)}
    </>
  );
}

/** Which developments are folded away; all are open until folded. */
interface Folds { isOpen: (id: string) => boolean; toggle: (id: string) => void }
const FoldsContext = createContext<Folds>({ isOpen: () => true, toggle: () => {} });

function FoldButton({ id, name }: { id: string; name: string }) {
  const { isOpen, toggle } = useContext(FoldsContext);
  const open = isOpen(id);
  return (
    <button
      type="button"
      className={`intel-fold${open ? '' : ' is-folded'}`}
      aria-expanded={open}
      aria-controls={`intel-body-${id}`}
      aria-label={open ? `Fold ${name}` : `Open ${name}`}
      onClick={() => toggle(id)}
    ><IconChevronDown /></button>
  );
}

const ASKS: Part['tone'][] = ['question', 'response', 'quote'];

/** A development's labelled parts: what happened, what it means, what to ask. */
/** Labelled parts; each label is a heading one level under what holds them. */
function Parts({ parts, sectionId, sectionTitle, level }: { parts: Part[]; sectionId: string; sectionTitle: string; level: 3 | 4 }) {
  const Label = level === 3 ? 'h3' : 'h4';
  return (
    <div className="intel-parts">
      {parts.map((part, i) => (
        <div key={i} className={`intel-part is-${part.tone}`}>
          {part.label && <Label className="intel-part-label"><Markdown inline>{part.label}</Markdown></Label>}
          {part.markdown && <div className="intel-md"><Markdown>{part.markdown}</Markdown></div>}
          {part.label && part.markdown && ASKS.includes(part.tone) && (
            <div className="intel-question-actions">
              <CopyButton markdown={part.markdown} label={part.label} />
              <SaveButton name={part.label} input={{ kind: 'labelled', sectionId, sectionTitle, label: part.label, text: part.markdown }} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Asked({ markdown, label, section }: { markdown: string; label: string; section: Section }) {
  return (
    <div className="intel-question">
      <div className="intel-question-text"><Markdown>{markdown}</Markdown></div>
      <div className="intel-question-actions">
        <CopyButton markdown={markdown} label={label} />
        <SaveButton name={label} input={{ kind: 'labelled', sectionId: section.id, sectionTitle: section.title, label, text: markdown }} />
      </div>
    </div>
  );
}

function SectionBody({ p, section }: { p: Presentation; section: Section }) {
  switch (p.kind) {
    case 'summary':
      return <div className="intel-summary"><div className="intel-md"><Markdown>{p.markdown}</Markdown></div></div>;
    case 'callout':
      return p.tone === 'question'
        ? <Asked markdown={p.markdown} label={shortTitle(section.title)} section={section} />
        : <div className={`intel-callout is-${p.tone}`}><div className="intel-md"><Markdown>{p.markdown}</Markdown></div></div>;
    case 'question-list':
      return (
        <div className="intel-questions">
          {p.items.map((q, i) => <Asked key={i} markdown={q} label={shortTitle(section.title)} section={section} />)}
        </div>
      );
    case 'points':
      return (
        <ul className="intel-points">
          {p.items.map((item, i) => (
            <li key={i}><b><Markdown inline>{item.lead}</Markdown></b><span><Markdown inline>{item.text}</Markdown></span></li>
          ))}
        </ul>
      );
    case 'watchlist':
      return (
        <dl className="intel-watchlist">
          {p.items.map((item, i) => (
            <div key={i}><dt><Markdown inline>{item.name}</Markdown></dt><dd><Markdown inline>{item.text}</Markdown></dd></div>
          ))}
        </dl>
      );
    case 'development':
      return <Parts parts={p.parts} sectionId={section.id} sectionTitle={section.title} level={3} />;
    default:
      // The AI Challenge's and the Sales Brief's own forms are their memos'.
      return <div className="intel-md"><Markdown>{section.markdown}</Markdown></div>;
  }
}

function SectionSave({ section }: { section: Section }) {
  const { savedItem, toggleSave } = useEditionActions();
  const input: SaveInput = { kind: 'section', sectionId: section.id, sectionTitle: section.title, text: section.markdown };
  const saved = !!savedItem(input);
  const name = shortTitle(section.title);
  return (
    <button
      type="button"
      className={`intel-sec-save${saved ? ' on' : ''}`}
      aria-pressed={saved}
      aria-label={saved ? `${name}: saved to Takeaways. Remove` : `Save the section ${name} to Takeaways`}
      onClick={() => toggleSave(input)}
    ><IconBookmark /></button>
  );
}

/** One edition that cannot be drawn leaves the rest of the section working. */
class EditionBoundary extends Component<{ sourceUrl: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { console.error('[intel] could not show an edition:', error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="intel-empty">
        <h2>This edition couldn't be shown</h2>
        <p>The original is still in Google Docs.</p>
        <a className="ds-btn" href={this.props.sourceUrl} target="_blank" rel="noopener noreferrer"><IconExternal />Open original</a>
      </div>
    );
  }
}

interface Props {
  edition: Edition;
  /** The element the edition scrolls in. */
  scroller: RefObject<HTMLElement | null>;
  onNote: Note;
  /** False where the actions sit in a top bar instead (the phone). */
  heroActions?: boolean;
  reading?: ReadingIndex;
  saved?: SavedInsight[];
  onToggleRead?: () => void;
  onToggleSave?: (input: SaveInput) => void;
  /** V3.1: the kept panel, under what was just kept (context.ts). */
  keptHere?: (input: SaveInput) => ReactNode;
  /** How far down (0–1), in which section, and the place to reopen at, as you scroll. */
  onPosition?: (progress: number, section: string | null, place: Place) => void;
  /** Open at this section rather than the top (sent there: a takeaway, a search result). */
  startAt?: string | null;
  /** Else, open at the place you left it (INT-58). */
  resume?: Place | null;
  /** What conformance says about this document (`conformance.ts`). */
  flags?: EditionFlag[];
  /** Other editions sharing a topic (`related.ts`), shown after the last section. */
  related?: Related[];
  onOpenRelated?: (edition: Edition) => void;
  /** A memo's reading line, in the workspace's bar above the reader (`MemoWorkspace`). */
  fill?: RefObject<HTMLDivElement | null>;
}

/** Other editions listing a topic this one lists: a reason to look, saying which topics. */
function RelatedEditions({ items, onOpen }: { items: Related[]; onOpen?: (e: Edition) => void }) {
  return (
    <section className="intel-related" aria-labelledby="intel-related-title">
      <h2 id="intel-related-title" className="intel-eyebrow">Related by topic</h2>
      <ol className="intel-eds">
        {items.map(({ edition: e, shares }) => (
          <li key={e.driveFileId}>
            <button type="button" className="intel-ed" onClick={() => onOpen?.(e)}>
              <span className="intel-ed-date">
                {feedById(e.feedId)?.label} · {dayNameShort(e.editionDate)} {formatDayCompact(e.editionDate)}{e.time && ` · ${e.time}`}
              </span>
              <span className="intel-ed-title">{e.title}</span>
              <span className="intel-related-why">Shares: {shares.join(', ')}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Where a section starts in the reader: what it scrolls to, clear of what sticks at the top (`stuck`). */
function sectionTop(el: HTMLElement, id: string, stuck: number): number | null {
  const node = document.getElementById(`intel-${id}`);
  if (!node) return null;
  return node.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - stuck;
}

/** The sections' starts in order, after the top (no section: the title and what follows it), and the end. */
function spansIn(el: HTMLElement, ids: string[], stuck: number) {
  const tops = ids.map(id => ({ id: id as string | null, top: sectionTop(el, id, stuck) }))
    .filter((t): t is { id: string; top: number } => t.top !== null)
    .sort((a, b) => a.top - b.top);
  return { tops: [{ id: null as string | null, top: 0 }, ...tops], end: Math.max(0, el.scrollHeight - el.clientHeight) };
}

/**
 * Your place (INT-58): the section whose start the reader's top has passed
 * (none before the first), and how far through it, from its start to the
 * next one's (or to the end). A fraction of the section rather than pixels,
 * so that it lands on the same words when the reader is wider or narrower
 * than when it was left.
 */
function placeIn(el: HTMLElement, ids: string[], stuck: number): Place {
  const { tops, end } = spansIn(el, ids, stuck);
  let i = 0;
  tops.forEach((t, k) => { if (t.top <= el.scrollTop + 1) i = k; });
  const from = tops[i].top, to = tops[i + 1]?.top ?? end;
  return { section: tops[i].id, within: to > from ? Math.min(1, Math.max(0, (el.scrollTop - from) / (to - from))) : 0 };
}

/** Where to scroll to be back at a place; null if its section is not in this edition. */
function topOfPlace(el: HTMLElement, ids: string[], stuck: number, p: Place): number | null {
  const { tops, end } = spansIn(el, ids, stuck);
  const i = tops.findIndex(t => t.id === p.section);
  if (i < 0) return null;
  const from = tops[i].top, to = tops[i + 1]?.top ?? end;
  return from + Math.min(1, Math.max(0, p.within)) * Math.max(0, to - from);
}

function Reader({
  edition, scroller, onNote, heroActions = true, reading, saved = [], onToggleRead, onToggleSave, onPosition, startAt, resume, flags = [],
  related = [], onOpenRelated, fill, keptHere,
}: Props) {
  const memo = edition.feedId === 'enterprise-ai-challenge';
  // Where the briefing ends, before what follows it (Related): reading to here is reading it all.
  const endRef = useRef<HTMLDivElement>(null);
  const sections = useMemo(() => splitSections(edition.markdownBody), [edition.markdownBody]);
  const sales = useMemo(() => (edition.feedId === 'enterprise-ai-sales-brief' ? salesMemo(sections) : null), [edition.feedId, sections]);
  const engagement = useMemo(() => (edition.feedId === 'customer-engagement-brief' ? engagementMemo(sections) : null), [edition.feedId, sections]);
  const presented = useMemo(
    () => new Map(sections.map(s => [s.id, presentSection(edition.feedId, s)])),
    [edition.feedId, sections],
  );
  // The index: every titled section; in the AI Challenge's memo, in its
  // order, the topic map last; in the Sales Brief's, its developments, then
  // its closing; in the Customer Engagement Brief's, its Executive take, its
  // developments, then its closing.
  const indexed = useMemo(() => {
    const of = (s: { id: string; title: string }) => ({ id: s.id, label: shortTitle(s.title) });
    if (sales) return [...sales.chapters, ...[sales.remember, ...sales.rows].filter(s => !!s)].map(of);
    if (engagement) return [...[engagement.take].filter(s => !!s), ...engagement.chapters, ...[engagement.essentials, ...engagement.rows].filter(s => !!s)].map(of);
    const { body, map } = memo ? memoOrder(sections) : { body: sections, map: null };
    return [...body, ...(map ? [map] : [])].filter(s => s.title && s.role !== 'title').map(of);
  }, [sales, engagement, memo, sections]);
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const folds = useMemo<Folds>(() => ({
    isOpen: id => !folded.has(id),
    toggle: id => setFolded(prev => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    }),
  }), [folded]);
  const feed = feedById(edition.feedId);
  const record = reading?.get(edition.driveFileId);
  const articleRef = useRef<HTMLElement | null>(null);
  // What sticks at the reader's top: the section index (a memo's bar is above the reader, not in it).
  const indexRef = useRef<HTMLElement | null>(null);
  const ownFill = useRef<HTMLDivElement | null>(null);
  const fillRef = fill ?? ownFill;
  const [active, setActive] = useState<string | null>(startAt ?? indexed[0]?.id ?? null);
  const [indexRowRef, indexFade] = useEdgeFade<HTMLDivElement>(active);
  const [selection, setSelection] = useState<SaveInput | null>(null);

  const actions = useMemo<EditionActions>(() => ({
    savedItem: input => findSaved(saved, edition, input),
    toggleSave: input => onToggleSave?.(input),
    note: onNote,
    keptHere,
  }), [saved, edition, onToggleSave, onNote, keptHere]);

  // A memo's place sits a little below its bar, as the prototype's anchors do.
  const memoGap = memo || !!sales || !!engagement ? MEMO_GAP : 0;
  /** What sticks at the reader's top and the gap under it, which a section's start sits below. */
  const stuck = () => (indexRef.current?.offsetHeight ?? 0) + memoGap;
  const offsetOf = (id: string) => (scroller.current ? sectionTop(scroller.current, id, stuck()) : null);
  const ids = useMemo(() => indexed.map(s => s.id), [indexed]);
  // The scroll that puts you back is not a move of yours: it is not reported.
  const restored = useRef<number | null>(null);

  // Opens where you are sent (a takeaway's section), else at your place, else
  // at its top. On a phone the scrolling pane appears with the edition, and
  // is only attached once this has run: then it waits a frame, still before
  // paint. Text and fonts are laid out by then; a later change of size keeps
  // the place (`useReadingAnchor`).
  useLayoutEffect(() => {
    const place = () => {
      const el = scroller.current;
      if (!el) return;
      const top = startAt ? offsetOf(startAt) : resume ? topOfPlace(el, ids, stuck(), resume) : null;
      el.scrollTo({ top: top ?? 0 });
      if (top) restored.current = el.scrollTop;
    };
    if (scroller.current) { place(); return; }
    const frame = requestAnimationFrame(place);
    return () => cancelAnimationFrame(frame);
    // Only on opening: the edition is keyed, so this runs once per edition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The section being read is the last one whose heading has passed under the
  // index; how far down you are is reported with it.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    // How far through the briefing: its end is its own, before the reference
    // at its foot (the topic map, Related), its last line clear of the
    // reader's foot, as the very bottom used to be.
    const progress = () => {
      const room = el.scrollHeight - el.clientHeight;
      const end = endRef.current;
      const ownRoom = end
        ? end.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop
          + parseFloat(getComputedStyle(el).paddingBottom || '0') - el.clientHeight
        : room;
      const reach = ownRoom > 0 ? Math.min(room, ownRoom) : room;
      const atEnd = room > 0 && el.scrollTop >= reach - 4;
      return { room, atEnd, value: room > 0 ? (atEnd ? 1 : Math.min(1, el.scrollTop / reach)) : 1 };
    };
    // The memo's reading line: drawn from the same measure, on every change of size too.
    const paint = (value = progress().value) => {
      if (fillRef.current) fillRef.current.style.width = `${(value * 100).toFixed(1)}%`;
    };
    const measure = () => {
      frame = 0;
      const line = el.getBoundingClientRect().top + (indexRef.current?.offsetHeight ?? 0) + 8;
      let current = indexed[0]?.id ?? null;
      for (const s of indexed) {
        const node = document.getElementById(`intel-${s.id}`);
        if (node && node.getBoundingClientRect().top <= line) current = s.id;
      }
      const { room, atEnd, value } = progress();
      if (atEnd && indexed.length) current = indexed[indexed.length - 1].id;
      setActive(current);
      paint(value);
      const back = restored.current;
      restored.current = null;
      if (back !== null && Math.abs(el.scrollTop - back) < 2) return;
      if (room > 0) onPosition?.(value, current, placeIn(el, ids, (indexRef.current?.offsetHeight ?? 0) + memoGap));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(measure); };
    el.addEventListener('scroll', onScroll, { passive: true });
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => paint());
    resized?.observe(el);
    if (el.firstElementChild) resized?.observe(el.firstElementChild);
    paint();
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); resized?.disconnect(); };
  }, [scroller, indexed, ids, memoGap, onPosition, fillRef]);

  // Text selected in the edition can be saved: iOS lets a web app add nothing
  // to its own selection menu, so a button appears at the foot instead. It
  // lingers a moment after the selection goes, as a tap on it can clear the
  // selection before the tap lands.
  useEffect(() => {
    let hide = 0;
    const onChange = () => {
      const sel = document.getSelection();
      const text = sel && !sel.isCollapsed ? sel.toString().trim() : '';
      const node = sel?.anchorNode;
      const el = node ? (node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement) : null;
      window.clearTimeout(hide);
      if (text.length >= 3 && el && articleRef.current?.contains(el) && !el.closest('button')) {
        const id = el.closest('[data-section]')?.getAttribute('data-section') ?? null;
        const section = sections.find(s => s.id === id) ?? (sales ?? engagement)?.chapters.find(c => c.id === id);
        setSelection({ kind: 'passage', sectionId: section?.id ?? null, sectionTitle: section?.title || null, text });
      } else {
        hide = window.setTimeout(() => setSelection(null), 600);
      }
    };
    document.addEventListener('selectionchange', onChange);
    return () => { document.removeEventListener('selectionchange', onChange); window.clearTimeout(hide); };
  }, [sections, sales, engagement]);

  const savePassage = () => {
    if (!selection) return;
    if (findSaved(saved, edition, selection)) onNote('Already in Takeaways');
    else onToggleSave?.(selection);
    document.getSelection()?.removeAllRanges();
    setSelection(null);
  };

  // Going to a section opens it first if it was folded away.
  const goTo = (id: string) => {
    if (folded.has(id)) setFolded(prev => { const next = new Set(prev); next.delete(id); return next; });
    setActive(id);
    requestAnimationFrame(() => {
      const el = scroller.current;
      const top = offsetOf(id);
      if (!el || top === null) return;
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
    });
  };

  // Read only when marked read (INT-57); how far you went is apart from it.
  const read = !!record?.mark?.read;
  const progress = record && !read && record.progress > 0 ? Math.round(record.progress * 100) : null;
  // Where you were, until you reach the end.
  const resumeAt = record && !record.readAt ? indexed.find(s => s.id === record.section) : undefined;
  const editionInput: SaveInput = { kind: 'edition', text: edition.title };
  // A suspected import is for the feed's status only; it is never proof.
  const notices = flags.filter(f => f.kind !== 'possibly-imported').map(noticeOf).filter((n): n is string => !!n);
  const imported = flags.some(f => f.kind === 'imported');

  const selectionSave = selection && onToggleSave && (
    <button
      type="button"
      className="intel-selsave"
      // Keeps the selection where a mouse would otherwise clear it.
      onMouseDown={e => e.preventDefault()}
      onClick={savePassage}
    ><IconBookmark />Save to Takeaways</button>
  );

  // What both briefs' memos are given, besides their reading of the edition.
  const brief = {
    onGoTo: goTo,
    edition,
    minutes: readingMinutes(edition.markdownBody),
    endRef,
    articleRef,
    related,
    onOpenRelated,
    read,
    editionSaved: !!findSaved(saved, edition, editionInput),
    onToggleRead,
    onToggleEditionSave: onToggleSave && (() => onToggleSave(editionInput)),
    notices,
  };

  if (sales || engagement) {
    return (
      <EditionActionsContext.Provider value={actions}>
        {sales ? <SalesMemo memo={sales} {...brief} /> : <EngagementMemo memo={engagement!} {...brief} />}
        {selectionSave}
      </EditionActionsContext.Provider>
    );
  }

  if (memo) {
    return (
      <EditionActionsContext.Provider value={actions}>
        <MemoArticle
          edition={edition}
          sections={sections}
          presented={presented}
          minutes={readingMinutes(edition.markdownBody)}
          endRef={endRef}
          articleRef={articleRef}
          related={related}
          onOpenRelated={onOpenRelated}
          read={read}
          editionSaved={!!findSaved(saved, edition, editionInput)}
          onToggleRead={onToggleRead}
          onToggleEditionSave={onToggleSave && (() => onToggleSave(editionInput))}
          notices={notices}
        />
        {selectionSave}
      </EditionActionsContext.Provider>
    );
  }

  return (
    <EditionActionsContext.Provider value={actions}>
      <article className="intel-col" aria-labelledby={`intel-title-${edition.driveFileId}`} ref={articleRef}>
        <header className="intel-hero">
          <div className="intel-hero-top">
            <span className="intel-eyebrow">
              {feed?.label ?? edition.feedId} · {formatDayAnchor(edition.editionDate)}{edition.time && ` · ${edition.time}`}
            </span>
            {heroActions && (
              <EditionTools
                edition={edition}
                read={read}
                saved={!!findSaved(saved, edition, editionInput)}
                onToggleRead={onToggleRead}
                onToggleSave={onToggleSave && (() => onToggleSave(editionInput))}
              />
            )}
          </div>
          <h1 className="intel-title" id={`intel-title-${edition.driveFileId}`}>{edition.title}</h1>
          {edition.topics.length > 0 && (
            <ul className="intel-topics" aria-label="Topics">
              {edition.topics.map((t, i) => <li key={`${i}-${t}`}>{t}</li>)}
            </ul>
          )}
          <p className="intel-meta">
            {readingMinutes(edition.markdownBody)} min read
            {imported && <span className="intel-tag" title="Imported by hand, not published by the schedule">Imported</span>}
            {read && ' · Read'}
            {progress !== null && ` · ${progress}% read`}
            {resumeAt && resumeAt.id !== active && (
              <> · <button type="button" className="intel-resume" onClick={() => goTo(resumeAt.id)}>
                Continue from “{resumeAt.label}”
              </button></>
            )}
          </p>
          {notices.map(n => <p key={n} className="intel-notice" role="note">{n}</p>)}
          {edition.setAside.filter(a => a.where === 'start').map(a => <p key={a.kind} className="intel-aside" role="note">{asideNote(a)}</p>)}
        </header>

        {indexed.length > 1 && (
          <nav className="intel-index" aria-label="In this edition" ref={indexRef} data-sticky>
            <div className={`intel-index-row${indexFade}`} ref={indexRowRef}>
              {indexed.map(a => (
                <button
                  key={a.id}
                  type="button"
                  data-id={a.id}
                  aria-current={active === a.id ? 'true' : undefined}
                  onClick={() => goTo(a.id)}
                >{a.label}</button>
              ))}
            </div>
          </nav>
        )}

        <FoldsContext.Provider value={folds}>
        {sections.map(s => s.role === 'title' ? (
          // The document's own title line, and what it says before its first section.
          <div key={s.id} id={`intel-${s.id}`} className="intel-doc-title">
            <p className="intel-doc-title-text"><Markdown inline heading>{s.title}</Markdown></p>
            {s.markdown && <div className="intel-md"><Markdown>{s.markdown}</Markdown></div>}
          </div>
        ) : (
          <section key={s.id} id={`intel-${s.id}`} data-section={s.id} className={`intel-sec${presented.get(s.id)?.kind === 'development' ? ' intel-sec--dev' : ''}`}>
            {s.title && (
              <div className="intel-sec-head">
                <h2><Markdown inline heading>{s.title}</Markdown></h2>
                {onToggleSave && <SectionSave section={s} />}
                {presented.get(s.id)?.kind === 'development' && <FoldButton id={s.id} name={shortTitle(s.title)} />}
              </div>
            )}
            {folds.isOpen(s.id) && (
              <div id={`intel-body-${s.id}`}>
                <SectionBody p={presented.get(s.id)!} section={s} />
              </div>
            )}
          </section>
        ))}
        </FoldsContext.Provider>
        <div ref={endRef} aria-hidden="true" />
        {edition.setAside.filter(a => a.where === 'end').map(a => <p key={a.kind} className="intel-aside" role="note">{asideNote(a)}</p>)}
        {related.length > 0 && <RelatedEditions items={related} onOpen={onOpenRelated} />}

        {selectionSave}
      </article>
    </EditionActionsContext.Provider>
  );
}

export function EditionReader(props: Props) {
  return (
    <EditionBoundary key={props.edition.driveFileId} sourceUrl={props.edition.sourceUrl}>
      <Reader {...props} />
    </EditionBoundary>
  );
}
