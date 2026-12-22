// @ts-nocheck
import React, { useState, useEffect, useRef, useCallback, useMemo, Fragment, lazy, Suspense } from 'react';
import { SCHEMA_VERSION, SEED_ROUTINE, SEED_PROJECTS, SEED_REFERENCE_LIBRARY, SEED_PRACTICE_CONTENT } from './storage/data';
import { migrate } from './storage/migrations';
import { SEED_ROUTINE_ACTIVITIES } from './routine/model';
import { PracticeScreen } from './practice/PracticeScreen';
import { CalendarScreen } from './calendar/CalendarScreen';
import { ModuleDashboard } from './modules/ModuleDashboard';
import { CreateScreen } from './create/CreateScreen';
import { loadData, saveData, syncData, pullAndReplaceFromWorker, lastSuccessfulSync, NEEDS_INITIAL_PULL_KEY } from './storage/db';
import { createLiveData } from './storage/live';
import { DEFAULT_MODULES } from './modules/seed-modules';
import { AppShell } from './ui/AppShell';
import { CrashBoundary } from './ui/CrashScreen';
import { RoutineScreen } from './routine/RoutineScreen';
import { signOutOfThisDevice } from './ui/sign-out';
import { unsentAfterSync } from './ui/sync-status';

// Loaded on first visit: the Markdown reader is the section's own weight.
const IntelligenceScreen = lazy(() =>
  import('./intelligence/IntelligenceScreen').then(m => ({ default: m.IntelligenceScreen })));
const IntakeScreen = lazy(() =>
  import('./intake/IntakeScreen').then(m => ({ default: m.IntakeScreen })));
// ROUTINE V3 (on unless VITE_V3=false): its own shell and places; with VITE_V3=false the app is as before.
// The flag read in place (not through flag.ts) so that a build with VITE_V3=false leaves V3's chunks out.
const V3Root = import.meta.env.VITE_V3 !== 'false' ? lazy(() => import('./v3/Root')) : null;

// DEFAULT DATA + MIGRATION
// ═════════════════════════════════════════════════════════════
export function makeDefaultData() {
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    lastModified: now,
    routine: SEED_ROUTINE,
    routineActivities: SEED_ROUTINE_ACTIVITIES,
    routineArchive: SEED_ROUTINE,
    overrides: {},
    calendars: { workIcs: '', householdIcs: '', proxyUrl: '', syncUrl: '', syncSecret: '', workColor: '#8C8C96', householdColor: '#7896AF' },
    weeklyResets: [],
    projects: SEED_PROJECTS,
    scheduledBlocks: [],
    referenceLibrary: SEED_REFERENCE_LIBRARY,
    inbox: [],
    elsewhereToggles: { morning: false, afternoon: false, allDay: false, date: null },
    todos: [],
    completedActions: [],
    practiceContent: SEED_PRACTICE_CONTENT,
    interviewPrep: { categories: [], questions: [], stories: [] },
    routineCompletions: {},
    weather: { lat: null, lon: null, label: '', source: 'unset' },
    prefs: {
      theme: 'light',
      categoryColors: {},
      categoryEmojis: {},
      categoryLabels: {},
      todayView: 'timeline',
      lunchSlot: { start: '12:30', duration: 60 },
      nowLineColor: '',
      miniMonthTodayColor: '',
      nowEventColor: '',
      userCategories: {},
    },
    userProfile: {
      id: 'singleton-user-profile',
      targetRoles: [],
      competencyFramework: [],
      positioningThesis: '',
      industries: [],
      geos: [],
      switchDeadline: '',
    },
    modules: DEFAULT_MODULES,
    learning: [],
    content: [],
    create: { ideas: [], posts: [] },
    progressLog: [],
    featureFlags: {},
  };
}



// ═════════════════════════════════════════════════════════════
// HOOKS
// ═════════════════════════════════════════════════════════════
export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false
  );
  useEffect(() => {
    const mm = window.matchMedia(query);
    const handler = (e) => setMatches(e.matches);
    mm.addEventListener('change', handler);
    return () => mm.removeEventListener('change', handler);
  }, [query]);
  return matches;
}

export function useTickingClock(intervalMs = 60000) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

// ═════════════════════════════════════════════════════════════
// APP ROOT
// ═════════════════════════════════════════════════════════════
export function App() {
  const [phase, setPhase] = useState('booting');
  const [error, setError] = useState('');
  const [fileId, setFileId] = useState(null);
  const [data, setData] = useState(null);
  const [saving, setSaving] = useState(false);
  // When a sync last went both ways, as storage/db.ts records it: loading or saving here never moves it.
  const [lastSyncedAt, setLastSyncedAt] = useState(() => lastSuccessfulSync());
  const [syncError, setSyncError] = useState(null);
  // Whether a sync is running, and whether changes saved here are not yet on the server (null: not known yet).
  const [syncBusy, setSyncBusy] = useState(false);
  const [unsent, setUnsent] = useState(null);
  // Edits saved so far: a sync compares the count before and after, as one saved while it ran was not sent by it.
  const savedEdits = useRef(0);
  // Routine is the default landing page.
  const [appPage, setAppPage] = useState('routine');
  const [pendingCalAction, setPendingCalAction] = useState(null);
  // A takeaway's article, asked for from Intelligence: Intake opens it at the passage.
  const [intakeOpen, setIntakeOpen] = useState(null);
  const [remoteConflicts, setRemoteConflicts] = useState([]);
  // The authoritative copy between renders. `persist` updates it
  // synchronously so two interactions in the same frame both build on the
  // newer state — reading `data` from a render closure meant the second tap
  // started from the first tap's "before", silently discarding it. It also
  // decides when a sync's changes replace it (see storage/live.ts).
  const [live] = useState(() => createLiveData(setData));
  // One sync at a time; `syncAgain` asks for another once it ends.
  const syncing = useRef(null);
  const syncAgain = useRef(false);
  // The sync an edit asked for, two seconds on.
  const pendingSync = useRef(null);

  // Apply theme to <html data-theme="..."> whenever data.prefs.theme changes.
  // Default to 'light' before data loads so the boot/sign-in screens use the right palette.
  useEffect(() => {
    const theme = (data && data.prefs && data.prefs.theme) || 'light';
    document.documentElement.setAttribute('data-theme', theme);
  }, [data]);

  const loadOrCreate = useCallback(async () => {
    setPhase('loading');
    try {
      let resolvedData;
      let needsSave = false;

      const existing = await loadData();
      if (existing) {
        const { data: migrated, migrated: didMigrate } = migrate(existing);
        if (didMigrate) { migrated.lastModified = new Date().toISOString(); needsSave = true; }
        resolvedData = migrated;
      } else {
        // Fresh device: attempt pull-before-save so the Worker's authoritative data is not
        // overwritten by local defaults through last-write-wins (defaults get updatedAt=now,
        // newer than any record the Worker holds from prior devices).
        const envSyncUrl    = import.meta.env.VITE_SYNC_URL    || '';
        const envSyncSecret = import.meta.env.VITE_SYNC_SECRET || '';

        if (envSyncUrl && envSyncSecret) {
          const { ok } = await pullAndReplaceFromWorker(envSyncUrl, envSyncSecret);
          if (ok) {
            // Pull succeeded: load Worker records from IndexedDB
            const pulled = await loadData();
            if (pulled) {
              const { data: migrated, migrated: didMigrate } = migrate(pulled);
              // Mark all Worker records as already synced so they are not re-pushed
              localStorage.setItem('my-planning-sync-time', new Date().toISOString());
              resolvedData = migrated;
              needsSave = didMigrate;
            } else {
              // Worker had no records yet (truly first device ever)
              resolvedData = makeDefaultData();
              needsSave = true;
            }
          } else {
            // Pull failed (offline, Worker down). Save defaults and gate push until the
            // first successful pull via NEEDS_INITIAL_PULL_KEY.
            resolvedData = makeDefaultData();
            needsSave = true;
            localStorage.setItem(NEEDS_INITIAL_PULL_KEY, 'true');
          }
        } else {
          // No credentials at build time: first device ever, or not yet configured.
          resolvedData = makeDefaultData();
          needsSave = true;
        }
        // Set only when the first pull above went through.
        setLastSyncedAt(lastSuccessfulSync());
      }

      // Fill empty calendar fields from build-time env vars (VITE_SYNC_URL, VITE_SYNC_SECRET,
      // VITE_PROXY_URL). Only fills fields that are absent in IndexedDB — existing values win.
      const envMerge = {
        ...(import.meta.env.VITE_SYNC_URL    && !resolvedData.calendars?.syncUrl    && { syncUrl:    import.meta.env.VITE_SYNC_URL }),
        ...(import.meta.env.VITE_SYNC_SECRET && !resolvedData.calendars?.syncSecret && { syncSecret: import.meta.env.VITE_SYNC_SECRET }),
        ...(import.meta.env.VITE_PROXY_URL   && !resolvedData.calendars?.proxyUrl   && { proxyUrl:   import.meta.env.VITE_PROXY_URL }),
      };
      if (Object.keys(envMerge).length > 0) {
        resolvedData.calendars = { ...resolvedData.calendars, ...envMerge };
        needsSave = true;
      }

      if (needsSave) await saveData(resolvedData);
      live.start(resolvedData);
      setData(resolvedData);
      setPhase('ready');
    } catch (e) {
      setError(`Load failed: ${e.message}`);
      setPhase('error');
    }
  }, [live]);

  useEffect(() => {
    (async () => {
      try {
        await loadOrCreate();
      } catch (e) {
        setError(`Init failed: ${e.message}`);
        setPhase('error');
      }
    })();
  }, [loadOrCreate]);

  const syncOnce = useCallback(async () => {
    const { syncUrl, syncSecret } = live.current()?.calendars || {};
    // The Navigation 2.2 preview never syncs, whatever is typed in Settings: it is a separate, disposable copy.
    if (!syncUrl || !syncSecret || import.meta.env.VITE_PREVIEW) return;
    try {
      const savedBefore = savedEdits.current;
      const { pulledIds: changedEntities, error: syncErr, unsent: left } = await syncData(syncUrl, syncSecret);
      setUnsent(unsentAfterSync(left, savedEdits.current !== savedBefore));

      if (syncErr) setSyncError(syncErr);
      else {
        setSyncError(null);
        setLastSyncedAt(lastSuccessfulSync());
      }

      // What a pull brought is shown even when the push then failed: an edit made on the older screen would
      // otherwise save the older copy over it (REL-02).
      if ((changedEntities.length > 0 || live.behind()) && await live.refresh() && changedEntities.length > 0) {
        // Only show notice if the user is actively editing a text field right now
        const activeTag = document.activeElement ? document.activeElement.tagName : '';
        const isActivelyEditing = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

        if (isActivelyEditing) {
          setRemoteConflicts(prev => {
            const newConflicts = new Set(prev);
            for (const ce of changedEntities) newConflicts.add(ce.id);
            return Array.from(newConflicts);
          });
        }
      }

      if (syncErr) return;

      // Practice and intake content ships with the app: add whatever this
      // device's data lacks, as an edit like any other.
      const { mergePracticeContent } = await import('./practice/content-loader');
      const { mergeIntakeContent } = await import('./intake/intake-loader');
      const base = live.current();
      if (base) {
        const next = structuredClone(base);
        const practice = mergePracticeContent(next);
        const intake = mergeIntakeContent(next);
        if (practice || intake) await live.edit({ ...next, lastModified: new Date().toISOString() });
      }
    } catch (e) {
      console.error('Background sync error:', e);
    }
  }, [live]);

  /**
   * Starts a sync, or joins the one already running. `again` is for an edit:
   * the running sync may have gathered its changes before the edit was saved,
   * so another follows it.
   */
  const runBackgroundSync = useCallback((again = false) => {
    if (syncing.current) {
      if (again) syncAgain.current = true;
      return syncing.current;
    }
    syncing.current = (async () => {
      setSyncBusy(true);
      try {
        do {
          syncAgain.current = false;
          await syncOnce();
        } while (syncAgain.current);
      } finally {
        syncing.current = null;
        setSyncBusy(false);
      }
    })();
    return syncing.current;
  }, [syncOnce]);

  // Sync once the data is loaded.
  useEffect(() => {
    if (phase === 'ready' && data) {
      runBackgroundSync();
    }
  }, [phase]);

  // Also sync whenever the app comes back on screen: a Home Screen app on the
  // iPhone or iPad returns from another app without always firing `focus`.
  // Going off screen sends an edit still waiting for its sync, as iOS may
  // suspend the app before the two seconds are up, and the other device would
  // not see it until this one was opened again.
  useEffect(() => {
    if (phase !== 'ready') return;
    const sync = () => runBackgroundSync();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') sync();
      else if (pendingSync.current) {
        clearTimeout(pendingSync.current);
        pendingSync.current = null;
        runBackgroundSync(true);
      }
    };
    window.addEventListener('focus', sync);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [phase, runBackgroundSync]);

  /**
   * Accepts either the next state or a function of the current state.
   * Prefer the function form for anything a user can trigger twice quickly:
   * it resolves against the working copy, which is current the instant the
   * previous call returns, rather than against whatever the render closure
   * captured.
   */
  const persist = useCallback(async (mutator) => {
    const nextData = typeof mutator === 'function' ? mutator(live.current()) : mutator;
    setSaving(true);
    setError('');
    // Clear conflicts when we save, as we've presumably reconciled locally
    setRemoteConflicts([]);
    try {
      await live.edit(nextData); // shown at once, saved in order
      // Saved on this device; on the server only once a sync has sent it.
      savedEdits.current += 1;
      setUnsent(true);

      // Debounce push
      clearTimeout(pendingSync.current);
      pendingSync.current = setTimeout(() => {
        pendingSync.current = null;
        runBackgroundSync(true);
      }, 2000);
      return true;
    } catch (e) {
      setError(`Save failed: ${e.message}`);
      // Said to whoever asked (a reader's Finished, say), so it confirms only what was saved.
      return false;
    } finally {
      setSaving(false);
    }
  }, [live, runBackgroundSync]);

  const handleSignIn = async () => {
    setPhase('ready');
  };
  const handleSignOut = async () => {
    if (!window.confirm('Sign out of My Planning on this device?\n\nYour data stays saved and syncs again when you sign back in. The briefings kept here for offline reading are removed.')) return;
    // Send any edit still waiting first; a slow network does not hold this up.
    clearTimeout(pendingSync.current);
    await Promise.race([runBackgroundSync().catch(() => {}), new Promise(r => setTimeout(r, 5000))]);
    const result = await signOutOfThisDevice();
    if (result === 'offline') {
      window.alert("You're offline. Signing out needs a connection, so that the server forgets this device.");
      return;
    }
    if (result === 'refused') {
      window.alert("Signing out didn't go through. Please try again.");
      return;
    }
    window.location.replace('/');
  };
  const handleReload = async () => {
    setError('');
    await loadOrCreate();
  };

  if (phase === 'booting')
    return <Centered><span className="pulse" /><span>Initializing</span></Centered>;
  if (phase === 'loading')
    return <Centered><span className="pulse" /><span>Loading from IndexedDB</span></Centered>;
  if (phase === 'error')
    return <ErrorScreen message={error} onRetry={() => setPhase('signin')} />;
  if (phase === 'signin')
    return <SignInScreen onSignIn={handleSignIn} error={error} />;

  const hasConflict = remoteConflicts.length > 0;
  const conflictNotice = hasConflict && (
    <div style={{ position: 'fixed', bottom: 20, right: 20, background: 'var(--bg-card)', border: '1px solid var(--border)', padding: '12px 16px', borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.1)', zIndex: 9999, display: 'flex', alignItems: 'center', gap: 12 }}>
      <div>
        <div style={{ fontWeight: 600, fontSize: 14 }}>Updated elsewhere</div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Changes synced from another device.</div>
      </div>
      <button className="btn-primary" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => setRemoteConflicts([])}>Dismiss</button>
    </div>
  );

  // Theme + settings controls are migrated into the shared AppShell.
  const theme = (data && data.prefs && data.prefs.theme) || 'light';
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    persist(d => ({ ...d, prefs: { ...(d.prefs || {}), theme: next }, lastModified: new Date().toISOString() }));
  };
  // Settings lives in CalendarScreen (deeply wired to its calendar/routine state);
  // the shell opens it via the existing pendingCalAction channel — behaviour preserved.
  const openSettings = () => { setPendingCalAction('settings'); setAppPage('calendar'); };

  if (V3Root) {
    return (
      <>
        <Suspense fallback={<Centered>Loading…</Centered>}>
          <V3Root
            data={data}
            persist={persist}
            theme={theme}
            onToggleTheme={toggleTheme}
            onSignOut={handleSignOut}
            onReload={handleReload}
            sync={{ error: syncError, syncing: syncBusy, unsent, lastSyncedAt, onRetry: () => runBackgroundSync() }}
          />
        </Suspense>
        {conflictNotice}
      </>
    );
  }

  let pageContent;
  if (appPage === 'routine') {
    pageContent = <RoutineScreen data={data} onPersist={persist} />;
  } else if (appPage === 'modules') {
    pageContent = <ModuleDashboard data={data} onPersist={persist} />;
  } else if (appPage === 'intake') {
    pageContent = (
      <Suspense fallback={<Centered>Loading…</Centered>}>
        <IntakeScreen data={data} onPersist={persist} open={intakeOpen} onOpened={() => setIntakeOpen(null)} />
      </Suspense>
    );
  } else if (appPage === 'practice') {
    pageContent = (
      <PracticeScreen
        data={data}
        onPersist={persist}
        onBack={(action) => { if (action) setPendingCalAction(action); setAppPage('calendar'); }}
        onSignOut={handleSignOut}
      />
    );
  } else if (appPage === 'create') {
    pageContent = <CreateScreen data={data} onPersist={persist} />;
  } else if (appPage === 'intelligence') {
    pageContent = (
      <Suspense fallback={<Centered>Loading…</Centered>}>
        <IntelligenceScreen data={data} onPersist={persist} onOpenArticle={target => { setIntakeOpen({ ...target, key: Date.now() }); setAppPage('intake'); }} />
      </Suspense>
    );
  } else {
    pageContent = (
      <CalendarScreen
        data={data}
        saving={saving}
        lastSyncedAt={lastSyncedAt}
        error={error}
        onReload={handleReload}
        onSignOut={handleSignOut}
        onPersist={persist}
        onOpenPractice={() => setAppPage('practice')}
        onOpenCreate={() => setAppPage('create')}
        onOpenModules={() => setAppPage('modules')}
        onOpenIntake={() => setAppPage('intake')}
        pendingCalAction={pendingCalAction}
        onClearPendingAction={() => setPendingCalAction(null)}
      />
    );
  }

  return (
    <>
      <AppShell
        appPage={appPage}
        onNavigate={setAppPage}
        data={data}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenSettings={openSettings}
        onSignOut={handleSignOut}
        syncError={syncError}
        syncing={syncBusy}
        unsent={unsent}
        lastSyncedAt={lastSyncedAt}
        onRetrySync={() => runBackgroundSync()}
      >
        {/* Keyed by section, so switching section clears a crash. */}
        <CrashBoundary key={appPage}>{pageContent}</CrashBoundary>
      </AppShell>
      {conflictNotice}
    </>
  );
}

export function Centered({ children }) {
  return (
    <div className="wrap center">
      <div style={{ color: 'var(--muted-3)', fontSize: 14, fontStyle: 'italic', letterSpacing: '0.05em' }}>
        {children}
      </div>
    </div>
  );
}

export function SignInScreen({ onSignIn, error }) {
  return (
    <div className="wrap screen-pad-top fade-in">
      <div className="eyebrow">Executive Performance System</div>
      <h1 className="title">My Planning</h1>
      <div className="rule" />
      <p className="lede">
        One source of truth across every device.<br />
        Your routine, your calendars, your reflections —<br />
        stored privately in your own Google Drive.
      </p>
      <button className="btn-primary" onClick={onSignIn}>Sign in with Google →</button>
      {error && <div className="error-box">{error}</div>}
      <div className="info-box">
        <div className="info-label">How storage works</div>
        One JSON file, hidden in your Drive's app folder.<br />
        Only this app can see it. Sign in on any device — same data appears.<br />
        Sign out and revoke any time from your Google account permissions.
      </div>
    </div>
  );
}

export function ErrorScreen({ message, onRetry }) {
  return (
    <div className="wrap screen-pad-top fade-in">
      <div className="eyebrow danger">Something went wrong</div>
      <h2 className="title">Hmm.</h2>
      <div className="rule" />
      <div className="error-box">{message}</div>
      <div style={{ marginTop: 24 }}>
        <button className="btn-primary" onClick={onRetry}>Try again</button>
      </div>
    </div>
  );
}

