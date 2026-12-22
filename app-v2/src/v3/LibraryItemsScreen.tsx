// V3 Library › Podcasts and Webinars: an episode or a session you add, with its link, where to resume, your
// note and how far you are, all kept and synced; you resume at the source. For Podcasts, the shows you follow
// (kept since the first Intake) open at their source too. No player and nothing made up.
import { useId, useState } from 'react';
import { itemsOf, newItem, withItem, patchItem, withoutItem, cleanUrl, PROGRESS, type ItemKind, type LibraryItem } from './library';
import { IconExternal, IconPlus, IconChevron } from './icons';
import './library.css';

type Data = { content?: unknown[]; learning?: { kind?: string; title?: string; url?: string; id?: string }[] };
type Persist = (mutator: (d: Data & Record<string, unknown>) => Data & Record<string, unknown>) => unknown;

const NAMES: Record<ItemKind, { title: string; one: string; about: string; place: string }> = {
  podcast: { title: 'Podcasts', one: 'episode', about: 'Episodes you are listening to, with your place and your notes.', place: 'e.g. 34:10' },
  webinar: { title: 'Webinars', one: 'session', about: 'Sessions you are watching, with your place and your notes.', place: 'e.g. 1:02:30, or slide 14' },
};
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

export function LibraryItemsScreen({ kind, data, onPersist, onBack }: { kind: ItemKind; data: Data; onPersist: Persist; onBack: (() => void) | null }) {
  const name = NAMES[kind];
  const items = itemsOf(data.content, kind);
  const shows = kind === 'podcast' ? (data.learning || []).filter(l => l.kind === 'podcast' && l.url) : [];
  const [adding, setAdding] = useState(false);
  const write = (f: (c: unknown[] | undefined) => unknown[]) => onPersist(d => ({ ...d, content: f(d.content), lastModified: new Date().toISOString() }));

  return (
    <div className="v3p v3l">
      {onBack && <button type="button" className="v3p-back" onClick={onBack}><IconChevron />Library</button>}
      <header className="v3p-head">
        <div><h1 className="v3p-title">{name.title}</h1><p className="v3p-sub">{name.about}</p></div>
        {!adding && <button type="button" className="v3-btn is-primary" onClick={() => setAdding(true)}><IconPlus />Add {name.one}</button>}
      </header>
      {adding && <AddForm kind={kind} onCancel={() => setAdding(false)} onAdd={(title, url) => { write(c => withItem(c, newItem(kind, title, url))); setAdding(false); }} />}
      {items.length ? (
        <ul className="v3l-items">
          {items.map(i => <Item key={i.id} item={i} place={name.place} write={write} one={name.one} />)}
        </ul>
      ) : !adding && <p className="v3-empty v3-card">No {name.one} yet. Add one with its link: you keep your place and notes here, and resume at the source.</p>}
      {shows.length > 0 && (
        <section className="v3l-shows" aria-labelledby="v3l-shows">
          <h2 className="v3-card-title" id="v3l-shows">Shows you follow</h2>
          <ul className="v3-rows">
            {shows.map(s => (
              <li key={s.id || s.url}><a className="v3l-show" href={s.url} target="_blank" rel="noopener noreferrer"><span>{s.title}</span><small>{host(s.url!)}</small><IconExternal /></a></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function AddForm({ kind, onAdd, onCancel }: { kind: ItemKind; onAdd: (title: string, url: string) => void; onCancel: () => void }) {
  const id = useId();
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  return (
    <form className="v3-card v3l-add" noValidate onSubmit={e => {
      e.preventDefault();
      const clean = cleanUrl(url);
      if (!title.trim()) { setError('Give it a title.'); return; }
      if (!clean) { setError('Paste its web address (https).'); return; }
      onAdd(title, clean);
    }}>
      <label className="v3-label" htmlFor={`${id}-t`}>Title</label>
      <input id={`${id}-t`} className="v3-field" value={title} onChange={e => { setTitle(e.target.value); setError(''); }} autoFocus />
      <label className="v3-label" htmlFor={`${id}-u`}>Link to the {kind === 'podcast' ? 'episode' : 'session'}</label>
      <input id={`${id}-u`} className="v3-field" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://" value={url}
        onChange={e => { setUrl(e.target.value); setError(''); }} aria-invalid={!!error || undefined} aria-describedby={`${id}-e`} />
      <p className="v3l-error" id={`${id}-e`} role="status">{error}</p>
      <div className="v3l-actions">
        <button type="submit" className="v3-btn is-primary">Add</button>
        <button type="button" className="v3-btn" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function Item({ item, place, write, one }: { item: LibraryItem; place: string; write: (f: (c: unknown[] | undefined) => unknown[]) => void; one: string }) {
  const id = useId();
  const [resume, setResume] = useState(item.resumeAt);
  const [note, setNote] = useState(item.note);
  const save = (patch: Partial<Pick<LibraryItem, 'resumeAt' | 'note' | 'progress'>>) => write(c => patchItem(c, item.id, patch));
  return (
    <li className="v3-card v3l-item">
      <div className="v3l-item-head">
        <div><h2 className="v3l-item-title">{item.title}</h2><p className="v3-muted">{host(item.url)}</p></div>
        <a className="v3-btn" href={item.url} target="_blank" rel="noopener noreferrer">Resume at the source<IconExternal /></a>
      </div>
      <div className="v3-chips" role="group" aria-label={`Progress of ${item.title}`}>
        {PROGRESS.map(p => <button key={p.id} type="button" className="v3-chip" aria-pressed={item.progress === p.id} onClick={() => save({ progress: p.id })}>{p.label}</button>)}
      </div>
      <div className="v3l-fields">
        <div>
          <label className="v3-label" htmlFor={`${id}-r`}>Where to resume</label>
          <input id={`${id}-r`} className="v3-field" value={resume} placeholder={place} onChange={e => setResume(e.target.value)} onBlur={() => resume !== item.resumeAt && save({ resumeAt: resume.trim() })} />
        </div>
        <div>
          <label className="v3-label" htmlFor={`${id}-n`}>Note</label>
          <textarea id={`${id}-n`} className="v3-field v3l-note" value={note} onChange={e => setNote(e.target.value)} onBlur={() => note !== item.note && save({ note })} />
        </div>
      </div>
      <button type="button" className="v3l-remove" onClick={() => { if (window.confirm(`Remove “${item.title}” from your ${one}s? Its place and note go with it.`)) write(c => withoutItem(c, item.id)); }}>Remove</button>
    </li>
  );
}
