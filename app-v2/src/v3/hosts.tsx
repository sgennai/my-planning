// @ts-nocheck
// V3: Settings, the weekly review and the Inbox, opened from the shell without the Plan screen behind them
// (PRODUIT, "This week et réglages"). Each is the same component Plan opens (ui/widgets.tsx), with the same
// writes: every change goes through the app's persist as a change of the current data, field by field, so a
// window left open never puts an older copy over a newer one (REL-02). Opening any of them reads nothing from
// Todoist and sends nothing to it; Settings' calendar status comes from the shared calendar store (agenda.ts).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SettingsModal, WeeklyResetOverlay, InboxModal } from '../ui/widgets';
import { categoryStylesWith } from '../storage/data';
import { routineItemsFromActivities, applyLegacyItemChanges, activityFromLegacyItem } from '../routine/derive';
import { scheduleModuleBlocks } from '../modules/generator';
import { startOfWeek, formatDateShort } from '../helpers/calendar-utils';
import { useCalendarFeeds } from './agenda';

const EMPTY = {};

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The windows kept from Plan were drawn before V3 asked them to behave as dialogs: here they get a name for
 * assistive technology, the focus inside on opening, Tab and Shift+Tab kept inside, Esc to close and the
 * focus back on what opened them. Nothing about what they show or write changes.
 */
function useDialog(root: string, label: string, onClose: () => void) {
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const box = () => document.querySelector<HTMLElement>(root);
    const el = box();
    if (el) {
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', label);
      (el.querySelector<HTMLElement>(FOCUSABLE) ?? el).focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      const b = box();
      if (!b) return;
      // Esc goes through the window's own close, so whatever it does on closing (Settings saves) still happens.
      if (e.key === 'Escape') {
        e.preventDefault();
        const own = b.querySelector<HTMLElement>('.modal-close, .reset-exit, [aria-label="Close"]');
        if (own) own.click(); else close.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const all = [...b.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x => x.offsetParent !== null);
      if (!all.length) return;
      const first = all[0], last = all[all.length - 1];
      const inside = b.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      // Opened from a menu that has closed since: the focus goes back to the menu's button.
      const shown = (el: HTMLElement | null) => !!el && el !== document.body && el.isConnected && el.getClientRects().length > 0;
      const back = shown(before) ? before : document.querySelector<HTMLElement>('.v3s-account, .v3t-head [aria-haspopup="menu"]');
      // After the window's own close has run and the page is drawn again.
      requestAnimationFrame(() => back?.focus({ preventScroll: true }));
    };
  }, [root, label]);
}
const stamp = () => new Date().toISOString();

function usePersist(onPersist) {
  return useCallback(mutator => onPersist(d => ({ ...mutator(d), lastModified: stamp() })), [onPersist]);
}

/** A map inside prefs, one key set or removed. */
const prefsMap = (d, name, key, value) => {
  const map = { ...((d.prefs && d.prefs[name]) || {}) };
  if (value === undefined) delete map[key]; else map[key] = value;
  return { ...d, prefs: { ...(d.prefs || {}), [name]: map } };
};
const prefsField = (d, name, value) => ({ ...d, prefs: { ...(d.prefs || {}), [name]: value } });

export function SettingsHost({ data, onPersist, onClose }) {
  const persist = usePersist(onPersist);
  useDialog('.modal.settings-modal', 'Settings', onClose);
  const prefs = data.prefs || EMPTY;
  const routine = useMemo(() => routineItemsFromActivities(data.routineActivities), [data.routineActivities]);
  const categoryStyles = useMemo(
    () => categoryStylesWith(prefs.categoryColors || EMPTY, prefs.categoryEmojis || EMPTY, prefs.categoryLabels || EMPTY, prefs.userCategories || EMPTY),
    [prefs.categoryColors, prefs.categoryEmojis, prefs.categoryLabels, prefs.userCategories]);
  const usedCategories = useMemo(() => {
    const s = new Set();
    routine.forEach(r => r.category && s.add(r.category));
    (data.scheduledBlocks || []).forEach(b => b.category && s.add(b.category));
    return s;
  }, [routine, data.scheduledBlocks]);
  const feeds = useCalendarFeeds(data.calendars, data.content);

  const requestGeolocation = useCallback(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      pos => persist(d => ({ ...d, weather: { lat: pos.coords.latitude, lon: pos.coords.longitude, label: `${pos.coords.latitude.toFixed(2)}°, ${pos.coords.longitude.toFixed(2)}°`, source: 'geolocation' } })),
      () => persist(d => ({ ...d, weather: { ...(d.weather || {}), source: 'declined' } })),
      { timeout: 10000, maximumAge: 24 * 60 * 60 * 1000 },
    );
  }, [persist]);

  return (
    <SettingsModal
      calendars={data.calendars || { workIcs: '', householdIcs: '', proxyUrl: '' }}
      icsCache={feeds.cache}
      icsRefreshing={feeds.refreshing}
      onUpdate={patch => persist(d => ({ ...d, calendars: { ...(d.calendars || {}), ...patch } }))}
      onRefresh={feeds.refresh}
      weather={data.weather || { lat: null, lon: null, label: '', source: 'unset' }}
      onUpdateWeather={(lat, lon, label) => persist(d => ({ ...d, weather: { lat, lon, label: label || `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`, source: 'manual' } }))}
      onRequestGeo={requestGeolocation}
      lunchSlot={prefs.lunchSlot || { start: '12:30', duration: 60 }}
      onSetLunchSlot={slot => persist(d => prefsField(d, 'lunchSlot', slot))}
      onClose={onClose}
      routine={routine}
      onUpdateRoutineItem={(itemId, changes) => persist(d => ({ ...d, routineActivities: (d.routineActivities || []).map(a => (a.id === itemId ? applyLegacyItemChanges(a, changes) : a)) }))}
      onAddRoutineItem={newItem => persist(d => {
        const list = d.routineActivities || [];
        const maxOrder = list.reduce((m, a) => Math.max(m, a.order || 0), 0);
        return { ...d, routineActivities: [...list, activityFromLegacyItem(newItem, maxOrder + 10)] };
      })}
      // Archived, never removed: completion history is keyed by the activity's id.
      onDeleteRoutineItem={itemId => persist(d => ({
        ...d,
        routineActivities: (d.routineActivities || []).map(a => (a.id === itemId ? { ...a, status: 'archived', updatedAt: stamp() } : a)),
        overrides: Object.fromEntries(Object.entries(d.overrides || {}).filter(([k]) => !k.startsWith(`${itemId}:`))),
      }))}
      categoryStyles={categoryStyles}
      onSetCategoryColor={(c, v) => persist(d => prefsMap(d, 'categoryColors', c, v))}
      onResetCategoryColor={c => persist(d => prefsMap(d, 'categoryColors', c, undefined))}
      userCategoryColors={prefs.categoryColors || EMPTY}
      onSetCategoryEmoji={(c, v) => persist(d => prefsMap(d, 'categoryEmojis', c, v))}
      onResetCategoryEmoji={c => persist(d => prefsMap(d, 'categoryEmojis', c, undefined))}
      userCategoryEmojis={prefs.categoryEmojis || EMPTY}
      onSetCategoryLabel={(c, v) => persist(d => prefsMap(d, 'categoryLabels', c, v))}
      onResetCategoryLabel={c => persist(d => prefsMap(d, 'categoryLabels', c, undefined))}
      userCategoryLabels={prefs.categoryLabels || EMPTY}
      userCategories={prefs.userCategories || EMPTY}
      onAddUserCategory={(slug, def) => persist(d => prefsMap(d, 'userCategories', slug, def))}
      onUpdateUserCategory={(slug, patch) => persist(d => prefsMap(d, 'userCategories', slug, { ...(((d.prefs || {}).userCategories || {})[slug] || {}), ...patch }))}
      onDeleteUserCategory={slug => persist(d => prefsMap(d, 'userCategories', slug, undefined))}
      usedCategories={usedCategories}
      todoist={data.todoist || EMPTY}
      onUpdateTodoist={patch => persist(d => ({ ...d, todoist: { ...(d.todoist || {}), ...patch } }))}
      nowLineColor={prefs.nowLineColor || ''}
      onSetNowLineColor={v => persist(d => prefsField(d, 'nowLineColor', v))}
      miniMonthTodayColor={prefs.miniMonthTodayColor || ''}
      onSetMiniMonthTodayColor={v => persist(d => prefsField(d, 'miniMonthTodayColor', v))}
      nowEventColor={prefs.nowEventColor || ''}
      onSetNowEventColor={v => persist(d => prefsField(d, 'nowEventColor', v))}
      categoriesOnly
    />
  );
}

/** The weekly review, always for the current week, as Plan opens it. */
export function WeeklyReviewHost({ onPersist, onClose }) {
  const persist = usePersist(onPersist);
  useDialog('.reset-overlay', 'Weekly review', onClose);
  const [week] = useState(() => startOfWeek(new Date()));
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  return (
    <WeeklyResetOverlay
      weekStart={week}
      now={now}
      onClose={onClose}
      onSave={answers => {
        const entry = { id: `reset-${Date.now()}`, week: `Week of ${formatDateShort(week)}, ${week.getFullYear()}`, weekStart: week.toISOString(), date: stamp(), answers };
        persist(d => ({ ...d, weeklyResets: [entry, ...(d.weeklyResets || [])].slice(0, 52) }));
      }}
      onGenerateBlocks={() => persist(d => {
        let next = d;
        for (const m of d.modules || []) {
          if (m.type === 'generator' && m.status === 'active') next = scheduleModuleBlocks(next, m.id, week.toISOString());
        }
        return next;
      })}
    />
  );
}

export function InboxHost({ data, onPersist, onClose }) {
  const persist = usePersist(onPersist);
  useDialog('.modal-backdrop .inbox-modal', 'Inbox', onClose);
  return (
    <InboxModal
      inbox={data.inbox || []}
      onClose={onClose}
      onDelete={id => persist(d => ({ ...d, inbox: (d.inbox || []).filter(it => it.id !== id) }))}
      onAdd={text => {
        const t = text.trim();
        if (!t) return;
        const item = { id: `inbox-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: t, createdAt: stamp(), actioned: false };
        persist(d => ({ ...d, inbox: [item, ...(d.inbox || [])] }));
      }}
    />
  );
}
