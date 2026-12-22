// What can go wrong around a drill (ROUTINE V3 02 §6): copying refused, going offline, the page reloading
// during the return, a double click, the same write sent twice, a refused push, and New drill the same
// day. Chromium on a Mac-sized window; the app's service worker serves the offline reload, as on a device.
import { join } from 'node:path';
import { chromium, isolatedContext, out, readDb, startServer, tally, waitFor } from './lib.mjs';
import { CORRECTION, TUESDAY, keep, openApp, recordsOf, toConversation, toIntelligence, toTakeaways } from './app.mjs';

const { check, done } = tally('resilience');
const server = await startServer({ port: 8821, now: TUESDAY });
const browser = await chromium.launch();
const { context, outside } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 } });
// Copying refused, as a browser without the permission or the gesture would.
await context.addInitScript(() => {
  if (navigator.clipboard) navigator.clipboard.writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const card = page.locator('.v3c-card');
const focusSync = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));
const serverCorrections = async () => ((await server.state()).stores.content || []).filter(r => r.id.startsWith('cc:'));

try {
  await openApp(page, server.base, TUESDAY);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(2500);
  await toIntelligence(page);
  await page.getByRole('button', { name: /Open edition/ }).first().click();
  await keep(page, 'question for a cfo');
  await toTakeaways(page);
  await toConversation(page);
  await card.getByRole('button', { name: 'ChatGPT drill' }).click();
  const drill = page.getByRole('dialog', { name: 'ChatGPT drill' });

  // ── Copying refused ──────────────────────────────────────────────────────
  await drill.getByRole('button', { name: 'Copy prompt' }).click();
  const sel = await drill.getByLabel('Message for ChatGPT').evaluate(t => ({ s: t.selectionStart, e: t.selectionEnd, n: t.value.length, focused: document.activeElement === t }));
  check('copying refused: the whole message is selected for a manual copy', sel.s === 0 && sel.e === sel.n && sel.focused, sel);
  check('copying refused: it says so, and how to copy by hand', (await drill.getByRole('status').innerText()).startsWith("Couldn't copy."));
  await page.screenshot({ animations: 'disabled', path: join(out, 'shots', 'mac-copy-refused.png') });

  // ── Offline ──────────────────────────────────────────────────────────────
  await context.setOffline(true);
  await drill.getByRole('button', { name: 'Open project' }).click();
  await drill.getByLabel('Project link').fill('https://project.example/executive-english-verbal-mastery');
  await drill.getByRole('button', { name: 'Save link' }).click();
  await drill.getByRole('button', { name: 'Open project' }).click();
  check('offline: Open project opens nothing and says why, the draft kept', (await drill.getByRole('status').innerText()).startsWith("You're offline."));
  await drill.getByRole('button', { name: /Log my return/ }).click();
  const ret = page.getByRole('dialog', { name: 'Log my return' });
  await ret.getByLabel('One correction to keep').fill('Typed offline, then the page reloaded.');
  check('offline: the return can be written', true);

  // ── The page reloads during the return (still offline) ───────────────────
  await page.reload();
  await page.getByRole('navigation', { name: 'Sections' }).waitFor({ timeout: 20000 });
  check('offline: the app reloads from this device (service worker)', true);
  await toIntelligence(page);
  await toTakeaways(page);
  await toConversation(page);
  await card.waitFor();
  check('after the reload, the drill in progress is shown on its question', (await card.innerText()).includes('Drill in progress'));
  await page.screenshot({ animations: 'disabled', path: join(out, 'shots', 'mac-drill-in-progress-offline.png') });
  await card.getByRole('button', { name: 'Resume draft' }).click();
  const resumed = page.getByRole('dialog', { name: 'Log my return' });
  check('Resume draft brings the return back as it was typed',
    (await resumed.getByLabel('One correction to keep').inputValue()) === 'Typed offline, then the page reloaded.');
  const db1 = recordsOf(await readDb(page));
  check('nothing was marked read or ticked by the drill, the reload or offline', db1.readMarks.length === 0 && db1.ticks.length === 0);

  await resumed.getByLabel('One correction to keep').fill(CORRECTION);
  await resumed.getByRole('button', { name: /Save note/ }).dblclick();
  await page.locator('.v3c-box-title.is-saved').waitFor();
  const db2 = recordsOf(await readDb(page));
  check('offline: a double click on Save note keeps one correction, on this device', db2.corrections.length === 1);
  check('offline: the card says saved on this device (true: not yet on the server)', (await card.innerText()).includes('Saved on this device'));
  check('offline: nothing has reached the server yet', (await serverCorrections()).length === 0);

  // ── Back online ──────────────────────────────────────────────────────────
  await context.setOffline(false);
  await focusSync();
  const sent = await waitFor(async () => { const c = await serverCorrections(); return c.length ? c : null; }, { what: 'the offline correction to reach the double' });
  check('back online: the correction reaches the server once', sent.length === 1);

  // ── A reload, then the same write sent again ─────────────────────────────
  await page.reload();
  await page.getByRole('navigation', { name: 'Sections' }).waitFor();
  check('after a reload: still one correction', recordsOf(await readDb(page)).corrections.length === 1);
  const pushes = await server.pushes();
  const at = pushes.findIndex(p => p.body.includes('"cc:'));
  const replay = await server.replayPush(at);
  await focusSync();
  await page.waitForTimeout(1500);
  check('the same push sent again writes nothing new', replay.written === 0 && (await serverCorrections()).length === 1, replay);
  check('…and the device still holds one', recordsOf(await readDb(page)).corrections.length === 1);

  // ── New drill the same day; a push refused once on the way ────────────────
  await toIntelligence(page);
  await toTakeaways(page);
  await toConversation(page);
  await card.getByRole('button', { name: 'New drill' }).click();
  await page.getByRole('dialog', { name: 'ChatGPT drill' }).getByRole('button', { name: /Log my return/ }).click();
  const second = page.getByRole('dialog', { name: 'Log my return' });
  await second.getByLabel('One correction to keep').fill('Second drill: open with the call-back rate.');
  await server.refusePush(1);
  await second.getByRole('button', { name: /Save note/ }).click();
  await page.locator('.v3c-box-title.is-saved').waitFor();
  await page.waitForTimeout(3500); // the save's own sync, refused
  check('a refused push loses nothing on this device', recordsOf(await readDb(page)).corrections.length === 2);
  await focusSync();
  await waitFor(async () => (await serverCorrections()).length === 2, { what: 'the second correction after the refusal' });
  check('the next sync sends it: two corrections on the server', true);
  const texts = await card.locator('.v3c-correction-text').allInnerTexts();
  check('after New drill the same day, both corrections are readable', texts.includes(CORRECTION) && texts.includes('Second drill: open with the call-back rate.'), texts);
  const ids = recordsOf(await readDb(page)).corrections.map(c => c.attemptId);
  check('…as two attempts', new Set(ids).size === 2);
  await page.screenshot({ animations: 'disabled', path: join(out, 'shots', 'mac-two-corrections.png') });
  const db3 = recordsOf(await readDb(page));
  check('end: still no read mark and no habit ticked', db3.readMarks.length === 0 && db3.ticks.length === 0);
  check('no request left this computer', outside.length === 0, outside);
  check('no page error', errors.length === 0, errors);
} catch (e) {
  check(`resilience ran to its end (${e.message.split('\n')[0]})`, false);
  await page.screenshot({ path: join(out, 'shots', 'resilience-failure.png') }).catch(() => {});
}
await browser.close();
server.stop();
done();
