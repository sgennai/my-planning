// The reader's smaller parts: its icons (the prototype's), the lead picture, a picture full size, the
// appearance popover, the contents, and the Active Reading panel. The panel holds this article's reading,
// Keep offline and the original, then your highlights and notes (Phase 3, ReaderNotes.tsx): only what is
// there, nothing invented.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { DARK_PAPERS, LIGHT_PAPERS, RANGES, sideOf, type Paper, type PrefsPatch, type ReaderMode, type ReaderPrefs } from './reader-prefs';
import { useTextScale } from '../intelligence/useTextScale';
import type { Heading } from './sanitize';
import { imageFor } from './images';
import { EXPAND_PATH, isTall, nextFrame } from './reader-images';

const PATHS = {
  back: <path d="m14 5-7 7 7 7" />,
  contents: <><path d="M5 6h14M5 12h14M5 18h14" /><circle cx="3" cy="6" r=".4" /><circle cx="3" cy="12" r=".4" /><circle cx="3" cy="18" r=".4" /></>,
  panel: <><rect x="3" y="4" width="18" height="16" rx="2.6" /><path d="M15 4v16" /></>,
  circle: <circle cx="12" cy="12" r="8" />,
  done: <><circle cx="12" cy="12" r="8" /><path d="m8.5 12 2.4 2.5 4.7-5.4" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  expand: <path d={EXPAND_PATH} />,
  // The prototype's highlighter; a note; Takeaways' bookmark.
  highlight: <path d="m3 20 4-1 12-12-3-3L4 16z M14 6l3 3M9 21h12" />,
  note: <><path d="M5 4h14v11l-5 5H5z" /><path d="M14 20v-5h5M8.5 9h7M8.5 12.5h4" /></>,
  takeaway: <path d="M7 4h10v16l-5-3.6L7 20z" />,
  // The floating controls and the More menu (the Matter-inspired study).
  more: <><circle cx="5.5" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="18.5" cy="12" r="1.4" fill="currentColor" stroke="none" /></>,
  share: <path d="M12 15V3.5M7.8 7.5 12 3.3l4.2 4.2M7.5 10.5H6a1.5 1.5 0 0 0-1.5 1.5v7.5A1.5 1.5 0 0 0 6 21h12a1.5 1.5 0 0 0 1.5-1.5V12a1.5 1.5 0 0 0-1.5-1.5h-1.5" />,
  export: <path d="M12 3.5V15m-4.3-4.3L12 15l4.3-4.3M4.5 14.5v4A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5v-4" />,
  offline: <path d="M12 4v10.5m-4.2-4.2L12 14.5l4.2-4.2M5 19.5h14" />,
  print: <><path d="M7 9V4h10v5" /><rect x="3.5" y="9" width="17" height="8" rx="2" /><path d="M7 14h10v6H7z" /></>,
  original: <path d="M7 17 17 7M9 7h8v8" />,
  // Liked (2.1), after Matter's bookmark: drawn as a line, filled when on (intake-reader.css).
  bookmark: <path d="M7.2 3.8h9.6a1 1 0 0 1 1 1v15.6l-5.8-4.2-5.8 4.2V4.8a1 1 0 0 1 1-1z" />,
};
export function Icon({ name }: { name: keyof typeof PATHS }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{PATHS[name]}</svg>;
}

/**
 * The article's lead picture, when it isn't already in its text; nothing when it can't be shown. Never cropped
 * (2.1): decoded off the page first so its size is known, then shown whole, in its own shape, inside `steady`,
 * so the text below it doesn't move under your reading line.
 */
export function HeroImage({ src, sigOf, keptBy, steady }: { src: string; sigOf: (url: string) => Promise<string | null>; keptBy: RefObject<number | undefined>; steady: (change: () => void) => void }) {
  const [shown, setShown] = useState<{ url: string; direct: boolean; w: number; h: number } | null>(null);
  useEffect(() => {
    let made: string | null = null;
    let alive = true;
    void sigOf(src).then(sig => imageFor(src, { keptBy: keptBy.current, sig })).then(async r => {
      if (!alive) return;
      if ('blob' in r) made = URL.createObjectURL(r.blob);
      else if (r.missing === 'offline' || navigator.onLine === false) return;
      const url = made ?? src;
      const probe = new Image();
      if (!made) probe.referrerPolicy = 'no-referrer';
      probe.src = url;
      await probe.decode().catch(() => undefined);
      await nextFrame();
      if (!alive) return;
      const next = { url, direct: !made, w: probe.naturalWidth, h: probe.naturalHeight };
      steady(() => flushSync(() => setShown(next)));
    });
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [src, sigOf, keptBy, steady]);
  if (!shown) return null;
  const { w, h } = shown;
  return (
    <div className="ikr-hero">
      <img
        src={shown.url} alt="" decoding="async" referrerPolicy="no-referrer"
        width={w || undefined} height={h || undefined} style={w && h ? { '--ikr-r': +(w / h).toFixed(4) } as CSSProperties : undefined}
        onError={() => steady(() => flushSync(() => setShown(null)))}
      />
      {w > 0 && isTall(w, h) && <button type="button" className="ikr-whole"><Icon name="expand" />View full size</button>}
    </div>
  );
}

export interface Viewing {
  src: string;
  alt: string;
  caption: string | null;
  /** From the publisher directly (no copy on the device): sent without a referrer, as in the text. */
  direct: boolean;
  /** Where the focus goes back to. */
  from: HTMLElement | null;
}

/**
 * A picture full size, over everything (a modal <dialog>, in the top layer): as wide as the screen allows and
 * no wider than itself, scrolling down a tall one, its description and caption kept. Close, Escape or a tap
 * beside it closes it. It changes nothing in the article, so your place stays where it was.
 */
export function PictureViewer({ pic, onClose }: { pic: Viewing; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = box.current;
    if (!d) return;
    d.showModal();
    d.scrollTop = 0;
    d.focus({ preventScroll: true }); // the dialog itself (named by its picture), Close next
    const from = pic.from;
    return () => {
      if (d.open) d.close();
      if (from?.isConnected) from.focus({ preventScroll: true });
    };
  }, [pic]);
  return (
    <dialog
      ref={box} className="ikr-viewer" tabIndex={-1} aria-label={pic.alt ? `Picture: ${pic.alt}` : 'Picture, full size'}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget || (e.target as Element).classList.contains('ikr-viewer-pic')) onClose(); }}
    >
      <div className="ikr-viewer-bar">
        <span className="ikr-caption">{pic.alt || 'Full size'}</span>
        <button type="button" className="ikr-icon" onClick={onClose} aria-label="Close the picture" title="Close"><Icon name="close" /></button>
      </div>
      <figure className="ikr-viewer-pic">
        <img src={pic.src} alt={pic.alt} referrerPolicy={pic.direct ? 'no-referrer' : undefined} />
        {pic.caption && <figcaption>{pic.caption}</figcaption>}
      </figure>
    </dialog>
  );
}

/** Focus goes in when it opens and back to what opened it when it closes. */
function useFocusIn(box: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // Without scrolling: a sheet still below the screen as it starts to rise would be scrolled into view, and the
    // reader with it (the Appearance sheet's first frame at the top of the screen).
    box.current?.querySelector<HTMLElement>('button, input, a[href]')?.focus({ preventScroll: true });
    return () => { if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, [box]);
}

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A pull down this far, or this fast (px/ms), lets the sheet go. */
const SHEET_PULL = 80;
const SHEET_FLICK = 0.5;
/** The sheet leaving: its slide, and a fallback should no transition end arrive (a hidden page has none). */
const SHEET_OUT_MS = 380;

const SUN = <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />;
const MODES: { id: ReaderMode; label: string; icon: ReactNode }[] = [
  { id: 'auto', label: 'Auto', icon: <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M12 3.8a8.2 8.2 0 0 0 0 16.4z" fill="currentColor" /></svg> },
  { id: 'light', label: 'Light', icon: <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />{SUN}</svg> },
  { id: 'dark', label: 'Dark', icon: <svg viewBox="0 0 24 24" aria-hidden><path d="M19.5 14.2A7.8 7.8 0 0 1 9.8 4.5a7.8 7.8 0 1 0 9.7 9.7z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg> },
];
/** Each paper as its tile shows it: the paper, the text on it, its edge (the reader's own tokens, intake-reader.css). */
const PAPERS: Record<Paper, { name: string; bg: string; ink: string; edge: string }> = {
  white: { name: 'White', bg: '#fffdfa', ink: '#2c2d35', edge: 'rgba(45, 58, 96, .16)' },
  sepia: { name: 'Sepia', bg: '#f7efdf', ink: '#453b2e', edge: 'rgba(135, 104, 58, .26)' },
  dawn: { name: 'Dawn', bg: '#fcf0ee', ink: '#3d2c30', edge: 'rgba(170, 98, 104, .24)' },
  paper: { name: 'Paper', bg: '#efefeb', ink: '#2a2b2f', edge: 'rgba(60, 62, 70, .2)' },
  night: { name: 'Night', bg: '#111a2b', ink: '#e9edf4', edge: 'rgba(160, 180, 220, .24)' },
  dusk: { name: 'Dusk', bg: '#211c19', ink: '#eee4d6', edge: 'rgba(220, 190, 150, .22)' },
  plum: { name: 'Plum', bg: '#22172a', ink: '#f1e6f3', edge: 'rgba(210, 170, 225, .24)' },
  graphite: { name: 'Graphite', bg: '#1c1d1f', ink: '#e8e8e6', edge: 'rgba(220, 220, 225, .2)' },
};
const FONTS: { id: ReaderPrefs['font']; name: string; family: string }[] = [
  { id: 'serif', name: 'Literata', family: "'Literata', Georgia, serif" },
  { id: 'sans', name: 'Inter', family: "'Inter', system-ui, sans-serif" },
];

/**
 * Appearance: a glass sheet from the foot, after Matter's (Appearance.jpeg): no title, no X, a handle. It rises
 * from the bottom edge and goes back down to it: dragging the handle down, a tap outside, Escape (the reader asks
 * through `closerRef`), or its Close for VoiceOver and keyboards. Only the handle drags, so a stepper, the slider
 * or a font never lets it go by accident. The reader's own settings, on this device only: the size (in points,
 * as Apple counts them: one to a CSS pixel, so the number is the text's size on the screen, the device's Text
 * Size included), Auto / Light / Dark, the four papers of the side shown, brightness, then Font, Line spacing,
 * Text width and Justify text.
 */
export function Appearance({ prefs, dark, onChange, onClose, closerRef }: {
  prefs: ReaderPrefs;
  /** The device is in its dark appearance (for Auto). */
  dark: boolean;
  onChange: (p: PrefsPatch) => void;
  onClose: () => void;
  /** Set to the sheet's own animated close, for the reader's Escape. */
  closerRef?: RefObject<(() => void) | null>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<'main' | 'font'>('main');
  const scale = useTextScale();
  useFocusIn(box);
  const gone = useRef(false);
  const leave = useRef(() => {});
  const go = useCallback(() => {
    const el = box.current;
    if (gone.current) return;
    gone.current = true;
    if (!el || reduceMotion()) { onClose(); return; }
    el.style.transition = '';
    el.style.transform = '';
    el.classList.add('is-leaving');
    const done = () => { window.clearTimeout(fallback); el.removeEventListener('transitionend', onEnd); onClose(); };
    const onEnd = (e: TransitionEvent) => { if (e.target === el && e.propertyName === 'transform') done(); };
    el.addEventListener('transitionend', onEnd);
    const fallback = window.setTimeout(done, SHEET_OUT_MS + 120);
  }, [onClose]);
  useEffect(() => { leave.current = go; }, [go]);
  useEffect(() => {
    if (!closerRef) return;
    closerRef.current = () => leave.current();
    return () => { closerRef.current = null; };
  }, [closerRef]);
  // In from the bottom edge: drawn below it, then let go to its place.
  useEffect(() => {
    const el = box.current;
    if (!el || reduceMotion()) { el?.classList.remove('is-entering'); return; }
    const f = requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('is-entering')));
    return () => cancelAnimationFrame(f);
  }, []);

  // The handle: the sheet follows the finger down (barely up), and goes on a long pull or a flick.
  const drag = useRef<{ id: number; y: number; dy: number; v: number; t: number } | null>(null);
  const onGrab = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!box.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, y: e.clientY, dy: 0, v: 0, t: e.timeStamp };
    box.current.style.transition = 'none';
  };
  const onPull = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current, el = box.current;
    if (!d || d.id !== e.pointerId || !el) return;
    const raw = e.clientY - d.y;
    const dy = raw < 0 ? raw * 0.2 : raw;
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = (dy - d.dy) / dt;
    d.dy = dy;
    d.t = e.timeStamp;
    el.style.transform = `translateY(${dy}px)`;
  };
  const onLetGo = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current, el = box.current;
    if (!d || d.id !== e.pointerId || !el) return;
    drag.current = null;
    if (d.dy > SHEET_PULL || d.v > SHEET_FLICK) { leave.current(); return; }
    el.style.transition = '';
    el.style.transform = '';
  };

  // A step goes as far as the range allows, so its ends are always reachable (a width of 530 steps down to 520).
  const step = (key: 'size' | 'line' | 'measure', by: number) => {
    const r = RANGES[key];
    const next = Math.min(r.max, Math.max(r.min, Math.round((prefs[key] + by) * 100) / 100));
    if (next !== prefs[key]) onChange({ [key]: next });
  };
  const stepper = (key: 'line' | 'measure', label: string, by: number, less: string, more: string) => (
    <div className="ikr-ap-row">
      <span id={`ikr-ap-${key}`}>{label}</span>
      <div className="ikr-ap-steps" role="group" aria-labelledby={`ikr-ap-${key}`}>
        <button type="button" aria-label={less} disabled={prefs[key] <= RANGES[key].min} onClick={() => step(key, -by)}>−</button>
        <button type="button" aria-label={more} disabled={prefs[key] >= RANGES[key].max} onClick={() => step(key, by)}>+</button>
      </div>
    </div>
  );
  const font = FONTS.find(f => f.id === prefs.font) ?? FONTS[0];
  const side = sideOf(prefs, dark);
  const papers = side === 'dark' ? DARK_PAPERS : LIGHT_PAPERS;
  const b = prefs.brightness;

  return (
    <>
      <div className="ikr-pop-catch" onClick={() => leave.current()} aria-hidden />
      <div className="ikr-pop ikr-appearance glass glass--strong is-entering" id="ikr-appearance" role="dialog" aria-label="Reading appearance" ref={box}>
        <div className="ikr-sheet-grab" onPointerDown={onGrab} onPointerMove={onPull} onPointerUp={onLetGo} onPointerCancel={onLetGo} aria-hidden>
          <span className="ikr-sheet-handle" />
        </div>
        {view === 'main' ? (
          <>
            <div className="ikr-ap-size" role="group" aria-label="Text size">
              <button type="button" aria-label="Smaller text" disabled={prefs.size <= RANGES.size.min} onClick={() => step('size', -1)}><span aria-hidden>A</span></button>
              <output aria-live="polite">{Math.round(prefs.size * scale)} pt</output>
              <button type="button" aria-label="Larger text" disabled={prefs.size >= RANGES.size.max} onClick={() => step('size', 1)}><span aria-hidden>A</span></button>
            </div>
            <div className="ikr-ap-seg" role="radiogroup" aria-label="Appearance">
              {MODES.map(m => (
                <button key={m.id} type="button" role="radio" aria-checked={prefs.mode === m.id} onClick={() => onChange({ mode: m.id })}>{m.icon}<span>{m.label}</span></button>
              ))}
            </div>
            <div className="ikr-ap-papers" role="radiogroup" aria-label={side === 'dark' ? 'Dark paper' : 'Light paper'}>
              {papers.map(id => {
                const pp = PAPERS[id];
                return (
                  <button key={id} type="button" role="radio" aria-checked={prefs.paper[side] === id} onClick={() => onChange({ paper: { [side]: id } })}
                    style={{ '--paper-bg': pp.bg, '--paper-ink': pp.ink, '--paper-edge': pp.edge } as CSSProperties}>
                    <span className="ikr-ap-aa" aria-hidden>Aa</span><span>{pp.name}</span>
                  </button>
                );
              })}
            </div>
            <div className="ikr-ap-bright" style={{ '--v': `${((b - RANGES.brightness.min) / (RANGES.brightness.max - RANGES.brightness.min)) * 100}%` } as CSSProperties}>
              <svg className="is-low" viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.8" />{SUN}</svg>
              <input type="range" min={RANGES.brightness.min} max={RANGES.brightness.max} step={RANGES.brightness.step} value={b}
                aria-label="Brightness" aria-valuetext={`${b}%`} onChange={e => onChange({ brightness: Number(e.currentTarget.value) })} />
              <svg className="is-high" viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.8" />{SUN}</svg>
            </div>
            <div className="ikr-ap-list">
              <button type="button" className="ikr-ap-row is-link" onClick={() => setView('font')}>
                <span>Font</span><span className="ikr-ap-value" style={{ fontFamily: font.family }}>{font.name}<span aria-hidden> ›</span></span>
              </button>
              {stepper('line', 'Line spacing', RANGES.line.step, 'Less line spacing', 'More line spacing')}
              {stepper('measure', 'Text width', 20, 'Narrower text', 'Wider text')}
              <div className="ikr-ap-row">
                <span id="ikr-ap-justify">Justify text</span>
                <button type="button" className="ikr-ap-switch" role="switch" aria-checked={prefs.justify} aria-labelledby="ikr-ap-justify" onClick={() => onChange({ justify: !prefs.justify })}><span /></button>
              </div>
            </div>
          </>
        ) : (
          <div className="ikr-ap-list">
            <button type="button" className="ikr-ap-row ikr-ap-back" onClick={() => setView('main')}><span aria-hidden>‹ </span>Font</button>
            <div role="radiogroup" aria-label="Font">
              {FONTS.map(f => (
                <button key={f.id} type="button" role="radio" aria-checked={prefs.font === f.id} className="ikr-ap-row" onClick={() => onChange({ font: f.id })}>
                  <span style={{ fontFamily: f.family }}>{f.name}</span>{prefs.font === f.id && <span className="ikr-ap-check" aria-hidden>✓</span>}
                </button>
              ))}
            </div>
          </div>
        )}
        <button type="button" className="ik-vh" onClick={() => leave.current()}>Close appearance</button>
      </div>
    </>
  );
}

/** Contents: the article's headings; a tap outside or Escape closes it, and a long list scrolls on its own. */
export function Contents({ headings, onGo, onClose }: { headings: Heading[]; onGo: (id: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusIn(box);
  let n = 0;
  return (
    <>
      <div className="ikr-pop-catch" onClick={onClose} aria-hidden />
      <div className="ikr-pop ikr-contents glass glass--strong" id="ikr-contents" role="dialog" aria-label="Contents" ref={box}>
        <div className="ikr-pop-head">
          <h2>On this page</h2>
          <button type="button" className="ikr-close" onClick={onClose} aria-label="Close contents"><Icon name="close" /></button>
        </div>
        <ol className="ikr-toc">
          {headings.map(h => (
            <li key={h.id} className={h.level === 3 ? 'is-sub' : undefined}>
              <button type="button" onClick={() => onGo(h.id)}>
                {h.level === 2 && <span aria-hidden>{String(++n).padStart(2, '0')}</span>}{h.text}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

interface PanelProps {
  overlay: boolean;
  onClose: () => void;
  progress: number;
  minutes: number | null;
  status: 'unread' | 'progress' | 'finished';
  saved: number | null;
  keep: boolean;
  keepBusy: boolean;
  keepNote: string | null;
  onKeep: () => void;
  canKeep: boolean;
  url: string | null;
  /** "2 highlights · 1 note · 1 in Takeaways", or nothing yet. */
  summary: string | null;
  /** Your reading notes, and Keep what matters (ReaderNotes.tsx). */
  children: ReactNode;
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function ActiveReading(p: PanelProps) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!p.overlay) return;
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('.ikr-close')?.focus();
    return () => { if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, [p.overlay]);
  const left = p.minutes ? Math.max(0, Math.round(p.minutes * (1 - p.progress))) : null;
  // Beside the text, a complementary region; over it, a dialog (which an <aside> may not be).
  const Box = p.overlay ? 'div' : 'aside';
  return (
    <Box className="ikr-panel" id="ikr-panel" aria-label="Active Reading" ref={box} {...(p.overlay ? { role: 'dialog', 'aria-modal': true } : {})}>
      <div className="ikr-panel-head">
        <div>
          <p className="ikr-eyebrow">Active reading</p>
          {p.summary && <p className="ikr-summary">{p.summary}</p>}
        </div>
        <button type="button" className="ikr-close" onClick={p.onClose} aria-label="Hide Active Reading"><Icon name="close" /></button>
      </div>
      <section className="ikr-card" aria-labelledby="ikr-card-article">
        <h2 className="ikr-card-title" id="ikr-card-article">This article</h2>
        <dl className="ikr-facts">
          <div><dt>Status</dt><dd>{p.status === 'finished' ? 'Finished' : p.status === 'progress' ? 'In progress' : 'Unread'}</dd></div>
          <div><dt>Read</dt><dd>{Math.round(p.progress * 100)}%{left !== null && p.status !== 'finished' && p.progress > 0.02 ? ` · about ${left} min left` : ''}</dd></div>
          {p.minutes && <div><dt>Length</dt><dd>{p.minutes} min</dd></div>}
          {p.saved && <div><dt>Saved</dt><dd>{DAY.format(new Date(p.saved * 1000))}</dd></div>}
        </dl>
        <button type="button" className={`ikr-switch${p.keep ? ' is-on' : ''}`} role="switch" aria-checked={p.keep} onClick={p.onKeep} disabled={p.keepBusy || !p.canKeep}>
          <span className="ikr-switch-track" aria-hidden><span /></span>Keep offline
        </button>
        {p.keepNote && <p className="ikr-card-note">{p.keepNote}</p>}
        {p.url && <a className="ikr-card-link" href={p.url} target="_blank" rel="noopener noreferrer">Open original<span aria-hidden> ↗</span></a>}
      </section>
      {p.children}
      <p className="ikr-footnote">Your place, Finished, highlights and notes follow you to your other devices. How the reader looks stays on this one.</p>
    </Box>
  );
}
