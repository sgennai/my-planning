// V3 Career: the ten entries, each with what you have saved for it (counted from the records that hold it)
// and the action that continues it, opening the screen that does the work: Practice at its track, the Story
// Bank, Create, Setup's modules, the meeting kit, Coaching, the Library. A module of yours that no entry
// names shows at the foot, with its own way in.
import { useMemo, useState } from 'react';
import { CAREER, ACTION_LABEL, ELSEWHERE, unmapped, type CareerAction, type CareerEntry } from './career';
import type { Route } from './routes';
import { IconChevron, IconArrowRight } from './icons';
import './career.css';

type Data = {
  practiceItems?: { track?: string; answer?: Record<string, unknown>; status?: string; _deleted?: boolean }[];
  stories?: unknown[];
  modules?: { id: string; name: string; status: string; family?: string }[];
  create?: { ideas?: unknown[]; posts?: { status?: string }[] };
  projects?: unknown[];
};

const TRACKS = ['interview', 'clevel', 'sales', 'execpresence', 'bfsi', 'leadership'];
const answered = (a: Record<string, unknown> | undefined) => !!a && Object.values(a).some(v => typeof v === 'string' && v.trim());

export function CareerScreen({ data, onRoute, onPractice }: { data: Data; onPersist: unknown; onRoute: (r: Route) => void; onPractice: (track: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const modules = useMemo(() => data.modules || [], [data.modules]);
  const items = (data.practiceItems || []).filter(i => !i._deleted);
  const orphans = useMemo(() => unmapped(modules.map(m => m.id), TRACKS), [modules]);

  const facts = (e: CareerEntry): string[] => {
    const out: string[] = [];
    for (const t of e.tracks) {
      const of = items.filter(i => i.track === t);
      if (of.length) out.push(`${of.filter(i => answered(i.answer)).length} of ${of.length} ${t === 'interview' ? 'questions' : 'prompts'} worked on`);
    }
    if (e.actions.includes('story-bank')) { const n = (data.stories || []).length; out.push(`${n} ${n === 1 ? 'story' : 'stories'} in the Story Bank`); }
    if (e.actions.includes('create')) {
      const posts = data.create?.posts || [];
      out.push(`${(data.create?.ideas || []).length} ideas · ${posts.filter(p => p.status === 'drafting').length} drafts`);
    }
    const mods = modules.filter(m => e.modules.includes(m.id));
    if (mods.length) out.push(mods.map(m => `${m.name}: ${m.status === 'active' ? 'active' : m.status}`).join(' · '));
    return out;
  };

  const act = (e: CareerEntry, a: CareerAction) => {
    switch (a) {
      case 'practice': return onPractice(e.tracks[0] ?? 'interview');
      case 'story-bank': return onPractice('interview');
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
      <header className="v3p-head"><div><h1 className="v3p-title">Career</h1><p className="v3p-sub">Ten areas, each opening the work you have saved for it.</p></div></header>
      <ul className="v3k-list">
        {CAREER.map(e => {
          const isOpen = open === e.id;
          const f = facts(e);
          return (
            <li key={e.id} className={`v3k-entry${isOpen ? ' is-open' : ''}`}>
              <button type="button" className="v3k-head" aria-expanded={isOpen} aria-controls={`v3k-${e.id}`} onClick={() => setOpen(isOpen ? null : e.id)}>
                <span className="v3k-text"><b>{e.title}</b><small>{e.use}</small></span>
                <IconChevron className="v3k-chev" />
              </button>
              <div className="v3k-body" id={`v3k-${e.id}`} hidden={!isOpen}>
                {f.length ? <ul className="v3k-facts">{f.map(x => <li key={x}>{x}</li>)}</ul> : <p className="v3-empty">Nothing saved here yet.</p>}
                <div className="v3k-actions">
                  {e.actions.map((a, i) => (
                    <button key={a} type="button" className={`v3-btn${i === 0 ? ' is-primary' : ''}`} onClick={() => act(e, a)}>
                      {ACTION_LABEL[a]}{i === 0 && <IconArrowRight />}
                    </button>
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
