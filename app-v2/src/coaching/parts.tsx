// V3 pilot: the pieces the coaching card and its panels share. A panel is the app's own modal pattern
// (Feed status's): a scrim over everything, the dock included, focus kept inside and given back. Tab and
// Shift-Tab are the panel's own: Safari, by default, tabs between text fields only, so leaving it to the
// browser let the focus out of the panel on an iPad or a Mac (found by the pilot's WebKit checks).
import { useEffect, useId, useRef, type KeyboardEvent as KeyEvent, type ReactNode, type SVGProps } from 'react';
import { IconX } from '../ui/icons';
import type { FeedId } from '../intelligence/feeds';

type P = SVGProps<SVGSVGElement>;
const base = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, focusable: false,
};

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

/** The drill's mark: a voice, as a few bars. */
export const IconDrill = (p: P) => (
  <svg {...base} {...p}><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3" /></svg>
);
/** Back to the source: an open book. */
export const IconSource = (p: P) => (
  <svg {...base} {...p}><path d="M12 6.5c-1.8-1.4-4.6-2-8-2v13c3.4 0 6.2.6 8 2 1.8-1.4 4.6-2 8-2v-13c-3.4 0-6.2.6-8 2z" /><path d="M12 6.5v13" /></svg>
);

/** The source's tile: a feed's own gradient, or a quiet one for an article. */
export function SourceMark({ feedId }: { feedId: FeedId | string }) {
  return <span className={`v3c-mark is-${feedId}`} aria-hidden />;
}

/**
 * Keeps the panel within what the keyboard leaves on a phone: iOS shrinks the visual viewport, not the
 * layout one, so `dvh` alone would leave the panel's foot under the keyboard.
 */
function useVisibleHeight(ref: React.RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    const el = ref.current;
    const vv = window.visualViewport;
    if (!open || !el || !vv) return;
    const fit = () => el.style.setProperty('--v3c-vh', `${Math.round(vv.height)}px`);
    fit();
    vv.addEventListener('resize', fit);
    return () => vv.removeEventListener('resize', fit);
  }, [ref, open]);
}

/**
 * A panel that closes under a pointer (Save note double-clicked, a quick second tap) must not hand the rest
 * of that gesture to the page behind: for a moment, a click where the panel was last pressed lands nowhere.
 * A click elsewhere, or a close from the keyboard, goes through as usual.
 */
let lastPress: { x: number; y: number; at: number } | null = null;
const notePress = (e: PointerEvent) => { lastPress = { x: e.clientX, y: e.clientY, at: Date.now() }; };
function swallowSameSpot(ms = 450) {
  const press = lastPress;
  if (!press || Date.now() - press.at > 1000) return;
  const stop = (e: Event) => {
    const m = e as MouseEvent;
    if (Math.hypot(m.clientX - press.x, m.clientY - press.y) > 24) return;
    // A panel opened since (Edit, then Save at the same place) takes its clicks as usual.
    if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
    e.preventDefault();
    e.stopPropagation();
  };
  // The second press too: it would move the focus to what lies under the spot, away from where it went back.
  const kinds = ['click', 'dblclick', 'pointerup', 'mouseup', 'pointerdown', 'mousedown'] as const;
  kinds.forEach(k => document.addEventListener(k, stop, true));
  window.setTimeout(() => kinds.forEach(k => document.removeEventListener(k, stop, true)), ms);
}

export function Panel({ eyebrow, title, onClose, children, label, focusKey, back, className }: {
  eyebrow: ReactNode; title: string; onClose: () => void; children: ReactNode;
  /** The panel's name for assistive technology, when the title alone says too little. */
  label?: string;
  /** Changes when the panel shows another state: the focus goes to its title again. */
  focusKey?: string;
  /** A page inside the panel (V3.1, Settings): "‹ Settings" back to the one it came from, in the eyebrow's place. */
  back?: { label: string; onBack: () => void };
  className?: string;
}) {
  const titleId = useId();
  const scrim = useRef<HTMLDivElement | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  useVisibleHeight(scrim, true);
  // In on the title, back to what opened it when the panel goes.
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    box.current?.querySelector<HTMLElement>('.v3c-panel-title')?.focus({ preventScroll: true });
    // Anything that takes the focus out while the panel is open (a click on the page behind is caught by the
    // scrim; this is for the rest) brings it back in.
    const keep = (e: FocusEvent) => {
      if (box.current && e.target instanceof Node && !box.current.contains(e.target)) {
        box.current.querySelector<HTMLElement>('.v3c-panel-title')?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('focusin', keep);
    document.addEventListener('pointerdown', notePress, true);
    return () => {
      document.removeEventListener('focusin', keep);
      document.removeEventListener('pointerdown', notePress, true);
      if (before && before !== document.body && before.isConnected) before.focus({ preventScroll: true });
      // Opened from a menu that has closed since (Settings, the weekly review): back to the menu's button, unless
      // what is shown now gave the focus somewhere itself (the drill's Resume draft).
      else requestAnimationFrame(() => {
        if (document.activeElement && document.activeElement !== document.body) return;
        document.querySelector<HTMLElement>('.v3s-account, .v3t-head [aria-haspopup="menu"]')?.focus({ preventScroll: true });
      });
      swallowSameSpot();
    };
  }, []);
  const onKeyDown = (e: KeyEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !box.current) return;
    const all = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null);
    if (!all.length) return;
    e.preventDefault();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next = at === -1 ? (e.shiftKey ? all.length - 1 : 0) : (at + (e.shiftKey ? all.length - 1 : 1)) % all.length;
    all[next].focus();
  };
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    box.current?.querySelector<HTMLElement>('.v3c-panel-title')?.focus({ preventScroll: true });
  }, [focusKey]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="v3c-scrim" ref={scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`v3c-panel${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-labelledby={label ? undefined : titleId} aria-label={label} ref={box} onKeyDown={onKeyDown}>
        <div className="v3c-panel-head">
          {back
            ? <button type="button" className="v3c-panel-back" onClick={back.onBack}><span aria-hidden>‹</span>{back.label}</button>
            : <p className="v3c-eyebrow">{eyebrow}</p>}
          <button type="button" className="v3c-close" onClick={onClose} aria-label="Close"><IconX /></button>
        </div>
        <h2 className="v3c-panel-title" id={titleId} tabIndex={-1}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
