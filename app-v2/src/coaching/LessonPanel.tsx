// V3: the daily lesson (PRODUIT, "Coaching"). The lessons and how they adapt live in the ChatGPT project
// "Executive English & Verbal Mastery": the app only hands over the project's own command, exactly
// "Start today's lesson", to copy, and opens the project from the link kept on this device. Nothing is sent,
// nothing is read back, the lesson's progress stays in the project, and no timer runs here.
import { useId, useRef, useState } from 'react';
import { Panel, IconDrill } from './parts';
import { checkLink, projectLink, setProjectLink, type LinkProblem } from './drafts';
import { DAILY_LESSON_COMMAND, PROJECT_NAME } from './prompt';
import { PROJECT_SIMULATION } from './flag';
import { IconCopy, IconExternal } from '../ui/icons';
import './coaching.css';

const PROBLEM: Record<LinkProblem, string> = {
  empty: "Paste the project's address.",
  'not-https': "Use the project's https address.",
  invalid: "That doesn't look like a web address.",
};

export function LessonPanel({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState(() => projectLink() ?? '');
  const [problem, setProblem] = useState<LinkProblem | null>(null);
  const command = useRef<HTMLInputElement | null>(null);
  const ids = { command: useId(), link: useId(), status: useId() };
  const hasLink = !!projectLink();

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(DAILY_LESSON_COMMAND);
      setStatus('Copied. Paste it into the project to start the lesson.');
    } catch {
      command.current?.focus();
      command.current?.select();
      setStatus("Couldn't copy. The command is selected: copy it with your device's Copy command.");
    }
  };
  const open = () => {
    const saved = projectLink();
    if (!saved) { setEditing(true); setStatus('Set the project link first. It stays on this device.'); return; }
    if (!navigator.onLine) { setStatus("You're offline. Open the project once you're back online."); return; }
    window.open(PROJECT_SIMULATION || saved, '_blank', 'noopener,noreferrer');
    setStatus('The project opened beside this page.');
  };
  const save = () => {
    const p = checkLink(link);
    setProblem(p);
    if (p || !setProjectLink(link)) return;
    setEditing(false);
    setStatus('Project link saved on this device.');
  };

  return (
    <Panel eyebrow={<>Coaching <span aria-hidden>/</span> Daily lesson</>} title="Executive English" onClose={onClose}>
      <p className="v3c-project">{PROJECT_NAME}</p>
      <p className="v3c-meta">Your lessons, their level and your progress stay in the ChatGPT project. Start today's from there with its own command.</p>
      <label className="v3c-label" htmlFor={ids.command}>Command for the project</label>
      <input id={ids.command} ref={command} className="v3c-field v3c-command" value={DAILY_LESSON_COMMAND} readOnly aria-describedby={ids.status} />
      <div className="v3c-row">
        <button type="button" className="v3c-btn is-primary" onClick={copy}><IconCopy />Copy command</button>
        <button type="button" className="v3c-btn" onClick={open}><IconExternal />Open project</button>
      </div>
      <p className="v3c-status" id={ids.status} role="status">{status ?? 'Nothing is sent automatically. No timer runs here.'}</p>
      {editing && (
        <form className="v3c-linkform" onSubmit={e => { e.preventDefault(); save(); }}>
          <label className="v3c-label" htmlFor={ids.link}>Project link</label>
          <input id={ids.link} className="v3c-field" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            placeholder="https://" value={link} onChange={e => setLink(e.target.value)} aria-invalid={!!problem || undefined} aria-describedby={`${ids.link}-help`} autoFocus />
          <p className={`v3c-help${problem ? ' is-error' : ''}`} id={`${ids.link}-help`}>
            {problem ? PROBLEM[problem] : PROJECT_SIMULATION ? 'Kept on this device only. In this local build, Open project shows a simulation.' : 'Kept on this device only.'}
          </p>
          <div className="v3c-row">
            <button type="submit" className="v3c-btn is-primary">Save link</button>
            <button type="button" className="v3c-btn" onClick={() => { setEditing(false); setProblem(null); setLink(projectLink() ?? ''); }}>Cancel</button>
          </div>
        </form>
      )}
      <div className="v3c-foot">
        {!editing ? <button type="button" className="v3c-link" onClick={() => setEditing(true)}>{hasLink ? 'Edit project link' : 'Set project link'}</button> : <span />}
        <span className="v3c-meta"><IconDrill className="v3c-inline-ico" /> Drills from your takeaways are separate</span>
      </div>
    </Panel>
  );
}
