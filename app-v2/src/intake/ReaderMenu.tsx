// The reader's "More" menu (the Matter-inspired study, articles-matter-navigation.html, and Matter's own menu):
// a compact glass popover anchored under ⋯, its actions in groups, and Export options as a second layer of the
// same menu: a panel as wide as it, over its lower part, while the menu behind recedes. Only actions the reader
// really has; nothing shown that does nothing.
//
// A tap outside closes it all; a tap on the menu showing behind the export panel closes only the panel (and runs
// nothing of the menu's), the menu usable again at once; Escape closes the top layer first (the export panel, then
// the menu); the arrows move through the layer on top; focus goes in on opening and back to ⋯ (or to Export
// options) on closing.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from './ReaderParts';

export interface MenuAction {
  id: string;
  label: string;
  icon: ReactNode;
  onSelect?: () => void;
  /** A link instead (Open original): opens in a new tab. */
  href?: string;
  /** A switch: on or off. */
  checked?: boolean;
  disabled?: boolean;
}

interface Props {
  groups: MenuAction[][];
  /** Export options' actions; none, and the entry isn't shown. */
  exports: MenuAction[];
  /** `back`: focus returns to ⋯ (a keyboard close), else it stays where the tap left it. */
  onClose: (back: boolean) => void;
}

const items = (box: HTMLElement | null) => [...(box?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])].filter(el => !el.closest('[inert]') && !(el as HTMLButtonElement).disabled);

export function ReaderMenu({ groups, exports, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const exportBtn = useRef<HTMLButtonElement>(null);
  const subBox = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState(false);

  useEffect(() => { items(box.current)[0]?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    if (sub) items(subBox.current)[1]?.focus({ preventScroll: true }); // the first action, past the panel's head
  }, [sub]);

  const closeSub = () => { setSub(false); requestAnimationFrame(() => exportBtn.current?.focus({ preventScroll: true })); };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (sub) closeSub(); else onClose(true);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const list = items(sub ? subBox.current : box.current);
    if (!list.length) return;
    const at = list.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1
      : e.key === 'ArrowDown' ? (at + 1) % list.length : (at <= 0 ? list.length : at) - 1;
    list[next].focus({ preventScroll: true });
  };

  const row = (a: MenuAction) => {
    const inner = <>{a.icon}<span>{a.label}</span></>;
    if (a.href) {
      return <a key={a.id} role="menuitem" className="ikr-menu-item" href={a.href} target="_blank" rel="noopener noreferrer" onClick={() => onClose(false)}>{inner}<span className="ik-vh"> (opens a new tab)</span></a>;
    }
    return (
      <button
        key={a.id}
        type="button"
        role={a.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        aria-checked={a.checked}
        className={`ikr-menu-item${a.checked ? ' is-on' : ''}`}
        disabled={a.disabled}
        onClick={() => { onClose(false); a.onSelect?.(); }}
      >{inner}</button>
    );
  };

  return (
    <>
      {/* A tap anywhere else in the reader closes the menu, and does nothing more. */}
      <div className="ikr-menu-catch" onClick={() => onClose(false)} aria-hidden />
      <div
        className={`ikr-menu glass glass--strong${sub ? ' has-sub' : ''}`}
        id="ikr-menu"
        role="menu"
        aria-label="Reader options"
        ref={box}
        onKeyDown={onKey}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null) && e.relatedTarget) onClose(false); }}
      >
        <div className="ikr-menu-main" inert={sub || undefined}>
          {groups.filter(g => g.length).map((g, i) => <div className="ikr-menu-group" role="group" key={i}>{g.map(row)}</div>)}
          {exports.length > 0 && (
            <div className="ikr-menu-group" role="group">
              <button
                type="button"
                role="menuitem"
                ref={exportBtn}
                className="ikr-menu-item"
                aria-haspopup="menu"
                aria-expanded={sub}
                aria-controls="ikr-menu-export"
                onClick={() => setSub(true)}
              ><Icon name="export" /><span>Export options</span><span className="ikr-menu-chev" aria-hidden>›</span></button>
            </div>
          )}
        </div>
        {/* Over the menu behind the export panel: a tap there closes the panel, nothing else. */}
        {sub && <div className="ikr-menu-subcatch" onClick={closeSub} aria-hidden />}
        {sub && (
          <div className="ikr-menu-sub glass glass--strong" id="ikr-menu-export" role="menu" aria-label="Export options" ref={subBox}>
            <button type="button" role="menuitem" className="ikr-menu-item ikr-menu-subhead" aria-expanded="true" onClick={closeSub}>
              <Icon name="export" /><span>Export options</span><span className="ikr-menu-chev is-down" aria-hidden>›</span>
            </button>
            <div className="ikr-menu-group" role="group">{exports.map(row)}</div>
          </div>
        )}
      </div>
    </>
  );
}
