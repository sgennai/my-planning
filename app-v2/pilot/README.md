# V3 Coaching pilot (local only)

ROUTINE V3 02: from a question kept in Takeaways to a ChatGPT drill and back, with one correction kept per
attempt. A local, isolated pilot: branch `pilot/v3-coaching` from `9529bc6`, never pushed, never deployed.

## Preview

```sh
cd app-v2
node pilot/build.mjs          # the pilot build (VITE_V3=true) → pilot/.out/dist-v3
node pilot/serve.mjs          # http://127.0.0.1:8807/ (--port to change it)
```

Open it in a private window, so it starts from nothing. Then Intelligence (dock) → Today → Open edition →
Keep a takeaway on "How does cost per resolution change if the review rate doubles?" → Takeaways → Use in
conversation → ChatGPT drill.

What the server plays, on 127.0.0.1 only:
- Google Drive: made-up editions, 9–23 December 2026 (`fixtures/editions.mjs`), each listed once its time has passed on the server's clock (`--now 2026-12-23T09:00:00Z` to see Wednesday).
- The sync Worker and D1: a double in memory, starting from `fixtures/seed.json` (the app's first-launch defaults and two made-up Interview Prep questions and a story).
- ChatGPT: Open project shows `/__pilot/simulation`, a page that says it is a simulation and contacts nothing.

## The flag, and turning the pilot off

`VITE_V3=true` at build time turns the pilot on. Absent, or any other value (`false` included), the app is as
in production: no V3 control, nothing of the pilot's written. To go back to the current interface, build
without it (`node pilot/build.mjs off`) or don't use this branch. No data needs undoing: the pilot writes only
to the browser that opened it and to the in-memory double.

## Checks

```sh
PLAYWRIGHT_CORE=<a playwright-core 1.60.0 folder> node pilot/checks/run-all.mjs
npx vitest run src/coaching
```

`run-all` rebuilds the three variants and runs: flag-off, days (Tuesday and Wednesday), journey, resilience,
two-browsers, devices. Results and screenshots go to `pilot/.out/checks/`. `checks/make-seed.mjs` remakes the
seed. Playwright is not a dependency of the app: point `PLAYWRIGHT_CORE` at any install of 1.60.0 (its browsers
are Chromium 148 and WebKit 26.4).
