# ROUTINE V3: the local bench

Everything here runs on this computer only (127.0.0.1): builds of the app made for the bench, a server that
plays Google Drive, the sync Worker, a calendar proxy and ChatGPT's project page with made-up data, and the
browser checks. Nothing here is part of the app's build; nothing here reaches production.

## Preview

```sh
cd app-v2
node pilot/build.mjs          # V3 (VITE_V3=true) with the bench's ChatGPT simulation → pilot/.out/dist-v3
node pilot/serve.mjs          # http://127.0.0.1:8807/ (--port to change it)
```

Open it in a private window, so it starts from nothing: Today, then the Daily briefings' AI Challenge, Keep a
takeaway on "How does cost per resolution change if the review rate doubles?", then ChatGPT drill in the
reader.

What the server plays, on 127.0.0.1 only:
- Google Drive: made-up editions, 9–23 December 2026 (`fixtures/editions.mjs`), each listed once its time has passed on the server's clock (`--now 2026-12-23T09:00:00Z` to see Wednesday).
- The sync Worker and D1: a double in memory, or the real Worker on a throwaway local D1 when `WRANGLER` points at wrangler (`worker-bench.mjs`), starting from `fixtures/seed.json` (the app's first-launch defaults, two made-up Interview Prep questions and a story), or from `PILOT_SEED_FILE`.
- A calendar proxy at `/__pilot/proxy`: made-up Household, Work and Personal calendars, and Todoist's requests counted, never sent.
- ChatGPT: Open project shows `/__pilot/simulation`, a page that says it is a simulation and contacts nothing (bench builds only).

## The flag

V3 is on in every build unless it is made with `VITE_V3=false`, which gives the app exactly as before V3:
no V3 screen or control, nothing of V3's written. `node pilot/build.mjs off` (or `false`) is that build.
`node pilot/build.mjs candidate` builds with the delivery's own configuration (no bench page, no simulation,
the flag as the production build leaves it), syncing to the bench so it can be tried here;
`candidate-off` is the same with `VITE_V3=false`. `build-old.mjs` builds the versions installed on devices.

## Checks

```sh
PLAYWRIGHT_CORE=<a playwright-core 1.60.0 folder> KIT_QA=<the V3 kit's qa/controle.mjs> node pilot/checks/run-all.mjs
WRANGLER=<wrangler 4.x> PLAYWRIGHT_CORE=… node pilot/checks/integrity.mjs   # REL-12, REL-02, REL-11, real Worker
WRANGLER=<wrangler 4.x> PLAYWRIGHT_CORE=… node pilot/checks/reconcile.mjs   # the weekly reconciliation, real Worker
PLAYWRIGHT_CORE=… node pilot/checks/deliver.mjs                              # the candidate: install, offline, upgrade, rollback
PLAYWRIGHT_CORE=… node pilot/checks/calendars.mjs                            # V3.1: Personal set up, edited, hidden, removed
PLAYWRIGHT_CORE=… KIT_V31=<the V3.1 kit's qa/verifier.mjs> node pilot/checks/legibility.mjs   # V3.1: labels whole, contrast
PLAYWRIGHT_CORE=… KIT_V31=… node pilot/checks/library-theme.mjs   # V3.1.1: Articles and Websites as Podcasts, the reader's paper kept
PLAYWRIGHT_CORE=… KIT_V31=… node pilot/checks/ticks.mjs           # V3.1.1: Today's tick circles 3:1 on every surface
PLAYWRIGHT_CORE=… KIT_V31=… node pilot/checks/kept-actions.mjs    # V3.1.1: the kept panel's actions inside it at any width
PLAYWRIGHT_CORE=… node pilot/checks/landscape.mjs                 # V3.1.1: an iPhone held sideways, 844 x 390
PLAYWRIGHT_CORE=… node pilot/checks/safe-areas.mjs                # V3.1.1: the same with an iPhone 13 Pro's safe areas, 200 %
npx vitest run
```

V3.1 adds `agenda` to `run-all` (the same day in every view, held to the V3.1 kit's `verifierAgenda`, with
`KIT_V31` set), `calendars` and `legibility`. `deliver` also upgrades from the published V3 and goes back to it
when `pilot/.out/dist-base-f36ea18` holds that build (`node pilot/build.mjs candidate` on f36ea18, copied).

V3.1.1 adds `library-theme`, `ticks`, `kept-actions`, `landscape` and `safe-areas` to `run-all`. `library-theme` and `ticks` also
read the published V3.1, and `deliver` upgrades from it and goes back to it, from `pilot/.out/dist-base-2195618`
(`node pilot/build.mjs candidate` on 2195618, copied).

`run-all` rebuilds the bench variants and runs: flag-off, days, journey (the path through Takeaways), shortcut
(the reader's ChatGPT drill, then Coaching), places (Today, This week, Settings, the Library, Podcasts, Career,
and the kit's screen matrix), resilience, two-browsers, devices. Results and screenshots go to
`pilot/.out/checks/`. `checks/make-seed.mjs` remakes the seed. Playwright is not a dependency of the app: point
`PLAYWRIGHT_CORE` at any install of 1.60.0 (its browsers are Chromium 148 and WebKit 26.4). The kit's
measures stay outside the repository; without `KIT_QA` the screen matrix is reported as not run.
