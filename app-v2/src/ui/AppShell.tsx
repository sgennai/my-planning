// The shared application shell — one navigation surface for all seven sections.
//
// The Quiet Dock (approved prototype `quiet-dock-hybride.html`, Airy material):
// a small floating dock of icons, horizontal at the foot in portrait with the
// current section's name under its icon, vertical at the left in landscape,
// icons only, with a name on hover. It floats over the content rather than
// taking a column. It is always there, with two exceptions a screen asks for (ui/dock.ts): in Intake ›
// Articles it turns into two small round controls as the list scrolls down and back as it scrolls up, one
// piece of glass the whole way (ui/dock-morph.ts); in the reader it is not there at all.
//
// Its glass (Navigation 2.1, styles/glass.css) is drawn along an outline rather than as a box: a layer of tint
// and blur clipped to it, the shadow under it and the lit rim over it drawn from the same outline, so the dock
// and its two circles are the same material however far between them it is.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { IconSun, IconMoon, IconCog, IconExit, IconAlert, IconEllipsis, IconSearch } from './icons';
import { NAV, type AppPage } from './nav';
import { DockContext, type DockApi, type DockMode } from './dock';
import { dockOutline, morphDriver, type DockShape } from './dock-morph';
import { noteFrames } from './glass';
import { LEGIBILITY, PREVIEW, getLook, isSolid, rimImage, setSolid, subscribe } from './liquid';
import { noteMorph } from './preview-perf';
import { PreviewGlass } from './PreviewGlass';
import { useDockLegibility } from './useDockLegibility';
import { setSurface, surfaceOf } from './systemSurface';
import { mayLeave } from './leave-guard';
import type { UserProfile } from '../storage/types';
import { describeSyncProblem } from './sync-status';

interface ShellData {
  userProfile?: UserProfile;
  createdAt?: string;
}

interface Props {
  appPage: AppPage;
  onNavigate: (page: AppPage) => void;
  data: ShellData | null;
  theme: string;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
  syncError?: Error | null;
  /** A sync is running (a retry included). */
  syncing?: boolean;
  /** Changes saved on this device not yet on the server; null when not known. */
  unsent?: boolean | null;
  /** When a sync last went both ways (storage/db.ts `lastSuccessfulSync`); null when unknown. */
  lastSyncedAt: Date | null;
  onRetrySync: () => void;
  children: ReactNode;
}

export function AppShell({
  appPage, onNavigate, theme, onToggleTheme, onOpenSettings, onSignOut,
  syncError, syncing = false, unsent = null, lastSyncedAt, onRetrySync, children,
}: Props) {
  const isDark = theme === 'dark';
  // To another section, once the section on screen agrees (an unsaved edit asks first: ui/leave-guard.ts).
  const go = (page: AppPage) => { if (page === appPage || mayLeave()) onNavigate(page); };
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const glassRef = useRef<HTMLSpanElement | null>(null);
  const capsRef = useRef<HTMLDivElement | null>(null);
  const svgId = useId().replace(/:/g, '');
  // Navigation 2.2: Liquid Glass B+B (the preview can switch to the current glass), and the preview's solid controls.
  const bb = useSyncExternalStore(subscribe, getLook) === 'bb';
  const solid = useSyncExternalStore(subscribe, isSolid);
  const circleRims = useRef<(HTMLSpanElement | null)[]>([]);
  const veilRef = useRef<HTMLSpanElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);

  // What the section on screen asks of the dock (ui/dock.ts), and whether it is tucked away.
  const [mode, setMode] = useState<DockMode | null>(null);
  const [tucked, setTucked] = useState(false);
  const api = useMemo<DockApi>(() => ({
    setMode: m => { setMode(m); setTucked(false); setMoreOpen(false); },
    retract: t => setTucked(t),
  }), []);
  const retracting = mode?.kind === 'retracting' ? mode : null;
  const isTucked = !!retracting && tucked;
  const bare = mode?.kind === 'none';
  const morphing = !!retracting;

  // The glass along its outline, and the morph between the dock and its two circles.
  const morph = useRef<ReturnType<typeof morphDriver> | null>(null);
  useLayoutEffect(() => {
    const dock = dockRef.current, nav = navRef.current, glass = glassRef.current;
    if (!dock || !nav || !glass) return;
    let shape: DockShape | null = null;
    const outlines = [...dock.querySelectorAll('[data-outline]')];
    const edges = [...dock.querySelectorAll('svg.shell-dock-edge')];
    const apply = (p: number) => {
      if (!shape) return;
      const d = dockOutline(shape, p);
      glass.style.clipPath = `path('${d}')`;
      glass.style.setProperty('-webkit-clip-path', `path('${d}')`);
      // The legibility veil (Liquid Glass B+B) is cut to the same outline.
      if (veilRef.current) { veilRef.current.style.clipPath = `path('${d}')`; veilRef.current.style.setProperty('-webkit-clip-path', `path('${d}')`); }
      for (const o of outlines) o.setAttribute('d', d);
      dock.style.setProperty('--p', p.toFixed(3));
    };
    const measure = () => {
      const vertical = getComputedStyle(nav).flexDirection === 'column';
      const items = [...nav.querySelectorAll<HTMLElement>(':scope > button')].filter(b => b.getClientRects().length);
      if (!items.length) return;
      const along = (el: HTMLElement) => vertical ? nav.offsetTop + el.offsetTop + el.offsetHeight / 2 : nav.offsetLeft + el.offsetLeft + el.offsetWidth / 2;
      const w = dock.offsetWidth, h = dock.offsetHeight;
      const cap = capsRef.current?.querySelector<HTMLElement>('button');
      const r1 = (cap?.offsetWidth ?? 51) / 2;
      shape = { w, h, vertical, start: along(items[0]), end: along(items[items.length - 1]), r0: (vertical ? w : h) / 2, r1 };
      // The edge drawing reaches past the box for the shadow.
      for (const edge of edges) {
        edge.setAttribute('viewBox', `-40 -40 ${w + 80} ${h + 80}`);
        edge.setAttribute('width', String(w + 80));
        edge.setAttribute('height', String(h + 80));
      }
      // The two circles' controls, on the circles.
      const caps = capsRef.current?.querySelectorAll<HTMLElement>('button') ?? [];
      const across = (vertical ? w : h) / 2;
      [shape.start, shape.end].forEach((at, i) => {
        const b = caps[i];
        if (!b) return;
        b.style.left = `${(vertical ? across : at) - r1}px`;
        b.style.top = `${(vertical ? at : across) - r1}px`;
      });
      // Liquid Glass B+B: the edge round the dock at rest, and round each circle once tucked.
      if (bb) {
        const r0 = shape.r0;
        circleRims.current.forEach((el, i) => {
          if (!el || !shape) return;
          const at = i ? shape.end : shape.start;
          Object.assign(el.style, { left: `${(vertical ? across : at) - r1}px`, top: `${(vertical ? at : across) - r1}px`, width: `${2 * r1}px`, height: `${2 * r1}px` });
        });
        for (const [v, r, tone] of [['--lq-dock-rim', r0, 'light'], ['--lq-dock-rim-d', r0, 'dark'], ['--lq-dock-rim1', r1, 'light'], ['--lq-dock-rim1-d', r1, 'dark']] as const) {
          void rimImage(r, tone).then(css => dock.style.setProperty(v, css));
        }
      }
      driver.redraw();
    };
    const driver = morphDriver(apply, ms => { noteFrames(ms); noteMorph(ms); });
    morph.current = driver;
    const sizes = new ResizeObserver(measure);
    sizes.observe(nav);
    measure();
    return () => { sizes.disconnect(); driver.stop(); morph.current = null; };
  }, [bare, morphing, bb]);
  // The system area beside the page (the status bar on an iPhone or iPad) takes the colour of the section's surface
  // (ui/systemSurface.ts): read from the section's own root, again whenever it is replaced or restyled (a sub-view of
  // Intelligence) and when the theme changes. An open article says its own (ArticleReader).
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    let frame = 0;
    const read = () => { frame = 0; setSurface('section', surfaceOf(main.firstElementChild ?? main)); };
    const soon = () => { if (!frame) frame = requestAnimationFrame(read); };
    const roots = new MutationObserver(soon);
    const look = new MutationObserver(() => { watch(); soon(); });
    const watch = () => {
      roots.disconnect();
      roots.observe(main, { attributes: true, attributeFilter: ['class'] });
      if (main.firstElementChild) roots.observe(main.firstElementChild, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    };
    look.observe(main, { childList: true });
    watch();
    read();
    return () => { roots.disconnect(); look.disconnect(); cancelAnimationFrame(frame); };
  }, [appPage, theme, bare]);

  // Liquid Glass B+B: each icon legible over whatever passes behind the dock (ui/useDockLegibility.ts).
  useDockLegibility({ on: bb && !bare && LEGIBILITY && !solid, dock: dockRef, nav: navRef, caps: capsRef, glass: glassRef, veil: veilRef, tucked: isTucked, context: `${appPage}|${theme}` });
  useEffect(() => {
    morph.current?.to(isTucked ? 1 : 0, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, [isTucked, bare]);
  // Brought back by its small control: the focus goes to the section's own button, not to nowhere.
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current || isTucked) return;
    refocus.current = false;
    navRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus({ preventScroll: true });
  }, [isTucked]);

  // Escape closes the menu and gives focus back to More; the arrows move
  // through it. Tab leaves it as from any other buttons.
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMoreOpen(false); moreRef.current?.focus(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])].filter(el => el.getClientRects().length);
      if (!items.length) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = e.key === 'ArrowDown' ? (at + 1) % items.length : (at <= 0 ? items.length : at) - 1;
      items[next].focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  const closingMore = (action: () => void) => () => { setMoreOpen(false); action(); };
  const folded = NAV.filter(n => n.phoneMore);
  const onFolded = folded.some(n => n.page === appPage);
  const Current = NAV.find(n => n.page === appPage)?.Icon ?? IconEllipsis;

  // The reader: no global navigation, not even hidden.
  if (bare) {
    return (
      <div className="shell shell--bare">
        <DockContext.Provider value={api}><main className="shell-main" ref={mainRef}>{children}</main></DockContext.Provider>
        {PREVIEW && <PreviewGlass />}
      </div>
    );
  }

  return (
    <div className="shell">
      <DockContext.Provider value={api}><main className="shell-main" ref={mainRef}>{children}</main></DockContext.Provider>

      {/* Takes the tap that closes the menu, so it doesn't also tick a tile. */}
      {moreOpen && <div className="shell-more-scrim" onClick={() => setMoreOpen(false)} />}

      <div className={`shell-dock${retracting ? ' is-retracting' : ''}${isTucked ? ' is-tucked' : ''}`} ref={dockRef}>
        {/* The glass: tint and blur clipped to the outline, its shadow under it and its rim over it. */}
        <svg className="shell-dock-edge" aria-hidden focusable="false">
          <defs>
            <filter id={`${svgId}-soft`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9" /></filter>
            {bb && <filter id={`${svgId}-tight`} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation=".75" /></filter>}
            {bb && <filter id={`${svgId}-spread`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6" /></filter>}
            <mask id={`${svgId}-out`} maskUnits="userSpaceOnUse" x="-40" y="-40" width="2000" height="2000">
              <rect x="-40" y="-40" width="2000" height="2000" fill="white" />
              <path data-outline="" fill="black" />
            </mask>
            <linearGradient id={`${svgId}-rim`} gradientUnits="objectBoundingBox" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" className="shell-rim-hi" />
              <stop offset=".45" className="shell-rim-lo" />
              <stop offset="1" className="shell-rim-end" />
            </linearGradient>
          </defs>
          <g mask={`url(#${svgId}-out)`}>
            <path data-outline="" className="shell-dock-shadow" transform="translate(0 7)" filter={`url(#${svgId}-soft)`} />
            {/* Liquid Glass B+B: a contact shadow instead: a faint spread, a tight shadow, a contact line. */}
            {bb && <path data-outline="" className="lq-dock-spread" transform="translate(0 3)" filter={`url(#${svgId}-spread)`} />}
            {bb && <path data-outline="" className="lq-dock-tight" transform="translate(0 .5)" filter={`url(#${svgId}-tight)`} />}
            {bb && <path data-outline="" className="lq-dock-contact" />}
          </g>
        </svg>
        <span className="shell-dock-glass" ref={glassRef} aria-hidden />
        {bb && <span className="lq-dock-veil" ref={veilRef} aria-hidden />}
        <svg className="shell-dock-edge shell-dock-edge--over" aria-hidden focusable="false" viewBox="0 0 1 1">
          <path data-outline="" className="shell-dock-hair" />
          <path data-outline="" className="shell-dock-rim" stroke={`url(#${svgId}-rim)`} />
        </svg>
        {bb && <span className="lq-dock-rim is-whole" aria-hidden />}
        {bb && retracting && [0, 1].map(i => <span key={i} className="lq-dock-rim is-circle" aria-hidden ref={el => { circleRims.current[i] = el; }} />)}

        {/* Tucked away (Intake › Articles, scrolled down): the section, which brings the dock back, and search,
            each on one of the two circles, where the dock's first and last controls were. */}
        {retracting && (
          <div className={`shell-mini${isTucked ? ' is-shown' : ''}`} ref={capsRef} inert={!isTucked} aria-hidden={!isTucked}>
            <button type="button" className="shell-mini-btn" onClick={() => { refocus.current = true; setTucked(false); }} aria-label="Show the sections">
              <Current />
            </button>
            <button type="button" className="shell-mini-btn" onClick={() => { setTucked(false); retracting.onSearch(); }} aria-label="Search">
              <IconSearch />
            </button>
          </div>
        )}

        <nav className={`shell-nav${retracting ? ' is-retracting' : ''}${isTucked ? ' is-tucked' : ''}`} aria-label="Sections" ref={navRef} inert={isTucked} aria-hidden={isTucked || undefined}>
          {NAV.map(({ page, label, short, phoneMore, Icon }) => (
            <button
              key={page}
              type="button"
              className={`shell-nav-item${phoneMore ? ' shell-nav-fold' : ''}${appPage === page ? ' on' : ''}`}
              data-label={label}
              onClick={closingMore(() => go(page))}
              aria-current={appPage === page ? 'page' : undefined}
            >
              <Icon />
              {/* Always the button's name; shown only under the current section's
                  icon in portrait. The one on show is the name (Voice Control's "Tap Intel"). */}
              <span className="shell-nav-label">
                {short
                  ? <><span className="shell-nav-long">{label}</span><span className="shell-nav-short">{short}</span></>
                  : label}
              </span>
            </button>
          ))}

          {/* Theme, settings, sign-out and the sync alert, behind one quiet
              button at the end of the dock, so the dock carries the seven
              sections and nothing else in sight. On a phone, Setup folds in
              here too. A sync failure shows as a dot on it. */}
          <span className="shell-nav-rule" aria-hidden="true" />
          <button
            ref={moreRef}
            type="button"
            className={`shell-nav-item shell-nav-more${syncError ? ' is-alert' : ''}${onFolded ? ' is-holding' : ''}${moreOpen ? ' is-open' : ''}`}
            data-label="More"
            onClick={() => setMoreOpen(open => !open)}
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            aria-label={syncError ? 'More, sync unavailable' : 'More'}
          >
            <IconEllipsis /><span className="shell-nav-label">More</span>
            {syncError && <span className="shell-nav-dot" aria-hidden="true" />}
          </button>
          {moreOpen && (
            <div className="shell-more-menu" role="menu" aria-label="More" ref={menuRef}>
              {folded.map(({ page, label, Icon }) => (
                <button
                  key={page}
                  type="button"
                  role="menuitem"
                  className={`shell-more-fold${appPage === page ? ' on' : ''}`}
                  aria-current={appPage === page ? 'page' : undefined}
                  onClick={closingMore(() => go(page))}
                >
                  <Icon /><span>{label}</span>
                </button>
              ))}
              <button type="button" role="menuitemcheckbox" aria-checked={isDark} onClick={closingMore(onToggleTheme)}>
                {isDark ? <IconMoon /> : <IconSun />}<span>Dark theme</span>
              </button>
              {PREVIEW && (
                <button type="button" role="menuitemcheckbox" aria-checked={solid} onClick={closingMore(() => setSolid(!solid))}>
                  <svg viewBox="0 0 24 24" aria-hidden><rect x="4.5" y="4.5" width="15" height="15" rx="4" fill="none" stroke="currentColor" strokeWidth="1.75" /><path d="M12 4.5h3.5a4 4 0 0 1 4 4v7a4 4 0 0 1-4 4H12z" fill="currentColor" /></svg>
                  <span>Solid controls<small>Preview: glass without transparency</small></span>
                </button>
              )}
              <button type="button" role="menuitem" onClick={closingMore(onOpenSettings)}>
                <IconCog /><span>Settings</span>
              </button>
              <button type="button" role="menuitem" onClick={closingMore(onSignOut)}>
                <IconExit /><span>Sign out</span>
              </button>
              {syncError && (() => {
                const problem = describeSyncProblem({ error: syncError, online: navigator.onLine, syncing, unsent, lastSyncedAt });
                return (
                  <button type="button" role="menuitem" className="is-alert" onClick={closingMore(onRetrySync)}>
                    <IconAlert /><span>{problem.title}{problem.lines.map(line => <small key={line}>{line}</small>)}</span>
                  </button>
                );
              })()}
            </div>
          )}
        </nav>
      </div>
      {PREVIEW && <PreviewGlass />}
    </div>
  );
}
