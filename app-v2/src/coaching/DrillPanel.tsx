// V3 pilot: the drill's panel, in its two states (ROUTINE V3 02, pages 2 and 3). ChatGPT drill: the message,
// yours to review and edit, then two separate gestures, Copy prompt and Open project. Log my return: the one
// correction to keep (the only thing required), a retest date and a link to Interview Prep if you want them.
// Every keystroke is kept in the draft, so a reload, going offline or leaving for ChatGPT loses nothing.
import { useId, useRef, useState } from 'react';
import { Panel } from './parts';
import { roleInfo, ROLES, type Role } from '../intelligence/kit';
import { checkLink, projectLink, setProjectLink, type DrillDraft, type LinkProblem } from './drafts';
import { findOption, longDay, type InterviewOption } from './corrections';
import { DRILL_MINUTES, PROJECT_NAME, withNote } from './prompt';
import { contextLine, messageFor, withContext } from './prompt';
import type { SavedInsight } from '../intelligence/saved';
import { PROJECT_SIMULATION } from './flag';
import { IconCheck, IconChevronRight, IconCopy, IconExternal } from '../ui/icons';
import { dayKeyOf } from '../routine/dates';

type Status =
  | 'copied' | 'copy-failed' | 'opened' | 'offline' | 'no-link' | 'link-saved' | null;

const STATUS_TEXT: Record<Exclude<Status, null>, string> = {
  copied: 'Copied. Paste it into a new conversation in the project.',
  'copy-failed': "Couldn't copy. The message is selected: copy it with your device's Copy command.",
  opened: 'The project opened beside this page. Come back here to log your return.',
  offline: "You're offline. Your draft stays here: open the project once you're back online.",
  'no-link': 'Set the project link first. It stays on this device.',
  'link-saved': 'Project link saved on this device.',
};

const LINK_PROBLEM: Record<LinkProblem, string> = {
  empty: "Paste the project's address.",
  'not-https': "Use the project's https address.",
  invalid: "That doesn't look like a web address.",
};

export interface DrillPanelProps {
  /** The takeaway, for the drill's own role and its context line. */
  item?: SavedInsight;
  draft: DrillDraft;
  /** The words kept, as the drill quotes them. */
  words: string;
  sourceName: string;
  note: string;
  options: InterviewOption[];
  saving: boolean;
  onDraft: (patch: Partial<DrillDraft>) => void;
  onSave: () => void;
  onClose: () => void;
}

export function DrillPanel({ draft, item, words, sourceName, note, options, saving, onDraft, onSave, onClose }: DrillPanelProps) {
  // The drill's own role: it starts from the meeting kit's and changing it here leaves the kit as it is. The
  // text follows the role until you edit it; then it stays yours, with the new role's text one choice away.
  const [kept, setKept] = useState<Role | null>(null);
  const added = { note: draft.noteAdded, context: !!draft.contextAdded };
  const chooseRole = (next: Role) => {
    if (!item || next === draft.role) return;
    const untouched = draft.message === messageFor(item, draft.role, added);
    if (untouched) { setKept(null); onDraft({ role: next, message: messageFor(item, next, added) }); }
    else { setKept(next); onDraft({ role: next }); }
  };
  const context = item ? contextLine(item) : '';
  const [status, setStatus] = useState<Status>(null);
  const [editingLink, setEditingLink] = useState(false);
  const [link, setLink] = useState(() => projectLink() ?? '');
  const [linkProblem, setLinkProblem] = useState<LinkProblem | null>(null);
  const [errors, setErrors] = useState<{ correction?: string; interview?: string }>({});
  const message = useRef<HTMLTextAreaElement | null>(null);
  const ids = { role: useId(), roleNote: useId(), message: useId(), link: useId(), correction: useId(), retest: useId(), linkBox: useId(), pick: useId(), status: useId() };
  const role = roleInfo(draft.role);
  const hasLink = !!projectLink();

  const copy = async () => {
    const box = message.current;
    if (!box) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(box.value);
      setStatus('copied');
    } catch {
      // Copying by hand stays possible: the whole message, selected.
      box.focus({ preventScroll: true });
      box.setSelectionRange(0, box.value.length);
      setStatus('copy-failed');
    }
  };

  const open = () => {
    const saved = projectLink();
    if (!saved) { setEditingLink(true); setStatus('no-link'); return; }
    if (!navigator.onLine) { setStatus('offline'); return; }
    // The pilot never leaves this computer: the address is only stored, a local simulation opens instead.
    window.open(PROJECT_SIMULATION || saved, '_blank', 'noopener,noreferrer');
    setStatus('opened');
  };

  const saveLink = () => {
    const problem = checkLink(link);
    setLinkProblem(problem);
    if (problem || !setProjectLink(link)) return;
    setEditingLink(false);
    setStatus('link-saved');
  };

  const save = () => {
    const next: typeof errors = {};
    if (!draft.correction.trim()) next.correction = 'Write the one correction you want to keep.';
    if (draft.link && !findOption(options, draft.interview)) next.interview = 'Choose the question or story to link, or untick the box.';
    setErrors(next);
    if (next.correction || next.interview) {
      document.getElementById(next.correction ? ids.correction : ids.pick)?.focus();
      return;
    }
    onSave();
  };

  if (draft.step === 'drill') {
    return (
      <Panel eyebrow={<>Coaching <span aria-hidden>/</span> {role.label}</>} title="ChatGPT drill" onClose={onClose} focusKey="drill">
        <p className="v3c-project">{PROJECT_NAME}</p>
        <p className="v3c-meta">Independent drill <span aria-hidden>·</span> {DRILL_MINUTES} min <span aria-hidden>·</span> {sourceName}</p>
        {item && (
          <>
            <label className="v3c-label" htmlFor={ids.role}>Drill role</label>
            <select id={ids.role} className="v3c-field v3c-select" value={draft.role} onChange={e => chooseRole(e.target.value as Role)} aria-describedby={ids.roleNote}>
              {ROLES.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
            <p className="v3c-hint" id={ids.roleNote}>
              {kept ? <>Your edited text is kept. <button type="button" className="v3c-inline" onClick={() => { onDraft({ message: messageFor(item, kept, added) }); setKept(null); }}>Use the {roleInfo(kept).label} text instead</button></>
                : 'For this drill only: the meeting kit keeps its role.'}
            </p>
          </>
        )}
        <label className="v3c-label" htmlFor={ids.message}>Message for ChatGPT</label>
        <textarea
          id={ids.message}
          ref={message}
          className="v3c-field v3c-message"
          value={draft.message}
          onChange={e => onDraft({ message: e.target.value })}
          spellCheck
          aria-describedby={ids.status}
        />
        {item && context && !draft.contextAdded && (
          <button type="button" className="v3c-quiet" onClick={() => onDraft({ message: withContext(draft.message, item), contextAdded: true })}>
            Add where it comes from
          </button>
        )}
        {note && !draft.noteAdded && (
          <button type="button" className="v3c-quiet" onClick={() => onDraft({ message: withNote(draft.message, note), noteAdded: true })}>
            Add my note to the message
          </button>
        )}
        <div className="v3c-row">
          <button type="button" className="v3c-btn is-primary" onClick={copy}><IconCopy />Copy prompt</button>
          <button type="button" className="v3c-btn" onClick={open}><IconExternal />Open project</button>
        </div>
        <p className="v3c-status" id={ids.status} role="status">{status ? STATUS_TEXT[status] : 'Review the text before you paste it. Nothing is sent automatically.'}</p>
        {editingLink && (
          <form className="v3c-linkform" onSubmit={e => { e.preventDefault(); saveLink(); }}>
            <label className="v3c-label" htmlFor={ids.link}>Project link</label>
            <input
              id={ids.link}
              className="v3c-field"
              type="url"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="https://"
              value={link}
              onChange={e => setLink(e.target.value)}
              aria-invalid={!!linkProblem || undefined}
              aria-describedby={`${ids.link}-help`}
              autoFocus
            />
            <p className={`v3c-help${linkProblem ? ' is-error' : ''}`} id={`${ids.link}-help`}>
              {linkProblem ? LINK_PROBLEM[linkProblem] : PROJECT_SIMULATION
                ? 'Kept on this device only. In this pilot, Open project shows a local simulation and contacts nothing.'
                : 'Kept on this device only. Nothing about a drill is added to it.'}
            </p>
            <div className="v3c-row">
              <button type="submit" className="v3c-btn is-primary">Save link</button>
              <button type="button" className="v3c-btn" onClick={() => { setEditingLink(false); setLinkProblem(null); setLink(projectLink() ?? ''); }}>Cancel</button>
            </div>
          </form>
        )}
        <div className="v3c-foot">
          {!editingLink
            ? <button type="button" className="v3c-link" onClick={() => setEditingLink(true)}>{hasLink ? 'Edit project link' : 'Set project link'}</button>
            : <span />}
          <button type="button" className="v3c-link" onClick={() => onDraft({ step: 'return' })}>Log my return<IconChevronRight /></button>
        </div>
      </Panel>
    );
  }

  const today = dayKeyOf(new Date());
  return (
    <Panel eyebrow={<>Coaching <span aria-hidden>/</span> {sourceName}</>} title="Log my return" onClose={onClose} focusKey="return">
      <p className="v3c-question-small">{words}</p>
      <label className="v3c-label" htmlFor={ids.correction}>One correction to keep</label>
      <textarea
        id={ids.correction}
        className="v3c-field v3c-correction"
        value={draft.correction}
        onChange={e => { onDraft({ correction: e.target.value }); if (errors.correction) setErrors(x => ({ ...x, correction: undefined })); }}
        placeholder="The one thing you'll do differently next time."
        aria-required="true"
        aria-invalid={!!errors.correction || undefined}
        aria-describedby={errors.correction ? `${ids.correction}-error` : undefined}
      />
      {errors.correction && <p className="v3c-help is-error" id={`${ids.correction}-error`}>{errors.correction}</p>}
      <label className="v3c-label" htmlFor={ids.retest}>Retest date <span className="v3c-optional">Optional</span></label>
      <input
        id={ids.retest}
        className="v3c-field v3c-date"
        type="date"
        min={today}
        value={draft.retestOn}
        onChange={e => onDraft({ retestOn: e.target.value })}
        aria-describedby={draft.retestOn ? `${ids.retest}-day` : undefined}
      />
      {draft.retestOn && /^\d{4}-\d{2}-\d{2}$/.test(draft.retestOn) && <p className="v3c-help" id={`${ids.retest}-day`}>{longDay(draft.retestOn)}</p>}
      <label className="v3c-check" htmlFor={ids.linkBox}>
        <input id={ids.linkBox} type="checkbox" checked={draft.link} onChange={e => onDraft({ link: e.target.checked })} />
        <span>Link to Interview Prep</span>
      </label>
      {draft.link && (options.length ? (
        <>
          <label className="intel-vh" htmlFor={ids.pick}>Interview Prep question or story</label>
          <select
            id={ids.pick}
            className="v3c-field v3c-select"
            value={draft.interview ? `${draft.interview.kind}:${draft.interview.id}` : ''}
            onChange={e => {
              const [kind, ...rest] = e.target.value.split(':');
              onDraft({ interview: e.target.value ? { kind: kind as 'question' | 'story', id: rest.join(':') } : null });
              if (errors.interview) setErrors(x => ({ ...x, interview: undefined }));
            }}
            aria-invalid={!!errors.interview || undefined}
            aria-describedby={errors.interview ? `${ids.pick}-error` : undefined}
          >
            <option value="">Choose a question or a story</option>
            {options.map(o => (
              <option key={`${o.kind}:${o.id}`} value={`${o.kind}:${o.id}`}>{o.kind === 'question' ? 'Question' : 'Story'} / {o.label}</option>
            ))}
          </select>
          {errors.interview && <p className="v3c-help is-error" id={`${ids.pick}-error`}>{errors.interview}</p>}
        </>
      ) : <p className="v3c-help">No Interview Prep question or story is on this device yet.</p>)}
      <div className="v3c-row">
        <button type="button" className="v3c-btn is-primary" onClick={save} disabled={saving} aria-disabled={saving || undefined}>
          <IconCheck />{saving ? 'Saving…' : 'Save note'}
        </button>
        <button type="button" className="v3c-btn" onClick={() => onDraft({ step: 'drill' })}>Back to drill</button>
      </div>
    </Panel>
  );
}
