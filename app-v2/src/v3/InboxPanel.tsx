// V3.1 (2, "Settings, Inbox et Weekly review"): the Inbox in the drill's opaque panel, as Settings. What it does
// is the Inbox's before: capture a thought, mark one done (it leaves the list, with an Undo for a few seconds),
// delete one after a confirmation. The newest first; each write goes through the app's persist, item by item.
import { useEffect, useId, useRef, useState } from 'react';
import { Panel } from '../coaching/parts';
import './settings.css';

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Item { id: string; text: string; createdAt: string; actioned?: boolean }
type Persist = (mutator: (d: any) => any) => unknown;

const ago = (iso: string, now = Date.now()) => {
  const ms = now - new Date(iso).getTime();
  const h = ms / 3_600_000;
  if (h < 1) return `${Math.max(1, Math.floor(ms / 60000))} min ago`;
  if (h < 24) return `${Math.floor(h)} h ago`;
  if (h < 24 * 7) return `${Math.floor(h / 24)} d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

export function InboxPanel({ inbox, onPersist, onClose }: { inbox: Item[]; onPersist: Persist; onClose: () => void }) {
  const [draft, setDraft] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [undo, setUndo] = useState<Item | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const id = useId();
  const items = [...(inbox || [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const stamp = () => new Date().toISOString();
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 6000); return () => clearTimeout(t); }, [undo]);

  const add = () => {
    const text = draft.trim();
    if (!text) return;
    const item = { id: `inbox-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, createdAt: stamp(), actioned: false };
    onPersist(d => ({ ...d, inbox: [item, ...(d.inbox || [])], lastModified: stamp() }));
    setDraft('');
    field.current?.focus();
  };
  const remove = (it: Item) => onPersist(d => ({ ...d, inbox: (d.inbox || []).filter((x: Item) => x.id !== it.id), lastModified: stamp() }));
  const restore = (it: Item) => onPersist(d => ({ ...d, inbox: (d.inbox || []).some((x: Item) => x.id === it.id) ? d.inbox : [it, ...(d.inbox || [])], lastModified: stamp() }));

  return (
    <Panel eyebrow="Inbox" title={items.length ? `${items.length} capture${items.length === 1 ? '' : 's'}` : 'All clear'} label="Inbox" onClose={onClose} className="v3g">
      <div className="v3g-body">
        <label className="v3g-field-label" htmlFor={`${id}-new`}>Capture a thought</label>
        <div className="v3i-compose">
          <input id={`${id}-new`} ref={field} className="v3c-field v3g-input" value={draft} placeholder="What's on your mind?" autoComplete="off"
            onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
          {/* Always there: with nothing typed it brings you back to the field. */}
          <button type="button" className="v3c-btn is-primary" onClick={() => (draft.trim() ? add() : field.current?.focus())}>Add</button>
        </div>
        {undo && (
          <p className="v3g-note v3i-undo" role="status">“{undo.text}” done. <button type="button" className="v3g-link" onClick={() => { restore(undo); setUndo(null); }}>Undo</button></p>
        )}
        {items.length ? (
          <ul className="v3g-list v3i-list" aria-label="Captures">
            {items.map(it => (
              <li key={it.id} className="v3i-item">
                {confirm === it.id ? (
                  <div className="v3i-confirm" role="group" aria-label={`Delete “${it.text}”?`}>
                    <p className="v3g-confirm-title">Delete “{it.text}”?</p>
                    <div className="v3g-actions">
                      <button type="button" className="v3c-btn is-danger" onClick={() => { remove(it); setConfirm(null); }}>Delete</button>
                      <button type="button" className="v3c-btn" onClick={() => setConfirm(null)}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <button type="button" className="v3i-done" aria-label={`Mark done: ${it.text}`} onClick={() => { remove(it); setUndo(it); }}><span aria-hidden /></button>
                    <span className="v3i-text"><span>{it.text}</span><small>{ago(it.createdAt)}</small></span>
                    <button type="button" className="v3i-del" aria-label={`Delete: ${it.text}`} onClick={() => setConfirm(it.id)}>Delete</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="v3g-note">Nothing waiting. What you capture here waits until you mark it done.</p>}
      </div>
      <div className="v3g-foot"><button type="button" className="v3c-btn" onClick={onClose}>Close</button></div>
    </Panel>
  );
}
