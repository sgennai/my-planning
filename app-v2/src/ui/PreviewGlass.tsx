// Navigation 2.2 preview only: the one control that switches between the current glass (Navigation 2.1) and the
// new one (Liquid Glass B+B), at once and in place (nothing is reloaded or redrawn but the glass: the article, your
// place, the paper and every setting stay as they are), and copies the validation results. A small solid chip at
// the bottom left, deliberately unlike the glass being judged. It steps aside while a menu, a sheet or a dialog is
// open, and with the reader's controls while you read.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getLook, setLook, subscribe } from './liquid';
import { resultsText } from './preview-perf';

export function PreviewGlass() {
  const look = useSyncExternalStore(subscribe, getLook);
  const [note, setNote] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const timer = useRef(0);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => { if (text) { area.current?.focus(); area.current?.select(); } }, [text]);
  const say = (s: string) => {
    setNote(s);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNote(null), 2600);
  };
  const copy = async () => {
    const t = resultsText();
    try {
      await navigator.clipboard.writeText(t);
      say('Validation results copied. Paste them into our conversation.');
    } catch {
      setText(t);
    }
  };
  return (
    <>
      <div className="pv-glass" role="group" aria-label="Preview: compare the glass">
        <div className="pv-seg" role="radiogroup" aria-label="Glass">
          <button type="button" role="radio" aria-checked={look === 'current'} onClick={() => setLook('current')}>Current</button>
          <button type="button" role="radio" aria-checked={look === 'bb'} onClick={() => setLook('bb')}>New</button>
        </div>
        <button type="button" className="pv-copy" onClick={() => void copy()} aria-label="Copy validation results" title="Copy validation results">
          <svg viewBox="0 0 24 24" aria-hidden><rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
        </button>
      </div>
      {note && <p className="pv-note" role="status">{note}</p>}
      {text && (
        <div className="pv-sheet" role="dialog" aria-label="Validation results">
          <p>Copying wasn’t allowed here. Select the text, copy it, and paste it into our conversation.</p>
          <textarea ref={area} readOnly value={text} />
          <button type="button" onClick={() => setText(null)}>Close</button>
        </div>
      )}
    </>
  );
}
