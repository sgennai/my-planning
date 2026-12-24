// V3's shell (PRODUIT, "Référence visuelle"): in a wide landscape window, a sidebar with every place named
// and the Library's six families; elsewhere, a bottom bar of its own (Today, Library, Coaching, Career) that
// the content never runs under. The account menu holds Settings, the weekly review, the Inbox, the screens
// kept from before, the theme, sign-out and what sync is doing, waiting changes included. A screen that asks
// for no navigation (the article reader, ui/dock.ts) gets the whole window, as with the dock before.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { DockContext, type DockApi, type DockMode } from '../ui/dock';
import { setSurface, surfaceOf } from '../ui/systemSurface';
import { mayLeave } from '../ui/leave-guard';
import { syncLine, type SyncState } from './sync-line';
import { IconSun, IconMoon, IconCog, IconExit, IconAlert } from '../ui/icons';
import {
  IconToday, IconWeek, IconCoaching, IconCareer, IconLibrary, IconBriefings, IconArticle, IconGlobe,
  IconHeadphones, IconWebinar, IconBookmark, IconReview, IconInbox, IconChevronDown,
} from './icons';
import { LIBRARY, tabOf, type Route, type Tab } from './routes';
import './v3.css';

const WIDE = '(min-width: 1001px)';
function useWide() {
  const subscribe = useCallback((f: () => void) => { const m = window.matchMedia(WIDE); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches);
}

const LIBRARY_ICONS: Record<string, (p: { className?: string }) => ReactNode> = {
  briefings: IconBriefings, articles: IconArticle, websites: IconGlobe, podcasts: IconHeadphones, webinars: IconWebinar, takeaways: IconBookmark,
};
const MAIN: { route: Route; label: string; Icon: (p: { className?: string }) => ReactNode }[] = [
  { route: 'today', label: 'Today', Icon: IconToday },
  { route: 'week', label: 'This week', Icon: IconWeek },
  { route: 'coaching', label: 'Coaching', Icon: IconCoaching },
  { route: 'career', label: 'Career', Icon: IconCareer },
];
const TABS: { tab: Tab; route: Route; label: string; Icon: (p: { className?: string }) => ReactNode }[] = [
  { tab: 'today', route: 'today', label: 'Today', Icon: IconToday },
  { tab: 'library', route: 'library', label: 'Library', Icon: IconLibrary },
  { tab: 'coaching', route: 'coaching', label: 'Coaching', Icon: IconCoaching },
  { tab: 'career', route: 'career', label: 'Career', Icon: IconCareer },
];

export interface MenuActions {
  onSettings: () => void;
  onReview: () => void;
  onInbox: () => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
}

/** The account menu, the same in the sidebar and on Today's header. */
export function AccountMenu({ open, onClose, actions, dark, sync, go, anchor }: {
  open: boolean; onClose: () => void; actions: MenuActions; dark: boolean; sync: SyncState; go: (r: Route) => void;
  anchor: 'side' | 'top';
}) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const line = syncLine(sync);
  const act = (f: () => void) => () => { onClose(); f(); };
  return (
    <>
      <div className="v3s-scrim" onClick={onClose} />
      <div className={`v3s-menu is-${anchor}`} role="menu" aria-label="Account" ref={box}>
        <button type="button" role="menuitem" onClick={act(actions.onSettings)}><IconCog />Settings</button>
        <button type="button" role="menuitem" onClick={act(actions.onReview)}><IconReview />Weekly review</button>
        <button type="button" role="menuitem" onClick={act(actions.onInbox)}><IconInbox />Inbox</button>
        <div className="v3s-menu-rule" role="separator" />
        <button type="button" role="menuitem" onClick={act(() => go('routine'))}>Routine dashboard</button>
        <button type="button" role="menuitem" onClick={act(() => go('week'))}>Plan: Timeline, Day, Week</button>
        <button type="button" role="menuitem" onClick={act(() => go('practice'))}>Practice</button>
        <button type="button" role="menuitem" onClick={act(() => go('create'))}>Create</button>
        <button type="button" role="menuitem" onClick={act(() => go('setup'))}>Setup</button>
        <div className="v3s-menu-rule" role="separator" />
        <button type="button" role="menuitemcheckbox" aria-checked={dark} onClick={act(actions.onToggleTheme)}>{dark ? <IconMoon /> : <IconSun />}Dark theme</button>
        <button type="button" role="menuitem" onClick={act(actions.onSignOut)}><IconExit />Sign out</button>
        <div className="v3s-menu-rule" role="separator" />
        {line.alert
          ? <button type="button" role="menuitem" className="is-alert" onClick={act(sync.onRetry)}><IconAlert />Retry sync<small>{line.text}</small></button>
          : <p className="v3s-menu-sync" role="status">{line.text}</p>}
      </div>
    </>
  );
}

interface Props {
  route: Route;
  onRoute: (r: Route) => void;
  dark: boolean;
  sync: SyncState;
  actions: MenuActions;
  /** Unread editions across the three briefings, for the sidebar's badge. */
  briefingsUnread?: number;
  children: ReactNode;
}

export function V3Shell({ route, onRoute, dark, sync, actions, briefingsUnread = 0, children }: Props) {
  const wide = useWide();
  const [mode, setModeState] = useState<DockMode | null>(null);
  const api = useMemo<DockApi>(() => ({ setMode: setModeState, retract: () => {} }), []);
  const bare = mode?.kind === 'none';
  const mainRef = useRef<HTMLElement | null>(null);
  const [menu, setMenu] = useState(false);
  const menuId = useId();
  const go = useCallback((r: Route) => { if (r === route || mayLeave()) onRoute(r); }, [route, onRoute]);
  const tab = tabOf(route);
  const line = syncLine(sync);

  // The status bar takes the colour of the screen's surface (ui/systemSurface.ts), as with the dock.
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    let frame = 0;
    const read = () => { frame = 0; setSurface('section', surfaceOf(main.firstElementChild ?? main)); };
    const soon = () => { if (!frame) frame = requestAnimationFrame(read); };
    const watch = new MutationObserver(soon);
    watch.observe(main, { childList: true, subtree: false, attributes: true });
    read();
    return () => { watch.disconnect(); cancelAnimationFrame(frame); };
  }, [route, dark, bare]);
  // Each place opens at its top; back on Today from one of its places (This week, the Routine dashboard), Today
  // is where you left it (V3.1).
  const scrolls = useRef<Partial<Record<Route, number>>>({});
  const shownRoute = useRef(route);
  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const from = shownRoute.current;
    shownRoute.current = route;
    const back = route === 'today' && (from === 'week' || from === 'routine') ? scrolls.current.today ?? 0 : 0;
    main.scrollTo({ top: 0 });
    if (back) requestAnimationFrame(() => requestAnimationFrame(() => main.scrollTo({ top: back })));
  }, [route]);

  const main = (
    <DockContext.Provider value={api}>
      <main className="shell-main v3s-main" ref={mainRef} onScroll={e => { scrolls.current[shownRoute.current] = e.currentTarget.scrollTop; }}>{children}</main>
    </DockContext.Provider>
  );
  // V3.1.1: one tree whether bare or not, the page always in the same place: a screen that asks for the whole
  // screen (the Articles reader) used to move the page to another parent, so React mounted it again, the reader
  // closed, the shell came back, the reader opened again, and so on.
  return (
    <div className={`v3s ${bare ? 'is-bare' : wide ? 'is-wide' : 'is-narrow'}`}>
      {!bare && wide && (
        <aside className="v3s-side" aria-label="My Planning">
          <p className="v3s-brand"><span className="v3s-logo" aria-hidden />My Planning</p>
          <nav aria-label="Sections">
            <ul className="v3s-list">
              {MAIN.map(({ route: r, label, Icon }) => (
                <li key={r}>
                  <button type="button" className="v3s-item" aria-current={r === route || (r === 'today' && route === 'routine') || (r === 'career' && tabOf(route) === 'career') ? 'page' : undefined} onClick={() => go(r)}>
                    <Icon className="v3s-ico" /><span>{label}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="v3s-group" id={`${menuId}-library`}>Library</p>
            <ul className="v3s-list" aria-labelledby={`${menuId}-library`}>
              {LIBRARY.map(({ route: r, label }) => {
                const Icon = LIBRARY_ICONS[r];
                return (
                  <li key={r}>
                    <button type="button" className="v3s-item" aria-current={r === route ? 'page' : undefined} onClick={() => go(r)}>
                      <Icon className="v3s-ico" /><span>{label}</span>
                      {r === 'briefings' && briefingsUnread > 0 && <span className="v3s-badge" aria-label={`${briefingsUnread} unread`}>{briefingsUnread}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="v3s-foot">
            <button type="button" className="v3s-item" onClick={actions.onReview}><IconReview className="v3s-ico" /><span>Weekly review</span></button>
            <button type="button" className="v3s-account" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}>
              <span className="v3s-avatar" aria-hidden>MP</span>
              <span className="v3s-account-text"><b>My Planning</b><small className={line.alert ? 'is-alert' : undefined} title={line.text}>{line.short}</small></span>
              <IconChevronDown className="v3s-chev" />
            </button>
            <AccountMenu open={menu} onClose={() => setMenu(false)} actions={actions} dark={dark} sync={sync} go={go} anchor="side" />
          </div>
        </aside>
      )}
      <div className="v3s-body">
        {main}
        {!bare && !wide && (
          <nav className="v3s-bottom" aria-label="Sections">
            {TABS.map(({ tab: t, route: r, label, Icon }) => (
              // This week and the Routine dashboard are Today's places, not Today: the tab says where they belong
              // without claiming to be the screen (V3.1); the screen's own title and "‹ Today" do the rest.
              <button key={t} type="button" className={`v3s-tab${t === tab && route !== r ? ' is-parent' : ''}`} aria-current={t === tab && (route === r || t !== 'today') ? 'page' : undefined} onClick={() => go(r)}>
                <Icon className="v3s-ico" /><span>{label}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}
