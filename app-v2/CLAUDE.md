# My Planning 2.0 (app-v2)

A personal routine and portfolio dashboard, built iPad-first, around a job switch
(Senior AE → VP Sales → VP of AI). Real **Vite + React 19 + TypeScript** build,
**offline-first IndexedDB** store, per-entity sync through a Cloudflare Worker. Replaces the
v1 runtime-Babel single-global-scope app.

**Seven sections, Routine first and default:** Routine · Plan · Intelligence · Practice · Intake ·
Create · Setup. On a phone, Setup sits in the More menu and Intelligence is labelled "Intel"
(`NavEntry.phoneMore` / `short` in `ui/nav.ts`).

## Sources of truth

- **Design system (current):** `src/styles/system.css` — the single token set for all six
  sections. Pearl canvas, white panels, near-black ink, one cobalt accent spent sparingly,
  Inter throughout, radii 12/18/22, touch tokens (`--tap-min: 44px`). It loads **after**
  `index.css` and declares its tokens under
  `:root[data-theme="light"], :root[data-theme="dark"], :root:not([data-theme])` — matching
  the specificity of index.css's own theme blocks, which a bare `:root` would lose to no
  matter how late it loads. Legacy token names are aliased onto the new palette in the same
  block, which is what repaints the older screens.
  Companion sheets: `styles/shell.css` (navigation), `styles/routine.css` (the Routine
  section), `styles/screens.css` (the conformance pass over the five older screens).
- **Superseded visual specs:** `design/*.html` describe the previous ink/paper/**gold**
  language. They are historical. Where they conflict with `src/styles/system.css`, the
  stylesheet wins.
- **Old visual spec (historical):** `design/my-planning-design-reference.html` — the authoritative look. Every
  screen is restyled to match it exactly, on desktop and phone. Lift tokens/components from
  its `:root` and class definitions; do not invent new visual language. Built so far against
  this reference: the AppShell, **Setup** (its "Your North Star" frame — `ModuleDashboard`,
  `.setup-screen`: labels-above-fields formcard that autosaves, modules grouped by family as
  calm `modrow`s with status badges + Pause/Activate + Schedule controls), **Practice**
  (`.prac-screen`: DrillView for JSON tracks, Interview workspace for user-authored track,
  bilingual EN/FR toggle, `renderRefPanel` with chip-per-item keyPhrases), **Intake** (retired
  by Intake 2.0, below; its `.intk-*` rules stay in `index.css`, unused), and **Create** (`.crt-screen`:
  `.kanban` 4-col grid, `.kcol`/`.kcard`/`.kc-tag`/`.kc-h` reference chrome, inline-editable
  `.kcard-edit` flush inputs, `.kcard-sub` angle subtitle, `.kcard-body` draft textarea,
  `.kcard-act` per-card text-link actions, `.kempty` empty states, `.addbtn` column footers,
  `.crdt-digest` weekly digest with three named sections). All five screens restyled.
  **Note:** Certifications tab styling (same `.icard` chrome + `.src` subtitle for
  signalValue/cost/effortHrs) is provisional — may get its own dedicated reference frame later.
- **Plan-screen override:** `design/my-planning-plan-screen-reference.html` supersedes the
  original reference **for the Plan screen only** (same tokens; revised layout — three bands:
  the day · tasks & routine · projects strip; Timeline·Day·Week view toggle; Today's-tasks
  card fed by a Todoist "Perso" picker). The original reference still governs the other four
  screens.
- **Day/Week grid override:** `design/my-planning-grids-reference.html` governs the **Day and
  Week calendar grids only** (the hour-grid surface used by both, and inline in Plan's Timeline
  column). Same tokens plus one new: `--now` (muted rose `#CB5A52`), used only for the now-line.
  Calm event palette by 4 buckets — physical=green, work/calendar=ink, routine=grey #cfd4db,
  practice=gold; light fill + 3px left edge; sticky all-day chip row under the headers.
- **Architecture spec:** `../BLUEPRINT.md` — the product/engine architecture (five engines:
  Plan, Practice, Intake, Create + Setup/Projects; "few engines, much content"; UserProfile
  is the north star; $0 runtime AI; offline-first).
- **Ignore on conflict:** the repo-root `../CLAUDE.md` describes the *old v1* app
  (runtime Babel, Google Drive whole-file sync, app-*.js global scope). It is historical.
  Where it conflicts with the two specs above, the specs win.

## Design language

Modern, minimal, premium — a 2026 SaaS dashboard rather than a to-do list. **One** accent
colour; everything else is neutral.

- **Palette:** canvas `#F5F6F8` (pearl) / surface `#FFFFFF` / hairline `#E7EAEF`; ink
  `#111827`, `#4B5563`, `#8A93A3`, `#B6BDC8`. One **accent** cobalt `#2563EB` carries
  everything interactive *and* completion — there is no separate "done" green. Completed
  tiles take `--surface-done` `#F4F8FF` plus a 3px accent edge. Dark mirror at `#0E1014` /
  `#171A20`, manual toggle, persisted in `prefs.theme`.
- **No category colour-coding.** Optional activities are marked with a discreet neutral
  `OPTIONAL` chip, never a coloured card.
- **Type:** Inter only. No serif display face, no second type personality. Tabular figures
  on times and counters so digits don't shift as they animate.
- **Shape:** radii 8/12/18/22/pill; 4px spacing grid; two very soft shadow levels —
  hairlines carry most of the structure.
- **Touch:** `--tap-min: 44px`. Nothing interactive falls below it (small marks get a
  transparent `::after` to expand the hit area without inflating the visual); nothing
  depends on hover; all text inputs are ≥16px so iPadOS does not zoom on focus.
- **Motion** (`--dur-press` 90ms in, `--dur-release` 190ms out on `--spring`): tiles compress
  to `scale(.98)` on press and spring back; the completion check draws itself via
  `stroke-dashoffset`; the ring and week bars transition their geometry; a dock button
  presses to `scale(.93)` (160ms); cards stagger in once on first open only. All of it is
  transform/opacity — no backdrop blurs, which an older iPad pays dearly for, with one
  approved exception: the dock's small glass (below). `prefers-reduced-motion` kills it.
- **Shell: the Quiet Dock** (approved prototype `quiet-dock-hybride.html`, Airy material),
  `ui/AppShell.tsx` + `ui/nav.ts` + `styles/shell.css`. A small floating dock of white glass
  (68% over `blur(18px) saturate(1.8)`, the shared material of Navigation 2.1, `styles/glass.css`),
  always there, with two exceptions a screen asks for (`ui/dock.ts`, `useDockMode`; the Matter-inspired
  study, 22 Nov): in Intake › Articles' library, on a touch screen, scrolling down turns it into two small
  round controls (the section, which brings it back, and Search, which goes to the search field;
  `.shell-mini`) and a slight scroll up or the top turns them back; in the reader it is not rendered at all
  (`.shell--bare`). Every other section keeps the fixed dock.
  **Navigation 2.1 (23–25 Nov; deployed 25 Nov with Phase C):** the dock's glass is drawn along an outline, not as a box
  (`.shell-dock`: `.shell-dock-glass` tint + blur clipped to it, an SVG shadow under it and an SVG lit rim
  over it, from the same path). In the library the tuck is a morph (`ui/dock-morph.ts`): `dockOutline(shape,
  p)` pinches the pill at its waist, parts it at p .55 and draws each half into a circle centred on the
  dock's first and last controls (so the circles never travel outwards); a spring (`morphDriver`) moves p,
  so a reversal mid-way turns round from where it is; `--p` on `.shell-dock` fades the middle icons and
  brings in the two round controls, which sit on the circles. Down the left in landscape, the same,
  vertical. Reduce Motion: no morph in between. `ui/glass.ts`: low-cost glass (`data-glass="lite"`: a 10px
  blur instead of 18, one tighter lift shadow, the dock's tint veiled 22% firmer so its icons keep 3:1 over
  less blur; the tint, the lit rim on every edge, the sheen and the relief kept, all static paint: Phase C, after the user asked that the iPad 7th gen keep the glass's character) from
  a first guess (≤4 cores on touch) or the morph's frames: three slow runs of the last five (p75 over 24ms),
  never one; a hint from the frames lasts 21 days, then the device is judged again. `?glass=auto` forgets the
  hint, `?glass=full` / `?glass=lite` start from that quality (for a device check; no setting). The current section's button grows to hold its name whole ("Intelligence") in portrait. Portrait:
  horizontal, centred 22px above the foot (or the home indicator), the current section's
  name under its icon, the others icons only. Landscape: vertical, centred down the left,
  12px from the edge, icons only, a short indigo mark on the current one, the name beside
  the icon on hover or keyboard focus (where a pointer hovers). Every button keeps its name
  (a visually hidden label, never `display: none`). It **floats over** the content rather
  than taking a column; `.shell-main` insets to clear it, and Routine (`.cin`), Intake
  (`.ik`) and Intelligence (`.intel`) take that inset into their own padding in landscape so
  their ground runs on under the dock. Geometry tokens in `system.css`: `--nav-h` (61px),
  `--dock-bottom`, `--dock-top` (from the foot to the dock's top edge: what anything at the
  foot clears), `--nav-w` (what the content clears at the left). Orientation, not width,
  picks the arrangement: an iPad Pro in portrait is 1024px wide and a width-only rule would
  give it the landscape layout. Theme, Settings, Sign out and the sync alert sit behind
  **More** (⋯) at the end of the dock, a dot on it when sync fails; on a phone (portrait
  ≤600px wide, landscape ≤520px tall) Setup folds in there too and Intelligence is "Intel".
  The same glass turns dark wherever the screen behind it is dark (`:has()` on `.shell`):
  the dark theme (except Intake and Intelligence's Today, Takeaways and memos, light in it),
  Routine (always dark), the reader in its dark theme. Inks a step darker than the
  prototype's (#5A6B84, current #3B5BA0), measured over the real screens behind the glass:
  icons keep 3:1 and the current name 4.5:1 even where a dark control passes under it.
  Solid under `prefers-reduced-transparency` or without backdrop-filter. Headless WebKit
  doesn't draw backdrop blur in screenshots; Chromium does (use it for pictures of the glass).
- **Navigation 2.2: Liquid Glass B+B Edge B2 and the Adaptive Status Bar** (released 8 Dec 2026: commit
  4499e22, Pages deployment 3366ba81; the material approved 28 Nov, accepted on the iPhone 3 and 8 Dec). The
  approved material replaces 2.1's on every glass surface (`html[data-liquid="bb"]`, `styles/liquid-bb.css`),
  with values frozen in `ui/liquid.ts` (`BB`: blur 7; light white .24, saturate 1.7, contrast .78, brightness
  1.12; dark rgb(28,32,44) .3, 1.5, .82, .74; refraction .45; the Edge B2 rim drawn once per radius as a 9-slice
  image). The reader's floating controls carry a lens (`ui/lens.ts`, `ui/useReaderLens.ts`, `ui/LensLayers.tsx`):
  a copy of the page under each control, bent by an SVG displacement map, following the controls' slide frame by
  frame (`--ikr-slide: 280ms`, `cubic-bezier(.35,.08,.2,1)`). Icons take their ink from what is under them
  (`ui/legibility.ts`, `useDockLegibility`, `useFlatLegibility`), colours read with `systemSurface`'s reader
  (it reads `color(srgb …)` and `color(srgb-linear …)`, which a dimmed paper produces). Slow devices: three slow
  reading sessions of the last five (p95 over 34 ms) put the lens at rest for 21 days (`ui/reader-frames.ts`,
  hint `my-planning-lens`; `?lens=auto` forgets it); no SVG filters on elements, or a lens map that fails to
  decode, gives the flat material. 2.1's low-cost glass (`ui/glass.ts`) still applies to the dock.
  **Adaptive Status Bar** (`ui/systemSurface.ts`): the only writer of `theme-color`. Components say what their
  surface is (`setSurface`); an open article's paper as seen (dimming included) wins over the section's surface.
  iOS 26 and later read a 12 px fixed strip that paints nothing; older iOS and desktop browsers read one meta;
  the root background matches. The status-bar key stays `default`: sharp content behind the status bar is not
  available to a Home Screen web app on iOS 27. Everything preview-only (the Current/New chip, Solid controls,
  the measurements, `?bench` `?edge` `?legibility` `?slide` `?hold`, the preview's name and icons) is behind
  `VITE_PREVIEW`, never set on Pages. The final stabilization (7–8 Dec) added: the reading place held through
  rotations and reflows (a width change starts a 350 ms settle during which the place is held, never re-read or
  saved; a height-only change re-places once), the selection bar kept clear of iOS's own menu on touch, the
  Appearance sheet focused without scrolling, the typefaces loaded without blocking the page and kept by the
  service worker, and sync requests given up after 20 s without an answer (`fetchWithin`, `storage/db.ts`).
- **Nothing under the dock.** Every control must stay clear of the floating dock, sheets
  included: the Routine settings sheet and timer (`.cin > .ds-scrim`) shrink to the frame
  `.cin` leaves them and scroll inside, and on a phone they sit between the status bar and
  the dock. Every overlay (`.ds-scrim`, `.modal-backdrop`, `.reset-overlay`,
  `.practice-overlay`) is at `z-index: 400`, above the dock's 300, so the dock can neither
  hide a window's foot nor navigate away from unsaved edits in it. A Remove tapped instead of a hidden Save once archived the Podcast.
- **Destructive actions ask first** (`window.confirm`, naming what goes): deleting or
  removing anything saved, unscheduling a block, discarding a mock interview, restoring an
  edited occurrence. Leaving the Routine editor with unsaved edits (back, close, a tap
  outside) asks too; only Cancel discards without asking. Known gap (pre-existing, checked 22 Nov): on the iPad
  the settings sheet opens in the page, so the navigation stays usable over it, and a section tapped there
  leaves Routine without asking, losing an unsaved edit. Removing a row inside a form that
  still has Cancel, ticking something done, and resetting a colour do not ask.
- **A crash is never a blank page.** `ui/CrashScreen.tsx`: a `CrashBoundary` round each
  section (keyed by `appPage`, so switching section clears it; the dock stays usable) and one
  round the whole app in `main.tsx`. The card offers Reload and Try again, and the error
  under Details. It adds no wrapper element, so `.shell-main > .cin` rules still apply.
- **The weekly review keeps a draft** (`WeeklyResetOverlay`, `ui/widgets.tsx`; helpers in
  `ui/review-draft.ts`): answers and phase go to `localStorage` per week
  (`my-planning-review-draft:<Monday>`) as they are typed, come back on reopening (with Start
  over, which asks), and are cleared on Save. It opens from the foot of the Plan screen's
  This week card (Start / Continue / Review again), always for the current week (`reviewWeek`
  in `CalendarScreen`), whichever week the screen shows. Its way in had been lost with the
  Practice menu (2026-06-13) and came back there on 2026-10-31.

## Current code structure

- `index.html` — shell; loads `src/main.tsx`. Fonts (Google Fonts): Inter, and Space Grotesk
  600/700 for Intelligence's Jour & verre theme (INT-59, INT-60). PWA meta for Home Screen install.
- `src/main-app.tsx` — **`App` root** (`@ts-nocheck`). Holds `appPage` state
  (`'routine' | 'calendar' | 'practice' | 'intake' | 'create' | 'modules'`, default
  `'routine'`) and swaps full-page screens. `makeDefaultData()`, `persist(nextData)`,
  IndexedDB load + background sync live here.
- `src/routine/` — **the Routine section** (see below).
- `src/styles/` — `system.css` (tokens + primitives), `shell.css`, `routine.css`,
  `screens.css`. Imported in that order from `main.tsx`, after `index.css`.
- `src/index.css` — ~9k lines of legacy CSS from two earlier design passes. Still load-bearing
  for the five older screens' layouts; its tokens are overridden by `styles/system.css`.
  Dead weight, but untangling it is its own job — do not attempt it alongside a feature.
- Screens: `calendar/CalendarScreen.tsx` (the layout shell today — owns topbar with theme /
  weather / inbox / ☰ menu / settings, the full-height left rail, Today timeline + Week grid),
  `practice/PracticeScreen.tsx`, `intake/IntakeScreen.tsx`, `create/CreateScreen.tsx`,
  `modules/ModuleDashboard.tsx` (Setup). Each currently renders full-page with its **own back
  button** (`← Back to Calendar`, etc.) — these get removed once AppShell is the only nav.
- `src/storage/` — `types.ts` (`AppDataV26`, `UserProfile`, entities), `migrations.ts`,
  `db.ts` (IndexedDB + `syncData` + `pullAndReplaceFromWorker` + `NEEDS_INITIAL_PULL_KEY`), `data.tsx` (seeds).
- `src/ui/widgets.tsx` — `WeatherStrip`, `InboxModal`, `SettingsModal`, `WeeklyResetOverlay`.
- `src/ui/icons.tsx` — the one line-icon family (24px, 1.75 stroke, currentColor).
- `src/ui/useClock.ts` — `useClock(periodMs)` via `useSyncExternalStore`. Use this rather than
  `Date.now()` during render; the snapshot is bucketed to the period so it stays stable
  between ticks.
- `functions/_middleware.ts` — Cloudflare Pages Function; HTTP Basic Auth gate (runtime env
  vars `BASIC_AUTH_USER` / `BASIC_AUTH_PASS`, timing-safe comparison, fail-closed).

## Controls that must keep their behaviour

Migrated from `CalendarScreen` into the shell: **theme toggle** (`prefs.theme` →
`data-theme` on `<html>`, persisted), **weather** (`WeatherStrip` / Open-Meteo, Plouhinec
default), **settings** (`SettingsModal`). Presentation may change; behaviour and data flow
must not.

## The Routine section (`src/routine/`)

The centrepiece, and the **single source of truth for routine** — both for the dashboard and
for the timed events the Plan calendar renders.

| file | what it owns |
|---|---|
| `dates.ts` | Europe/Paris day keys (`YYYY-MM-DD`) and the arithmetic over them |
| `model.ts` | `RoutineActivity`, `ROUTINE_GROUPS`, `SEED_ROUTINE_ACTIVITIES` |
| `engine.ts` | recurrence, completion records, day/week progress, log mutations |
| `derive.ts` | the bridge to the Plan calendar, both directions |
| `format.ts` | the tile's single metadata line and date parts |
| `activity-icons.tsx` | one line icon per activity, keyed by `RoutineActivity.icon` |
| `RoutineScreen.tsx` | the dashboard |
| `RoutineSettings.tsx` | the editor |
| `RoutineTimer.tsx` | the focused countdown overlay |
| `Routine.tsx`, `RoutineItemPopover.tsx` | **legacy** — the Plan calendar's agenda view and occurrence popover. Unrelated to the above despite the folder. |

### Layout — the thing to not break

The dashboard is a **bento grid** sized so every tile for the day fits with no scrolling on
an iPad 7th gen: **4 columns at 1024x768**, **2 columns at 768x1024**. Wednesday is the
stress test — 11 scheduled + 2 optional = **13 tiles** — and `routine.test.ts` asserts it.

- `.rt` is a flex column filling the shell's content box; the header takes what it needs and
  `.rt-grid` takes the rest, dividing it into equal rows.
- `grid-auto-rows: minmax(118px, 1fr)` (84px in portrait): rows share the height but have a
  readable floor, so enlarged text makes the grid **scroll** rather than clip. Never swap
  this for a fixed row height, and never `overflow: hidden` it.
- Landscape tiles are vertical (icon top-left, status top-right, text at the foot); portrait
  tiles are horizontal (icon, text, status). Same markup, orientation media queries.
- The last tile spans both columns in portrait when the count is odd (`data-wide`).
- `This week` fills the landscape grid's leftover cells (`span 3`) and is hidden in portrait,
  where the header's seven-day dots already carry the week.
- The whole tile is the completion button. The timer/link control is a **sibling** of that
  button, not a child (buttons cannot nest) — which is why `.rt-cell` must stay
  `position: relative` and why tiles with one reserve right-hand padding via `data-aux`.
- **Phone portrait (≤560px wide)** has its own rules, in the `PHONE` block of
  `cinematic.css`. The date, the week strip with the gear, and the day's counters stay put;
  only the list (`.cin-matrix`) scrolls, running on under the floating pill. The podcast
  leaves the counters' column for its place in the list: `RoutineScreen` renders a second
  `PodcastPanel` in the matrix (`.cin-pod-in-list`, hidden everywhere but here) at its
  index in the day's order. Tiles are 64px rows, and the settings preview follows. No iPad
  can match (narrowest portrait is 744px). Changes here should leave iPad and desktop
  layouts identical; compare element boxes before and after.

### The model

```
RoutineActivity
  id · title · description · group · category · order · status
  schedule : { type:'daily' } | { type:'weekdays', days:[1,2,4,5] }   // 0=Sun..6=Sat
  timing   : { type:'fixed', start, durationMin }    // the only timing a calendar can place
           | { type:'anchored', anchor }             // "while brushing teeth"
           | { type:'flexible' }                     // any time today
  surface  : 'routine' | 'calendar' | 'both'
  required : boolean            // false = optional: shown, never in the denominator
  children · timerSec · timerOff · target · sets · links · variants · icon  // `link`: the old single link
  calendarCategory · homeOnly · recurrence
```

The seed is the routine as specified, and nothing more: **no invented doses, rep counts,
durations or exercise prescriptions**. `routine.test.ts` guards this with a regex over every
title, description and metadata line — the concept artwork's "5 g creatine + 2,000 IU D3"
and "3 x 60 seconds" must never creep in.

`sets` (2-6) splits an activity into taps through the day: each tap logs the next set as its
own record (`<id>/set-<k>`, like a child, so two devices' sets merge in sync), arcs round
the status mark light up (`SetRing.tsx`), and the last set checks it. A part-done activity
counts zero toward the day, like a part-done group. A tap after the last starts the day
again; a note with Undo (`setSetCount`) follows every tap. The seed sets none: the user
chooses it in the editor.

`links` (up to 4, named) replaced the single `link`; always read them through `linksOf`, which
turns an old `link` into a list of one and gives each the address that opens (`openableUrl`: a
Word/Excel/PowerPoint file in Drive, `docs.google.com/...?rtpof=true`, opens in Drive's viewer,
because the iPhone Docs app cannot open it; the editor keeps the pasted address). One link opens straight from the tile's button. Two
or more open a launcher over the tile (`LinkLauncher`): the names stacked under the title on
a tall tile, side by side on a short one, closing on a pick, its close button, Escape or a
tap elsewhere. A timer that is on takes the button first. The briefings tile's three ChatGPT
conversations (`BRIEFING_LINKS`) are set once by `relabel.ts` on an activity with no `links`
yet; a list the user has, even an empty one, is never replaced. On a short matrix tile
(`@container`, under 115px) the button sits beside the tick circle instead of the corner.

`children` (parts, up to 8) are edited in the editor's Parts list: rename keeps a part's id and
so its ticks; a new part gets a fresh id, so a day already ticked asks again for it; a part left
blank is dropped on save, and removing the last makes a single tick again. Three or more parts
are the tile's line under the name, ahead of the description.

`timerOff` is the editor's countdown switch: off hides the timer from the tile but keeps
`timerSec`, so switching it back on restores the same minutes. Read the countdown through
`timerOf`, which is 0 while it is off.

`surface` is what lets one model feed two very different screens without either filling up
with rows that do not belong to it. `calendarCategory` keeps the Plan grids' established
palette (commute / elsewhere / review) while the dashboard uses the six meaning-based
category buckets.

### Completions

One record per activity per Paris day, in **`data.progressLog`** — an existing synced
collection with per-record last-write-wins:

```
id: 'rc:<refId>:<dayKey>'          // deterministic, so two devices converge
refId: 'ra-plank' | 'ra-breakfast-stack/probiotics'
value: { date, state: 'done'|'skipped', variant?, note? }
```

This replaced the old `routineCompletions` **singleton**, which was one synced blob for the
whole map: two devices ticking different activities on the same day clobbered each other.
Un-ticking removes the record, which `saveData` turns into a tombstone. **Do not move this
back into a singleton.**

`routineCompletions` is still stored and still read, for the Plan hero banner's hourly
micro-strength slot keys (`micro-strength:h14:<iso>`), which have no activity behind them.

### Day plans (for reporting)

Completions say what was done, not what was asked: the dashboard works a past day's X / Y
out again from today's activities, so editing the routine rewrites history. `day-plan.ts`
freezes it, one record per Paris day in the same `progressLog`:

```
id: 'rp:<dayKey>'   type: 'routine-day-plan'   refId: <dayKey>
value: { date, items: [{ id, title, required, sets?, parts? }], source: 'live'|'backfill' }
```

`RoutineScreen` calls `withDayPlans` on every change: today's plan follows the routine
while today lasts; a past day's plan is never rewritten; a past day with ticks but no plan
gets one from the current routine, marked `backfill` (the days before plans existed, from
2026-10-26). A day with neither was not used and gets nothing, so a stale device cannot
overwrite another device's live plan. Reports should take a day's denominator from its plan
and its numerator from the completions; the dashboard itself does not read plans yet.

### Counting rules

- Only activities scheduled for that day count. An unscheduled activity is never "missed".
- Optional (`required: false`) is excluded from the denominator entirely.
- A **grouped** activity counts **once**, however many children it has, and only when every
  child is done — a partial group contributes zero.
- **Skipped** is distinct from not-done and leaves the denominator (a deliberate "not today"
  should not read as a failure). It is reported separately in the day's counts.
- Future days in the week view are excluded from the percentages.

### Timezone

Every routine date is a day key as seen in **Europe/Paris**, formatted through
`Intl.DateTimeFormat` so the offset table — including both DST transitions — is the
platform's problem and never ours. Never use a `Date` as a day: a `Date` is an instant, and
on a device west of Paris it is still "yesterday" there for several hours every night.
`dayKeyFromLocalDate()` is the one exception, for Dates the Plan grids built from local
calendar fields.

## Intelligence (`src/intelligence/`)

A reader for three ChatGPT scheduled-task feeds, specified in
`../SUPPORTING FILES/intelligence-dashboard-implementation-brief.md`. **Remaining work lives only
in `../SUPPORTING FILES/intelligence-roadmap.md`** (task IDs `INT-xx`); it supersedes the
report's and the consolidated backlog's lists. Those files sit in the main checkout's
`SUPPORTING FILES` folder (moved there 2026-11-04), untracked, with the progress reports, the
device test plan and the backfill investigation. Each run writes one private Google Doc of
literal Markdown (a small YAML header, then the briefing) into its folder in a dedicated Gmail
account's Drive (`feeds.ts` holds the folder IDs; Today reads them in that order).

- **Google access** is server-side and read-only: `functions/api/intel/[[path]].ts` →
  `server/intel.ts` (`GET /api/intel/feeds/<feedId>`, `GET /api/intel/docs/<fileId>`), signing in
  as a service account (`server/google.ts`, scope `drive.readonly`). The dedicated account shares
  its "ChatGPT Intelligence" folder with the service account as Viewer; the server also refuses
  any document outside the three folders. Key: Cloudflare Pages secret `GOOGLE_SERVICE_ACCOUNT`
  (Google's JSON, raw or base64). Behind the site login like every path. No OpenAI API.
- **Content vs your data:** Drive documents are cached per device in their own IndexedDB
  database `my-planning-intel` (`library.ts`, keyed by file ID, refetched when Drive's
  `modifiedTime` changes; version 2 adds an index by feed), never in the synced data. Reading
  state and saved items will be synced records (`progressLog` `ir:<fileId>`, `content` `is:<id>`).
- **Parsing** (`parse.ts`): header via js-yaml `CORE_SCHEMA`; missing or invalid fields fall
  back to the filename (`YYYY-MM-DD_HHmm__<type>`) and Drive's dates and are listed in
  `issues` (logged as `[intel]`), never invented. The body is kept as written; `splitSections`
  cuts it at its shallowest heading level. Order: `edition_date`, then the Paris time of
  `generated_at`; never `modifiedTime`. Two exceptions, words never changed and Drive untouched:
  ChatGPT's own messages in imported editions (INT-47, `artifacts.ts`: its set-up confirmation
  before the first heading, its "keep it running?" question or pause note as the last paragraph,
  exact sentences only) are set aside (`Edition.setAside`), the reader saying "Left out here: …";
  and a brief's labels are laid out as its earlier editions wrote them (INT-48, `layout.ts`: the
  Sales Brief's "**Relevant executive themes today:**" line and closing sections written as bold
  lines since 6/8 Nov become their `##` headings; in every feed, a label line with its text right
  under it stands apart, as in the AI Challenge's imported editions of 5 Sep – 6 Oct). Drive stores the 8–11 Nov Sales Briefs as one paragraph with soft breaks; the plain-text
  export the server reads turns them into lines.
- **The section** (`IntelligenceScreen.tsx`, lazy-loaded with its own CSS chunk,
  `styles/intelligence.css`): one top navigation for every view (INT-54, `IntelligenceNav.tsx`,
  after the user's approved prototype `intelligence-mist-gradient-selected-ink.html`, outside the
  repo): a mist band (gradient) with folder tabs, Enterprise AI · AI Challenge · Customer
  Engagement on the left, Today · Takeaways smaller and apart on the right, then Search and
  Refresh as round buttons. Words only (no dot for something new; the count on Takeaways). The
  selected tab is the colour of what it opens (`--intel-nav-sheet`: the memo's band #eef4f7, Today's
  page #f9fbfc, Takeaways' #fafcfd, else the page's canvas), with no line between them, and alone carries the ink edge (an inset 3px
  line along its top); Search open selects no tab. Tokens `--intel-nav-*` on `.intel`; the memo
  views, Today and Takeaways keep the light band in both themes (all are light), the dark theme has its own
  mist over Search. Sizes follow the window as in the prototype (smaller at
  ≤1120px; at ≤850px tabs 48/44px, the prototype's 43/40 raised to the touch minimum); one row
  at every size (the prototype's two rows at ≤850px would part the selected tab from its band),
  scrolling sideways when it cannot fit (a phone, large text), fading at an edge with more and
  keeping the selected tab in view (`useEdgeFade`). A brief, by orientation — landscape: edition rail +
  reader; iPad portrait: reader with an "Editions" drawer; phone (same query as the shell's
  More): list, then the edition with its actions in the top bar. All three feeds (AI Challenge,
  Sales Brief, Customer Engagement) are executive memos at every size, in one workspace with
  their paper index of editions (below, INT-53; `memoBrand` in `memo.ts` says which feeds, and
  their names), so that list, drawer and brief reader serve only a feed without a memo. It fills the shell like
  Routine; in portrait the text runs under the pill and every list ends clear of it
  (`--intel-foot`). `useFeeds` shows the device's copy at once and refreshes on opening, on the
  button, and on return after 10 min. A feed opens on the edition chosen this session, else the
  newest unread one if newer than the last opened (`localStorage`), else the last opened;
  acting on an edition (scrolling, read, save) keeps it.
- **The AI Challenge as an executive memo** (INT-50; `MemoArticle.tsx`,
  `memo.ts`, `styles/memo.css`), after the user's approved prototype
  (`SUPPORTING FILES/…/executive-memo-reference.html`, kept outside the repo: it holds real text).
  `EditionReader` draws it for the AI Challenge, sharing the reader's place, progress, resume,
  selection-save and Takeaways (`EditionActionsContext`). Its bar and edition history are the
  workspace's (INT-53, below). The memo: the edition's own relevant topics,
  three and "+n topics" (`memoTopics`: the document's line, else the header); the Challenge's
  bold sentence "In one sentence" (`challengeLead`), its rest section 01; every other section
  numbered in the margin, in its order, in the memo's forms (approaches, what to listen for,
  questions with Save, vocabulary with a quiet save, "Use it in a conversation" with Save), or
  as its Markdown; the topic map moved to a fold at the end (`memoOrder`), "Related by topic"
  a second fold under it (all of `relatedTo`, 5 then "Show more"); the footer, then quiet tools
  (Mark as read, Save this edition, Open original). The clean reader (INT-58, after the user's
  approved `date-companion-clean.html`): above the article only a transparent corner across the
  reader's whole width (`MemoHead` in `MemoParts.tsx`, 43px, 41 ≤760px reader) holding the read
  button at the far right (16px; 12 when the reader is ≤760px), icon only, 38px (36 ≤830px
  window) in a 44px target: `aria-pressed`, named "Mark edition as read" / "… as unread". No
  name, date, count or "Imported" above the title (the tab says the feed, the bar the date; Today
  and Feed status say imported): the title comes first, then "06 min read" (`MemoReadTime`,
  `readingMinutes` of the whole Markdown, 220 words a minute, the same for the three feeds). No save in the sections' margin (the user's
  choice, 12 Nov): a whole section is kept by selecting its text, or in the briefs.
  Its CSS is the prototype's: Avenir Next and Georgia,
  window-based sizes, breakpoints (760/430px) on the reader's own width (`@container memo`, the
  index beside it narrowing it), font sizes in --tpx, `:where()` resets so the
  app's heading and button rules do not reach it, no backdrop blur, light in both themes, small
  text darkened just enough for 4.5:1 (axe: no violations). `scripts/memo.check.test.tsx`
  (env `MEMO_DRIVE`) draws every real edition and checks every word is on screen.
- **The memos' workspace: the paper index** (INT-53; a feed's status line sits under its bar; `MemoWorkspace.tsx`, the workspace rules
  in `styles/memo.css`), after the user's approved prototype
  (`executive-memo-unified-paper-index.html`, outside the repo), one for the three feeds
  (`IntelligenceScreen` draws it for any feed with a memo; the memos draw only the article). A
  reading bar across it, the band the selected tab runs into (INT-54: 80px, 67 ≤850, 56 on a
  phone; the app's sans): "Hide editions" / "Show editions" (`aria-expanded`), no feed name
  (the tab says it), the edition's date ("15 Nov 2026", `headDate`; no run time since INT-58) between chevrons to the older and newer edition
  (`adjacent`), and along its foot the 2px reading line, which `EditionReader` paints (`fill`)
  from the memo's own scroll (to the briefing's end). Under it the paper index and the memo, side
  by side, each scrolling on its own; one width token for the three feeds,
  `--edition-index-width` (324px, 316 ≤1080, 290 ≤790, window-based as in the prototype). The
  index (`MemoIndex`): "Edition history" (22px; no feed name, INT-57), "n read · m unread · k
  editions" (unread as `countsAsUnread`), a slim search (33px),
  All editions / Unread only (`aria-pressed`, the index's own, reset with the feed; one marked
  read leaves Unread only at once while its memo stays open), a search
  (title and date as written or said, `indexGroups`; per feed, for the session,
  `sessionStorage`), then the months newest first (`indexGroups`, the Paris day's month, none
  without an edition), each a button with its count, open or shut on its own, kept per feed on
  the device (`localStorage`); the month of the edition being read opens as the index is drawn
  and as that edition changes (worked out while rendering); while searching every month with a
  match shows (closing one lasts until the search changes), and clearing it brings the months
  back. Each edition: its date without the time, its title, "Updated" (marked read, then changed
  in Drive) and problem tags; one marked read is sage (`is-read`, `--memo-read-*`, the button's
  palette, titles a shade deeper than the prototype's for 4.5:1) and says ", read" to a screen
  reader; the one open marked (`aria-current="page"`, a 3px left edge, sage when read too) and
  kept in sight. Choosing one opens it beside the
  index, which stays. The index keeps its own months and search, so neither redraws the memo.
  Hidden, the index collapses (`inert`) and the memo takes the width, its place kept
  (`useReadingAnchor`); one choice for the three feeds, kept on the device
  (`my-planning-intel-index`). A phone (the shell's More query): the memo first; "Show editions"
  lays the index over the whole width (the memo `inert` under it) with the focus on the edition
  read; choosing goes back to the memo, the focus on the toggle. Feed status at the index's foot.
- **"Jour & verre"** (`styles/intel-jour-et-verre.css`, after the user's
  `DESIGN_SPEC_jour-et-verre.md` and `jour-et-verre_reference.html`, outside the repo, and
  decisions D1–D14 of 16 Nov). An indigo/cyan/lavender gradient over #EEF1F8 behind the whole
  section, translucent glass (no backdrop blur), Space Grotesk for titles, labels, numbers and the
  date (Inter for the rest), pill tabs and buttons, the indigo selected row. Phase 1 (INT-59): the
  three memo views (their top navigation, the reading bar, Edition History, the memos). Phase 2
  (INT-60): Today and Takeaways, light in both themes as the memos, and Search, Review and the
  feed-status sheet in the light theme only (dark keeps their dark look, D8). **The switches:**
  `JOUR_ET_VERRE` (Phase 1) and `JOUR_ET_VERRE_2` (Phase 2) in `IntelligenceScreen.tsx` add
  `intel--jv` to each themed view's root (Search and Review only while `<html data-theme>` isn't
  dark, watched with a MutationObserver) and `intel--jv-sheet` where the sheet takes the theme;
  shared rules (tokens, background, navigation, toast) require `.intel.intel--jv`, each view's
  its own class (`.intel--memo`, `--today`, `--saved`, `--search`, `--review`). False gives back the
  previous look exactly (checked style for style); the older sheets are unchanged under it. Kept:
  Edition History's compact sizes (D2), the 38px read button (D3), sage for read (D4), alert,
  due and reviewed colours (D5), the 2px reading line in cyan (D12), `--tpx`, 16px fields; the
  spec's 40px pills and buttons get a transparent 44px hit area (D14). Contrast (D13): the glows
  are the spec's, so text set straight on them is a shade darker: `--jv-cyan-text` #0C6A83 (the
  spec's #0E7490 fell to 4.14:1), secondary text in the spec's coverage grey, the due amber and
  kept sage `--jv-due-text`/`--jv-kept-text` (only on the bare gradient); every text keeps 4.5:1
  over the darkest background it can scroll onto, which for Phase 2's pages is just under the
  navigation, in the indigo glow. A rule setting `display` must not override `hidden`
  (`:not([hidden])`): a month list did once. A sheet over the page is opaque (glass over the base):
  with no blur the page shows through. A field drawn as a box around its input keeps one focus ring,
  on the box (`:focus-within`): the memo views' general focus rule reached Edition History's input
  too until INT-60's follow-up (two rings on the iPad).
- **Sections** (`EditionReader.tsx`, `present.ts`): a sticky index of chips, then each
  section in its order (the briefs). AI Challenge sections take a richer form (bold lead,
  numbered approaches, quotes, labelled questions, vocabulary terms and notes) **only when every
  block fits that form**, drawn by the memo; else the Markdown as written (react-markdown + remark-gfm; raw HTML stays text, images become
  links, links open beside the app). `present.test.tsx` asserts every word of a document
  reaches the screen. An edition that throws shows "couldn't be shown" + Open original
  (`EditionBoundary`) without taking the section down. Other feeds render as Markdown until
  they publish and get their own forms.
- **Reading state** (`reading.ts`): two records per edition, kept apart (INT-57). **Reading**:
  `ir:<driveFileId>`, type `intel-reading`, value `{ feedId, progress (furthest, 0–1), section
  (last), readAt, place }`; written when scrolling rests (1.2 s), on leaving the edition (another
  edition, feed, Today, Takeaways), and when the app is hidden; only a new section, +10 %, the end
  or the place moved by 2 % of its section is worth a write. `readAt` is when the end was reached
  (before INT-57 it also meant read, and Mark as read/unread wrote it and `resetAt`; old records
  keep both). **Place** (INT-58, `placeIn` / `topOfPlace` in `EditionReader.tsx`): the section whose
  start the reader's top has passed (null before the first) and how far through it (0–1, to the
  next section's start or the end), so it lands on the same words at another width; an edition
  reopens there, read or not, to the end or not (else, for a record from before INT-58, at its
  section; a takeaway or search result sends it to its section instead). The scroll that puts it
  back is not reported as a move. The bug it fixed: only the section was kept and an edition
  reopened at the section's start (a long development: 60 % came back as 33 %). Two devices'
  copies **merge** on sync (`mergeReading`, D11, INT-14): the furthest progress, the end if either
  reached it, the later write's section and place; a start-over from before INT-57 still holds.
  **Read** (only ever by you): `ic:<driveFileId>`, type `intel-read-mark`, value `{ feedId, read }`,
  `at` the moment of the tap, written by the reader's read button, the memo's end button and
  Today's Mark read, the same again taking it back (`withReadMark`); last-write-wins like a
  routine tick; never touches the reading record. Opening, scrolling, reaching the end or saving
  never marks it. `readingIndex` gives both (`mark`); `isRead`, `countsAsUnread` (not marked, not
  imported) and `readingState` (read / updated = marked before Drive's `modifiedTime` / started /
  new) are what every list, count, Today and "Your reading" use. No record from before INT-57 is
  taken as read (in production on 15 Nov: 11 editions read to the end, none provably marked).
- **Takeaways** (the brief's "À retenir"; `saved.ts`): synced `content` records `is:<uuid>`, type
  `intel-saved`, kinds edition / section / labelled (a question or the rehearse line) / term /
  passage (selected text, via a button at the foot because iOS gives web apps no selection
  menu). Each keeps the words as written plus the edition's title, date, time and link, so it
  shows on a device that never fetched the edition. Note, tags (comma-separated), search
  (every word, any field, the edition's topics too, accents and case ignored), tag filter, a way back to the section.
  Every save button toggles; taking something out asks first (`window.confirm`). **The executive
  notebook** (INT-56; `SavedView.tsx`, `MeetingKit.tsx`, `notebook.ts`, `kit.ts`, `useDraft.ts`,
  `styles/takeaways.css`), after the user's approved prototype
  `takeaways-notebook-conversation-kit-demo.html` (outside the repo): "Your executive notebook.",
  two metrics (takeaways, in the meeting kit), then one workspace. Left, Saved knowledge: the
  list newest first, each a Question (a labelled line whose label says question, as review
  counts them) or an Insight (everything else), its review standing in words (To review /
  Reviewed / New / Not in review), feed and date; search; filters All / Questions / Insights /
  To review; a Tags pill opening the tag chips; Export; "n to review today · Start review". Right,
  three tabs (arrows move): My notebook (the words large when one short paragraph, else at text
  size; tags, the edition's topics, the source and both ways back to it, the note saved as you
  write, review status with Add to / Take out of review, Review now for one due, Remove from
  Takeaways), Use in conversation (role Opening / Challenge / Follow-up / Argument, suggested from
  the kind until chosen; the exact words; your note; up to two saved items sharing a tag, the
  edition or a canonical topic, saying which; Add to meeting kit; Copy exact wording), and the
  Meeting kit (the meeting's name, the kit by role in the conversation's order, each Remove
  asking and taking it out of the kit only, Change role, Copy meeting kit as Markdown, Export as
  `meeting-kit-<day>.md`). What it shows (item, view, filter, search, tag) is kept by the screen
  (`notebook`). The kit is records in `content` with fixed ids, each last-write-wins on its own:
  `mk:main` (type `intel-kit`, the name), `kr:main:<takeaway>` (`intel-kit-role`),
  `km:main:<takeaway>` (`intel-kit-member`, `inKit`, `addedAt`); a role belongs to the kit, so a
  later second kit can give a takeaway another; a takeaway removed takes its kit records with it
  (`withoutKit`), and a record without its takeaway is never shown. No D1 or schema change.
  Light in both themes; the library is 35% (≥295px), 36% at ≤1120px, stacked at ≤620px with the
  list scrolling sideways. **Export**
  (INT-43, D15; `export.ts`): what the list shows, newest first, as Markdown: each item's kind,
  feed, date, edition and section, the words quoted line by line as kept, note, tags, the Google
  Doc's link. On a touch device through the share sheet (`navigator.share` with a file), else a
  download; the file is `takeaways-<Paris day>.md`. The JSON backup in Settings is unchanged.
- **Today** (INT-55, `TodayView.tsx`, `styles/today.css`): the Reading Queue, after Option 02 of
  the user's approved prototype `today-10-executive-memo.html` (outside the repo). "The reading
  queue / <Paris day>", "A clearer next step"; then one container: on the left the three feeds in
  `FEEDS` order (01 AI Challenge, 02 Enterprise AI, 03 Customer Engagement), each its newest
  edition's title, short date and where you are in it in words (Unread / n% read / Read / Updated
  since read / From the archive), buttons with `aria-pressed`; on the right the one chosen
  (first the AI Challenge; kept by the screen, `todayFeed`, so coming back finds it): feed, a pill
  (Latest edition, or "Latest · Fri 13 Nov" when not today's — Customer Engagement on a weekend
  is not missing — or ✓ Read), date · time, title (Georgia), a preview in the edition's own words
  (`previewOf`: "What I should remember today"; else the Executive take's conclusion after its
  list; else the Challenge's bold opening and the paragraph after it; whole sentences up to 440
  characters, verbatim on all 128 archived editions), three topics, Open edition (that edition, in
  its memo) and Mark read / Mark unread (`withReadMark`: the same mark as the reader's read button,
  INT-57; without changing which edition a feed opens on). Choosing reads nothing and stays on Today; on a phone (≤660px, stacked) it scrolls
  the preview into view and the copy says "above". Below: "Still unread" (every other unread
  edition, newest first; folded until Expand, kept open by the screen; five then "Show all n";
  each row Open), takeaways due for review, Your reading, Publishing. Light in both themes, like
  the memos; the Today tab is its page (#f9fbfc). Feeds column 370px, 300px at ≤1200px, stacked
  at ≤660px (the window's, as the prototype). "No edition yet" only for feeds Drive has answered
  for.
- **Conformance** (`conformance.ts`, `FeedStatus.tsx`): per edition — header problems
  (`issues`), duplicate filenames (all kept, labelled), empty bodies ("Incomplete" after a
  30-min grace from Drive's `createdTime`, "Being written" before; judged on a 1-min clock),
  `origin` (`"backfill"` → "Imported"; absent → unknown, "Possibly imported" in the sheet only
  when created > 6 h after `generated_at`). A notice on the edition, a label in lists and on
  Today, a status line with Details, and the Feed status sheet (editions, newest, last
  scheduled publication, last check, problems) from that line, each list head and Today.
  Missing vs late runs is for feed health (INT-30), which needs the schedules.
- **Topic map:** today's topics first under the document's label; "All topics (n)" unfolds the
  whole map with today's still lit.
- **The Sales Brief as an executive memo** (INT-51; `SalesMemo.tsx`, `sales-memo.ts`, the
  `.memo--sales` rules in `styles/memo.css`), after the user's approved prototype
  (`enterprise-ai-sales-brief-executive-memo-demo.html`, outside the repo), in the AI Challenge
  memo's family: the bar, topics, Save, Related fold and end are shared (`MemoParts.tsx`), so is
  the workspace (bar and index). `salesMemo` reads the sections in the document's order: each development is
  a chapter ("Development 01 / 03", "Back to contents ↑", its heading less a number the kicker
  gives, `chapterTitle`; "Next development →", the last "Executive takeaways →") of fields
  (`fieldsOf`: a label on its own line or a heading inside opens a field; where labels are mostly
  on their own lines an inline label stays in its field as written, as "**Interpretation:**"
  under What happened; where mostly inline (August–September) each opens one, a fact keeping
  its interpretation). A section holding developments (the themes, an addendum's "Material update
  since yesterday") gives them in order, its title over them (the themes' none) and its own words
  as a note; a "HCL Unica+ customer conversation" `###` right after a development is that
  development's. The closing: "What I should remember today" ("The essentials", its list as
  "Three takeaways") and the other closing sections numbered on (best question, contrarian, to
  watch, the older talking points and discovery questions). The document's `#` line, its
  executive themes (list, or words as written) and its own topic map go to the topic-map fold
  (else the 27 canonical topics, "All 27 topics"); "Related by topic · n editions" under it. The
  h1 is the header's title, the topic line its topics. A folded "In this edition · n
  developments" whose links scroll under the bar (`goTo`, 26px gap, no smooth scroll with reduced
  motion) and take the focus. Save: a development's executive question as the briefs saved it;
  the best question, when it repeats one word for word, reads and writes that record first
  (`bestQuestion`), so the two buttons are one record and an older separate save still shows on
  both. `scripts/sales-memo.check.test.tsx` (env `SALES_DRIVE`, optional `SALES_SOURCE`) draws
  every real edition and checks every word and link is on screen.
- **The Customer Engagement Brief as an executive memo** (INT-52; `EngagementMemo.tsx`,
  `engagement-memo.ts`, the `.memo--engagement` rules in `styles/memo.css`), after the user's
  approved prototype (`customer-engagement-executive-memo-demo.html`, outside the repo), which
  builds on the Sales prototype: the two briefs share their rules (`:is(.memo--sales,
  .memo--engagement)`) and, with the AI Challenge, the parts in `MemoParts.tsx` (bar, topics,
  Save, `MemoQuestion`, `MemoContents`, `MemoChapter`, folds, end); `Chapter`, `Field`, `Flow`,
  `chapterTitle`, `questionInput` live in `memo.ts`. `engagementMemo` reads the sections in the
  document's order: the `#` line goes to the fold ("Original briefing heading"), the bold line
  under it is the coverage line under the title (its words, not a computed range), anything else
  there the opening; "Executive take" opens the memo before the contents (its first paragraph
  small, its list numbered 01…, its last paragraph the card, by CSS on the Markdown as written);
  each development a chapter whose every labelled part is a field (`partsOf`: a paragraph without
  a label stays in the field before, as 13 Nov's second Confirmed paragraph); the weekly brief's
  "Weekly executive briefing" a part over its `###` chapters. A numbered heading is always a
  development; from the first closing heading (talking points, customer questions, watchlist,
  contrarian, development to monitor) everything is the closing, in its order: the talking
  points as "The essentials" ("Three talking points"), the rest numbered on, the customer
  questions each "Question 01" with Save. The contents end with "Executive talking points &
  conclusions"; a chapter's question is "Ask the executive". Save writes the records the brief
  reader wrote (a development's question by its section; a customer question by "Three customer
  questions worth asking"), so earlier saves show; a question asked twice is one record
  (`questionSaves`: the first place's, both show it, either removes it). No Copy in the memos.
  `scripts/engagement-memo.check.test.tsx` (env `ENGAGEMENT_DRIVE`, optional
  `ENGAGEMENT_SOURCE`) draws every real edition and checks every word and link, and a Save on
  every question.
- **Engagement Brief** (`briefs.ts`, whose presentations feed the two briefs' memos; the brief reader below now serves only a feed without a memo): a single opening `# Title` is the document's
  title (`Section.role = 'title'`, shown under the header with its text) and sections cut at the
  next level. Developments are labelled parts (`partsOf`: a `**Label**` line, or a paragraph
  opening `**Label:**`), each with a tone from its label (fact, interpretation, question,
  response, quote, banks, usecase, unica, implication, prep, plain); questions, responses and the
  LinkedIn angle get Copy and Save. Sales: themes → `developments` (`###` inside the themes
  section, read by its memo). Engagement: numbered `##` sections → `development` cards; talking points,
  customer questions and the competitive watchlist take their forms. Developments fold
  (`FoldsContext`, all open by default; a chip opens before scrolling). Any section that does not
  fit is Markdown as written; `briefs.test.tsx` checks every word on screen.
- **Feed health** (`schedule.ts`, `Publishing.tsx`): each feed's `schedule` (`feeds.ts`: days,
  Paris time, flexible or exact, `since` = first day it published by itself) gives the expected
  runs, due in Paris time across clock changes (`parisInstant`). Flexible: late 3 h after its time,
  missing when its Paris day ends; exact: late after 30 min, missing after 3 h. A day's edition
  that is not `origin: "backfill"` fulfils its run; only a backfill = "Missed, imported later".
  Today ends with the Publishing panel (each feed's run today) and raises an alert for a run late,
  missing or incomplete in the last 3 days; the feed's status line too; Feed status lists 14 days
  of runs and how to recover a missed edition. Screen tests pin the clock (`vi.setSystemTime`).
  **An absence is judged as of the folder's last listing from this device** (`FeedState.refreshedAt`,
  passed to `runsOf` as `checkedAt`), never as of now: a run due since then, or only waited for then
  and late by now, is `unchecked` ("Unknown · not checked with Drive since it was due"), never late or
  missing, and raises no alert. Offline, or Drive not answering, says nothing about publishing. Today
  says why it couldn't ask Drive ("You're offline…", "Couldn't reach Google Drive…", with or without
  editions on this device, Try again) and a feed with nothing here reads "Not on this device", not "No
  edition yet" (reliability hotfix, audit O9/U14).
- **Search** (`search.ts`, `SearchView.tsx`): the header's magnifier opens a Search view (view
  `search`, not a tab) over every edition on the device (the whole archive, as each device
  downloads them all): titles, topics, section titles, full text; every word must appear, case
  and accents ignored (`fold` in `blocks.ts`, shared with Takeaways). Results newest first, each
  with its best section (opened there) and a marked snippet; filters by feed, date preset and
  topic; the count says how much of what Drive lists was searched. Query and filters live in
  `IntelligenceScreen`, so they survive opening a result.
- **Sources** (`citations.ts`): ChatGPT citation markers render as "source not linked" (marker in
  the tooltip, no link guessed) and are a conformance problem ("Unlinked sources");
  `sources.test.tsx` checks every link arrives exactly as written. Test fixtures for both briefs
  (`test-fixtures.ts`) copy the real structure with made-up words: real briefing text stays out of
  the repo.
- **Publication integrity** (INT-45; contract `SUPPORTING FILES/intelligence-publication-integrity-contract.md`):
  the task's ChatGPT reply is the authority, the Drive Doc its archive. `fidelity.ts` (pure)
  compares the two, setting aside what the contract allows (header, receipt, ChatGPT's messages,
  its `utm_source` tag and source chips, formatting, case, punctuation) and naming changed, missing
  or added words with their section, sections, and source addresses. Run by hand:
  `scripts/fidelity.check.test.ts` (env `FIDELITY_EXTRACT` from the console script,
  `FIDELITY_DRIVE`, `FIDELITY_FEED`, `FIDELITY_OUT`, optional `FIDELITY_STRICT`), pairing documents
  to replies by `source_message` or the same run. The task prompts are ChatGPT's: amendments go in
  `SUPPORTING FILES/chatgpt-task-amendments-2026-11-11.md`, never applied from here.
- **Large archive** (INT-32, measured with 300 and 1,000 generated editions per feed): each
  feed's documents are read from the database once a visit to the section (index `feedId`) and
  parsed once, so an edition stays the same object while its document is unchanged and
  per-edition caches hold (`WeakMap`s: search entries in `search.ts`, citation counts in
  `conformance.ts`); leaving the section lets go of all of it (`releaseLibrary`). A
  refresh downloads newest first (Drive lists by name, descending), 6 at a time, and shows what
  has arrived (`refreshFeed`'s `onProgress`: once the newest six are in, then every second);
  `FeedState.pending` counts what is still to come (the feed's status line, Feed status, the
  search count). Search builds its index in 12 ms slices when over 150 editions are new to it
  ("Preparing the search"). The server lists up to 10,000 documents a feed in pages of 1,000 and
  answers `complete: false` past that, when the device keeps what the list left out. `fold`
  removes only combining marks (U+0300–U+036F): ten times quicker than `\p{Diacritic}`, and
  text keeps its length, so highlights land on the words.
- **Review** (INT-40, D7; `review.ts`, `ReviewView.tsx`): Takeaways come back for recall. A
  question, line, term or passage is in review from the Paris day after it is kept; a section only
  once added ("Add to review"); an edition never. A rating 1–5 sends it back after the Practice
  section's own intervals (`practiceIntervalDays`: 1, 3, 7, 14, 30 days); "Stop reviewing this
  one" takes it out (it stays in Takeaways). One synced `progressLog` record per takeaway,
  `rv:<takeaway id>`, type `intel-review`, value `{ on, due (DayKey), confidence, count, lastAt }`,
  removed with its takeaway. Due today, least known first, at most 10 a review (`SESSION_SIZE`),
  then "Review n more". Today shows a box after its backlog when something is due;
  Takeaways a line in its library, each item's standing, and Review now for the one chosen. The review is view `review` (not a tab, never
  remembered as the view to reopen): a cue per kind (`cueOf`), then what was kept with its note
  and a way to the edition, then the ratings, each saying when it brings the card back; each
  rating is saved as given, so leaving part-way loses nothing. Two devices' copies merge
  (`mergeReview`, D12): the later action (its `at`, the moment it was done) stands; the count
  keeps the higher.
- **Backfill and the archive** (INT-34): imported editions (`origin: "backfill"`) are the
  archive: `isArchive` / `countsAsUnread` (`reading.ts`) keep them out of every unread list, count
  and dot (Today's queue and "Still unread", "Your reading", a feed tab's dot, the edition
  list's unread mark, the edition a feed opens on), while they stay listed ("Imported"),
  searchable, related and readable. History comes from the scheduled task's ChatGPT page:
  `SUPPORTING FILES/backfill/extract-chatgpt-task.js` (a console script, read-only, reads each
  turn's `<time datetime>` and reply; an edition is a reply of 600+ characters) → `backfill.ts`
  (pure: Paris `generated_at`; the edition's own title and topics, `ownTitleAndTopics`: the AI
  Challenge's Challenge sentence, a brief's first development headline (past its standing
  headings, `STANDING`), topics from its own "Relevant to …" line or "Relevant executive themes
  today" (`relevantTopics`, never the whole map, none if it lists none); `source_message`; skip what Drive has: the same message, the same day's words, or the
  same run within `SAME_RUN_MINUTES`, as a task can write its Drive copy in other words; conflicts
  to a person; links tidied for the feeds in `TIDY_LINKS`: ChatGPT's `utm_source` tag and source
  chips repeating the previous link's address) → the hand-run `scripts/backfill.dryrun.test.tsx`
  (env `BACKFILL_EXTRACT`, `BACKFILL_EXISTING`, `BACKFILL_OUT`, `BACKFILL_FEED`), which checks each
  document with the parser and the reader, that no source address was lost, and writes them with a
  report. The user uploads them to the feed's folder as `.txt` with Drive's "Convert uploads" on
  (2 samples, then the rest); `scripts/backfill.verify.test.tsx` (env `BACKFILL_DRIVE`: the
  folder's documents from `/api/intel/docs/<id>`, `BACKFILL_DRY`, `BACKFILL_EXPECT`,
  `BACKFILL_FEED`) reads them back: same name, header, words and lines, no duplicate. The app
  stays read-only. Imported 2026-11-11: AI Challenge 5 Sep – 31 Oct (41), Customer Engagement
  20 Sep – 28 Oct (13), Sales Brief 20 Aug – 31 Oct (42); files and reports in
  `SUPPORTING FILES/backfill/`.
- **Related by topic** (INT-42, D14; `related.ts`, `RelatedEditions` in `EditionReader.tsx`): after
  an edition's last section, up to 5 editions listing a topic it lists: header topics only (no
  vendors, no guessing), labels compared without case, accents, hyphens or "&" (`topicKey`, cached
  per label), and historical labels as the canonical topics they name (INT-46, `topics.ts`: the 27
  of the Enterprise AI topic map are canonical; `TOPIC_ALIASES` maps the Sales Brief's old long
  labels and a few own words, a composite to each topic it names, nothing by guess; `topicKeys`).
  Labels stay as written everywhere else, search filter included. Other feeds first, then most shared, then newest; each row says "Shares: …" in this
  edition's words and opens the edition. Nothing shows when nothing is shared. The index
  (`topicIndex`) is built in `IntelligenceScreen` from every edition on the device. Reading
  progress ends at the briefing's own end (a marker before Related, with the reader's bottom
  clearance), so the list never delays "read".
- **Your reading** (INT-44, D16; `signals.ts`, `ReadingPanel` in `TodayView.tsx`): a panel at the
  foot of Today, above Publishing, once an edition exists. Unread per feed (editions on this
  device not marked read, started or read to the end included; "More are still downloading" while a feed has
  `pending`), editions marked read in the last 7 and 30 days (by the mark's `at`, INT-57, today included, from any
  device), takeaways reviewed this week (review `lastAt` since Monday, Paris). Windows reaching
  back before `RECORDS_SINCE` (2026-11-01) say "since 1 Nov". No streaks, goals or charts.
- **Reading place** (INT-35, `useReadingAnchor.ts`): Safari keeps no scroll anchor, so a new
  text size moved the reader ~1,700 px and rotating lost the section. The block at the top of the
  reading area (below the sticky index) is noted as scrolling rests; when the reader or its content
  changes size with no tap or key in the 0.7 s before (a fold, a reveal, a jump are on purpose),
  it scrolls back to it. Keyed by view, edition and phone pane.
- **Accessibility** (INT-33): axe-core finds nothing in any view, light or dark, in Chromium or
  WebKit. Each view has one `h1` (Today's "A clearer next step"; Takeaways' "Your executive notebook."; hidden "Search"; the edition's title; the
  feed's name over a phone's list); part labels are headings (`h4` in a development card, `h3` in
  an Engagement section and for the AI Challenge's labelled blocks). States are words, not labels
  on dots or bars: `.intel-vh` text ("Unread,", "something saved", "n% read";
  `aria-label` on a `span` or `i` is not reliably read). Tabs: one Tab stop, arrows / Home / End
  move, Enter opens, and the content is their `tabpanel`. Feed status and the portrait Editions
  drawer take focus, keep it and give it back (`useModalFocus`); the drawer makes the rest inert.
  Text follows the iPad's Text Size (`useTextScale`: the system body style against its usual
  17px, touch devices only, 0.8–2×) through `--tpx` and the type tokens redefined on `.intel`:
  **write a new font size as `calc(N * var(--tpx))`**. For contrast, `.intel` darkens `--ink-3` to
  #626B79 in light, lightens the dark accent to #4F8EF7, and puts white text on #2563EB
  (`--intel-fill`); the rest of the app keeps its tokens. On a phone the pill's "Intel" is that
  button's name (Voice Control). In Safari on a Mac, Tab reaches buttons only with Option-Tab or
  "Press Tab to highlight each item".
- **Local development** with real documents: `.dev.vars` in `app-v2` holds
  `GOOGLE_SERVICE_ACCOUNT` (gitignored, never read by tools). Run
  `npx wrangler pages dev <any folder> --port 8788 --binding BASIC_AUTH_USER=dev --binding BASIC_AUTH_PASS=dev`
  next to `npm run dev`; Vite proxies `/api` to it with that throwaway login. The service worker
  never serves the app shell for `/api` (`navigateFallbackDenylist`).

## Intake (`src/intake/`)

Intake 2.0: your Instapaper library, then a reader. Plan and decisions D1–D11:
`../SUPPORTING FILES/intake-2-articles-audit-and-plan-2026-11-16.md` (with the probe report and each
phase's validation report beside it). Phase 1 (the Articles library), Phase 2 (the Paper Sanctuary
reader) and Phase 3 (Active Reading: highlights, notes, Save to Takeaways) are built, and Websites (below).

- **Instapaper access** is server-side and read-only: `functions/api/intake/[[path]].ts` →
  `server/intake.ts` (`GET /api/intake/status`, `/sync?since=&offset=`, `/articles/<id>`, `/folders`,
  `/tags`, `/image?url=&s=`), with a personal access token, the Pages secret `INSTAPAPER_ACCESS_TOKEN` (`.dev.vars`
  locally; never in the bundle, Git, logs or an answer). Instapaper API v2 (`/api/2`, bearer). Its
  failures come back as codes (`not-configured`, `auth-failed`, `rate-limited` with Retry-After,
  `unavailable` for an article it can't extract, `offline` on the device…), never the token. Nothing
  is ever written to Instapaper (D8). Behind the site login like every path.
- **Content vs your data:** the library (metadata) and the bodies are per device, in IndexedDB
  `my-planning-intake` (`cache.ts`: `articles`, `bodies`, `meta`; still version 1), the reader's pictures,
  their sizes and its font in `my-planning-intake-images` (version 2), both deleted on sign-out (`ui/sign-out.ts`). Only your own data syncs:
  reading `ar:<bookmark id>` (`intake-reading`), Finished `ac:<id>` (`intake-read-mark`) and Liked `ab:<id>`
  (`intake-bookmark`, Navigation 2.1 Phase C) in `progressLog` (Phase 2); highlights and notes in `content`
  (`ih:` / `in:`, Phase 3, below).
- **Sync** (`sync.ts`, pure, with `useArticles.ts` driving it): `since` from the last complete sync
  less a minute (1 the first time), pages of 500, offset advanced past bookmarks and deleted ids; a
  sync cut short resumes from its saved offset. `mergeSync` (`articles.ts`) keeps what the device
  found out (first seen, body, length, lead) and marks a deleted bookmark `removedAt` rather than
  dropping it. Then the bodies of unread articles are fetched in the background, newest first, one
  every 2 s while Intake is open (D3; the loop is `fetchBodies` in `sync.ts`); a 429 waits Retry-After
  (else 60 s), an article Instapaper can't extract is set aside as "Original only". An article whose
  body doesn't come (Instapaper too slow, 25 s for a parse, or failing: `unreachable`, `upstream`) is
  passed over, never holding up the rest, and asked for again after 10 min, 1 h, 6 h, then left to its
  original (`tries`, `retryAt`); three in a row, or offline, quota or a refused token, stop the run, and
  the status line says why (`fetchEnd`) until the next sync. Found in production on 17 Nov: one
  article whose parse never ends (1886559881) stopped the whole fetch, silently, on every run.
  Reading time = words / 230.
- **The library** (`ArticlesLibrary.tsx`, `styles/intake.css`): Intelligence's Jour & verre look on
  its own root `.ik` (tokens copied, not shared), light in both themes, lazy-loaded with its CSS. A pill
  navigation (Websites, Articles; Podcasts and Webinars disabled; the place chosen kept on the device,
  `my-planning-intake-place`, Articles until one is; a takeaway's article always opens Articles) and, on
  Articles only, Sync; the header (counts,
  last sync), search (title, source, author, description, tags; every word, case and accents ignored),
  sort (recently saved, oldest, recently added to ROUTINE, shortest read), filters (your reading:
  All · Unread · In progress · Finished · Liked; Instapaper's, apart: Archived; Removed only when
  some are; Liked is `likedOf`: your ROUTINE bookmark record, else Instapaper's like, so its count, the
  filter and the row's "Liked" flag follow what you chose, and a refresh still liking one you took out never
  brings it back), a status line, then List (thumbnail or the source's initial, title, two lines, author,
  source · saved · minutes · status · flags) or Bento (three columns, the first article two columns by
  two rows; two columns ≤930px). View, filter and sort are kept on the device
  (`my-planning-intake-library`), the search and the place for the session. Switching views and
  coming back keep the first article in view where it was (`holdAnchor`: rows use
  `content-visibility`, so it re-places for a second as they lay out). An article's title is its button
  (`.ik-open`, the control for the keyboard and screen readers) and the row or card itself opens the reader
  on a click anywhere in it. Not the title's `::after` cover alone: WebKit on a touch screen sends a tap's
  press to the cover but its release to what lies under it, so the click reached neither (found on the iPad
  after the Phase 2 deploy: only the title's words opened; `tap-probe.mjs` in `intake-harnesses/` taps every
  part of rows and cards). Thumbnails load with
  `referrerPolicy="no-referrer"` and fall back to the initial. A description that is page debris (a
  breadcrumb trail, a doubled menu word, a run of labels: `looksLikeDebris`) gives way to the parse's
  own when that reads as prose (C5); nothing is rewritten.
- **The reader** (Phase 2; `ArticleReader.tsx`, `ReaderParts.tsx`, `styles/intake-reader.css`), after the
  approved prototype `intake-reader.html` (Concept 01 "Paper Sanctuary" with Concept 10's Active Reading
  panel): paper (#fffdfa, Literata) over the whole screen, edge to edge, no card, border or shadow.
  **Its controls since the Matter-inspired study (22 Nov, `articles-matter-navigation.html`):** no global
  navigation in the reader at all (`useDockMode({ kind: 'none' })`, ui/dock.ts; `.shell--bare`), nor
  Intake's places above it; floating glass controls over the text's column (never over the panel beside
  it): Back at the top left, a capsule at the top right (Contents when the article has h2/h3, Active
  Reading, Share where there is a share sheet, Bookmark, More ⋯), Finished and Keep offline at the foot on the right,
  the progress as a 2px line along the top. Scrolling down slides them past the edges, shadows and safe areas
  included (260ms, transform only, no visibility switch, so a reversal mid-slide just turns round;
  `data-immersed` on `.ikr`, `inert` + `aria-hidden` on both groups, no render); a slight scroll up (3px),
  the top, a tap on the text or Tab brings them back. **Who scrolled (Navigation 2.1, `watchScroll` in
  `ui/scroll-direction.ts`, the library's dock too):** every scroll is yours unless the app said it moved
  the page (`markQuiet` → `appScrolled`: a place, a jump, a picture; the library's `holdAnchor`) or the page
  was just resized. iOS sends no touch events for a touch that catches a coasting page (WebKit bug 174300),
  so the old rule (a touch, wheel or key in the last 3 s) missed every flick that caught the one before and
  left the controls stuck after a fast reversal. A touch that does arrive leads (its finger direction counts
  from its first points, ahead of late momentum). Reading-place saving keeps its own rule (`mine`). They stay
  put while a menu or sheet is open and step aside while words are selected. More
  (`ReaderMenu.tsx`): Appearance, Open original · Active Reading, Keep offline, Finished · Export options,
  a second layer of the same menu (as wide, over its lower part, the menu behind receding gently: opacity
  `--ikr-menu-recede`, .8, .75 in Dark): Share link and Print or save as PDF (a print layout of the article
  alone, `@media print`). Print is not offered in an iPhone/iPad Home Screen app (`navigator.standalone` and
  touch), where `window.print()` does nothing; a Safari tab and a desktop keep it. **Layers (2.1):** the
  controls, More, Export, Contents and Appearance are the shared glass (`.glass`, `.glass--strong`); each
  closes on a tap outside (`.ikr-menu-catch`, `.ikr-pop-catch`); with Export open, a tap on the menu behind
  closes only Export (`.ikr-menu-subcatch`); Contents scrolls by itself (`overscroll-behavior: contain`).
  Appearance is a glass bottom sheet after Matter's: a handle (the only part that drags: a pull of 80px or a
  flick lets it go), no title, no X (a visually hidden Close for VoiceOver and keyboards); it rises from the
  bottom edge and slides back down past it (tap outside, Escape via `closerRef`). **The complete Appearance
  (Phase C, after Appearance.jpeg):** A / pt / A (the size in points as Apple counts them, one to a CSS pixel:
  the text's size on the screen, the device's Text Size included; the stored size unchanged), Auto · Light ·
  Dark, four paper tiles of the side shown (light: White, Sepia, Dawn, Paper; dark: Night, Dusk, Plum,
  Graphite; each side keeps its own), brightness 50–100% between two suns, then Font (Literata, Inter), Line
  spacing −/+, Text width −/+, Justify text (a switch). The sheet scrolls where the screen is short (a phone on
  its side). Finished, taking it back, Liked and Keep offline are always said in the toast, once the save
  succeeded (`Persist` returns false on failure: "Couldn't save that"); a mark that couldn't be saved is put
  back as it was (`mark` in ArticleReader), so the screen shows what is kept. **Liked (Phase C):** the
  capsule's bookmark (Matter's: a line, filled in the controls' ink when on, a small press after a tap), between
  Share and More; `ab:<bookmark id>`, `{ bookmarked }`, false kept as a record (never removed), last-write-wins
  between devices like Finished; shown as `reading.bookmarked ?? article.liked`. Never written to Instapaper.
  Independent of Finished, reading, Keep offline and notes. The reading line stays where the old bar's foot was: `.ikr-top` is the band (`--ikr-band`).
  The article ends clear of the foot's controls (`--ikr-clear`). Before: a sticky opaque bar
  (back, Contents when the article has h2/h3, Aa, Active Reading, Finished) with the 3px reading line at
  its foot. The article (source • author • date, title, a deck, minutes, Original ↗, the lead picture,
  whole, when not in the text), its HTML, and a footer (Mark as finished, Keep offline, Open original). The
  title is the prototype's size (4.4cqi of the reader, 44px on an iPad in landscape), smaller by its
  length (`data-length` over 70/110/150 characters), lines balanced. The deck (`deckOf`) only when the
  description adds to the article: Instapaper's is the page's first 400 characters (menu words and all,
  "Sommaire …"), which the article shows in full below, so a description with a 60-character stretch
  found in the article's start (`CleanArticle.start`) gives none; otherwise its first whole sentences up
  to 260 characters, never a fragment. Appearance (device only, `reader-prefs.ts`): `mode` (auto, light,
  dark; Auto follows `prefers-color-scheme`, live), `paper` (`{ light, dark }`), `brightness` 50–100,
  `justify`, Serif / Sans, size 15–25, spacing 1.4–2.05, measure 520–870. The older settings keep their key
  and exact shape (`my-planning-intake-reader`: theme, themeChosen, font, size, line, measure, panel), the
  new ones sit beside them (`my-planning-intake-reader-look`, with the theme written alongside): `theme` is
  still written as the nearest of the three (Sepia, else Light; Dark), so a rollback reads its own settings
  exactly; if the two keys disagree, an older version changed the theme and it wins (brightness,
  justification and the other side's paper kept). On the page: `data-theme` is the family of rules
  (light / sepia / dark), `data-paper` the paper (Dawn, Paper override Light's tokens; Dusk, Plum, Graphite
  Dark's). Brightness (`data-dim`, `--ikr-dim`): every colour of the page and the panel (the `-0` tokens)
  scaled toward black in linear light by one factor, 1 → 0.58 at 50% (`color-mix(in srgb-linear …)`): every
  text keeps 4.5:1, body 7:1 (Sepia's the closest, 7.3:1); the controls, menus, sheets, selection bar, toast
  and dialogs keep full colour; highlights keep theirs; pictures dim by a filter on each. No layer over the
  page. Justify: paragraphs and lists `text-align: justify`, hyphenated where the browser can: the page is
  `lang="en"` and the reader doesn't know an article's language, so a French article hyphenates by English
  rules (accepted; hyphenation by the article's language is a possible later enhancement). Light until a
  theme is chosen in Aa, whatever the app's theme (2.1): `themeChosen` marks a chosen one; a Dark that Phase 2
  saved (it followed the app's theme, R5) can't be told from a chosen one and reads as Light, a saved Sepia
  stays. The reader starts knowing whether the panel fits beside the text (`narrow` from the window, then the
  frame): it used to draw the panel in an iPad's portrait and fold it away over .2s, and a Return to passage
  made meanwhile drifted off the screen (found by Phase C's checks; every earlier build did it too).
  Active Reading (`ActiveReading`): beside the text from 850px of reader (208px, 240px from 1100px; a
  container query), else a sheet over it with a backdrop, focus inside, the text `inert`, Escape closes;
  it holds the article's status, read %, minutes, Keep offline and the original, then your reading notes
  (Phase 3, below): nothing invented. Opening an article not yet fetched
  fetches it now; one Instapaper can't extract shows why, with Try again (one request per tap, the button
  saying it's trying, no reset of the library) and Open original. The prototype's highlighter button in
  the bar was not added: a selection brings the actions itself (Phase 3).
- **The article's HTML** (`sanitize.ts`): DOMPurify with an allowlist (text structure, links, images,
  tables, figures); embeds become a link; links open beside the app (`noopener noreferrer`), other schemes
  keep their words; headings shift so the article's start at h2 and h2/h3 get ids for Contents; images
  keep their address in `data-src`; every innermost block of text is numbered (`data-b`). Drawn once into
  the page (`ArticleBody`, memo, `dangerouslySetInnerHTML`): React never redraws it.
- **Literata** (`reader-font.ts`, D6): the app's own files, not Google Fonts: four woff2 in `intake/fonts/`
  (Latin and Latin Extended, roman and italic, weight and optical-size axes; Fontsource 5.3.0, OFL in
  `fonts/OFL.txt`), emitted by Vite as hashed assets and **not** precached (the service worker is
  unchanged: it keeps js/css/html). The first online open fetches them and keeps them in the reader's
  database (`files`, keyed by the hashed address, a new version replacing the old); every open after,
  online or not, installs them with `FontFace` from there. The first draw waits up to 1.2 s for the font
  so the text isn't laid out twice. Georgia until then, and on a device that never opened the reader online.
- **Your place** (`place.ts`, `reading.ts`): a block, a hash of its first 40 characters (no article text
  in synced data), and how far through it the reading line is (just under the bar). Noted on every scroll
  frame; put back (`goTo`) when the article is drawn, after any change of size, spacing, measure or font
  (`useLayoutEffect`), and whenever the text reflows while you aren't scrolling (a ResizeObserver: the
  panel, a rotation). Until the view moves by anything but the reader itself (your scroll, a Contents jump,
  VoiceOver, find in page: `ownTop` is where the reader last put it), what is put back is the saved place
  itself (`restoring`), not what the screen shows: a picture at it whose size isn't known yet is nothing
  high until it arrives. A picture
  arriving or going never moves it (`steady`, below). The reader keeps the
  place itself, so its scroller has `overflow-anchor: none`: a WebKit that anchors scrolling (26 does)
  moved the text a second time for the same picture. A scroll is yours if a drag (`touchmove`), the
  wheel, a scroll key (not on a control) or the scrollbar came in the 3 s before (momentum included); a
  tap on a button (the panel, Finished) is not. Only then is anything written: `ar:<bookmark id>` (`intake-reading`,
  `{ progress: furthest, place }`) 1.2 s after scrolling rests, on leaving the article, on the app being
  hidden; opening and putting the place back write nothing. Finished is `ac:<bookmark id>`
  (`intake-read-mark`, `{ finished }`), by your tap only (the bar's button or the footer's). Liked is
  `ab:<bookmark id>` (above). Two devices: `mergeReading` (storage/merge.ts) keeps the furthest progress and
  the later write's place; the marks are last-write-wins. A version that doesn't know a record type keeps it:
  every writer of `progressLog` replaces records by id only (checked with the deployed build, Phase C).
- **Pictures** (`images.ts`, `reader-images.ts`, D4): loaded as they come within 1,500px (never all at
  once), through `/api/intake/image`, which is **not a general fetcher**: it fetches only an address the
  server signed itself (an HMAC, 128 bits, under a key derived from `INSTAPAPER_ACCESS_TOKEN`): each
  article's pictures (Instapaper's list, every `<img src>` of its HTML read as a browser reads it, its
  thumbnail) come back as `sigs` with the article, a bookmark's picture as `imageSig` with the sync. Then: an
  http(s) host name (no IP address, port, credentials, local or reserved name), every address it resolves
  to public (asked of `cloudflare-dns.com`, A and AAAA; private, loopback, link-local and metadata,
  shared, documentation, multicast and non-global IPv6 refused), each redirect checked again (3 at most),
  jpeg/png/gif/webp/avif by header **and** first bytes (served as its bytes say; never SVG), 6 MB counted as
  it streams, 15 s for all of it, 240 a minute per server instance (429 + Retry-After; the device waits
  once), nothing of ours sent (Accept and User-Agent only), nothing logged, `no-store`, nosniff, sandboxed.
  `scratchpad/pw/img-probe.mjs` (kept in `intake-harnesses/`) runs those attacks against workerd with a
  throwaway token. Bodies fetched before the hardening have no `sigs`: opening one online asks Instapaper
  for the article again (paced) and adds only its signatures (`signBody`), its text kept; and the first sync
  after it is a whole one (`SyncMeta.signed`) so every bookmark gets its `imageSig`. Without a signature a
  picture loads from the publisher (not kept). Kept in `my-planning-intake-images` (`imageMeta` +
  `imageData` written in one transaction after the whole picture arrived, so a broken download leaves
  nothing and a half-written pair is cleared on reading; bytes as an ArrayBuffer, as Safari can't store a
  Blob in a private window; `sizes` for every picture shown, kept or not, 2,000 at most; `files` for the
  font) within 400 pictures and 150 MB, or less when the browser has less room (half of what
  `navigator.storage.estimate()` says is free, beside what is kept); eviction: unused for 60 days, then
  least recently used, never a picture an article kept offline holds, only this database touched. A
  browser that refuses to store (quota) gets a quarter of the unheld pictures given back and one more
  try; refused again, nothing more is kept that session and pictures are still shown. **Placing a
  picture never moves your words** (`steady` in `ArticleReader`): it is decoded off the page first, then put in at the start of the next frame (`nextFrame`: WebKit can finish a decode while delivering ResizeObserver notices, and a picture placed then is reported as a "ResizeObserver loop" error) (a decode
  that fails leaves it to its own load and error: WebKit's offline switch refuses blob: copies off the
  page), then its size and source are set in one step and the place put back in the same frame (the block at the
  line where it was on the screen, or as far through it when the picture is in that block); a picture
  above the screen waits for a pause in your scrolling (or until it nears the screen), as moving the
  scroll position mid-flick would cut the flick short. The hero appears the same way, decoded off the page
  first so its size is known. **No picture is cropped** (2.1, after the user's review: Sarbacane's banner
  holds text, and the prototype's 235px `cover` band cut it): each keeps its own proportions, never wider
  than the text nor enlarged past its own size, no taller than `--ikr-pic-max` (70svh, 820px at most; the
  lead picture `--ikr-hero-max`, 52svh, 430px), its width worked out from `--ikr-r` (its width over height,
  set with its size) so it is never stretched or letterboxed. A tall one (`isTall`: at least 1.2 times as
  high as wide and 600px high) gets "View full size" (`.ikr-whole`) after the outermost block holding it,
  never inside one (a block's words are your place's fingerprint) nor in a link; a tap on any picture
  shown smaller than itself (not a link's) opens it too: `PictureViewer` (`ReaderParts.tsx`), a modal
  `<dialog>` in the top layer (over the pill), the reading theme's paper, the picture as wide as the
  screen allows and no wider than itself, scrolling down a tall one, its description and caption kept;
  Close, Escape or a tap beside it closes it, the focus back where it was, the article not moved and
  nothing written. `pics-checks` in `intake-harnesses/` covers it. Not kept, or
  refused: the browser tries the publisher directly online; else "Picture not on this device" / "Picture
  unavailable", the alt text kept. The service worker is untouched (cross-origin pictures in it would be
  opaque: no size, no error, padded quota).
  **Keep offline** (`keep` on the article, this device): the text is here already; all its pictures are
  fetched and held for it; taking it back lets them be evicted in turn.
- **Active Reading** (Phase 3; `anchor.ts`, `annotations.ts`, `highlights.ts`, `ReaderNotes.tsx` (the hook,
  `useReaderNotes`), `NotesParts.tsx` (the editor, the panel's list), `drafts.ts`; styles in `intake-reader.css`):
  read → select → highlight or note → review → save to Takeaways. Report:
  `../SUPPORTING FILES/intake-2-phase3-active-reading-report-2026-11-19.md`.
  - **Records** in `content` (beside Takeaways; no D1, Worker or schema change), type `intake-annotation`, `v: 1`:
    `ih:<uuid>` a passage (a highlight, its note or none), `in:<uuid>` a note on the whole article; `bookmarkId`,
    `anchor` (null for an article note), `note` (plain text), `takeawayId`, `createdAt`, `editedAt`. Each is
    last-write-wins between devices like a takeaway (the storage stamps each change): two notes edited offline
    keep the later edit, highlights made on two devices are both kept. **A removal always stands**
    (`removalWins` in storage/merge.ts, applied in `syncData`'s pull for `content` ids `ih:`/`in:` only): a
    removal that arrives replaces this device's copy, edited or not; a copy that arrives for one removed here
    leaves the removal and sends it up again stamped after both, so an offline edit or a clock running ahead
    never brings it back, in any sync order. Tombstones stay in IndexedDB, which is what lets a device
    re-assert one; nothing re-creates a removed id (highlighting the same words again makes a new record).
    Takeaways and every other record keep plain last-write-wins (D12). Finding a passage writes nothing; only
    your hand changes a record.
  - **Anchors** (`anchor.ts`): the article's text read once into one string (`indexText`: text nodes in order,
    white space as one space, a block's end as a newline, the reader's own additions (`.ikr-img-missing`,
    `.ikr-whole`) left out); a passage keeps its exact words (`quote`), 32 characters each side, its offsets,
    its first and last blocks (place.ts's number and fingerprint) and the text's length and FNV fingerprint.
    `resolve`: the same version, where it was; another version, wherever the same words stand with the most
    of their context, only when that place stands out (full context on one side, or the only place with
    24+ characters or 8+ of context, or 16+ of context and 8 ahead of any other); else `gone` / `ambiguous`,
    shown as "Passage unavailable" with its words and note kept, never drawn on maybe-wrong words.
  - **Drawing** (`highlights.ts`): the CSS Custom Highlight API (`ikr-hl`, `ikr-hl-noted`, `ikr-hl-flash`; the
    article's HTML untouched); without it, `span.ikr-hl` wraps per text node (inline, no box: nothing moves,
    the blocks' words and so the place's fingerprint unchanged), unwrapped and re-wrapped on each change.
    Colours per theme in the stylesheet (not variables: `::highlight` doesn't take them everywhere): a warm
    gold, never Finished's sage; text on it 7:1 or more. **None are drawn while the note editor is open**
    (`holdPaint`): WebKit 26 draws a page's custom highlights on the first words of an open `<dialog>` holding
    a text field, instead of their own words, for as long as it is open (a bare page reproduces it; Chromium
    doesn't). They are held back and drawn again as it closes. **Each name keeps one Highlight, changed in
    place** (`show`: its `clear`/`add`): WebKit before autumn 2026 (bugs 306396, 321567) doesn't redraw the
    words of a Highlight replaced in, or deleted from, `CSS.highlights`, so a removed highlight stayed gold
    until something else redrew its lines. Playwright's screenshots paint afresh, so they can't show it.
  - **The bar** (`.ikr-selbar`): once a selection is still (a finger let go and the handles rested 450 ms; a
    mouse 120 ms; the keys 250 ms), Highlight / Add note / Save to Takeaways; inside an existing highlight, or
    on a tap on its words (`hitAt`), that highlight's: its note, Takeaways, Remove (asks in the bar). The words
    are taken as offsets when the selection settles (iOS clears the selection when the bar is tapped; the bar
    lingers 700 ms); an action takes them once (two taps make one highlight). Below the words on a touch
    screen (iOS keeps its own menu above them), above with a mouse, flipped when there is no room, at the foot
    of the reading area when neither has; never under the reader's bar or the pill; follows the words while
    you scroll, hidden while they are off screen. A selection made with Shift held gets the focus (Safari
    has no caret browsing: keys can't select plain text there). Nothing is highlighted by selecting alone.
    Highlighting over others makes a new highlight of its own (`planHighlight`): each keeps its own record,
    note and takeaway, nothing is joined or removed, and they are drawn as one stretch (with spans, a piece
    two share carries both ids in `data-hl`); inside one, or the same words again, does nothing new.
  - **Notes**: a modal `<dialog>` near the top (the keyboard below leaves it in view), the quote above a 16px
    field, Save / Cancel (asks before discarding), Delete note (asks; a passage's highlight stays). What you
    type is kept on this device (`drafts.ts`, localStorage, 30 days) until saved or discarded, and offered
    back after a reload. Rendered as text (React), never HTML.
  - **The panel**: a summary under its name (`summaryOf`), "Your reading notes" (an article's notes first,
    then passages in the article's order; a long quote cut at 5 lines with Show all; In Takeaways marked;
    More → note, Save to Takeaways, Remove/Delete, asking), "+ A note on the whole article", and Keep what
    matters with "+ Save a takeaway" (for the current selection). Beside the text it is an `<aside>`; over it
    (the sheet) a `<div role="dialog">` (an aside may not be a dialog). The room for the pill at its end is
    its last flex item (`.ikr-panel::after`), not padding: WebKit leaves a flex column's end padding out of
    what scrolls, so the iPhone sheet's end sat under the pill.
  - **Going to a passage** (from the panel or a takeaway; `showPassage` in ArticleReader): your place so far is
    written if you had moved, then the passage is put just below the bar (in the article's opening, its block
    at the reading line: above the first block the reader's place is "the top", which a reflow would restore),
    flashed for 1.6 s, and nothing more is written until you scroll again: going there is not reading.
  - **Save to Takeaways** (`saveArticleInsight` in intelligence/saved.ts): a takeaway `is:<uuid>` of kind
    `passage` (the words, paragraph breaks as blank lines) or `edition` (a note on the whole article: the
    title, with the note), `feedId` `intake` (`ARTICLE_FEED`), `driveFileId` `ia:<bookmark id>`, `savedAt` and
    `editionDate` when it was kept (its Paris day: Takeaways dates every takeaway by when it was kept; the
    article's publication is the source's date, `source.published`, read through `sourceDateOf`), `sectionTitle` the heading above the passage, `note` your
    insight (optional; a highlight's note to start with), and `source` (bookmark id, address, title, domain,
    author, `published`, `annotationId`, its own copy of the `anchor`). Saving also highlights the passage and
    links both ways (`takeawayId` / `annotationId`); "Already in Takeaways" when its takeaway exists
    (`takeawayOf`). Lifecycles apart: removing either never removes the other. In Takeaways: "Return to
    passage" (IntelligenceScreen `onOpenArticle` → main-app `intakeOpen` → IntakeScreen `open` → the reader's
    `jump`, by the highlight, else the takeaway's own anchor, else it says the passage couldn't be found);
    "Same article" for two from one article. An article's words are plain text, never Markdown
    (`isLiteral`): Takeaways shows them with `LiteralText`, copies them as they are (`wordingOf`), and the
    export escapes their Markdown characters; a briefing's words read as its Markdown, as before.
- **Takeaways from articles** (D7, shipped ahead of Phase 3): a `SavedInsight` may carry `source`
  (`kind: 'intake-article'`, bookmark id, url, title, publication, author; Phase 3 adds `published`,
  `annotationId`, `anchor`). `originOf` names it "Intake · Article" where a feed name was, `originalOf` links
  "Original article" where "Original in Google Docs" was, search reads its source and author, export and the
  meeting kit name it, and opening it returns to the passage in Intake (above). A briefing's takeaway reads
  exactly as before.
- **Websites** (`WebsitesLibrary.tsx`, `WebsiteParts.tsx`, `WebsiteSheets.tsx`, `websites.ts`, `site-logo.ts`,
  `styles/intake-websites.css`; server `server/websites.ts` → `functions/api/websites/[[path]].ts`), after the
  approved prototype "Focus Desk Light" (`websites-focus-desk-light.html`, concept 03 light). Report:
  `../SUPPORTING FILES/intake-2-websites-validation-report-2026-11-21.md`.
  - **Records** in `content` (no D1, Worker or schema change), type `intake-website`, `v: 1`, id `ws:<uuid>`: `url`,
    `name`, `description`, `category` (a topic: the six `DEFAULT_CATEGORIES`, then any typed), `tags`, `note`,
    `pinned`, `pinRank` (ascending; a move changes one record, `moveTo`: between its new neighbours), `logo`,
    `createdAt`, `editedAt`, `stamps` (when each field was last changed by hand). Between devices a record
    **merges field by field** (`mergeWebsite`, via `mergeContentRecord` in storage/merge.ts and `syncData`'s pull:
    each field from the copy that changed it last; a tie goes to the larger value so both devices agree), and **a
    removal stands** (`removalWins` covers `ws:`). Duplicates: `urlKey` (host without `www.`, http or https, path
    without its closing slash, query less tracking tags; never the domain alone).
  - **The logo** is found once and kept in the record, so every device shows it at once, offline, with nothing
    loading late: `/api/websites/meta?url=` reads the page's head (structured-data organisation logo of the same
    site, Apple Touch icons, the web app manifest's icons (not monochrome), favicons, then `/apple-touch-icon.png`
    and `/favicon.ico`; never `og:image`, nor a "logo" that is the share picture or named like one,
    `BANNER_NAME`) and returns those addresses signed for an hour (HMAC under a key derived from
    `BASIC_AUTH_PASS`, its own label; no new secret); `/api/websites/icon?url=&e=&s=` fetches only those, with
    Intake's picture rules (http(s) host names only, every address public by DoH at each of ≤3 redirects, 1 MB,
    10 s, 240/min/instance; raster by its bytes, ICO, or SVG as a sandboxed attachment; nothing of ours sent).
    A page that refuses or times out still offers the usual addresses (Adobe and McKinsey refuse automated
    readers; their favicons answer). The device (`resolveLogo`) decodes each candidate off the page (an SVG only
    as a picture, from its bytes), passes over what doesn't decode, is under 16px or is blank (flat on white and
    on black), trims transparent margins and a white field, and keeps a PNG (≤48 KB): `square` (≤128px) for lists,
    `wide` (an official wordmark ≥1.6:1, never one on a coloured field: a banner) for cards and tiles, a `plate`
    (dark for a light logo), `bleed` (an app icon, shown whole), and the card's two colours (`palette`) from a
    clear brand colour, else the prototype's, by domain. `SiteLogo` is the one component: a fixed square frame, or
    a plate of fixed height as wide as a wordmark needs; with no logo, initials in the same frame. What a record
    holds is checked before it is drawn (`safeLogoImage`, `safePalette` in websites.ts): only a
    `data:image/png;base64,` PNG within the pipeline's sizes (48 KB; square ≤128px, wordmark ≤384×96) and two
    `#rrggbb` colours; anything else (SVG, another address, a script, a wrong size, from a damaged or foreign record)
    gives the initials. A website
    saved offline, or whose look-up failed for a passing reason, gets its logo later, one at a time while
    Websites is open and online (the look-up is aborted only on leaving: aborting it when its own state changed
    stopped every one).
  - **The page**: Pinned & ready (tiles that are links, `noopener noreferrer`; a blank tile under four; Arrange:
    up/down, unpin, pin others), Browse by topic with the List / Bento switch (all topics; never the pinned;
    kept on the device with the filter, `my-planning-intake-websites`; the first website on screen kept where it
    was across a switch), filters (All, Pinned, each topic with its count), topics as collections, every website
    of a topic shown (no "Show all", as in the prototype; the user's review, 21 Nov). Search: name, domain,
    description, topic, tags, note, every word, accents and case ignored. **A row or card opens the website**
    (the user's review, 21 Nov): each is an `<a>` (new tab, `noopener noreferrer`) holding the logo, name, domain
    and description; its pin (☆) and More (⋯, "Details for …") are buttons beside the link, never inside it, so
    a tap on them never navigates. The name's two-line clamp is on a span (WebKit doesn't clamp a `<button>`'s
    lines). Safari's Tab moves between text fields only; Option-Tab reaches the link, the pin and More, in that
    order. Sheets are modal `<dialog>`s near the top (over the pill): details (Delete asks in the sheet), Add/Edit
    (looked up as you paste; a failed look-up never blocks saving; leaving with changes asks), Arrange. A look-up's
    answer is used only for the address still in the field (`current`, set as it is typed; a new address drops
    the one under way at once), and never replaces a name or description you typed. Container queries follow
    Intake's own width: 4 pinned and 3 columns from 900px, 2 below, phones one list column, filters in one
    sideways row. Tests: `server/websites.test.ts`, `src/intake/{websites,site-logo}.test.ts`, the website cases
    in `storage/sync-merge.test.ts`; browser checks `ws-checks` (86), `ws-sync` (12, two devices), `ws-probe`
    (27, the routes' refusals in workerd), in `../SUPPORTING FILES/intake-harnesses/websites/`. Intelligence's
    `today-checks` (41) and `tk-checks` (49, from the state `tk-fill.mjs` makes) are in
    `../SUPPORTING FILES/intelligence-harnesses/`.
- **The old Intake** (Quick Add, cards over `data.learning`) is gone from the screen (D9); its data
  (42 OPML podcasts) and the OPML seeding (`intake-loader.ts`) stay for Podcasts.
- **Tests:** `server/intake.test.ts`, `src/intake/{articles,sync,sanitize,reading,images,anchor,annotations}.test.ts`,
  `intelligence/article-takeaway.test.ts`, `ui/sign-out.test.ts`, and the two-device annotation cases in
  `storage/sync-merge.test.ts`. Phase 3's browser checks: `annot-checks` (108, WebKit, real library) and
  `annot-sync` (11, two devices); every two-device run gets a new local D1 from `schema.sql`
  (`run-sync-fresh.sh`), so no run sees another's records. The browser checks (real library,
  WebKit: `ik-checks`, `ikr-checks` from a saved library state made by `ikr-prime`, and `ikr-sync`, two
  devices through a local sync worker; `img-probe`, the picture endpoint's attacks in workerd) are kept in
  `../SUPPORTING FILES/intake-harnesses/`. `ikr-checks` section G watches each picture as it is placed (the
  words at the line before and after) with and without browser scroll anchoring; Playwright's WebKit 26
  anchors scrolling by itself and hid the shifts Safari on the iPad would show. Under
  Playwright: block the service worker (`serviceWorkers: 'block'`), or WebKit's requests escape
  `route()`; scroll a library row into view with the page's own `scrollIntoView` (Playwright's misses rows
  skipped by `content-visibility`); a route that refuses the network must spare `blob:` addresses; and
  `setOffline` in WebKit refuses even a page's own `blob:` pictures, which Safari offline doesn't.
- **Navigation 2.1, accepted limitations (25 Nov, deployed with them):** brightness changes the reader's
  colours, not the screen's backlight; a ROUTINE bookmark outranks Instapaper's like and is never written to
  Instapaper; French justification may hyphenate imperfectly (see Justify above); a version older than Phase C
  shows the saved theme but has no live Auto; the A10 iPad's real GPU cost is only known on the device (the
  low-cost glass and its frame-based fallback are the safeguard); the Routine settings gaps stay as recorded
  (DS-01 in `../SUPPORTING FILES/routine-future-improvements.md`). Phase C's browser checks
  (`c21-checks` 55, `like-sync` 12, `paper-contrast`, recordings) are kept in
  `../SUPPORTING FILES/navigation-harnesses/navigation-2-1-phase-c/`.
- **Navigation 2.2, accepted limitations (8 Dec, released with them):** the lens can sit up to 1 px off for one
  frame as the controls slide in (LG-01; the L4/L5 checks keep their 0.5 px tolerance and report every miss);
  RP-01, RP-03, RC-01 and the lint clean-up deferred; OF-03 (offer Reload when the local database never opens)
  approved in principle, not built; offline checked on a device only in Airplane mode, every other network
  failure in desktop emulation (OF-04); never validated on a physical iPad (DV-01, risk accepted); DQ-01
  (Highlight, Note, Takeaway) left to the Unified Design System. All in
  `../SUPPORTING FILES/routine-future-improvements.md`; the release record is
  `../SUPPORTING FILES/navigation-2-2-deployment-2026-12-08.md`.

## Plan calendar integration

`CalendarScreen` no longer reads `data.routine`. It derives:

```ts
const routine = useMemo(() => routineItemsFromActivities(data.routineActivities), [...]);
const routineCompletions = useMemo(() => mergeLegacyCompletions(
  legacyCompletionMap(buildCompletionIndex(data.progressLog)), data.routineCompletions), [...]);
```

Only `timing: 'fixed'` activities with surface `calendar` or `both` are projected, into the
legacy `RoutineItem` shape with stable ids — so the day/week grids, occurrence overrides
(skip / move / edit) and popovers all keep working untouched.

Writes go the other way through `applyLegacyItemChanges` / `activityFromLegacyItem`, so the
Plan routine manager edits the activity behind the event. Deleting from there **archives**
the activity rather than removing it — completion history is keyed by activity id.

## Data (schema v27)

- `routineActivities` — the routine model. A synced singleton.
- `routineArchive` — the pre-v27 timed routine, copied once, verbatim, never read again.
- `routine` — left in place, no longer read.
- `progressLog` — routine completion records (above), plus anything else logged later.

Migration seeds `routineActivities` only when absent or empty, so a user's edits are never
overwritten and re-running it cannot duplicate. **Migrations are non-destructive forever.**

## Deployment

- **Host:** Cloudflare Pages. Base path `/` (`vite.config.ts`). PWA via `vite-plugin-pwa`.
- **Current release and rollback:** Navigation 2.2, commit 4499e22 (local tag `nav22-release-3366ba81`), Pages
  deployment 3366ba81, 8 Dec 2026. Roll back from the dashboard: Workers & Pages → my-planning → Deployments →
  e9deaede (2.1, local tag `nav21-production-e9deaede`) → Rollback to this deployment. Devices take it as a
  deploy (open, wait a few seconds, reopen). No data step: 2.2 writes nothing new to the server, and 2.1 ignores
  its device-local lens hint and font caches. A dashboard rollback doesn't move `origin/rebuild-app-v2-substrate`:
  the next push deploys whatever is there.
- **Auth:** `functions/_middleware.ts` (Pages Function) in front of everything but the icons
  and manifest. Runtime env vars `BASIC_AUTH_USER` / `BASIC_AUTH_PASS` (dashboard, never in
  source). A page load without a session gets the gate's own sign-in page (no Basic challenge
  since 2026-11-01: the browser dialog re-signed signed-out devices in, and Home Screen apps
  cannot show it); a correct name and password set the year-long HttpOnly `mp_session` cookie
  (an HMAC of the user keyed by the password, renewed on each `/sw.js` fetch, so a Home Screen
  app keeps receiving updates). **Sign out** (`ui/sign-out.ts`, asks first) posts
  `/__auth/sign-out`, which clears the cookie and sets `mp_signed_out` so a remembered Basic
  password cannot sign the device back in; the app then deletes the Intelligence and Intake caches and its
  service worker and caches, keeping its own database. A Basic header still works for scripts
  and the Vite proxy. Changing either credential signs every device out.
  `src/auth-gate.test.ts` covers the gate. Never make the JS bundle public: it carries
  `VITE_SYNC_SECRET`. Runbooks (password, Google key): `DEPLOY.md`.
- **Build-time env vars** baked into the JS bundle by Vite (fill empty fields on first boot):
  `VITE_SYNC_URL`, `VITE_SYNC_SECRET`, `VITE_PROXY_URL`. Set in Pages → Settings → Env vars.
  Local dev: copy to `app-v2/.env.local` (gitignored). See `DEPLOY.md` for full rotation steps.
- **Sync first-boot:** `loadOrCreate()` calls `pullAndReplaceFromWorker()` before `saveData()`
  on a fresh device (empty IndexedDB), so Worker data is never overwritten by local defaults
  via last-write-wins. If the pull fails (offline), `NEEDS_INITIAL_PULL_KEY` in `localStorage`
  gates push until the first successful online sync. See `DEPLOY.md` → "Sync architecture".
- **Sync order (since 2026-10-29):** `syncData` notes what changed locally, **pulls first**,
  then pushes. Pushing first let a device that had not caught up (often right after a deploy,
  when `migrate()` rewrites the activity list on first open) replace the other device's newer
  settings. When both sides changed the `routineActivities` singleton since the last sync, the
  lists merge per activity by `activity.updatedAt` (`storage/merge.ts`): every real edit stamps
  it, migrations never do. Other singletons stay last-write-wins. `sync-merge.test.ts` replays
  both failures with two devices.
- **Merged log records (INT-14):** on every pull, a `progressLog` record of type `intel-reading`
  or `intel-review` that this device also holds is combined (`mergeLogRecord`, `storage/merge.ts`)
  rather than the later replacing the other; a result that is neither copy goes up stamped after
  both, so a stale copy that reached the Worker is corrected by the next device holding a better
  one. Every other record stays last-write-wins by the writing device's `updatedAt` (the Worker's
  `ON CONFLICT … WHERE excluded.updated_at >`): two offline edits of one takeaway's note keep the
  later, and an edit after a removal on a device that had not synced brings the item back (D12).
- **Pull cursor:** the Worker stamps `server_at` on each write and lists pulls by it, returning
  a `cursor` (its clock, one minute behind) that the device sends as `since` next time
  (`SYNC_CURSOR_KEY`). Listing by the sender's `updated_at` meant changes uploaded late by an
  offline device were never pulled by a device that synced meanwhile.
- **Working copy** (`storage/live.ts`): `persist` hands each edit to `createLiveData`, which
  shows it at once and saves edits in order. After a sync pulls changes, `refresh()` swaps in
  what IndexedDB holds only once every edit is saved and none arrived during the read, then
  makes that the save baseline (`adoptSnapshot`) in the same tick. `loadData()` resets the
  baseline; use `readData()` for anything that only reads (the JSON backup does). Swapping at
  any other moment let a tick tapped mid-sync vanish, and the next save tombstone it.
- **When it syncs:** at start-up, on `focus`, `online`, and `visibilitychange` back to
  visible (a Home Screen app returning from another app does not always fire `focus`), and
  2 s after an edit. Going hidden sends an edit still waiting for those 2 s. One sync runs at a
  time: other triggers join it, and an edit made meanwhile queues one more.
- **Sync status** (reliability hotfix, audit O1/U24): "Last synced" is only ever `lastSuccessfulSync()`
  (`storage/db.ts`), the time `syncData` records after a pull and a push both went through (or a fresh
  device's first full pull); loading, saving, a failed or half-done sync never move it, and a device with
  no record says "Last sync unknown". `syncData` also returns `unsent` (changes held when it began still
  not on the server; left out when it can't be said). While a sync is failing, More's "Retry sync" item
  says why (`You're offline` / `Sync server unreachable` / `Sync server error`), whether changes wait
  (`Changes not yet sent` / `No changes waiting`) and the last sync, and "Syncing…" while one runs
  (`ui/sync-status.ts`). Nothing claims another device has anything.
- **Sync Worker** (`../sync-worker`, deployed by hand with `npx wrangler deploy`): schema
  changes go in `sync-worker/migrations/` and are applied to D1 (`wrangler d1 execute
  my-planning-db --remote --file …`) **before** the Worker that uses them, and the app before
  a Worker that requires something new of it. Its calendar proxy (`/?url=`) needs the sync key
  (`X-Sync-Secret`); the app sends it only when the proxy URL is the sync Worker's origin
  (`proxyKeyFor`), never to another host.

## Workflow

- Typecheck: `npx tsc -b`. Tests: `npx vitest run` (852 tests; 8 more in `scripts/` are skipped there:
  Intelligence archive checks run by hand on exports of the real Drive folders, see each file's header).
  Dev: `npm run dev`.
  Build: `npm run build`.
- Two suites must stay green: the **cost-guard** in `src/storage/sync.test.ts`, and
  `src/routine/routine.test.ts` — recurrence on the brief's reference days, both Europe/Paris
  DST boundaries, the group/optional/skip counting rules, and the Plan derivation.
- `npm run lint` is **red at baseline** (~319 errors in the older screens). New files are
  expected to lint clean on their own; lint them individually rather than reading the total.
- `persist(nextData)` for all state writes.

### Tests never touch the user's data

Approved as the standard on 25 Nov 2026, after a production smoke test moved a real reading place.
Anything that can write (reading places, progress, Finished, Liked, highlights, notes, Takeaways,
websites, Routine and Plan records, the Instapaper library) is tested only in throwaway browser storage
with sync off (a build whose sync address is dead, `127.0.0.1:9`) or pointed at a fresh local D1, on
made-up fixtures (Intake: the fixture library, ids 990001–990012). Opening, scrolling or closing a real
article saves its place: on production, read-only checks only, and no test record is ever added there.

### QA operating model

Set on 7 Dec 2026 (Navigation 2.2 final stabilization), for every workstream after it:

- **Engineering owns QA.** Anything a script can check is automated, kept as a harness beside the
  workstream's report (`SUPPORTING FILES/navigation-harnesses/…`), and rerun at every gate. Device
  findings become regression checks before they are called fixed.
- **Realistic, isolated conditions.** Production-equivalent builds served locally, made-up fixture
  libraries, throwaway storage (the standard above). Compare against the production baseline and the
  last accepted build, never against memory.
- **Motion and transient states are tested, not just end states.** Animations, sheets, rotations and
  reflows are checked frame by frame from the trigger (geometry per frame, video where useful). A
  final screenshot alone never proves an opening or a transition.
- **Pixels, not declared styles**, for contrast and legibility: measure what is drawn (icon on and
  off, the pixels that change), across every paper, brightness, tier, photo and control state.
- **Networks fail in more ways than offline.** Check hanging requests (Wi-Fi without Internet),
  DNS failures, slow, a server down, Google down, service-worker updates and cache mismatches, cold
  launches. Desktop engines differ from iOS here: Playwright's WebKit never lets the service worker
  answer a navigation, so offline launches are checked in Chromium, and in WebKit through a proxy that
  holds outside requests.
- **One consolidated stabilization cycle per release**, then one gate: every affected suite, no
  weakened assertion, each failure classed as a production-baseline defect, a defect introduced by the
  work, or a test limitation; performance compared with the previous candidate and the accepted build.
- **Device checks only where indispensable**: what no desktop engine can show (iOS's own menus,
  Safari's real backdrop, the device's performance, an installed app's launch). One short focused
  session, about 10 minutes, on a production-equivalent isolated build; report only failures. No new
  labs or dashboards for validation.
- **Never present desktop simulation as device verification.** Say which engine and which emulation
  every result comes from.

### Testing responsive layouts

Chrome cannot resize its window below the display, so media queries cannot be tested by
resizing. Drop a throwaway harness in `public/` that iframes `/` at an exact size
(`?w=810&h=1080`), screenshot that, and delete it before committing. Targets: iPad portrait
810×1080, iPad landscape 1080×810, desktop 1440×900, iPhone 390×844.

Worth re-running after any layout change — it catches what screenshots do not:

```js
// in the harness page, against the iframe document
[...d.querySelectorAll('button,a[href],input,select,textarea')]
  .filter(el => { const r = el.getBoundingClientRect();
                  return (r.width||r.height) && (r.width < 40 || r.height < 36); })
// plus: inputs whose computed font-size is < 16px (iPadOS zooms the viewport on focus)
// plus: documentElement.scrollWidth > innerWidth  (horizontal overflow)
```
