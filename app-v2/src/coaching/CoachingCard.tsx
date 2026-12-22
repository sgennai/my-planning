// V3 pilot (ROUTINE V3 02): Use in conversation, from a takeaway to a ChatGPT drill and back. The card
// shows what was kept and where it came from, the role (the meeting kit's own, so the two never disagree),
// ChatGPT drill, Add to meeting kit (as before, on its own), and the way back to the source. Under it, the
// drill under way on this device, or the corrections kept from earlier drills. Opening or reading
// anything here marks nothing as read and ticks no habit: the only record written is a correction you
// save, through corrections.ts.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import './coaching.css';
import { ROLES, roleInfo, roleOf, type Kit, type Role } from '../intelligence/kit';
import { isFromArticle, originOf, type SavedInsight } from '../intelligence/saved';
import { noteKindOf } from '../intelligence/notebook';
import { generateId } from '../ui/helpers';
import { dayKeyOf, dayNameShort, formatDayCompact } from '../routine/dates';
import {
  attemptsFor, correctionId, correctionsIn, findOption, interviewOptions, longDay, makeCorrection, refLabel, withCorrection,
  type Attempt, type CorrectionRecord, type InterviewRef,
} from './corrections';
import { clearDraft, discardDraft, readDraft, writeDraft, type DrillDraft } from './drafts';
import { drillMessage, wordsForDrill } from './prompt';
import { DrillPanel } from './DrillPanel';
import { InterviewConsult } from './InterviewConsult';
import { IconDrill, IconSource, SourceMark } from './parts';
import { IconPencil } from '../ui/icons';

export interface CoachingContext {
  content: unknown[] | undefined;
  practiceItems: unknown[] | undefined;
  stories: unknown[] | undefined;
  /** The app's `persist`: resolves to false when the save didn't go through. */
  persist: (mutator: (d: Record<string, unknown> & { content?: unknown[] }) => Record<string, unknown>) => unknown;
  onNote: (text: string) => void;
  /** Whether its edition (or article) can be opened from this device. */
  sourceHere: (item: SavedInsight) => boolean;
}

interface Props {
  item: SavedInsight;
  kit: Kit;
  saved: SavedInsight[];
  ctx: CoachingContext;
  headId: string;
  onRole: (role: Role) => void;
  onKit: (inKit: boolean) => void;
  onBack: () => void;
  /** V3: only the drill, opened at once (the reader's shortcut); closing it calls onDone. */
  direct?: boolean;
  onDone?: () => void;
}

const sourceNameOf = (item: SavedInsight) => (isFromArticle(item) ? 'Article' : originOf(item));
const dayText = (day: string) => `${dayNameShort(day)} ${formatDayCompact(day)}`;

export function CoachingCard({ item, kit, saved, ctx, headId, onRole, onKit, onBack, direct = false, onDone }: Props) {
  const roleId = useId();
  const { role } = roleOf(kit, item);
  const inKit = kit.members.has(item.id);
  const question = noteKindOf(item) === 'question';
  const words = wordsForDrill(item);
  const sourceName = sourceNameOf(item);
  const sourceHere = ctx.sourceHere(item);

  // The reader's shortcut (direct) opens on the drill at once: the one under way for this takeaway, or a new one.
  const [held, setDraft] = useState<DrillDraft | null>(() => readDraft(item.id) ?? (direct ? draftFrom() : null));
  const [open, setOpen] = useState(direct);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [consult, setConsult] = useState<InterviewRef | null>(null);
  const statusRef = useRef<HTMLHeadingElement | null>(null);
  const resumeRef = useRef<HTMLButtonElement | null>(null);

  const attempts = useMemo(() => attemptsFor(ctx.content, item.id), [ctx.content, item.id]);
  const options = useMemo(() => interviewOptions(ctx.practiceItems, ctx.stories), [ctx.practiceItems, ctx.stories]);

  // A draft whose save already went through (the page reloaded between the two) is done: it is not shown,
  // and it goes from this device.
  const done = !!held && correctionsIn(ctx.content).some(r => r.id === correctionId(held.attemptId, held.revId));
  const draft = done ? null : held;
  useEffect(() => {
    if (done && held) clearDraft(item.id, held.attemptId);
  }, [done, held, item.id]);

  /** Keeps the draft. Another attempt already under way on this device (another tab) is resumed, never replaced. */
  const keep = useCallback((next: DrillDraft, force = false) => {
    if (writeDraft(next, force)) { setDraft(next); return; }
    const held = readDraft(item.id);
    if (held && held.attemptId !== next.attemptId) {
      setDraft(held);
      ctx.onNote('A drill was already in progress on this device: it is resumed.');
      return;
    }
    ctx.onNote("This device can't keep the draft: finish it before leaving the page.");
    setDraft(next);
  }, [ctx, item.id]);

  function draftFrom(base?: Attempt): DrillDraft {
    const latest = base?.latest;
    return {
      v: 1,
      takeawayId: item.id,
      attemptId: base?.attemptId ?? generateId(),
      revId: generateId(),
      supersedes: base ? base.heads.map(h => h.revId) : [],
      role: latest?.role ?? role,
      step: base ? 'return' : 'drill',
      message: drillMessage(item, latest?.role ?? role),
      noteAdded: false,
      correction: latest?.correction ?? '',
      retestOn: latest?.retestOn ?? '',
      link: !!latest?.interview,
      interview: latest?.interview ?? null,
      startedAt: new Date().toISOString(),
    };
  }

  const begin = (base?: Attempt) => {
    const next = draftFrom(base);
    if (draft && draft.attemptId !== next.attemptId) {
      if (!window.confirm('A drill is in progress on this device. Discard its draft and start this one?')) return;
      keep(next, true);
    } else keep(next);
    setOpen(true);
  };

  const patch = (change: Partial<DrillDraft>) => {
    if (!draft) return;
    keep({ ...draft, ...change });
  };

  // The panel gives the focus back to what opened it; ChatGPT drill gives way to Resume draft once a draft
  // exists, so the focus goes there instead of being lost.
  const close = () => {
    setOpen(false);
    if (direct) { onDone?.(); return; }
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      (resumeRef.current ?? statusRef.current)?.focus({ preventScroll: true });
    });
  };

  /** One confirmed save, one record: the id is the draft's, made before you left for ChatGPT. */
  const write = async (record: CorrectionRecord) => {
    const ok = await ctx.persist(d => {
      const next = withCorrection(d.content, record);
      return next === d.content ? d : { ...d, content: next, lastModified: new Date().toISOString() };
    });
    return ok !== false;
  };

  const save = async () => {
    if (!draft || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const record = makeCorrection({
      takeawayId: item.id,
      attemptId: draft.attemptId,
      revId: draft.revId,
      supersedes: draft.supersedes,
      role: draft.role,
      correction: draft.correction,
      retestOn: draft.retestOn && /^\d{4}-\d{2}-\d{2}$/.test(draft.retestOn) ? draft.retestOn : null,
      interview: draft.link ? draft.interview : null,
    });
    const ok = await write(record);
    savingRef.current = false;
    setSaving(false);
    if (!ok) { ctx.onNote("Couldn't save the note. Your draft is kept on this device."); return; }
    clearDraft(item.id, draft.attemptId);
    setDraft(null);
    setOpen(false);
    ctx.onNote('Correction saved on this device');
    if (direct) { onDone?.(); return; }
    requestAnimationFrame(() => statusRef.current?.focus({ preventScroll: false }));
  };

  /** Two devices changed one correction: the one you keep replaces both, and both stay on record. */
  const keepVersion = async (attempt: Attempt, head: CorrectionRecord) => {
    const ok = await write(makeCorrection({
      takeawayId: item.id, attemptId: attempt.attemptId, revId: generateId(), supersedes: attempt.heads.map(h => h.revId),
      role: head.role, correction: head.correction, retestOn: head.retestOn, interview: head.interview,
    }));
    ctx.onNote(ok ? 'Kept this version' : "Couldn't save the choice");
  };

  const discard = () => {
    if (!draft || !window.confirm('Discard the drill in progress? Its draft on this device goes; nothing saved changes.')) return;
    discardDraft(item.id);
    setDraft(null);
  };

  // The new attempt of the shortcut has its identity on this device before anything leaves it.
  useEffect(() => {
    if (direct && held && !readDraft(item.id)) writeDraft(held);
  }, [direct, held, item.id]);
  if (direct) {
    return open && draft ? (
      <DrillPanel draft={draft} item={item} words={words} sourceName={sourceName} note={item.note} options={options} saving={saving} onDraft={patch} onSave={save} onClose={close} />
    ) : null;
  }

  const back = sourceHere
    ? (label: string, primary = false) => (
      <button type="button" className={`v3c-btn${primary ? ' is-primary' : ''} v3c-wide`} onClick={onBack}><IconSource />{label}</button>
    )
    : () => <p className="v3c-missing" role="note">The source isn't on this device. Your notes stay here and open with it once it is.</p>;

  return (
    <section className="v3c v3c-card" aria-labelledby={headId}>
      <p className="v3c-eyebrow">Takeaways</p>
      <h2 className="v3c-title" id={headId}>Use in conversation</h2>
      <div className="v3c-source">
        <SourceMark feedId={isFromArticle(item) ? 'article' : item.feedId} />
        <div>
          <p className="v3c-source-name">{sourceName}</p>
          <p className="v3c-source-title">{item.editionTitle}</p>
        </div>
      </div>
      <div className="v3c-divider" />
      <p className="v3c-label">{question ? 'Your question' : 'Your insight'}</p>
      <p className={`v3c-question${words.length > 220 ? ' is-long' : ''}`}>{words}</p>
      <label className="v3c-label" htmlFor={roleId}>Conversation role</label>
      <select id={roleId} className="v3c-field v3c-select" value={role} onChange={e => onRole(e.target.value as Role)} aria-describedby={`${roleId}-purpose`}>
        {ROLES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
      </select>
      <p className="v3c-help" id={`${roleId}-purpose`}>{roleInfo(role).purpose}</p>
      <div className="v3c-row">
        {!draft && !attempts.length && (
          <button type="button" className="v3c-btn is-primary" onClick={() => begin()}><IconDrill />ChatGPT drill</button>
        )}
        <button type="button" className={`v3c-btn${inKit ? ' is-on' : ''}`} aria-pressed={inKit} onClick={() => onKit(!inKit)}>
          {inKit ? 'In meeting kit' : 'Add to meeting kit'}
        </button>
      </div>
      {!draft && !attempts.length && (sourceHere
        ? <button type="button" className="v3c-link v3c-back" onClick={onBack}><IconSource />Back to source</button>
        : back(''))}

      {draft && (
        <div className="v3c-state">
          <div className="v3c-box">
            <h3 className="v3c-box-title is-accent" ref={statusRef} tabIndex={-1}>Drill in progress</h3>
            <p>Your draft is on this device. You can finish your note offline and return to the source later.</p>
            <p className="v3c-meta">{roleInfo(draft.role).label} · started {dayText(dayKeyOf(new Date(draft.startedAt)))}{draft.step === 'return' ? ' · logging your return' : ''}</p>
          </div>
          <div className="v3c-stack">
            <button type="button" className="v3c-btn is-primary v3c-wide" onClick={() => setOpen(true)} ref={resumeRef}>Resume draft</button>
            {back('Back to source')}
            <button type="button" className="v3c-quiet" onClick={discard}>Discard draft</button>
          </div>
        </div>
      )}

      {!draft && attempts.length > 0 && (
        <div className="v3c-state">
          <h3 className="v3c-box-title is-saved" ref={statusRef} tabIndex={-1}>
            <i aria-hidden />Saved on this device{attempts.length > 1 && ` · ${attempts.length} corrections`}
          </h3>
          <ul className="v3c-attempts">
            {attempts.map(a => (
              <li key={a.attemptId} className="v3c-box">
                <p className="v3c-meta">{dayText(a.latest.day)} · {roleInfo(a.latest.role).label}</p>
                {a.conflict ? (
                  <div className="v3c-conflict" role="group" aria-label="Changed on two devices">
                    <p className="v3c-box-title is-warn">Changed on two devices</p>
                    <p className="v3c-meta">Both versions are kept. Choose the one to keep: the other stays on record.</p>
                    {a.heads.map(h => (
                      <div key={h.revId} className="v3c-version">
                        <p className="v3c-correction-text">{h.correction}</p>
                        <p className="v3c-meta">Saved {dayText(h.day)}, {new Date(h.savedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}</p>
                        <button type="button" className="v3c-btn" onClick={() => keepVersion(a, h)}>Keep this version</button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <>
                    <p className="v3c-correction-text">{a.latest.correction}</p>
                    {a.latest.retestOn && <p className="v3c-meta">Retest on {longDay(a.latest.retestOn)}</p>}
                    <div className="v3c-box-actions">
                      {a.latest.interview ? (() => {
                        const target = a.latest.interview!;
                        const option = findOption(options, target);
                        return (
                          <button type="button" className="v3c-link" onClick={() => setConsult(target)}>
                            Interview Prep · {refLabel(target)} · {option ? option.label : 'not on this device'}
                          </button>
                        );
                      })() : <span />}
                      <button type="button" className="v3c-quiet" onClick={() => begin(a)} aria-label={`Edit the correction of ${dayText(a.latest.day)}`}><IconPencil />Edit</button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
          <div className="v3c-stack">
            {back('Back to section', true)}
            <button type="button" className="v3c-btn v3c-wide" onClick={() => begin()}><IconDrill />New drill</button>
          </div>
        </div>
      )}

      {open && draft && (
        <DrillPanel
          draft={draft}
          item={item}
          words={words}
          sourceName={sourceName}
          note={item.note}
          options={options}
          saving={saving}
          onDraft={patch}
          onSave={save}
          onClose={close}
        />
      )}
      {consult && (
        <InterviewConsult target={consult} option={findOption(options, consult)} content={ctx.content} saved={saved} onClose={() => setConsult(null)} />
      )}
    </section>
  );
}
