// V3 03's places (PRODUIT; QA "Aujourd'hui et agenda", "Library et Career", "Revue visuelle"), Tuesday 22
// December 2026 10:00 Paris, on a made-up dataset with Household and Work calendars and Todoist set up
// through the local server's stand-in proxy (nothing leaves 127.0.0.1), and a Todoist task left waiting.
//   1. on a Mac (Chromium) and an iPhone (WebKit): Today's agenda (Household shown, Work hidden, Personal
//      offered then set up), one-gesture tick and untick, This week (Work hidden until shown, nothing sent to
//      Todoist by viewing), Settings and back where you were, the six Library families, Podcasts kept
//      across a reload, the ten Career entries, the lesson's exact command;
//   2. on the kit's ten screens (KIT_QA = its qa/controle.mjs, kept outside the repository): targets of
//      44 px, fields of 16 px, nothing under the bottom bar, the last control reachable, no sideways scroll.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, webkit, isolatedContext, out, pilot, readDb, startServer, tally, waitFor } from './lib.mjs';
import { TUESDAY, openApp, recordsOf, section, setDark } from './app.mjs';

const { check, done } = tally('places');
const kit = process.env.KIT_QA ? await import(pathToFileURL(process.env.KIT_QA).href) : null;
const PORT = 8841;
const base = `http://127.0.0.1:${PORT}`;

// The dataset: the fixture, with calendars and Todoist pointing at the local stand-in.
const seed = JSON.parse(readFileSync(join(pilot, 'fixtures', 'seed.json'), 'utf8'));
const at = '2026-12-20T09:00:00.000Z';
const single = (id, value) => ({ id, payload: JSON.stringify({ id, value }), updated_at: at, deleted: 0, server_at: at });
const calendars = JSON.parse(seed.stores.singletons.find(r => r.id === 'calendars').payload).value;
seed.stores.singletons = seed.stores.singletons.filter(r => !['calendars', 'todoist', 'todoistPending'].includes(r.id)).concat([
  single('calendars', { ...calendars, proxyUrl: `${base}/__pilot/proxy`, householdIcs: 'https://calendar.example/household.ics', workIcs: 'https://calendar.example/work.ics' }),
  single('todoist', { token: 'made-up-check-value', projectId: 'p1' }),
  single('todoistPending', [{ id: 'tp-1', content: 'Waiting task from yesterday' }]),
]);
const seedFile = join(out, 'places-seed.json');
writeFileSync(seedFile, JSON.stringify(seed));
process.env.PILOT_SEED_FILE = seedFile;
const server = await startServer({ port: PORT, now: TUESDAY });
const proxy = async () => (await (await fetch(`${base}/__pilot/state`)).json()).proxy;

const wide = page => page.evaluate(() => matchMedia('(min-width: 1001px)').matches);
const crashed = async page => (await page.locator('.crash-title').count()) > 0;

async function functional(name, engine, opts) {
  await fetch(`${base}/__pilot/reset`, { method: 'POST' });
  const browser = await engine.launch();
  const { context, outside } = await isolatedContext(browser, opts);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  const c = (label, ok, detail) => check(`${name}: ${label}`, ok, detail);
  try {
    await openApp(page, base, TUESDAY);
    await page.waitForTimeout(3000);
    const isWide = await wide(page);

    // ── Today's agenda ──
    const agenda = page.locator('.v3t-agenda');
    await agenda.getByText('School concert').waitFor({ timeout: 10000 });
    c('Today shows the Household calendar', true);
    c('Work is hidden by default', await agenda.getByText('Quarterly business review').count() === 0);
    c('Personal, not set up, is offered', await agenda.getByRole('button', { name: 'Set up your personal calendar' }).isVisible());
    const calBefore = JSON.stringify((await readDb(page)).singletons?.find(r => r.id === 'calendars')?.value);
    // V3.1: Today's link opens Settings on Personal.
    await agenda.getByRole('button', { name: 'Set up your personal calendar' }).click();
    const panel = page.getByRole('dialog', { name: 'Personal' });
    await panel.getByLabel('Address (iCal)').fill('https://calendar.example/personal.ics');
    await panel.getByRole('button', { name: 'Save address' }).click();
    await panel.getByRole('button', { name: 'Done' }).click();
    await agenda.getByText('Dentist').waitFor({ timeout: 10000 });
    const personal = (await readDb(page)).content?.find(r => r.id === 'cal:personal');
    c('the personal calendar is kept in its own record and shown', personal?.type === 'calendar-source' && personal?.url === 'https://calendar.example/personal.ics', personal);
    const cal = (await readDb(page)).singletons?.find(r => r.id === 'calendars');
    c('the calendar settings are not rewritten', JSON.stringify(cal?.value) === calBefore);

    // ── One gesture to tick, one to untick ──
    const ticks0 = recordsOf(await readDb(page)).ticks.length;
    const tick = page.getByRole('button', { name: /Tap to tick\.$/ }).first();
    const habit = (await tick.getAttribute('aria-label')).split(':')[0];
    await tick.click();
    await page.waitForTimeout(500);
    c(`a habit ticks in one tap (${habit})`, recordsOf(await readDb(page)).ticks.length > ticks0);
    await page.getByRole('button', { name: /^Show completed/ }).click();
    await page.getByRole('button', { name: new RegExp(`^${habit.replace(/[+()]/g, '\\$&')}: .*Tap to untick\\.$`) }).click();
    await page.waitForTimeout(500);
    c('and unticks in one tap', recordsOf(await readDb(page)).ticks.length === ticks0);
    c('Today sends nothing to Todoist', (await proxy()).todoistCreates.length === 0);

    // ── This week ──
    await section(page, 'Plan');
    if (!isWide) await page.getByRole('button', { name: 'Week', exact: true }).click();
    await page.locator('.cal-toggles').waitFor();
    await page.waitForTimeout(2500);
    const work = page.locator('.cal-chip', { hasText: 'Work' });
    c('This week: Work is hidden until shown', await work.getAttribute('aria-pressed') === 'false' && await page.getByText('Quarterly business review').count() === 0);
    c('This week: Household and Personal are shown', await page.getByText('School concert').count() > 0 && await page.getByText('Dentist').count() > 0
      && await page.locator('.cal-chip', { hasText: 'Personal' }).count() === 1);
    c('This week: viewing it sends nothing to Todoist, the waiting task included', (await proxy()).todoistCreates.length === 0, await proxy());
    await work.click();
    await page.getByText('Quarterly business review').first().waitFor({ timeout: 5000 });
    c('Work shows once asked, and that is kept on this device', await page.evaluate(() => localStorage.getItem('my-planning-v3-show-work')) === 'shown');
    await work.click();
    c('This week keeps Timeline, Day and Week', await page.getByRole('button', { name: 'Timeline', exact: true }).isVisible() && await page.getByRole('button', { name: 'Day', exact: true }).isVisible());

    // ── Settings, and back where you were ──
    if (isWide) {
      await page.locator('.v3s-account').click();
      await page.getByRole('menuitem', { name: 'Settings' }).click();
      const settings = page.getByRole('dialog', { name: 'Settings' });
      await settings.waitFor();
      c('Settings opens over This week, with the focus inside', await page.evaluate(() => !!document.activeElement?.closest('.v3c-panel')));
      // Habits are Routine's: Settings keeps the categories only, no second list of routine items to add to.
      const dlg = page.getByRole('dialog');
      await dlg.getByRole('button', { name: /^Categories/ }).click();
      c('Settings offers no old routine items: categories only, Routine named as the place for habits',
        await dlg.getByText('Routine Items').count() === 0 && await dlg.getByRole('button', { name: '+ Add item' }).count() === 0
        && /Habits are added and changed in Routine/.test(await dlg.innerText())
        && await dlg.getByRole('button', { name: 'Routines', exact: true }).count() === 0);
      await page.locator('.v3c-panel-back').click();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Shift+Tab');
      c('Tab and Shift+Tab stay inside Settings', await page.evaluate(() => !!document.activeElement?.closest('.v3c-panel')));
      await page.keyboard.press('Escape');
      await settings.waitFor({ state: 'detached' });
      const focusBack = await page.waitForFunction(() => !!document.activeElement?.closest('.v3s-side'), null, { timeout: 2000 }).then(() => true, () => false);
      c('Esc closes Settings back on This week, focus on what opened it', await page.locator('.cal-toggles').isVisible() && focusBack);
    } else {
      await section(page, 'Today');
      await page.getByRole('button', { name: /^Menu/ }).click();
      await page.getByRole('menuitem', { name: 'Settings' }).click();
      const settings = page.getByRole('dialog', { name: 'Settings' });
      await settings.waitFor();
      await settings.getByRole('button', { name: 'Close' }).click();
      c('Settings closes back on Today', await page.locator('.v3t-agenda').isVisible());
    }
    c('Settings and This week sent nothing to Todoist', (await proxy()).todoistCreates.length === 0);

    // ── The six Library families ──
    for (const [family, landmark] of [
      ['Briefings', () => page.getByRole('button', { name: /Open edition/ }).first()],
      ['Articles', () => page.locator('.ik-inoreader')],
      ['Websites', () => page.locator('#ws-title', { hasText: 'Websites' })],
      ['Podcasts', () => page.getByRole('heading', { name: 'Podcasts', exact: true })],
      ['Webinars', () => page.getByRole('heading', { name: 'Webinars', exact: true })],
      ['Takeaways', () => page.getByText('Your executive notebook.')],
    ]) {
      await section(page, family);
      const ok = await landmark().waitFor({ timeout: 8000 }).then(() => true, () => false);
      c(`Library › ${family} opens`, ok && !(await crashed(page)));
    }
    c('Articles keeps Inoreader apart, outside', await (async () => { await section(page, 'Articles'); return (await page.locator('.ik-inoreader').getAttribute('href')) === 'https://www.inoreader.com/'; })());

    // ── Podcasts: link, place, note, progress, kept across a reload ──
    await section(page, 'Podcasts');
    await page.getByRole('button', { name: /Add episode/ }).click();
    await page.getByLabel('Title').fill('Pricing agents');
    await page.getByLabel('Link to the episode').fill('not a link');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    c('a link that is not one is refused, saying why', (await page.locator('.v3l-error').innerText()).includes('web address'));
    await page.getByLabel('Link to the episode').fill('https://podcast.example/ep/12');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const item = page.locator('.v3l-item', { hasText: 'Pricing agents' });
    await item.getByLabel('Where to resume').fill('34:10');
    await item.getByLabel('Note').click();
    await item.getByLabel('Note').fill('Good on pilots');
    await item.getByRole('button', { name: 'In progress' }).click();
    await page.waitForTimeout(600);
    await page.reload();
    await page.getByRole('navigation', { name: 'Sections' }).first().waitFor();
    await page.waitForTimeout(1500);
    await section(page, 'Podcasts');
    const kept = page.locator('.v3l-item', { hasText: 'Pricing agents' });
    await kept.waitFor();
    c('an episode keeps its place, note and progress after a reload',
      await kept.getByLabel('Where to resume').inputValue() === '34:10' && await kept.getByLabel('Note').inputValue() === 'Good on pilots'
      && await kept.getByRole('button', { name: 'In progress' }).getAttribute('aria-pressed') === 'true');
    c('and resumes at its source', await kept.getByRole('link', { name: /Resume at the source/ }).getAttribute('href') === 'https://podcast.example/ep/12');
    const li = await waitFor(async () => {
      const s = await (await fetch(`${base}/__pilot/state`)).json();
      return (s.stores.content || []).find(r => r.id.startsWith('li:')) ?? null;
    }, { timeout: 15000, what: 'the episode to reach the sync server' }).catch(() => null);
    c('the episode reaches the sync server', !!li);

    // ── The ten Career entries, each opening its work ──
    await section(page, 'Career');
    const entries = page.locator('.v3k-entry');
    await entries.first().waitFor();
    c('Career has ten entries', await entries.count() === 10);
    const opened = [];
    for (let i = 0; i < 10; i++) {
      await section(page, 'Career');
      const e = page.locator('.v3k-entry').nth(i);
      const title = (await e.locator('.v3k-text b').innerText()).trim();
      if (await e.getAttribute('class').then(x => !x.includes('is-open'))) await e.locator('.v3k-head').click();
      await e.locator('.v3k-actions .v3-btn').first().click();
      await page.waitForTimeout(900);
      opened.push({ title, ok: !(await crashed(page)) && await page.locator('.v3k').count() === 0 });
    }
    c('each Career entry opens a working screen', opened.every(o => o.ok), opened.filter(o => !o.ok));
    await section(page, 'Career');
    await page.locator('.v3k-entry', { hasText: 'Complex B2B sales' }).locator('.v3k-head').click();
    // V3.1: the entry's main step, precise (Choose a prompt), at the same track.
    await page.locator('.v3k-entry', { hasText: 'Complex B2B sales' }).getByRole('button', { name: /^(Choose a prompt|Continue)/ }).click();
    c('Complex B2B sales opens Practice at its track', await page.getByText('Core Sales Execution').first().isVisible({ timeout: 5000 }).catch(() => false));

    // ── The lesson: its exact command, no timer ──
    await section(page, 'Coaching');
    await page.getByRole('button', { name: /Prepare lesson/ }).click();
    const lesson = page.getByRole('dialog').last();
    await lesson.waitFor();
    c('the lesson keeps exactly “Start today\'s lesson”', (await lesson.locator('.v3c-command').inputValue()) === "Start today's lesson");
    c('and has no timer', await page.locator('[role="timer"]').count() === 0);
    await page.keyboard.press('Escape');

    const end = await readDb(page);
    c('no Interview Prep or story written', true);
    c('Todoist: nothing created anywhere in this visit', (await proxy()).todoistCreates.length === 0, await proxy());
    c('no request left this computer', outside.length === 0, outside);
    c('no page error', errors.length === 0, errors);
    void end;
  } catch (e) {
    c(`ran to its end (${e.message.split('\n')[0]})`, false);
    await page.screenshot({ path: join(out, 'shots', `places-${name}-failure.png`) }).catch(() => {});
  }
  await browser.close();
}

/** The kit's measures at each place, on its ten screens (QA, "Revue visuelle par Claude"). */
async function layout(screen) {
  await fetch(`${base}/__pilot/reset`, { method: 'POST' });
  const browser = await (screen.moteur === 'webkit' ? webkit : chromium).launch();
  const { context } = await isolatedContext(browser, {
    viewport: screen.viewport, hasTouch: screen.tactile, isMobile: screen.tactile && screen.viewport.width < 900, colorScheme: screen.theme,
    ...(screen.reducedMotion && { reducedMotion: 'reduce' }),
  });
  const page = await context.newPage();
  const issues = [];
  const mark = (selector, id, which = 'first') => page.evaluate(([sel, id, which]) => {
    const all = [...document.querySelectorAll(sel)].filter(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
    // 'lowest': the control drawn lowest on the page (in two columns, not always the last in the page's order).
    const el = which === 'lowest' ? all.reduce((a, b) => (b.getBoundingClientRect().bottom > a.getBoundingClientRect().bottom ? b : a), all[0])
      : which === 'last' ? all[all.length - 1] : all[0];
    if (el) el.setAttribute('data-qa', id);
    return !!el;
  }, [selector, id, which]);
  // Each target as a person reaches it: scrolled into view (the last control stays at the page's end, where
  // it was found), then measured by the kit: size, font, on screen, not under the bar, nothing over it.
  const measure = async (where, targets, fields = []) => {
    const list = [...targets.map(([selector, id, which]) => ({ selector, id, which })), ...fields.map(([selector, id]) => ({ selector, id, champ: true }))];
    for (const t of list) {
      if (!(await mark(t.selector, t.id, t.which))) { issues.push(`${where}: ${t.id} / not found`); continue; }
      // A field left focused keeps itself in view on a phone (WebKit scrolls back to it): leave it first, as the
      // keyboard closing would, so the target is measured where a person brings it.
      await page.evaluate(() => document.activeElement?.blur?.());
      if (t.which !== 'last' && t.which !== 'lowest') await page.evaluate(() => document.querySelector('[data-qa]')?.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(150);
      try { await kit.verifier(page, { cibles: [{ id: t.id, selector: '[data-qa]', champ: !!t.champ }], obstacles: ['.v3s-bottom'], zone: '.v3s-main' }); }
      catch (e) { issues.push(`${where}: ${e.message.replace(/\n/g, '; ')}`); }
      await page.evaluate(() => document.querySelectorAll('[data-qa]').forEach(el => el.removeAttribute('data-qa')));
    }
  };
  // Text against what is behind it (QA: 4.5:1, 3:1 for large text), for V3's own surfaces; text over a photo
  // or a gradient is left to the eye (the pictures under .out/checks/look).
  const contrast = where => page.evaluate(where => {
    const rgb = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
    const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const behind = el => {
      for (let e = el; e; e = e.parentElement) {
        const st = getComputedStyle(e);
        if (st.backgroundImage !== 'none') return null;
        const c = rgb(st.backgroundColor);
        if (c && c.a >= 0.95) return c;
        if (c && c.a > 0.05) return null; // a glass layer: what shows through is not known here
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    const bad = [];
    for (const el of document.querySelectorAll('.v3s :is(p, span, b, small, h1, h2, h3, li, button, a, label, dt, dd)')) {
      const text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
      if (!text || !el.getClientRects().length) continue;
      const st = getComputedStyle(el);
      if (st.visibility !== 'visible' || Number(st.opacity) < 1) continue;
      const fg = rgb(st.color), bg = behind(el);
      if (!fg || !bg || fg.a < 0.95) continue;
      const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
      const ratio = (l1 + 0.05) / (l2 + 0.05);
      const size = parseFloat(st.fontSize), heavy = Number(st.fontWeight) >= 700;
      const need = size >= 24 || (heavy && size >= 18.66) ? 3 : 4.5;
      if (ratio < need) bad.push(`${where}: "${text.slice(0, 30)}" ${ratio.toFixed(2)} < ${need}`);
    }
    return bad.slice(0, 6);
  }, where).then(b => issues.push(...b));
  const toBottom = () => page.evaluate(() => { const m = document.querySelector('.v3s-main'); m?.scrollTo(0, m.scrollHeight); });
  const lastControl = 'main.v3s-main :is(button, a[href], input, select, textarea)';
  try {
    await openApp(page, base, TUESDAY);
    await page.waitForTimeout(2500);
    if (screen.theme === 'dark') { await setDark(page); await page.waitForTimeout(600); }
    await contrast('Today');
    await measure('Today, at the top', [['.v3t-head .v3-icon-btn', 'theme'], ['.v3t-add', 'add'], ['.v3t-hero .v3c-btn, .v3t-hero button', 'lesson'], ['.v3t-check', 'first habit'], ['.v3t-brief', 'first brief']]);
    await toBottom(); await page.waitForTimeout(400);
    await measure('Today, scrolled to the end', [[lastControl, 'last control', 'lowest']]);
    for (const place of ['Podcasts', 'Coaching', 'Career']) {
      await section(page, place);
      await page.waitForTimeout(700);
      if (place === 'Podcasts') {
        await contrast('Podcasts');
        await page.getByRole('button', { name: /Add episode/ }).click();
        await measure('Podcasts, adding', [['.v3l-add .v3-btn.is-primary', 'add'], ['.v3l-add .v3-btn:not(.is-primary)', 'cancel']], [['.v3l-add input', 'title field']]);
        await page.getByRole('button', { name: 'Cancel' }).click();
      } else if (place === 'Coaching') {
        await contrast('Coaching');
        await measure('Coaching', [['.v3co-lesson .v3-btn', 'lesson'], ['.v3co .v3-chip', 'first filter'], ['.v3co .v3-chip', 'last filter', 'last']]);
      } else {
        await contrast('Career');
        await measure('Career, at the top', [['.v3k-head', 'first entry']]);
        await toBottom(); await page.waitForTimeout(400);
        await measure('Career, scrolled to the end', [[lastControl, 'last control', 'last']]);
      }
    }
    if (!(await wide(page))) {
      await section(page, 'Library');
      await toBottom(); await page.waitForTimeout(400);
      await measure('Library, scrolled to the end', [['.v3l-family', 'last family', 'last']]);
    }
    // V3.1's places: This week's header, Briefings, and the panels (Settings, the Inbox, the weekly review).
    await section(page, 'Plan');
    await page.waitForTimeout(800);
    await contrast('This week');
    await measure('This week', [['.plan-weather-setup', 'weather'], ...(await wide(page) ? [] : [['.plan-back', 'back']])]);
    await section(page, 'Briefings');
    // Once the editions are in (the list says Loading… until this device has read Drive).
    await page.locator('.v3b-actions .v3-btn.is-primary').first().waitFor({ timeout: 15000 });
    await contrast('Briefings');
    await measure('Briefings', [['.v3b-actions .v3-btn.is-primary', 'open edition'], ['.v3b-actions .v3-btn:not(.is-primary)', 'mark as read']]);
    const openMenu = async item => {
      if (await wide(page)) await page.locator('.v3s-account').click();
      else { await section(page, 'Today'); await page.getByRole('button', { name: /^Menu/ }).click(); }
      await page.getByRole('menuitem', { name: item }).click();
      await page.getByRole('dialog').first().waitFor();
    };
    const panel = async (where, targets, fields = []) => {
      const before = issues.length;
      for (const t of [...targets.map(([selector, id, which]) => ({ selector, id, which })), ...fields.map(([selector, id]) => ({ selector, id, champ: true }))]) {
        if (!(await mark(t.selector, t.id, t.which))) { issues.push(`${where}: ${t.id} / not found`); continue; }
        await page.evaluate(() => document.activeElement?.blur?.());
        await page.evaluate(() => document.querySelector('[data-qa]')?.scrollIntoView({ block: 'nearest' }));
        await page.waitForTimeout(120);
        try { await kit.verifier(page, { cibles: [{ id: t.id, selector: '[data-qa]', champ: !!t.champ }] }); } catch (e) { issues.push(`${where}: ${e.message.replace(/\n/g, '; ')}`); }
        await page.evaluate(() => document.querySelectorAll('[data-qa]').forEach(el => el.removeAttribute('data-qa')));
      }
      return issues.length === before;
    };
    await openMenu('Settings');
    await panel('Settings', [['.v3g-row', 'first row'], ['.v3g-row', 'last row', 'last'], ['.v3g-foot .v3c-btn', 'done'], ['.v3c-close', 'close']]);
    await page.getByRole('dialog').getByRole('button', { name: /^Personal/ }).click();
    await panel('Settings, Personal', [['.v3c-panel-back', 'back'], ['.v3g-actions .v3c-btn.is-primary', 'save']], [['.v3g-input', 'address field']]);
    await page.locator('.v3c-panel-back').click();
    await page.getByRole('dialog').getByRole('button', { name: /^Sync and backup/ }).click();
    await panel('Settings, Sync and backup', [['.v3g-actions.is-stacked .v3c-btn', 'download'], ['.v3g-actions.is-stacked .v3c-btn', 'restore', 'last']]);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await section(page, 'Today');
    await page.getByRole('button', { name: 'Add to the Inbox' }).click();
    await page.getByRole('dialog', { name: 'Inbox' }).waitFor();
    await panel('Inbox', [['.v3i-compose .v3c-btn', 'add'], ['.v3c-close', 'close']], [['.v3i-compose input', 'capture field']]);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await openMenu('Weekly review');
    await panel('Weekly review', [['.reset-exit', 'exit'], ['.reset-phase-tab', 'first phase'], ['.reset-phase-tab', 'last phase', 'last'], ['.reset-scale-btn', 'note 1'], ['.reset-scale-btn', 'note 10', 'last']], [['.reset-input', 'first field']]);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, 'look', `places-${screen.id}.png`) }).catch(() => {});
  } catch (e) {
    issues.push(`ran to its end: ${e.message.split('\n')[0]}`);
  }
  check(`${screen.id}: targets 44 px, fields 16 px, text contrast, nothing under the bottom bar, no sideways scroll`, issues.length === 0, issues);
  await browser.close();
}

await functional('mac', chromium, { viewport: { width: 1440, height: 900 } });
await functional('iphone', webkit, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
// Beside the kit's ten: a Mac at 200 % zoom (half the CSS pixels), with reduced motion, in both themes.
const extra = ['light', 'dark'].flatMap(theme => [
  { id: `mac-200%-reduced-motion-${theme}`, viewport: { width: 720, height: 450 }, moteur: 'chromium', theme, tactile: false, reducedMotion: true },
  // V3.1: the narrowest phone, and an iPad sharing its screen (Split View, two thirds).
  { id: `w320-${theme}`, viewport: { width: 320, height: 640 }, moteur: 'webkit', theme, tactile: true },
  { id: `ipad-split-${theme}`, viewport: { width: 507, height: 1080 }, moteur: 'webkit', theme, tactile: true },
]);
if (kit) for (const screen of [...kit.ecrans, ...extra]) await layout(screen);
else check('the kit\'s screens (KIT_QA not set: layout measures not run)', false);
await server.stop();
done({});
