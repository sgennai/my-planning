// V3 03, the shortcut (PRODUIT "Coaching", point 1; QA "Coaching" and "Mémoire"), on a Mac-sized Chromium,
// Tuesday 22 December 2026 10:00 Paris: Today → the brief → Keep a takeaway → ChatGPT drill from the reader
// (no Takeaways, no Use in conversation) → the drill's own role → Copy → Open project → Log my return → Save,
// back in the reader where you were. Then the minimal case, and Coaching: every correction findable, with
// its retest date, after its takeaway is removed, unlinked, archived, one deleted, and a reload; visiting
// writes nothing. Each gesture is counted against the pilot's 13 / 3 / 1.
import { join } from 'node:path';
import { chromium, diffDb, isolatedContext, out, readDb, startServer, tally, waitFor } from './lib.mjs';
import { CHALLENGE_MESSAGE, CORRECTION, EDITION, INTERVIEW, PROJECT_LINK, TUESDAY, gestures, keep, openApp, recordsOf, section, toTakeaways } from './app.mjs';

const { check, done } = tally('shortcut');
const server = await startServer({ port: 8821, now: TUESDAY });
const browser = await chromium.launch();
const { context, outside } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const dialogs = [];
page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
const full = gestures();
const minimal = gestures();
const kitOf = db => (db.content || []).filter(r => r.id?.startsWith('kr:'));
const count = g => ({ taps: g.list.filter(x => x.kind === 'tap').length, choices: g.list.filter(x => x.kind === 'choice').length, typing: g.list.filter(x => x.kind === 'typing').length });

try {
  await openApp(page, server.base, TUESDAY);
  await page.waitForTimeout(3000);
  const s0 = await readDb(page);

  // ── The full case, from Today ────────────────────────────────────────────
  await page.locator('.v3t-brief').filter({ hasText: 'AI Challenge' }).click();
  full.add('Today › Daily briefings › AI Challenge');
  await page.getByRole('heading', { name: EDITION }).waitFor();
  check('Today opens the day\'s AI Challenge edition in one tap', true);
  await page.waitForTimeout(1200);
  check('opening it from Today marks nothing read', recordsOf(await readDb(page)).readMarks.length === 0);

  await keep(page, 'question for a cfo');
  full.add('Keep a takeaway');
  const bar = page.getByRole('region', { name: 'Kept in Takeaways' });
  await bar.waitFor();
  check('after Keep a takeaway the reader offers ChatGPT drill and View takeaway, and stays the reader',
    await bar.getByRole('button', { name: 'ChatGPT drill' }).isVisible() && await bar.getByRole('button', { name: 'View takeaway' }).isVisible()
    && await page.getByRole('heading', { name: EDITION }).isVisible());
  const scrollBefore = await page.evaluate(() => document.querySelector('.intel-reader')?.scrollTop ?? window.scrollY);
  // Where you were: the question you kept, where it stands on the screen. (V3.1: the kept panel sits under that
  // question, in the text; when it goes the page reflows, so the scroll offset alone no longer says the place.)
  const placeOf = () => page.evaluate(() => {
    const q = [...document.querySelectorAll('.memo-question')].find(x => /question for a cfo/i.test(x.textContent || ''));
    return q ? Math.round(q.getBoundingClientRect().top) : null;
  });
  // Measured once the reader has settled with the kept panel in sight: where you are when you press the drill.
  await page.waitForTimeout(400);
  const placeBefore = await placeOf();
  const kit0 = kitOf(await readDb(page));

  await bar.getByRole('button', { name: 'ChatGPT drill' }).click();
  full.add('ChatGPT drill (reader)');
  const drill = page.getByRole('dialog', { name: 'ChatGPT drill' });
  await drill.waitFor();
  check('the drill opens over the reader, Takeaways not opened', await page.getByRole('heading', { name: EDITION }).count() === 1 && await page.getByText('Your executive notebook.').count() === 0);
  const role = drill.getByLabel('Drill role');
  const message = drill.getByLabel('Message for ChatGPT');
  await role.selectOption('challenge');
  full.add('Drill role: Challenge', 'choice');
  check('the drill\'s role gives the contract\'s message for a challenge', (await message.inputValue()) === CHALLENGE_MESSAGE, await message.inputValue());

  // The text you edit stays yours when the role changes (verification, not counted).
  await message.fill(`${CHALLENGE_MESSAGE} Keep it short.`);
  await role.selectOption('opening');
  check('changing the role keeps the edited text', (await message.inputValue()) === `${CHALLENGE_MESSAGE} Keep it short.`);
  check('and offers the new role\'s text, one choice away', await drill.getByRole('button', { name: 'Use the Opening text instead' }).isVisible());
  await role.selectOption('challenge');
  await drill.getByRole('button', { name: 'Use the Challenge text instead' }).click();
  check('the role\'s text comes back only when chosen', (await message.inputValue()) === CHALLENGE_MESSAGE);
  check('the meeting kit is untouched by the drill\'s role', JSON.stringify(kitOf(await readDb(page))) === JSON.stringify(kit0));
  check('where it comes from is added only by choice', !(await message.inputValue()).includes('Context:') && await drill.getByRole('button', { name: 'Add where it comes from' }).isVisible());

  await drill.getByRole('button', { name: 'Copy prompt' }).click();
  full.add('Copy prompt');
  check('Copy prompt copies the text shown', await page.evaluate(() => navigator.clipboard.readText()) === CHALLENGE_MESSAGE);
  await drill.getByRole('button', { name: 'Open project' }).click();
  await drill.getByLabel('Project link').fill(PROJECT_LINK);
  await drill.getByRole('button', { name: 'Save link' }).click();
  const [sim] = await Promise.all([page.waitForEvent('popup'), drill.getByRole('button', { name: 'Open project' }).click()]);
  full.add('Open project');
  await sim.waitForLoadState();
  check('Open project opens the local simulation in the check, never the address', new URL(sim.url()).pathname === '/__pilot/simulation');
  await Promise.all([sim.waitForEvent('close').catch(() => {}), sim.getByRole('button', { name: 'Back to My Planning' }).click()]);
  full.add('Back to My Planning (simulation)');

  await drill.getByRole('button', { name: /Log my return/ }).click();
  full.add('Log my return');
  const ret = page.getByRole('dialog', { name: 'Log my return' });
  await ret.getByLabel('One correction to keep').fill(CORRECTION);
  full.add('One correction to keep', 'typing');
  await ret.getByLabel(/Retest date/).fill('2027-01-08');
  full.add('Retest date', 'choice');
  await ret.getByLabel('Link to Interview Prep').check();
  full.add('Link to Interview Prep');
  await ret.getByLabel('Interview Prep question or story').selectOption({ label: `Question / ${INTERVIEW}` });
  full.add(`Question / ${INTERVIEW}`, 'choice');
  await ret.getByRole('button', { name: /Save note/ }).dblclick();
  full.add('Save note (double click)');
  await ret.waitFor({ state: 'detached' });
  await page.waitForTimeout(700);
  const s1 = await readDb(page);
  const c1 = recordsOf(s1).corrections;
  check('a double click keeps one correction, with its retest date and Interview Prep link',
    c1.length === 1 && c1[0].retestOn === '2027-01-08' && c1[0].interview?.id === 'pq-pilot-scale' && c1[0].role === 'challenge', c1);
  const placeAfter = await placeOf();
  check('the drill closes back to the reader, where you were',
    await page.getByRole('heading', { name: EDITION }).isVisible() && placeBefore !== null && placeAfter !== null && Math.abs(placeAfter - placeBefore) < 80,
    { placeBefore, placeAfter, scrollBefore, scrollAfter: await page.evaluate(() => document.querySelector('.intel-reader')?.scrollTop ?? window.scrollY) });
  await page.screenshot({ path: join(out, 'shortcut-after-drill.png') }).catch(() => {});
  check('the second click of the double click did nothing behind the panel', await page.getByText('Your executive notebook.').count() === 0);
  const fullCount = count(full);
  check(`the shortcut saves at least Takeaways and Use in conversation (${fullCount.taps} taps against 13)`, fullCount.taps <= 11 && fullCount.choices === 3 && fullCount.typing === 1, fullCount);

  // ── The minimal case: keep, drill, copy, open, return, one correction ────
  await keep(page, 'follow-up question');
  minimal.add('Keep a takeaway');
  await bar.getByRole('button', { name: 'ChatGPT drill' }).click();
  minimal.add('ChatGPT drill (reader)');
  await drill.getByRole('button', { name: 'Copy prompt' }).click();
  minimal.add('Copy prompt');
  const [sim2] = await Promise.all([page.waitForEvent('popup'), drill.getByRole('button', { name: 'Open project' }).click()]);
  minimal.add('Open project');
  await sim2.waitForLoadState();
  await Promise.all([sim2.waitForEvent('close').catch(() => {}), sim2.getByRole('button', { name: 'Back to My Planning' }).click()]);
  minimal.add('Back to My Planning (simulation)');
  await drill.getByRole('button', { name: /Log my return/ }).click();
  minimal.add('Log my return');
  await ret.getByLabel('One correction to keep').fill('Name the owner before the number.');
  minimal.add('One correction to keep', 'typing');
  await ret.getByRole('button', { name: /Save note/ }).click();
  minimal.add('Save note');
  await ret.waitFor({ state: 'detached' });
  await page.waitForTimeout(500);
  check('the minimal case keeps a second correction, with no date and no link',
    recordsOf(await readDb(page)).corrections.filter(c => c.retestOn === null && c.interview === null).length === 1);

  // ── Coaching: everything findable, and visiting writes nothing ───────────
  const idle0 = await readDb(page);
  await page.waitForTimeout(2500);
  const beforeVisit = await readDb(page);
  const idle = diffDb(idle0, beforeVisit);
  await section(page, 'Coaching');
  await page.getByRole('heading', { name: 'Corrections' }).waitFor();
  await page.waitForTimeout(800);
  const cards = page.locator('.v3co-card');
  check('Coaching lists both corrections', await cards.count() === 2);
  check('with the chosen retest date', (await page.locator('.v3co-retest').allInnerTexts()).some(t => t.includes('Friday, 8 January 2027')));
  await page.getByRole('button', { name: 'To retest' }).click();
  check('To retest shows the dated one only', await cards.count() === 1);
  await page.getByRole('button', { name: 'All', exact: true }).click();
  const visit = diffDb(beforeVisit, await readDb(page));
  check('visiting Coaching and filtering writes nothing', JSON.stringify(visit) === '{}', { visit, idleBefore: idle });

  // From Coaching back to the brief, at the question's section; consulting writes nothing.
  const readingBefore = JSON.stringify(recordsOf(await readDb(page)).reading);
  await cards.filter({ hasText: CORRECTION }).getByRole('button', { name: 'Back to section' }).click();
  await page.getByRole('heading', { name: EDITION }).waitFor();
  await page.waitForTimeout(1800);
  const top = await page.evaluate(() => {
    const h = document.getElementById('intel-executive-discovery-questions');
    return h ? Math.round(h.getBoundingClientRect().top) : null;
  });
  check('Coaching\'s Back to section opens the brief at the question\'s section', top !== null && top > 40 && top < 420, top);
  check('and writes no reading place', JSON.stringify(recordsOf(await readDb(page)).reading) === readingBefore);
  await section(page, 'Coaching');
  await page.getByRole('heading', { name: 'Corrections' }).waitFor();

  // The takeaway removed: the correction stays, and the question said so.
  await section(page, 'Takeaways');
  await page.getByText('Your executive notebook.').waitFor();
  check('Takeaways has a With corrections filter', await page.getByRole('button', { name: 'With corrections' }).isVisible());
  await page.getByRole('button', { name: 'With corrections' }).click();
  check('With corrections shows the two takeaways drilled', await page.locator('.tk-entry').count() === 2);
  await page.getByRole('button', { name: 'With corrections' }).click();
  await page.locator('.tk-entry').filter({ hasText: 'How does cost per resolution change' }).click();
  await page.getByRole('tab', { name: 'My notebook' }).click();
  await page.getByRole('button', { name: /^Remove from Takeaways: .*How does cost per resolution/ }).click();
  await page.waitForTimeout(600);
  check('removing a takeaway says its correction stays in Coaching', dialogs.some(d => /correction stays in Coaching/.test(d)), dialogs);
  await section(page, 'Coaching');
  await page.getByRole('heading', { name: 'Corrections' }).waitFor();
  check('its correction is still in Coaching, saying the takeaway went', await cards.count() === 2 && await page.getByText('Its takeaway is no longer in Takeaways').isVisible());

  // Unlink, archive, delete: three different things.
  const dated = cards.filter({ hasText: CORRECTION });
  await dated.getByRole('button', { name: 'Unlink from Interview Prep' }).click();
  await page.waitForTimeout(400);
  check('unlinking keeps the correction and adds a version', await dated.getByRole('button', { name: 'Earlier versions (1)' }).isVisible() && !(await dated.innerText()).includes('Interview Prep ·'));
  await dated.getByRole('button', { name: 'Archive' }).click();
  await page.waitForTimeout(400);
  check('archiving takes it out of All', await cards.count() === 1);
  await page.getByRole('button', { name: 'Archived' }).click();
  check('and into Archived, with its history', await cards.count() === 1 && await cards.first().getByRole('button', { name: 'Earlier versions (2)' }).isVisible());
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await cards.first().getByRole('button', { name: 'Delete' }).click();
  await page.waitForTimeout(500);
  check('deleting asks first and says it cannot be undone', dialogs.some(d => /for good/.test(d) && /can't be brought back/.test(d)));
  const left = recordsOf(await readDb(page)).corrections;
  check('deleting removes that correction only', left.length === 3 && left.every(c => c.correction === CORRECTION), left.map(c => c.id));

  // After a reload, everything is where it was.
  await page.reload();
  await page.getByRole('navigation', { name: 'Sections' }).first().waitFor();
  await page.waitForTimeout(2000);
  await section(page, 'Coaching');
  await page.getByRole('button', { name: 'Archived' }).click();
  check('after a reload the archived correction and its versions are there',
    await cards.count() === 1 && await cards.first().getByRole('button', { name: 'Earlier versions (2)' }).isVisible());

  const s9 = await readDb(page);
  const r9 = recordsOf(s9);
  check('nothing marked read, no habit ticked', r9.readMarks.length === 0 && r9.ticks.length === 0);
  const changes = diffDb(s0, s9);
  check('Interview Prep and the settings are not written',
    !changes.practiceItems && !changes.stories && !(changes.singletons?.changed || []).some(id => ['calendars', 'todoist'].includes(id)), changes);
  let seenOnServer = null;
  const onServer = await waitFor(async () => {
    const s = await server.state();
    seenOnServer = (s.stores.content || []).filter(r => r.id.startsWith('cc:')).map(r => ({ id: r.id, deleted: !!(r._deleted || r.deleted || r.data?._deleted) }));
    const cc = seenOnServer.filter(r => !r.deleted).map(r => r.id).sort();
    return JSON.stringify(cc) === JSON.stringify(r9.corrections.map(c => c.id).sort()) ? cc : null;
  }, { timeout: 20000, what: 'the corrections to reach the sync server' }).catch(e => { throw new Error(`${e.message}: server ${JSON.stringify(seenOnServer)} device ${JSON.stringify(r9.corrections.map(c => c.id))}`); });
  check('the server holds the same corrections as the device', onServer.length === 3);
  check('no request left this computer', outside.length === 0, outside);
  check('no page error', errors.length === 0, errors);
  done({ full: { gestures: full.list.map(x => x.what), counts: fullCount }, minimal: { gestures: minimal.list.map(x => x.what), counts: count(minimal) } });
} catch (e) {
  check(`the shortcut ran to its end (${e.message.split('\n')[0]})`, false);
  await page.screenshot({ animations: 'disabled', path: join(out, 'shots', 'shortcut-failure.png') }).catch(() => {});
  done({ error: e.stack });
} finally {
  await browser.close();
  server.stop();
}
