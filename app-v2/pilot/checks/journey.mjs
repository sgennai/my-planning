// The pilot's journey (ROUTINE V3 02 §2), on a Mac-sized Chromium, Tuesday 22 December 2026 10:00 Paris:
// Today → the brief → Keep a takeaway (after looking at another note) → Use in conversation → ChatGPT drill →
// Copy prompt → Open project (the local simulation) → Log my return → Save note (twice) → the Interview Prep
// item, read only → Back to section. Every gesture is counted; what each step writes is checked against the
// device's own database and the sync double.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, diffDb, isolatedContext, out, readDb, startServer, tally, waitFor } from './lib.mjs';
import {
  CHALLENGE_MESSAGE, CORRECTION, EDITION, INTERVIEW, PROJECT_LINK, QUESTION, TUESDAY,
  gestures, keep, openApp, recordsOf, toConversation, toIntelligence, toTakeaways,
} from './app.mjs';

const shots = join(out, 'shots');
/** Before a picture: the app's own toast gone, nothing moving. */
const settle = page => page.waitForFunction(() => !document.querySelector('.intel-note'), null, { timeout: 4000 }).catch(() => {});
mkdirSync(shots, { recursive: true });
const { check, done } = tally('journey');
const server = await startServer({ port: 8801, now: TUESDAY });
const browser = await chromium.launch();
const { context, outside } = await isolatedContext(browser, {
  viewport: { width: 1440, height: 900 },
  permissions: ['clipboard-read', 'clipboard-write'],
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const g = gestures();
let timing = {};

try {
  await openApp(page, server.base, TUESDAY);
  await page.waitForTimeout(3000); // the first launch pulls the fixture and settles
  const s0 = await readDb(page);
  check('a fresh device received the fixture dataset (Interview Prep question included)',
    (s0.practiceItems || []).some(r => r.id === 'pq-pilot-scale'));

  await toIntelligence(page);
  const started = Date.now();
  g.add('Briefings, in the sidebar (Intelligence in the dock before V3)');
  check('Intelligence opens on its Today (the pilot\'s provisional start)', await page.getByRole('button', { name: /Open edition/ }).first().isVisible());
  await page.getByRole('button', { name: /Open edition/ }).first().click();
  g.add('Open edition');
  await page.getByRole('heading', { name: EDITION }).waitFor();
  check('Open edition opens the fictive AI Challenge brief', true);
  await page.waitForTimeout(1500);
  const s1 = await readDb(page);
  check('opening the brief marks nothing as read', recordsOf(s1).readMarks.length === 0);
  check('opening the brief writes no reading place', recordsOf(s1).reading.length === 0);

  // Reading (not counted): down to the questions.
  await page.getByRole('button', { name: 'Keep a takeaway: question for a cfo' }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(2000);
  const s2 = await readDb(page);
  check('scrolling keeps your place, and still marks nothing as read',
    recordsOf(s2).reading.length === 1 && recordsOf(s2).readMarks.length === 0, recordsOf(s2).reading.map(r => r.id));
  check('no habit is ticked by reading', recordsOf(s2).ticks.length === 0);

  // Another note kept and looked at first: Use in conversation must still show the new one.
  await keep(page, 'follow-up question');
  await toTakeaways(page);
  await page.getByRole('button', { name: /Who decides when the pilot stops paying for itself/ }).first().click();
  await page.getByRole('tab', { name: 'AI Challenge' }).first().click();
  await page.getByRole('heading', { name: EDITION }).waitFor();

  await keep(page, 'question for a cfo');
  g.add('Keep a takeaway');
  check('the memo\'s save reads "Keep a takeaway" under the flag', true);
  await toTakeaways(page);
  g.add('Takeaways');
  await toConversation(page);
  g.add('Use in conversation');
  const card = page.locator('.v3c-card');
  await card.waitFor();
  check('Use in conversation shows the question just kept, though another note was looked at',
    (await card.locator('.v3c-question').innerText()).trim() === QUESTION);
  check('the card keeps its source and section', (await card.innerText()).includes('AI Challenge') && (await card.innerText()).includes(EDITION));
  check('Add to meeting kit stays on its own, beside ChatGPT drill',
    await card.getByRole('button', { name: 'Add to meeting kit' }).isVisible() && await card.getByRole('button', { name: 'ChatGPT drill' }).isVisible());
  await card.getByLabel('Conversation role').selectOption('challenge');
  g.add('Conversation role: Challenge', 'choice');
  await page.waitForTimeout(400);
  await settle(page);
  await page.screenshot({ animations: 'disabled', path: join(shots, 'mac-light-1-use-in-conversation.png') });

  await card.getByRole('button', { name: 'ChatGPT drill' }).click();
  g.add('ChatGPT drill');
  const drill = page.getByRole('dialog', { name: 'ChatGPT drill' });
  await drill.waitFor();
  const message = drill.getByLabel('Message for ChatGPT');
  check('the message is the contract\'s, for a challenge, with the question as the source has it',
    (await message.inputValue()) === CHALLENGE_MESSAGE, await message.inputValue());
  const draft = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('my-planning-v3-drill:')).map(k => JSON.parse(localStorage.getItem(k))));
  check('the attempt has its identity on this device before anything leaves', draft.length === 1 && !!draft[0].attemptId && !!draft[0].revId);
  check('focus is in the panel, on its title', await page.evaluate(() => document.activeElement?.classList.contains('v3c-panel-title')));
  await settle(page);
  await page.screenshot({ animations: 'disabled', path: join(shots, 'mac-light-2-chatgpt-drill.png') });

  await drill.getByRole('button', { name: 'Copy prompt' }).click();
  g.add('Copy prompt');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  check('Copy prompt copies exactly the text shown', copied === await message.inputValue());
  check('copying says so', (await drill.getByRole('status').innerText()).startsWith('Copied.'));

  // The project link, once per device (a made-up address; the pilot opens its simulation instead).
  await drill.getByRole('button', { name: 'Open project' }).click();
  check('without a project link, Open project asks for one first', await drill.getByLabel('Project link').isVisible());
  await drill.getByLabel('Project link').fill(PROJECT_LINK);
  await drill.getByRole('button', { name: 'Save link' }).click();
  check('the link is kept on this device only', await page.evaluate(() => localStorage.getItem('my-planning-v3-project-link')) === PROJECT_LINK);
  check('Edit project link replaces Set project link', await drill.getByRole('button', { name: 'Edit project link' }).isVisible());

  const [sim] = await Promise.all([page.waitForEvent('popup'), drill.getByRole('button', { name: 'Open project' }).click()]);
  g.add('Open project');
  await sim.waitForLoadState();
  await sim.waitForURL(/__pilot\/simulation/, { timeout: 5000 }).catch(() => {});
  const simText = await sim.innerText('body').catch(e => `unreadable: ${e.message}`);
  check('Open project opens the local page marked Simulation, never the address',
    new URL(sim.url()).pathname === '/__pilot/simulation' && /simulation/i.test(simText), { url: sim.url(), text: simText.slice(0, 120) });
  check('the simulation plays no dialogue, objection or score', !/objection:|score:|ChatGPT says/i.test(await sim.innerText('body')));
  await sim.screenshot({ animations: 'disabled', path: join(shots, 'mac-light-simulation.png') });
  await Promise.all([sim.waitForEvent('close').catch(() => {}), sim.getByRole('button', { name: 'Back to My Planning' }).click()]);
  g.add('Back to My Planning (simulation)');
  check('Back to My Planning closes the simulation and leaves the drill as it was', sim.isClosed() && await drill.isVisible());

  await drill.getByRole('button', { name: /Log my return/ }).click();
  g.add('Log my return');
  const ret = page.getByRole('dialog', { name: 'Log my return' });
  await ret.waitFor();
  await ret.getByLabel('One correction to keep').fill(CORRECTION);
  g.add('One correction to keep', 'typing');
  await ret.getByLabel(/Retest date/).fill('2027-01-08');
  g.add('Retest date', 'choice');
  await ret.getByLabel('Link to Interview Prep').check();
  g.add('Link to Interview Prep');
  await ret.getByLabel('Interview Prep question or story').selectOption({ label: `Question / ${INTERVIEW}` });
  g.add(`Question / ${INTERVIEW}`, 'choice');
  await settle(page);
  await page.screenshot({ animations: 'disabled', path: join(shots, 'mac-light-3-log-my-return.png') });
  const kept0 = recordsOf(await readDb(page)).corrections.length;
  await ret.getByRole('button', { name: /Save note/ }).dblclick();
  g.add('Save note (double click)');
  await page.locator('.v3c-box-title.is-saved').waitFor();
  timing = { automatedSeconds: (Date.now() - started) / 1000 };
  await page.waitForTimeout(600);
  const s3 = await readDb(page);
  const corrections = recordsOf(s3).corrections;
  check('a double click on Save note keeps one correction', kept0 === 0 && corrections.length === 1, corrections.map(c => c.id));
  check('the correction keeps its takeaway, attempt, role, day, retest date and Interview Prep link',
    corrections[0]?.takeawayId?.startsWith('is:') && corrections[0]?.attemptId === draft[0].attemptId && corrections[0]?.role === 'challenge'
    && corrections[0]?.day === '2026-12-22' && corrections[0]?.retestOn === '2027-01-08'
    && corrections[0]?.interview?.id === 'pq-pilot-scale', corrections[0]);
  check('the draft is cleared once the save is confirmed', await page.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith('my-planning-v3-drill:'))));
  check('the card says it is saved on this device, with the correction',
    (await card.innerText()).includes('Saved on this device') && (await card.innerText()).includes(CORRECTION));
  check('focus lands on the saved state, not lost', await page.evaluate(() => document.activeElement?.classList.contains('is-saved')));
  await settle(page);
  await page.screenshot({ animations: 'disabled', path: join(shots, 'mac-light-4-saved.png') });

  await card.getByRole('button', { name: `Interview Prep · Question · ${INTERVIEW}` }).click();
  const consult = page.getByRole('dialog', { name: INTERVIEW });
  await consult.waitFor();
  check('the Interview Prep item shows the correction, read only', (await consult.innerText()).includes(CORRECTION) && (await consult.innerText()).includes('Read only'));
  await settle(page);
  await page.screenshot({ animations: 'disabled', path: join(shots, 'mac-light-5-interview-prep.png') });
  await consult.getByRole('button', { name: 'Close' }).click();

  const before = recordsOf(await readDb(page)).reading;
  await card.getByRole('button', { name: 'Back to section' }).click();
  g.add('Back to section');
  await page.getByRole('heading', { name: EDITION }).waitFor();
  await page.waitForTimeout(1800);
  const top = await page.evaluate(() => {
    const h = document.getElementById('intel-executive-discovery-questions');
    return h ? Math.round(h.getBoundingClientRect().top) : null;
  });
  check('Back to section opens the brief at the question\'s section', top !== null && top > 60 && top < 420, top);
  const after = recordsOf(await readDb(page)).reading;
  check('going back to the section writes no reading place (it is not reading)', JSON.stringify(before) === JSON.stringify(after));

  // What the whole journey wrote on this device, and what reached the sync double.
  const s4 = await readDb(page);
  const changes = diffDb(s0, s4);
  const r4 = recordsOf(s4);
  check('nothing is marked read, no habit ticked, anywhere in the journey', r4.readMarks.length === 0 && r4.ticks.length === 0);
  check('Interview Prep is not written (questions and stories unchanged)', !changes.practiceItems && !changes.stories, { practiceItems: changes.practiceItems, stories: changes.stories });
  const settingsTouched = (changes.singletons?.changed || []).filter(id => ['prefs', 'calendars', 'todoist'].includes(id));
  check('no setting is written (prefs, calendars, todoist)', settingsTouched.length === 0, settingsTouched);
  const added = changes.content?.added || [];
  check('content gains two takeaways, one correction and the role only',
    added.filter(id => id.startsWith('is:')).length === 2 && added.filter(id => id.startsWith('cc:')).length === 1
    && added.every(id => /^(is:|cc:|kr:main:)/.test(id)), added);
  const onServer = await waitFor(async () => {
    const s = await server.state();
    const cc = (s.stores.content || []).filter(r => r.id.startsWith('cc:'));
    return cc.length ? cc : null;
  }, { timeout: 15000, what: 'the correction to reach the sync double' });
  check('one correction reaches the sync double', onServer.length === 1);
  check('no request left this computer', outside.length === 0, outside);
  check('no page error', errors.length === 0, errors);

  done({
    gestures: g.list.map(x => ({ what: x.what, kind: x.kind })),
    counts: { taps: g.list.filter(x => x.kind === 'tap').length, choices: g.list.filter(x => x.kind === 'choice').length, typing: g.list.filter(x => x.kind === 'typing').length },
    timing,
    changes,
  });
} catch (e) {
  check(`the journey ran to its end (${e.message.split('\n')[0]})`, false);
  await settle(page);
  await page.screenshot({ animations: 'disabled', path: join(shots, 'journey-failure.png') }).catch(() => {});
  done({ error: e.stack });
} finally {
  await browser.close();
  server.stop();
}
