// V3's root (on unless VITE_V3=false): the shell, its places and the windows it opens. Every screen kept from before
// runs as it did (Routine, Plan as This week, Intelligence for Briefings and Takeaways, Intake for Articles
// and Websites, Practice, Create, Setup), driven from here; V3's own screens are Today, the Library, the
// Coaching page and Career. Nothing here writes anything but what a screen asks for.
import { lazy, Suspense, useCallback, useState, useSyncExternalStore } from 'react';
import { V3Shell } from './Shell';
import type { SyncState } from './sync-line';
import { TodayScreen } from './TodayScreen';
import { SettingsHost, WeeklyReviewHost } from './hosts';
import { InboxPanel } from './InboxPanel';
import { SettingsPanel } from './SettingsPanel';
import type { Route } from './routes';
import { withDayExceptions, clearDayException } from './day';
import { activitiesForDay, buildCompletionIndex, resolveActivity, toggleActivity } from '../routine/engine';
import { dayKeyOf } from '../routine/dates';
import './intel-theme.css';
import './review.css';
import type { FeedId } from '../intelligence/feeds';
import { RoutineScreen } from '../routine/RoutineScreen';
import { CalendarScreen } from '../calendar/CalendarScreen';
import { PracticeScreen } from '../practice/PracticeScreen';
import { CreateScreen } from '../create/CreateScreen';
import { ModuleDashboard } from '../modules/ModuleDashboard';
import { CrashBoundary } from '../ui/CrashScreen';

const IntelligenceScreen = lazy(() => import('../intelligence/IntelligenceScreen').then(m => ({ default: m.IntelligenceScreen })));
const IntakeScreen = lazy(() => import('../intake/IntakeScreen').then(m => ({ default: m.IntakeScreen })));
const LibraryScreen = lazy(() => import('./LibraryScreen').then(m => ({ default: m.LibraryScreen })));
const LibraryItemsScreen = lazy(() => import('./LibraryItemsScreen').then(m => ({ default: m.LibraryItemsScreen })));
const CoachingScreen = lazy(() => import('./CoachingScreen').then(m => ({ default: m.CoachingScreen })));
const CareerScreen = lazy(() => import('./CareerScreen').then(m => ({ default: m.CareerScreen })));
const BriefingsList = lazy(() => import('./BriefingsList'));

const WIDE = '(min-width: 1001px)';
const useWide = () => useSyncExternalStore(
  f => { const m = window.matchMedia(WIDE); m.addEventListener('change', f); return () => m.removeEventListener('change', f); },
  () => window.matchMedia(WIDE).matches);

const ROUTE_KEY = 'my-planning-v3-route';
const KEPT: Route[] = ['today', 'week', 'coaching', 'career', 'library', 'briefings', 'articles', 'websites', 'podcasts', 'webinars', 'takeaways'];
const recallRoute = (): Route => {
  try { const r = sessionStorage.getItem(ROUTE_KEY) as Route | null; return r && KEPT.includes(r) ? r : 'today'; } catch { return 'today'; }
};

// The app's data and persist, as main-app hands them over: the screens kept from before take them untyped.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AppData = any;
type Persist = AppData;
type IntelRequest = { view: 'today' | 'saved' | FeedId; edition?: string | null; section?: string | null; key: number };

/** The one briefings habit, ticked from Briefings only by your tap, once every edition of the day is read. */
const BRIEFINGS_HABIT = 'ra-chatgpt-tasks';
function briefingsHabit(data: AppData, persist: Persist) {
  const day = dayKeyOf(new Date());
  const a = (data.routineActivities || []).find((x: { id: string }) => x.id === BRIEFINGS_HABIT);
  if (!a || !activitiesForDay([a], day, 'routine').length) return null;
  const row = resolveActivity(a, buildCompletionIndex(data.progressLog), day);
  return {
    due: !row.done && !row.skipped,
    onTick: () => persist((d: AppData) => ({ ...d, progressLog: toggleActivity(d.progressLog || [], a, day, buildCompletionIndex(d.progressLog)), lastModified: new Date().toISOString() })),
  };
}

/** Briefings' list inside Intelligence (V3.1), loaded with it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const BriefingsSlot = (props: any) => <Suspense fallback={<Loading />}><BriefingsList {...props} /></Suspense>;

const Loading = () => <div className="v3p"><p className="v3-empty">Loading…</p></div>;

export default function V3Root({ data, persist, theme, onToggleTheme, onSignOut, sync, onReload }: {
  data: AppData; persist: Persist; theme: string; onToggleTheme: () => void; onSignOut: () => void; sync: SyncState; onReload: () => void;
}) {
  const wide = useWide();
  const [route, setRouteState] = useState<Route>(recallRoute);
  const [overlay, setOverlay] = useState<null | 'settings' | 'advanced' | 'review' | 'inbox'>(null);
  // Settings may open on one of its pages (Today's "Set up your personal calendar": Personal).
  const [settingsPage, setSettingsPage] = useState<Parameters<typeof SettingsPanel>[0]['initialPage']>('root');
  const openSettings = (page: typeof settingsPage = 'root') => { setSettingsPage(page); setOverlay('settings'); };
  // Routine's editor opened on a habit from This week ("Edit in Routine").
  const [routineEdit, setRoutineEdit] = useState<{ id: string | null; key: number }>({ id: null, key: 0 });
  const [intel, setIntel] = useState<IntelRequest | null>(null);   // Intelligence's request: a view or an edition
  const [article, setArticle] = useState<AppData>(null);            // Intake's: an article at a takeaway's passage
  const [practice, setPractice] = useState<{ track: string; question?: string | null; mode?: string | null; key: number }>({ track: 'interview', key: 0 });
  const dark = theme === 'dark';

  const setRoute = useCallback((r: Route) => {
    setRouteState(r);
    setRoutineEdit(e => (e.id ? { id: null, key: Date.now() } : e));
    try { sessionStorage.setItem(ROUTE_KEY, r); } catch { /* not kept */ }
    if (r === 'briefings') setIntel({ view: 'today', key: Date.now() });
    if (r === 'takeaways') setIntel({ view: 'saved', key: Date.now() });
  }, []);
  const openBriefing = (feedId: FeedId, edition: string | null, section: string | null = null) => { setRouteState('briefings'); setIntel({ view: feedId, edition, section, key: Date.now() }); };
  const openPractice = (track: string, at: { question?: string | null; mode?: string | null } = {}) => { setPractice({ track, ...at, key: Date.now() }); setRoute('practice'); };
  const actions = {
    onSettings: () => openSettings(),
    onReview: () => setOverlay('review'),
    onInbox: () => setOverlay('inbox'),
    onToggleTheme,
    onSignOut,
  };

  let page;
  switch (route) {
    case 'today':
      page = <TodayScreen data={data} onPersist={persist} onRoute={setRoute} onOpenBriefing={openBriefing} onInbox={() => setOverlay('inbox')} wide={wide} dark={dark} sync={sync} actions={actions} onCalendarSettings={k => openSettings(`cal:${k}`)} />;
      break;
    case 'routine':
      page = <RoutineScreen key={routineEdit.key} data={data} onPersist={persist} dayExceptions={(rows, date, index) => withDayExceptions(rows, date, data.overrides, index)} afterToggle={clearDayException}
        editActivityId={routineEdit.id} />;
      break;
    case 'week':
      page = (
        <CalendarScreen data={data} saving={false} lastSyncedAt={sync.lastSyncedAt} error={null} onReload={onReload} onSignOut={onSignOut} onPersist={persist}
          onOpenPractice={() => setRoute('practice')} onOpenCreate={() => setRoute('create')} onOpenModules={() => setRoute('setup')} onOpenIntake={() => setRoute('articles')}
          pendingCalAction={null} onClearPendingAction={() => {}} v3={{ onSettings: () => openSettings(), onWeather: () => openSettings('weather'), onReview: () => setOverlay('review'), onInbox: () => setOverlay('inbox'), onBack: wide ? null : () => setRoute('today'), onEditHabit: id => { setRoutineEdit({ id, key: Date.now() }); setRouteState('routine'); } }} />
      );
      break;
    case 'briefings': case 'takeaways':
      page = (
        <IntelligenceScreen data={data} onPersist={persist} request={intel}
          onOpenArticle={target => { setArticle({ ...target, key: Date.now() }); setRouteState('articles'); }}
          TodayList={BriefingsSlot} todayListProps={{ onBack: wide ? null : () => setRoute('library'), habit: briefingsHabit(data, persist) }} />
      );
      break;
    case 'articles': case 'websites':
      page = <IntakeScreen key={route} data={data} onPersist={persist} open={route === 'articles' ? article : null} onOpened={() => setArticle(null)} fixedPlace={route} onBack={wide ? null : () => setRoute('library')} />;
      break;
    case 'library':
      page = <LibraryScreen data={data} onRoute={setRoute} />;
      break;
    case 'podcasts': case 'webinars':
      page = <LibraryItemsScreen key={route} kind={route === 'podcasts' ? 'podcast' : 'webinar'} data={data} onPersist={persist} onBack={wide ? null : () => setRoute('library')} />;
      break;
    case 'coaching':
      page = <CoachingScreen data={data} onPersist={persist} onRoute={setRoute} onOpenBriefing={openBriefing}
        onOpenArticle={target => { setArticle({ ...target, key: Date.now() }); setRouteState('articles'); }} />;
      break;
    case 'career':
      page = <CareerScreen data={data} onPersist={persist} onRoute={setRoute} onPractice={openPractice} />;
      break;
    case 'practice':
      page = <PracticeScreen key={practice.key} data={data} onPersist={persist} onBack={() => setRoute('career')} onSignOut={onSignOut} initialTrack={practice.track}
        initialQuestionId={practice.question ?? null} initialMode={practice.mode ?? null} />;
      break;
    case 'create':
      page = <CreateScreen data={data} onPersist={persist} />;
      break;
    case 'setup':
      page = <ModuleDashboard data={data} onPersist={persist} />;
      break;
  }

  return (
    <V3Shell route={route} onRoute={setRoute} dark={dark} sync={sync} actions={actions}>
      <CrashBoundary key={route}>
        <Suspense fallback={<Loading />}>{page}</Suspense>
      </CrashBoundary>
      {overlay === 'settings' && (
        <SettingsPanel data={data} onPersist={persist} onClose={() => setOverlay(null)} sync={sync} dark={dark} onToggleTheme={onToggleTheme}
          onAdvanced={() => setOverlay('advanced')} initialPage={settingsPage} />
      )}
      {overlay === 'advanced' && <SettingsHost data={data} onPersist={persist} onClose={() => setOverlay(null)} />}
      {overlay === 'review' && <WeeklyReviewHost onPersist={persist} onClose={() => setOverlay(null)} />}
      {overlay === 'inbox' && <InboxPanel inbox={data.inbox || []} onPersist={persist} onClose={() => setOverlay(null)} />}
    </V3Shell>
  );
}
