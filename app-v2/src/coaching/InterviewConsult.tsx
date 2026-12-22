// V3 pilot: the Interview Prep question or story a correction is linked to, read only. It lists every
// correction linked to it, from any takeaway, so a correction is found again before an interview. Nothing
// is copied into Practice and no editor opens: Interview Prep's own records are never written (REL-09).
import { Panel } from './parts';
import { attemptsLinking, longDay, refLabel, type InterviewOption, type InterviewRef } from './corrections';
import { roleInfo } from '../intelligence/kit';
import type { SavedInsight } from '../intelligence/saved';
import { listTextOf } from '../intelligence/notebook';
import { dayNameShort, formatDayCompact } from '../routine/dates';

export function InterviewConsult({ target, option, content, saved, onClose }: {
  target: InterviewRef;
  option: InterviewOption | null;
  content: unknown[] | undefined;
  saved: SavedInsight[];
  onClose: () => void;
}) {
  const attempts = attemptsLinking(content, target);
  return (
    <Panel
      eyebrow={<>Interview Prep <span aria-hidden>/</span> {refLabel(target)}</>}
      title={option ? option.label : `This ${target.kind} isn't on this device`}
      onClose={onClose}
    >
      <p className="v3c-meta">
        {option
          ? 'Read only. Nothing here changes Interview Prep.'
          : 'It may have been removed, or not have reached this device yet. The corrections linked to it stay with their takeaways.'}
      </p>
      <h3 className="v3c-subhead">Corrections from your drills · {attempts.length}</h3>
      {attempts.length ? (
        <ul className="v3c-consult">
          {attempts.map(a => {
            const from = saved.find(s => s.id === a.takeawayId);
            return (
              <li key={a.attemptId}>
                <p className="v3c-meta">{dayNameShort(a.latest.day)} {formatDayCompact(a.latest.day)} · {roleInfo(a.latest.role).label}{a.conflict && ' · changed on two devices'}</p>
                <p className="v3c-correction-text">{a.latest.correction}</p>
                {a.latest.retestOn && <p className="v3c-meta">Retest on {longDay(a.latest.retestOn)}</p>}
                <p className="v3c-meta">{from ? <>From the takeaway “{listTextOf(from)}”</> : 'Its takeaway is no longer in Takeaways.'}</p>
              </li>
            );
          })}
        </ul>
      ) : <p className="v3c-meta">No correction is linked to it yet.</p>}
    </Panel>
  );
}
