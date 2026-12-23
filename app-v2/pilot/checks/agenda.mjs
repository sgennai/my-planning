// ROUTINE V3.1, 1.1: the same day in every view. Tuesday 22 December 2026 at 10:00 in Paris, made-up data: a
// habit at 11:00 (Creatine + Vitamin D), other activities at 08:45 and 21:00, nothing else starting between
// 10:00 and 11:00. Read from what each view shows (Today's agenda, the Routine dashboard, This week's Timeline,
// Day and Week, and its Up next), with the fixture's own ids, and compared with the V3.1 kit's verifierAgenda
// (KIT_V31 = its qa/verifier.mjs, kept outside the repository). The expected answers below come from the
// scenario, never from the app's code.
//   iPhone (WebKit) and Mac (Chromium): the day at 10:00; then on the iPhone: a tick and its untick, This
//   week's "skip this occurrence" and the tap that brings it back, a habit set aside in Routine, a filter, a
//   reload, an offline reload, a Household appointment at 10:30, midnight, a Sunday when the clocks change,
//   and nothing sent to Todoist by looking.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, webkit, isolatedContext, out, pilot, startServer, tally, waitFor } from './lib.mjs';
import { TUESDAY, openApp, section } from './app.mjs';

if (!process.env.KIT_V31) throw new Error('agenda needs KIT_V31: the V3.1 kit\'s qa/verifier.mjs (kept outside the repository).');
const { verifierAgenda } = await import(pathToFileURL(process.env.KIT_V31).href);
const { check, done } = tally(process.env.AGENDA_NAME || 'agenda');
const DIST = process.env.AGENDA_DIST || 'candidate';
const PORT = 8861 + 30;
const base = `http://127.0.0.1:${PORT}`;

// ── The scenario's answers, from the fixture ────────────────────────────────
const seed = JSON.parse(readFileSync(join(pilot, 'fixtures', 'seed.json'), 'utf8'));
const activities = JSON.parse(seed.stores.singletons.find(r => r.id === 'routineActivities').payload).value;
const byTitle = Object.fromEntries(activities.map(a => [a.title, a.id]));
const EVENTS = { 'Plumber visit': 'hh-2', 'School concert': 'hh-1', Dentist: 'pe-1' };
// Habits: what Routine holds (its surface), with a time.
const HABITS = new Set(activities.filter(a => a.status === 'active' && (a.surface === 'routine' || a.surface === 'both') && a.timing?.type === 'fixed').map(a => a.id));
const STACK = { id: 'ra-1100-stack', minute: 660 };
const EVENING = { id: 'ra-plan-tomorrow', minute: 1260 };
const PLUMBER = { id: 'hh-2', minute: 630 };

// ── The dataset: the fixture with the calendars set up through the stand-in proxy ───────────────────────────
const at = '2026-12-20T09:00:00.000Z';
const single = (id, value) => ({ id, payload: JSON.stringify({ id, value }), updated_at: at, deleted: 0, server_at: at });
const calendars = JSON.parse(seed.stores.singletons.find(r => r.id === 'calendars').payload).value;
function dataset(name, { household = '', todoist = true, aside = false } = {}) {
  const s = structuredClone(seed);
  s.stores.singletons = s.stores.singletons.filter(r => !['calendars', 'todoist'].includes(r.id)).concat([
    single('calendars', { ...calendars, proxyUrl: `${base}/__pilot/proxy`, householdIcs: household }),
    ...(todoist ? [single('todoist', { token: 'made-up-check-value', projectId: 'p1' })] : []),
  ]);
  if (aside) {
    const rec = { id: 'rc:ra-1100-stack:2026-12-22', type: 'routine-completion', refId: 'ra-1100-stack', at: '2026-12-22T08:30:00.000Z', value: { date: '2026-12-22', state: 'skipped' } };
    s.stores.progressLog.push({ id: rec.id, payload: JSON.stringify(rec), updated_at: rec.at, deleted: 0, server_at: rec.at });
  }
  const file = join(out, `agenda-seed-${name}.json`);
  writeFileSync(file, JSON.stringify(s));
  return file;
}

// ── Reading the views ──────────────────────────────────────────────────────
const minuteOf = t => { const m = /(\d{1,2}):(\d{2})/.exec(t || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const idOf = title => byTitle[title.trim()] || EVENTS[title.trim()] || `?${title.trim()}`;
const habitsOnly = rows => rows.map(r => ({ id: idOf(r.title), minute: r.minute })).filter(r => HABITS.has(r.id));

async function todayAgenda(page) {
  await section(page, 'Today');
  const card = page.locator('.v3t-agenda');
  await card.waitFor();
  return card.locator('li').evaluateAll(lis => lis.map(li => ({
    time: li.querySelector('.v3t-event-time')?.textContent || '',
    title: li.querySelector('.v3t-event-text b')?.textContent || '',
  }))).then(rows => rows.map(r => ({ title: r.title, minute: minuteOf(r.time) })));
}
async function routineView(page) {
  await section(page, 'Today');
  await page.getByRole('button', { name: 'Open the Routine dashboard' }).click();
  await page.locator('.cin-tile').first().waitFor();
  return page.locator('.cin-tile').evaluateAll(ts => ts.map(t => ({
    title: t.querySelector('.cin-tile-title')?.textContent || '',
    time: t.querySelector('.cin-time')?.textContent || '',
    aside: t.classList.contains('skipped'),
  }))).then(rows => rows.filter(r => !r.aside && r.time).map(r => ({ title: r.title, minute: minuteOf(r.time) })));
}
async function asideInRoutine(page, title) {
  await section(page, 'Today');
  await page.getByRole('button', { name: 'Open the Routine dashboard' }).click();
  const tile = page.locator('.cin-tile', { has: page.locator('.cin-tile-title', { hasText: title }) });
  await tile.waitFor();
  return tile.evaluate(t => t.classList.contains('skipped') && /Set aside/.test(t.getAttribute('aria-label') || ''));
}
async function week(page, view) {
  await section(page, 'Plan');
  await page.getByRole('button', { name: view, exact: true }).click();
  await page.waitForTimeout(500);
}
async function timeline(page) {
  await week(page, 'Timeline');
  return page.locator('.ag-item').evaluateAll(items => items.map(it => ({
    time: it.querySelector('.ag-time')?.textContent || '',
    title: [...(it.querySelector('.ag-card .h')?.childNodes || [])].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim(),
  }))).then(rows => rows.map(r => ({ title: r.title, minute: minuteOf(r.time) })));
}
// Day and Week name each block "Title · 11:00–11:10" in its tooltip; Week reads today's column.
const gridRows = els => els.map(e => { const m = /^(.*) · (\d{2}:\d{2})–/.exec((e.getAttribute('title') || '').split('\n')[0]); return m ? { title: m[1], time: m[2] } : null; }).filter(Boolean);
async function dayGrid(page) {
  await week(page, 'Day');
  return page.locator('.cal-item').evaluateAll(gridRows).then(rows => rows.map(r => ({ title: r.title, minute: minuteOf(r.time) })));
}
async function weekGrid(page) {
  await week(page, 'Week');
  return page.locator('.day-column.today .cal-item').evaluateAll(gridRows).then(rows => rows.map(r => ({ title: r.title, minute: minuteOf(r.time) })));
}
async function upNext(page) {
  await week(page, 'Timeline');
  // (By its heading, so the same reading works on the base, where the card has no name of its own.)
  const box = page.locator('.mini-card').filter({ has: page.locator('.mt', { hasText: 'Up next' }) }).first();
  await box.waitFor();
  const lead = (await box.locator('.mlead').count()) ? (await box.locator('.mlead').innerText()).replace(/^[^A-Za-z0-9]+/u, '') : null;
  const sub = (await box.locator('.msub').count()) ? await box.locator('.msub').innerText() : '';
  return { next: lead ? { id: idOf(lead), minute: minuteOf(sub) } : null, text: await box.innerText() };
}

/** Every view read again, then held to the scenario's answer with the kit's tool. */
async function views(page) {
  return {
    today: habitsOnly(await todayAgenda(page)), routine: habitsOnly(await routineView(page)),
    timeline: habitsOnly(await timeline(page)), day: habitsOnly(await dayGrid(page)), week: habitsOnly(await weekGrid(page)),
    upNext: await upNext(page),
  };
}
function agree(label, v, attendues, prochaine) {
  for (const [name, list] of [['Timeline', v.timeline], ['Day', v.day], ['Week', v.week]]) {
    try {
      verifierAgenda({ attendues, prochaine, today: v.today, routine: v.routine, timeline: list, upNext: v.upNext.next });
      check(`${label}: Today, Routine, ${name} and Up next agree`, true);
    } catch (e) {
      check(`${label}: Today, Routine, ${name} and Up next agree`, false, { error: e.message, today: v.today, routine: v.routine, [name]: list, upNext: v.upNext.next });
    }
  }
}
/** A day with no timed habit left in it: the lists empty, said explicitly, and what comes next. */
function empty(label, v, prochaine) {
  const lists = { today: v.today, routine: v.routine, timeline: v.timeline, day: v.day, week: v.week };
  check(`${label}: no view lists the habit`, Object.values(lists).every(l => l.length === 0), lists);
  check(`${label}: Up next says what really comes next`, JSON.stringify(v.upNext.next) === JSON.stringify(prochaine), v.upNext);
}

async function device(browser, opts) {
  const { context, outside } = await isolatedContext(browser, opts);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  return { context, page, outside, errors };
}

// The app as before asks Google for its fonts and sign-in script; the bench refuses them like anything else, and
// WebKit's service worker reports the refused font as an error (the same in deliver.mjs).
const KNOWN = new Set(['fonts.googleapis.com', 'fonts.gstatic.com', 'accounts.google.com']);
const unknownHosts = list => [...new Set(list.map(u => new URL(u).host))].filter(h => !KNOWN.has(h));
const realErrors = list => list.filter(e => !/fonts\.googleapis\.com/.test(e));
const IPHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const MAC = { viewport: { width: 1440, height: 900 } };
const browsers = [];
const launch = async engine => { const b = await engine.launch(); browsers.push(b); return b; };
const proxy = async () => (await (await fetch(`${base}/__pilot/state`)).json()).proxy;

let server;
try {
  // ── 1. The day at 10:00, on both devices ─────────────────────────────────
  process.env.PILOT_SEED_FILE = dataset('plain');
  server = await startServer({ port: PORT, dist: DIST, now: TUESDAY });
  for (const [name, engine, opts] of [['iPhone', webkit, IPHONE], ['Mac', chromium, MAC]]) {
    await server.reset();
    const browser = await launch(engine);
    const d = await device(browser, opts);
    await openApp(d.page, server.base, TUESDAY);
    await d.page.waitForTimeout(2000);
    const v = await views(d.page);
    agree(`${name} at 10:00`, v, [STACK], STACK);
    if (name === 'iPhone') {
      // A tick in Today: still in the day, done; 21:00 comes next. The untick: 11:00 again.
      await section(d.page, 'Today');
      await d.page.getByRole('button', { name: /^Creatine \+ Vitamin D: Not done/ }).click();
      await d.page.waitForTimeout(600);
      agree('after the tick', await views(d.page), [STACK], EVENING);
      await section(d.page, 'Today');
      await d.page.getByRole('button', { name: 'Show completed (1)' }).click();
      await d.page.getByRole('button', { name: /^Creatine \+ Vitamin D: Done/ }).click();
      await d.page.waitForTimeout(600);
      agree('after the untick', await views(d.page), [STACK], STACK);

      // This week's "skip this occurrence": gone from the agenda everywhere, set aside in Routine.
      await week(d.page, 'Timeline');
      await d.page.locator('.ag-item', { hasText: 'Creatine + Vitamin D' }).locator('.ag-card').click();
      await d.page.getByText('Skip this occurrence').click();
      await d.page.getByRole('button', { name: 'Skip occurrence' }).click();
      await d.page.waitForTimeout(600);
      empty('after skipping today\'s occurrence in This week', await views(d.page), EVENING);
      check('and Routine shows it set aside', await asideInRoutine(d.page, 'Creatine + Vitamin D'));
      // A tap on it in Routine marks it done and brings it back to the day everywhere.
      await d.page.locator('.cin-tile', { has: d.page.locator('.cin-tile-title', { hasText: 'Creatine + Vitamin D' }) }).click();
      await d.page.waitForTimeout(600);
      agree('after the tap that brings it back, done', await views(d.page), [STACK], EVENING);
      await section(d.page, 'Today');
      await d.page.getByRole('button', { name: /^Show completed/ }).click();
      await d.page.getByRole('button', { name: /^Creatine \+ Vitamin D: Done/ }).click();
      await d.page.waitForTimeout(600);

      // A reload: the same answers (offline, on the Mac below: WebKit's offline reload is a harness artefact).
      await d.page.reload();
      await d.page.getByRole('navigation', { name: 'Sections' }).first().waitFor();
      await d.page.waitForTimeout(1500);
      agree('after a reload', await views(d.page), [STACK], STACK);

      // A filter: Routine hidden by its chip in This week. Its scope is said; Up next names what is shown.
      await week(d.page, 'Week');
      await d.page.locator('.cal-toggles').getByRole('button', { name: /^Routine/ }).click();
      await week(d.page, 'Timeline');
      const scope = await d.page.getByRole('note').filter({ hasText: 'hidden here by your filter' }).count();
      const box = await upNext(d.page);
      check('with Routine hidden by its chip: the Timeline says so', scope > 0);
      check('and Up next names only what is shown, saying what the filter hides', box.next === null && /Hidden by your filters: Routine/.test(box.text), box);
      check('and the Timeline lists no habit', habitsOnly(await timeline(d.page)).length === 0);
      await week(d.page, 'Week');
      await d.page.locator('.cal-toggles').getByRole('button', { name: /^Routine/ }).click();
      agree('with the filter off again', await views(d.page), [STACK], STACK);

      // Midnight: 23:59 nothing left; at 00:01 Wednesday's own occurrences, once each.
      await d.page.clock.setSystemTime(new Date('2026-12-22T22:59:00.000Z'));
      await d.page.reload();
      await d.page.getByRole('navigation', { name: 'Sections' }).first().waitFor();
      await d.page.waitForTimeout(1200);
      const late = await upNext(d.page);
      check('at 23:59 Up next has nothing left today', late.next === null && /Nothing else scheduled today/.test(late.text), late);
      // Two minutes later, past midnight, the screens left as they were: their minute clocks turn the day.
      await d.page.clock.setSystemTime(new Date('2026-12-22T23:01:00.000Z'));
      await d.page.waitForTimeout(62_000);
      const wed = await views(d.page);
      const WED = [STACK, { id: 'ra-cardio', minute: 720 }];
      try {
        verifierAgenda({ attendues: WED, prochaine: { id: 'ra-focus-session', minute: 525 }, today: wed.today, routine: wed.routine, timeline: wed.week, upNext: wed.upNext.next });
        verifierAgenda({ attendues: WED, prochaine: { id: 'ra-focus-session', minute: 525 }, today: wed.today, routine: wed.routine, timeline: wed.timeline, upNext: wed.upNext.next });
        check('past midnight, without a reload: Wednesday\'s occurrences once each, and its first activity next', true);
      } catch (e) { check('past midnight, without a reload: Wednesday\'s occurrences once each, and its first activity next', false, { error: e.message, ...wed }); }
      const p = await proxy();
      check('nothing sent to Todoist by looking at This week and its views', p.todoistCreates.length === 0, p);
    }
    if (name === 'Mac') {
      // Offline, after a reload: the same answers, from the device alone.
      await d.context.setOffline(true);
      await d.page.reload();
      await d.page.getByRole('navigation', { name: 'Sections' }).first().waitFor({ timeout: 15000 });
      await d.page.waitForTimeout(1500);
      agree('offline, after a reload (Mac)', await views(d.page), [STACK], STACK);
      await d.context.setOffline(false);
    }
    check(`${name}: no page error`, realErrors(d.errors).length === 0, d.errors);
    check(`${name}: nothing left this computer but the app's known asks, refused`, unknownHosts(d.outside).length === 0, d.outside);
    await browser.close();
  }
  await server.stop();

  // ── 2. A habit set aside in Routine (on the server before the device opens) ──────────────────────────────
  process.env.PILOT_SEED_FILE = dataset('aside', { aside: true });
  server = await startServer({ port: PORT, dist: DIST, now: TUESDAY });
  {
    const browser = await launch(webkit);
    const d = await device(browser, IPHONE);
    await openApp(d.page, server.base, TUESDAY);
    await d.page.waitForTimeout(2000);
    empty('a habit set aside in Routine', await views(d.page), EVENING);
    check('and Routine shows it set aside', await asideInRoutine(d.page, 'Creatine + Vitamin D'));
    await browser.close();
  }
  await server.stop();

  // ── 3. A Household appointment at 10:30 comes first; at 10:31 it is in progress and 11:00 is next ──────────
  process.env.PILOT_SEED_FILE = dataset('household', { household: 'https://calendar.example/household-early.ics' });
  server = await startServer({ port: PORT, dist: DIST, now: TUESDAY });
  for (const [name, engine, opts] of [['iPhone', webkit, IPHONE], ['Mac', chromium, MAC]]) {
    await server.reset();
    const browser = await launch(engine);
    const d = await device(browser, opts);
    await openApp(d.page, server.base, TUESDAY);
    await d.page.waitForTimeout(2500);
    const v = await views(d.page);
    agree(`${name} with a Household appointment at 10:30`, v, [STACK], PLUMBER);
    await d.page.clock.setSystemTime(new Date('2026-12-22T09:31:00.000Z'));
    await d.page.reload();
    await d.page.getByRole('navigation', { name: 'Sections' }).first().waitFor();
    await d.page.waitForTimeout(2500);
    agree(`${name} at 10:31, the appointment in progress`, await views(d.page), [STACK], STACK);
    check(`${name} (Household): no page error`, realErrors(d.errors).length === 0, d.errors);
    await browser.close();
  }
  await server.stop();

  // ── 4. The Sunday the clocks go forward in Paris (28 March 2027), 10:00 CEST ─────────────────────────────
  process.env.PILOT_SEED_FILE = dataset('dst');
  server = await startServer({ port: PORT, dist: DIST, now: '2027-03-28T08:00:00.000Z' });
  {
    const browser = await launch(webkit);
    const d = await device(browser, IPHONE);
    await openApp(d.page, server.base, '2027-03-28T08:00:00.000Z');
    await d.page.waitForTimeout(2000);
    agree('the day the clocks go forward, 10:00 CEST', await views(d.page), [STACK], STACK);
    check('(clock change) no page error', realErrors(d.errors).length === 0, d.errors);
    await browser.close();
  }
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false, e.message.split('\n').slice(0, 6).join(' | '));
  for (const [i, b] of browsers.entries()) for (const c of b.contexts()) for (const [j, p] of c.pages().entries()) await p.screenshot({ path: join(out, `agenda-failure-${i}-${j}.png`) }).catch(() => {});
}
for (const b of browsers) await b.close().catch(() => {});
await server?.stop();
done({ dist: DIST });
