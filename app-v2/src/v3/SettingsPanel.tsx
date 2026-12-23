// V3.1 Settings (ROUTINE V3.1, 1.2 and 2): one opaque panel, the drill's (coaching/parts.tsx), its pages one
// at a time. The calendars first, each with its real state; then the preferences; then where the data goes.
//
// A calendar's three settings are kept apart, each saying how far it reaches: "Show in agenda" is this
// device's own choice (never synced); its address is changed for every device (synced, as before); "Remove"
// stops My Planning reading it on every device, after a confirmation, and its events stay with the calendar
// provider. An address is never shown back, only its host. A change that fails or is cancelled leaves the
// previous one as it was. The weather asks for the position only when "Use my current location" is pressed.
// Everything the app had before stays reachable: the previous window, with every fine setting, opens from
// Advanced settings.
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Panel } from '../coaching/parts';
import { ColorPickerExtended } from '../ui/helpers';
import { categoryStylesWith, CATEGORY_STYLES } from '../storage/data';
import { exportDataBlob, importDataBlob, readData } from '../storage/db';
import { routineItemsFromActivities } from '../routine/derive';
import { personalOf, withPersonal, useCalendarFeeds, useShownOnDevice, setShownOnDevice, type FeedKey } from './agenda';
import { syncLine, type SyncState } from './sync-line';
import { WeatherSettings } from './WeatherSettings';
import { hostOf, weatherState } from './settings-utils';
import './settings.css';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Data = any;
type Persist = (mutator: (d: Data) => Data) => unknown;

type Page = 'root' | `cal:${FeedKey}` | 'weather' | 'categories' | `cat:${string}` | 'new-category' | 'appearance' | 'storage' | 'advanced';

const CAL: Record<FeedKey, { name: string; field?: 'householdIcs' | 'workIcs'; about: string }> = {
  personal: { name: 'Personal', about: 'Your own calendar, beside Household. Your Todoist tasks are not a calendar and never show here.' },
  household: { name: 'Household', field: 'householdIcs', about: 'The calendar you share at home.' },
  work: { name: 'Work', field: 'workIcs', about: 'Hidden until you show it, on each device.' },
};
const ORDER: FeedKey[] = ['personal', 'household', 'work'];

const stamp = () => new Date().toISOString();
const time = (d?: Date) => (d ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');

function Row({ label, value, onClick, tone }: { label: ReactNode; value?: ReactNode; onClick: () => void; tone?: 'ok' | 'warn' | 'off' }) {
  return (
    <li>
      <button type="button" className="v3g-row" onClick={onClick}>
        <span className="v3g-row-label">{label}</span>
        {value != null && <span className={`v3g-row-value${tone ? ` is-${tone}` : ''}`}>{value}</span>}
        <span className="v3g-chev" aria-hidden>›</span>
      </button>
    </li>
  );
}
function Group({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  const id = useId();
  return (
    <section className="v3g-group" aria-labelledby={id}>
      <h3 className="v3g-group-title" id={id}>{title}</h3>
      <ul className="v3g-list">{children}</ul>
      {note && <p className="v3g-note">{note}</p>}
    </section>
  );
}
function Switch({ label, on, onChange, help }: { label: string; on: boolean; onChange: (v: boolean) => void; help: string }) {
  const id = useId();
  return (
    <div className="v3g-switch-row">
      <span className="v3g-switch-text"><span id={id}>{label}</span><small>{help}</small></span>
      <button type="button" role="switch" aria-checked={on} aria-labelledby={id} className="v3g-switch" onClick={() => onChange(!on)}><span /></button>
    </div>
  );
}

export function SettingsPanel({ data, onPersist, onClose, sync, dark, onToggleTheme, onAdvanced, initialPage = 'root' }: {
  data: Data; onPersist: Persist; onClose: () => void; sync: SyncState; dark: boolean; onToggleTheme: () => void;
  /** Every setting of the window before V3, unchanged. */
  onAdvanced: () => void;
  initialPage?: Page;
}) {
  const [page, setPage] = useState<Page>(initialPage);
  const persist: Persist = mutator => onPersist(d => ({ ...mutator(d), lastModified: stamp() }));
  const calendars = data.calendars || {};
  const personal = personalOf(data.content);
  const feeds = useCalendarFeeds(calendars, data.content);
  const shown = useShownOnDevice();
  const addressOf = (k: FeedKey): string => (k === 'personal' ? personal?.url || '' : calendars[CAL[k].field!] || '');

  const status = (k: FeedKey): { text: string; tone: 'ok' | 'warn' | 'off' } => {
    if (!addressOf(k)) return { text: 'Not set up', tone: 'off' };
    if (!shown[k]) return { text: 'Hidden', tone: 'off' };
    if (!calendars.proxyUrl) return { text: 'Needs the calendar proxy', tone: 'warn' };
    const c = feeds.cache[k];
    if (c?.error) return { text: "Couldn't refresh", tone: 'warn' };
    if (c) return { text: 'Connected', tone: 'ok' };
    return { text: feeds.refreshing ? 'Checking…' : 'Saved', tone: 'off' };
  };

  // ── Pages ────────────────────────────────────────────────────────────────
  const back = (to: Page, label = 'Settings') => ({ label, onBack: () => setPage(to) });
  let title = 'Settings';
  let body: ReactNode;
  let backTo: ReturnType<typeof back> | undefined;

  if (page === 'root') {
    const w = weatherState(data.weather);
    const cats = Object.keys(categoryStylesWith(data.prefs?.categoryColors, data.prefs?.categoryEmojis, data.prefs?.categoryLabels, data.prefs?.userCategories)).length;
    const line = syncLine(sync);
    body = (
      <>
        <Group title="Calendars">
          {ORDER.map(k => { const st = status(k); return <Row key={k} label={CAL[k].name} value={st.text} tone={st.tone} onClick={() => setPage(`cal:${k}`)} />; })}
        </Group>
        <Group title="Preferences">
          <Row label="Weather" value={w.set ? w.label : 'Set up'} onClick={() => setPage('weather')} />
          <Row label="Categories" value={String(cats)} onClick={() => setPage('categories')} />
          <Row label="Appearance" value={dark ? 'Dark' : 'Light'} onClick={() => setPage('appearance')} />
        </Group>
        <Group title="Storage">
          <Row label="Sync and backup" value={line.short} tone={line.alert ? 'warn' : undefined} onClick={() => setPage('storage')} />
          <Row label="Advanced settings" onClick={() => setPage('advanced')} />
        </Group>
      </>
    );
  } else if (page.startsWith('cal:')) {
    const k = page.slice(4) as FeedKey;
    title = CAL[k].name;
    backTo = back('root');
    body = <CalendarPage key={k} which={k} address={addressOf(k)} status={status(k)} lastFetched={feeds.cache[k]?.lastFetched} error={feeds.cache[k]?.error}
      shown={shown[k]} proxy={!!calendars.proxyUrl} onRefresh={feeds.refresh}
      onSave={url => persist(d => (k === 'personal'
        ? { ...d, content: withPersonal(d.content, url, personal?.label, personal?.color) }
        : { ...d, calendars: { ...(d.calendars || {}), [CAL[k].field!]: url } }))}
      onRemove={() => persist(d => (k === 'personal'
        ? { ...d, content: withPersonal(d.content, '') }
        : { ...d, calendars: { ...(d.calendars || {}), [CAL[k].field!]: '' } }))} />;
  } else if (page === 'weather') {
    title = 'Weather';
    backTo = back('root');
    body = <WeatherSettings weather={data.weather} onSave={w => persist(d => ({ ...d, weather: w }))} />;
  } else if (page === 'categories') {
    title = 'Categories';
    backTo = back('root');
    body = <CategoriesPage data={data} onOpen={slug => setPage(`cat:${slug}`)} onNew={() => setPage('new-category')} />;
  } else if (page.startsWith('cat:')) {
    const slug = page.slice(4);
    backTo = back('categories', 'Categories');
    const styles = categoryStylesWith(data.prefs?.categoryColors, data.prefs?.categoryEmojis, data.prefs?.categoryLabels, data.prefs?.userCategories) as Record<string, any>;
    title = styles[slug]?.label || 'Category';
    body = styles[slug]
      ? <CategoryPage key={slug} slug={slug} data={data} persist={persist} onGone={() => setPage('categories')} />
      : <p className="v3g-note">This category is no longer here.</p>;
  } else if (page === 'new-category') {
    title = 'New category';
    backTo = back('categories', 'Categories');
    body = <NewCategory data={data} persist={persist} onDone={slug => setPage(`cat:${slug}`)} />;
  } else if (page === 'appearance') {
    title = 'Appearance';
    backTo = back('root');
    body = (
      <>
        <div className="v3g-choice" role="radiogroup" aria-label="Theme">
          {(['Light', 'Dark'] as const).map(t => (
            <button key={t} type="button" role="radio" aria-checked={(t === 'Dark') === dark} className="v3g-choice-item" onClick={() => { if ((t === 'Dark') !== dark) onToggleTheme(); }}>{t}</button>
          ))}
        </div>
        <p className="v3g-note">Synced to your devices. The reader's paper keeps its own setting, in the reader.</p>
      </>
    );
  } else if (page === 'storage') {
    title = 'Sync and backup';
    backTo = back('root');
    body = <StoragePage data={data} sync={sync} />;
  } else if (page === 'advanced') {
    title = 'Advanced settings';
    backTo = back('root');
    body = (
      <>
        <dl className="v3g-facts">
          <div><dt>Calendar proxy</dt><dd>{calendars.proxyUrl ? hostOf(calendars.proxyUrl) || 'Set' : 'Not set'}</dd></div>
          <div><dt>Sync service</dt><dd>{calendars.syncUrl && calendars.syncSecret ? 'Set' : 'Not set'}</dd></div>
          <div><dt>Todoist</dt><dd>{data.todoist?.token ? 'Connected' : 'Not connected'}</dd></div>
        </dl>
        <p className="v3g-note">The proxy, the sync service, Todoist, the lunch slot, the calendars' colours and This week's colours are set in the full settings window. Nothing there is shown back in full: secrets stay hidden.</p>
        <button type="button" className="v3c-btn" onClick={onAdvanced}>Open all settings</button>
      </>
    );
  }

  return (
    <Panel eyebrow="My Planning" title={title} onClose={onClose} back={backTo} focusKey={page} className="v3g">
      <div className="v3g-body">{body}</div>
      <div className="v3g-foot"><button type="button" className="v3c-btn" onClick={onClose}>Done</button></div>
    </Panel>
  );
}

// ── A calendar ────────────────────────────────────────────────────────────
function CalendarPage({ which, address, status, lastFetched, error, shown, proxy, onSave, onRemove, onRefresh }: {
  which: FeedKey; address: string; status: { text: string; tone: string }; lastFetched?: Date; error?: string; shown: boolean; proxy: boolean;
  onSave: (url: string) => void; onRemove: () => void; onRefresh: () => void;
}) {
  const [editing, setEditing] = useState(!address);
  const [confirm, setConfirm] = useState(false);
  const [url, setUrl] = useState('');
  const [problem, setProblem] = useState('');
  const field = useRef<HTMLInputElement | null>(null);
  const id = useId();
  const save = () => {
    const v = url.trim();
    if (!/^(https|webcal):\/\/[^\s/]+\/\S+/i.test(v)) { setProblem("Paste the calendar's private address (iCal, starting https:// or webcal://)."); field.current?.focus(); return; }
    onSave(v.replace(/^webcal:/i, 'https:'));
    setUrl(''); setProblem(''); setEditing(false);
  };
  const cancel = () => { setUrl(''); setProblem(''); setEditing(false); };
  return (
    <>
      <p className={`v3g-state is-${status.tone}`} role="status"><span aria-hidden className="v3g-dot" />{status.text}{status.tone === 'ok' && lastFetched ? ` · read at ${time(lastFetched)}` : ''}</p>
      {error && address && <p className="v3g-note is-warn">The last read failed{lastFetched ? `; what was read at ${time(lastFetched)} is still shown` : ''}. <button type="button" className="v3g-link" onClick={onRefresh}>Try again</button></p>}
      <p className="v3g-note">{CAL[which].about}</p>

      {address && (
        <div className="v3g-card">
          <Switch label="Show in agenda" on={shown} onChange={v => setShownOnDevice(which, v)}
            help="On this device only. Your other devices keep their own choice; nothing is removed." />
        </div>
      )}

      <div className="v3g-card">
        <p className="v3g-label" id={`${id}-addr`}>Calendar address</p>
        {address && !editing && (
          <>
            <p className="v3g-masked" aria-describedby={`${id}-addr`}><span aria-label="Hidden">••••••••••••</span>{hostOf(address) && <small>{hostOf(address)}</small>}</p>
            <button type="button" className="v3g-link" onClick={() => { setEditing(true); setTimeout(() => field.current?.focus(), 0); }}>Edit address</button>
            <p className="v3g-note">Your address stays hidden. A new one replaces it on all your devices.</p>
          </>
        )}
        {(editing || !address) && (
          <>
            <label className="v3g-field-label" htmlFor={`${id}-url`}>{address ? 'New address (iCal)' : 'Address (iCal)'}</label>
            <input id={`${id}-url`} ref={field} className="v3c-field v3g-input" type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off"
              placeholder="https://…/basic.ics" value={url} onChange={e => { setUrl(e.target.value); setProblem(''); }}
              onKeyDown={e => { if (e.key === 'Enter') save(); }}
              aria-invalid={!!problem || undefined} aria-describedby={`${id}-help`} />
            <p className={`v3c-help${problem ? ' is-error' : ''}`} id={`${id}-help`} role={problem ? 'alert' : undefined}>
              {problem || `Read through your calendar proxy${proxy ? '' : ' (set it in Advanced settings)'}. Saved for all your devices.`}
            </p>
            <div className="v3g-actions">
              <button type="button" className="v3c-btn is-primary" onClick={save}>Save address</button>
              {address && <button type="button" className="v3c-btn" onClick={cancel}>Cancel</button>}
            </div>
          </>
        )}
      </div>

      {address && !confirm && (
        <div className="v3g-card">
          <button type="button" className="v3g-danger" onClick={() => setConfirm(true)}>Remove from My Planning</button>
          <p className="v3g-note">Stops reading this calendar on all your devices. Your events stay with your calendar provider.</p>
        </div>
      )}
      {address && confirm && (
        <div className="v3g-card is-confirm" role="group" aria-label={`Remove ${CAL[which].name}?`}>
          <p className="v3g-confirm-title">Remove {CAL[which].name}?</p>
          <p className="v3g-note">My Planning stops reading it on all your devices, and its events leave Today and This week. Nothing is deleted from your calendar. You can add it again with its address.</p>
          <div className="v3g-actions">
            <button type="button" className="v3c-btn is-danger" onClick={() => { onRemove(); setConfirm(false); setEditing(true); }}>Remove calendar</button>
            <button type="button" className="v3c-btn" onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}

// ── Categories ────────────────────────────────────────────────────────────
function useCategories(data: Data) {
  const prefs = data.prefs || {};
  const styles = useMemo(() => categoryStylesWith(prefs.categoryColors, prefs.categoryEmojis, prefs.categoryLabels, prefs.userCategories) as Record<string, any>,
    [prefs.categoryColors, prefs.categoryEmojis, prefs.categoryLabels, prefs.userCategories]);
  const used = useMemo(() => {
    const n: Record<string, number> = {};
    for (const r of routineItemsFromActivities(data.routineActivities)) if (r.category) n[r.category] = (n[r.category] || 0) + 1;
    for (const b of data.scheduledBlocks || []) if (b.category) n[b.category] = (n[b.category] || 0) + 1;
    return n;
  }, [data.routineActivities, data.scheduledBlocks]);
  return { styles, used };
}
const usedText = (n = 0) => (n ? `In use · ${n}` : 'Not in use');

function CategoriesPage({ data, onOpen, onNew }: { data: Data; onOpen: (slug: string) => void; onNew: () => void }) {
  const { styles, used } = useCategories(data);
  return (
    <>
      <p className="v3g-note">Categories colour This week. Habits are added and changed in Routine.</p>
      <ul className="v3g-list v3g-cats">
        {Object.entries(styles).map(([slug, st]) => (
          <li key={slug}>
            <button type="button" className="v3g-row" onClick={() => onOpen(slug)}>
              <span className="v3g-swatch" style={{ background: st.color }} aria-hidden />
              <span className="v3g-row-label"><span className="v3g-emoji" aria-hidden>{st.emoji}</span>{st.label}</span>
              <span className="v3g-row-value">{usedText(used[slug])}</span>
              <span className="v3g-chev" aria-hidden>›</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="v3c-btn" onClick={onNew}>New category</button>
    </>
  );
}

const prefsMap = (d: Data, name: string, key: string, value: unknown) => {
  const map = { ...((d.prefs && d.prefs[name]) || {}) };
  if (value === undefined) delete map[key]; else map[key] = value;
  return { ...d, prefs: { ...(d.prefs || {}), [name]: map } };
};

function CategoryPage({ slug, data, persist, onGone }: { slug: string; data: Data; persist: Persist; onGone: () => void }) {
  const { styles, used } = useCategories(data);
  const st = styles[slug];
  const own = !!st?._isUserCreated;
  const def = (CATEGORY_STYLES as Record<string, any>)[slug];
  const prefs = data.prefs || {};
  const [name, setName] = useState(st?.label || '');
  const [emoji, setEmoji] = useState(st?.emoji || '');
  const [confirm, setConfirm] = useState(false);
  const id = useId();
  const custom = !own && !!(prefs.categoryColors?.[slug] || prefs.categoryEmojis?.[slug] || prefs.categoryLabels?.[slug]);
  const saveName = () => {
    const v = name.trim();
    if (!v || v === st.label) { setName(st.label); return; }
    persist(d => (own ? prefsMap(d, 'userCategories', slug, { ...((d.prefs || {}).userCategories || {})[slug], label: v })
      : v === def?.label ? prefsMap(d, 'categoryLabels', slug, undefined) : prefsMap(d, 'categoryLabels', slug, v)));
  };
  const saveEmoji = () => {
    const v = emoji.trim();
    if (!v || v === st.emoji) { setEmoji(st.emoji); return; }
    persist(d => (own ? prefsMap(d, 'userCategories', slug, { ...((d.prefs || {}).userCategories || {})[slug], emoji: v }) : prefsMap(d, 'categoryEmojis', slug, v)));
  };
  if (!st) return null;
  return (
    <>
      <p className="v3g-state"><span className="v3g-swatch" style={{ background: st.color }} aria-hidden />{usedText(used[slug])}</p>
      <div className="v3g-card">
        <label className="v3g-field-label" htmlFor={`${id}-name`}>Name</label>
        <input id={`${id}-name`} className="v3c-field v3g-input" value={name} onChange={e => setName(e.target.value)} onBlur={saveName} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
        <label className="v3g-field-label" htmlFor={`${id}-emoji`}>Emoji</label>
        <input id={`${id}-emoji`} className="v3c-field v3g-input v3g-input-short" value={emoji} onChange={e => setEmoji(e.target.value)} onBlur={saveEmoji} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
        <p className="v3g-field-label">Colour, opacity and stripes</p>
        <div className="v3g-colour">
          <ColorPickerExtended value={own ? st.colorVal : (prefs.categoryColors?.[slug] || def?.color)} defaultHex={own ? st.color : def?.color}
            onChange={val => persist(d => (own ? prefsMap(d, 'userCategories', slug, { ...((d.prefs || {}).userCategories || {})[slug], color: (val && val.hex) || val }) : prefsMap(d, 'categoryColors', slug, val)))} />
        </div>
        <p className="v3g-note">Saved as you change it, for all your devices.</p>
      </div>
      {custom && (
        <button type="button" className="v3c-btn" onClick={() => { persist(d => prefsMap(prefsMap(prefsMap(d, 'categoryColors', slug, undefined), 'categoryEmojis', slug, undefined), 'categoryLabels', slug, undefined)); setName(def?.label || ''); setEmoji(def?.emoji || ''); }}>
          Back to the original name, emoji and colour
        </button>
      )}
      {own && !used[slug] && !confirm && <button type="button" className="v3g-danger" onClick={() => setConfirm(true)}>Delete this category</button>}
      {own && !!used[slug] && <p className="v3g-note">In use: move its items to another category before deleting it.</p>}
      {own && confirm && (
        <div className="v3g-card is-confirm" role="group" aria-label={`Delete ${st.label}?`}>
          <p className="v3g-confirm-title">Delete {st.label}?</p>
          <div className="v3g-actions">
            <button type="button" className="v3c-btn is-danger" onClick={() => { persist(d => prefsMap(d, 'userCategories', slug, undefined)); onGone(); }}>Delete</button>
            <button type="button" className="v3c-btn" onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}

function NewCategory({ data, persist, onDone }: { data: Data; persist: Persist; onDone: (slug: string) => void }) {
  const [name, setName] = useState('');
  const [colour, setColour] = useState('#5B46DE');
  const [emoji, setEmoji] = useState('📌');
  const [problem, setProblem] = useState('');
  const id = useId();
  const { styles } = useCategories(data);
  const create = () => {
    const label = name.trim();
    if (!label) { setProblem('Give it a name.'); return; }
    let slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'category';
    while (styles[slug]) slug += '-2';
    persist(d => prefsMap(d, 'userCategories', slug, { label, color: colour, emoji: emoji.trim() || '📌' }));
    onDone(slug);
  };
  return (
    <div className="v3g-card">
      <label className="v3g-field-label" htmlFor={`${id}-n`}>Name</label>
      <input id={`${id}-n`} className="v3c-field v3g-input" value={name} onChange={e => { setName(e.target.value); setProblem(''); }} aria-invalid={!!problem || undefined} aria-describedby={`${id}-h`} />
      <p className={`v3c-help${problem ? ' is-error' : ''}`} id={`${id}-h`}>{problem || 'Shown in This week.'}</p>
      <label className="v3g-field-label" htmlFor={`${id}-e`}>Emoji</label>
      <input id={`${id}-e`} className="v3c-field v3g-input v3g-input-short" value={emoji} onChange={e => setEmoji(e.target.value)} />
      <label className="v3g-field-label" htmlFor={`${id}-c`}>Colour</label>
      <input id={`${id}-c`} type="color" className="v3g-colour-input" value={colour} onChange={e => setColour(e.target.value)} />
      <div className="v3g-actions"><button type="button" className="v3c-btn is-primary" onClick={create}>Add category</button></div>
    </div>
  );
}

// ── Where the data goes ───────────────────────────────────────────────────
function StoragePage({ data, sync }: { data: Data; sync: SyncState }) {
  const line = syncLine(sync);
  const on = !!(data.calendars?.syncUrl && data.calendars?.syncSecret);
  const [restoring, setRestoring] = useState<File | null>(null);
  const [problem, setProblem] = useState('');
  const file = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <div className="v3g-card">
        <p className="v3g-label">On this device</p>
        <p className="v3g-text">Everything you do is saved in this browser first, so the app opens and works without a network.</p>
      </div>
      <div className="v3g-card">
        <p className="v3g-label">Sync</p>
        {on ? (
          <>
            <p className={`v3g-state is-${line.alert ? 'warn' : sync.unsent ? 'off' : 'ok'}`} role="status"><span aria-hidden className="v3g-dot" />{line.text}</p>
            <p className="v3g-text">{sync.unsent ? 'Changes made here are waiting to be sent to your other devices; they stay on this device meanwhile.' : 'Your changes go to your other devices through your sync service.'}</p>
            {line.alert && <button type="button" className="v3c-btn" onClick={sync.onRetry}>Retry sync</button>}
          </>
        ) : <p className="v3g-text">Sync is off: what you do stays on this device only.</p>}
      </div>
      <div className="v3g-card">
        <p className="v3g-label">Backup</p>
        <p className="v3g-text">A backup is a file you keep yourself. It holds your settings too: keep it private.</p>
        <div className="v3g-actions is-stacked">
          <button type="button" className="v3c-btn" onClick={async () => exportDataBlob(await readData())}>Download a backup (JSON)</button>
          <button type="button" className="v3c-btn" onClick={() => file.current?.click()}>Restore from a backup…</button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={e => { setRestoring(e.target.files?.[0] || null); setProblem(''); e.target.value = ''; }} />
        </div>
        {restoring && (
          <div className="v3g-card is-confirm" role="group" aria-label="Restore from this backup?">
            <p className="v3g-confirm-title">Restore from {restoring.name}?</p>
            <p className="v3g-note">Everything on this device is replaced by the backup, then sent to your other devices if sync is on. Download a backup of the present first if unsure.</p>
            {problem && <p className="v3c-help is-error" role="alert">{problem}</p>}
            <div className="v3g-actions">
              <button type="button" className="v3c-btn is-danger" onClick={async () => {
                try { await importDataBlob(restoring); window.location.reload(); } catch (err) { setProblem(`This file couldn't be restored: ${(err as Error).message}`); }
              }}>Replace with the backup</button>
              <button type="button" className="v3c-btn" onClick={() => setRestoring(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
