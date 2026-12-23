// V3 Career: the ten entries, each with what you have saved for it (counted from the records that hold it)
// and the action that continues it, opening the screen that does the work: Practice at its track, the Story
// Bank, Create, Setup's modules, the meeting kit, Coaching, the Library. A module of yours that no entry
// names shows at the foot, with its own way in.
import { useMemo, useState } from 'react';
import { CAREER, ACTION_LABEL, ELSEWHERE, unmapped, careerFacts, careerStep, type CareerAction, type CareerEntry, type CareerData, type CareerStep } from './career';
import type { Route } from './routes';
import { IconChevron, IconArrowRight } from './icons';
import './career.css';

type Data = CareerData & { projects?: unknown[] };

const TRACKS = ['interview', 'clevel', 'sales', 'execpresence', 'bfsi', 'leadership'];

export function CareerScreen({ data, onRoute, onPractice }: {
  data: Data; onPersist: unknown; onRoute: (r: Route) => void; onPractice: (track: string, at?: { question?: string | null; mode?: string | null }) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const modules = useMemo(() => data.modules || [], [data.modules]);
  const orphans = useMemo(() => unmapped(modules.map(m => m.id), TRACKS), [modules]);

  const go = (e: CareerEntry, a: CareerAction, step?: CareerStep) => {
    switch (a) {
      case 'practice': return onPractice(step?.track ?? e.tracks[0] ?? 'interview', { question: step?.question ?? null });
      case 'story-bank': return onPractice('interview', { mode: 'stories' });
      case 'create': return onRoute('create');
      case 'setup': return onRoute('setup');
      case 'meeting-kit': return onRoute('takeaways');
      case 'coaching': return onRoute('coaching');
      case 'briefings': return onRoute('briefings');
      case 'articles': return onRoute('articles');
      case 'week': return onRoute('week');
    }
  };

  return (
    <div className="v3p v3k">
      <header className="v3p-head"><div><h1 className="v3p-title">Career</h1><p className="v3p-sub">Ten areas: each starts with one clear step, then takes up your latest work.</p></div></header>
      <ul className="v3k-list">
        {CAREER.map(e => {
          const isOpen = open === e.id;
          const f = careerFacts(e, data);
          const { step, resumed } = careerStep(e, data);
          return (
            <li key={e.id} className={`v3k-entry${isOpen ? ' is-open' : ''}`}>
              <button type="button" className="v3k-head" aria-expanded={isOpen} aria-controls={`v3k-${e.id}`} onClick={() => setOpen(isOpen ? null : e.id)}>
                <span className="v3k-text"><b>{e.title}</b><small>{e.use}</small></span>
                <IconChevron className="v3k-chev" />
              </button>
              <div className="v3k-body" id={`v3k-${e.id}`} hidden={!isOpen}>
                {f.length ? <p className="v3k-facts-line">{f.join(' · ')}</p> : <p className="v3-empty">Nothing saved here yet.</p>}
                <div className="v3k-actions">
                  <button type="button" className="v3-btn is-primary v3k-main" onClick={() => go(e, step.action, step)}>
                    <span>{step.label}{step.detail && <small>{step.detail}</small>}</span><IconArrowRight />
                  </button>
                  {e.actions.filter((_, i) => i > 0 || resumed).filter(a => !(resumed && a === step.action && a !== 'practice')).map(a => (
                    <button key={a} type="button" className="v3-link" onClick={() => go(e, a)}>{a === step.action ? (a === 'practice' ? 'Choose another' : ACTION_LABEL[a]) : ACTION_LABEL[a]}</button>
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {(orphans.modules.length > 0 || orphans.tracks.length > 0) && (
        <section className="v3-card v3k-other" aria-labelledby="v3k-other">
          <h2 className="v3-card-title" id="v3k-other">Your other modules</h2>
          <p className="v3-muted">Not part of the ten areas yet: they stay in Setup.</p>
          <ul className="v3k-facts">{orphans.modules.map(id => <li key={id}>{modules.find(m => m.id === id)?.name ?? id}</li>)}</ul>
          <button type="button" className="v3-btn" onClick={() => onRoute('setup')}>Open Setup</button>
        </section>
      )}
      <p className="v3k-elsewhere v3-muted">{Object.values(ELSEWHERE).join(' and ')} hold your reading and podcast modules.</p>
    </div>
  );
}
