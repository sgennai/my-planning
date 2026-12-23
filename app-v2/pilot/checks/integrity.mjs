// Data integrity with the real sync Worker (wrangler dev, throwaway local D1), read from the D1 file itself
// (ROUTINE V3 03, QA "Vérifications prioritaires"):
//   REL-12  A's push held while A ticks and saves a correction; the old acknowledgement arrives; the next
//           push is lost; A reloads offline, then reconnects. Both orders. A, B and the server converge.
//   REL-02  B's pull brings A's change and B's push is refused: B's screen shows the change, and B's next
//           sync does not put the older copy back.
//   REL-11  each version installed on a device, side by side with the candidate on one server, both
//           directions, with changes waiting; then the device updated to the candidate and rolled back.
// Needs WRANGLER (wrangler's bin) and PLAYWRIGHT_CORE.
import { chromium, isolatedContext, readDb, startServer, tally, waitFor } from './lib.mjs';
import { isV3, keep, openApp, recordsOf, section, setDark, toConversation, toIntelligence, toTakeaways } from './app.mjs';

if (!process.env.WRANGLER) throw new Error('integrity needs WRANGLER (the real Worker).');
const { check, done } = tally('integrity');
// Drive's editions as of Tuesday 22 December (its AI Challenge has the question kept here), whatever today is;
// the pages and the Worker keep the real clock.
const DRIVE_NOW = '2026-12-22T09:00:00.000Z';
const browser = await chromium.launch();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const focus = page => page.evaluate(() => window.dispatchEvent(new Event('focus')));
const rowsOf = async (server, store) => (await server.state()).stores[store] || [];
const live = rows => rows.filter(r => !r.deleted);
const ids = rows => rows.map(r => r.id);
const unique = list => new Set(list).size === list.length;

async function device(server, opts = {}) {
  const { context, outside } = await isolatedContext(browser, { viewport: { width: 1280, height: 900 }, ...opts });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  return { context, page, outside, errors, server };
}

/** Ticks the next activity not yet done on Routine; returns its record id's activity part. */
async function tick(d) {
  // V3: on Today, one tap; before V3 (an old client), on Routine's tiles.
  if (await isV3(d.page)) {
    await section(d.page, 'Today');
    const check = d.page.getByRole('button', { name: /Tap to tick\.$/ }).first();
    await check.waitFor();
    const label = await check.getAttribute('aria-label');
    await check.click();
    return label.split(':')[0];
  }
  await section(d.page, 'Routine');
  const tile = d.page.locator('button.cin-tile[aria-label$="Not completed."]').first();
  await tile.waitFor();
  const label = await tile.getAttribute('aria-label');
  await tile.click();
  return label.split(',')[0].split('.')[0];
}

async function correction(d, text, first = true) {
  await toIntelligence(d.page);
  await toTakeaways(d.page);
  await toConversation(d.page);
  const card = d.page.locator('.v3c-card');
  await card.getByRole('button', { name: first ? 'ChatGPT drill' : 'New drill' }).click();
  await d.page.getByRole('dialog', { name: 'ChatGPT drill' }).getByRole('button', { name: /Log my return/ }).click();
  const ret = d.page.getByRole('dialog', { name: 'Log my return' });
  await ret.getByLabel('One correction to keep').fill(text);
  await ret.getByRole('button', { name: /Save note/ }).click();
  await d.page.locator('.v3c-box-title.is-saved').waitFor();
}

async function withTakeaway(d) {
  await openApp(d.page, d.server.base);
  await sleep(3000);
  await toIntelligence(d.page);
  await d.page.getByRole('button', { name: /Open edition/ }).first().click();
  await keep(d.page, 'question for a cfo');
  await sleep(3000);
}

// ── REL-12, both orders ──────────────────────────────────────────────────
for (const order of ['tick, then correction', 'correction, then tick']) {
  const server = await startServer({ port: 8881, now: DRIVE_NOW });
  const A = await device(server);
  try {
    await withTakeaway(A);
    await server.holdPush();
    const first = await tick(A); // its sync's push is the one held
    await waitFor(() => server.held(), { what: 'A\'s push to be held' });
    // While A's sync waits for its acknowledgement: another tick and a correction, in this order or the other.
    let second;
    if (order.startsWith('tick')) { second = await tick(A); await correction(A, `Saved during a held push (${order}).`); }
    else { await correction(A, `Saved during a held push (${order}).`); second = await tick(A); }
    await sleep(300);
    // The follow-up push is lost: written by the Worker, its answer never reaches A.
    await server.loseAck(1);
    await server.releasePush();
    await sleep(2500);
    const local = recordsOf(await readDb(A.page));
    check(`REL-12 (${order}): after the old acknowledgement, A still holds both ticks and the correction`,
      local.ticks.length >= 2 && local.corrections.length === 1, { ticks: local.ticks.map(t => t.id), corrections: local.corrections.length });
    // A is interrupted: offline, reloaded from its service worker.
    await A.context.setOffline(true);
    await A.page.reload();
    await A.page.getByRole('navigation', { name: 'Sections' }).waitFor({ timeout: 20000 });
    const afterReload = recordsOf(await readDb(A.page));
    check(`REL-12 (${order}): reloaded offline, nothing is lost on A`, afterReload.ticks.length === local.ticks.length && afterReload.corrections.length === 1);
    await A.context.setOffline(false);
    await focus(A.page);
    const converged = await waitFor(async () => {
      const log = live(await rowsOf(server, 'progressLog')).filter(r => r.id.startsWith('rc:'));
      const cc = live(await rowsOf(server, 'content')).filter(r => r.id.startsWith('cc:'));
      return log.length >= 2 && cc.length === 1 ? { log, cc } : null;
    }, { timeout: 20000, what: 'the server to hold both ticks and the correction' }).catch(() => null);
    check(`REL-12 (${order}): the server ends with both ticks and one correction`, !!converged, converged && { log: ids(converged.log), cc: converged.cc.length });
    // B, a fresh browser, converges on the same.
    const B = await device(server);
    await openApp(B.page, server.base);
    await sleep(3500);
    const b = recordsOf(await readDb(B.page));
    check(`REL-12 (${order}): B, fresh, holds the same ticks and the one correction`,
      JSON.stringify(ids(b.ticks).sort()) === JSON.stringify(ids(local.ticks).sort()) && b.corrections.length === 1, { b: ids(b.ticks), a: ids(local.ticks) });
    const all = await rowsOf(server, 'content');
    check(`REL-12 (${order}): no duplicate on the server`, unique(ids(all)));
    check(`REL-12 (${order}): the two ticks are the two activities tapped`, !!first && !!second && first !== second, { first, second });
    check(`REL-12 (${order}): nothing left this computer`, A.outside.length === 0 && B.outside.length === 0, [...A.outside, ...B.outside]);
    await B.context.close();
  } catch (e) {
    check(`REL-12 (${order}) ran to its end (${e.message.split('\n')[0]})`, false);
  }
  await A.context.close();
  await server.stop();
}

// ── REL-02: a pull applied, the push refused ────────────────────────────
{
  const server = await startServer({ port: 8883, now: DRIVE_NOW });
  const A = await device(server); const B = await device(server);
  try {
    await openApp(A.page, server.base); await sleep(3000);
    await openApp(B.page, server.base); await sleep(3000);
    await setDark(A.page);
    await sleep(3500); // A's sync
    check('REL-02: A\'s change reached the server', JSON.parse(live(await rowsOf(server, 'singletons')).find(r => r.id === 'prefs').payload).value.theme === 'dark');
    await server.refusePush(1);
    await tick(B); // B has its own change waiting; its sync pulls A's, then its push is refused
    await sleep(3500);
    const theme = await B.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    check('REL-02: B\'s screen shows A\'s change though its push was refused', theme === 'dark', theme);
    await tick(B);
    await sleep(3500);
    const prefs = JSON.parse(live(await rowsOf(server, 'singletons')).find(r => r.id === 'prefs').payload).value;
    check('REL-02: B\'s next sync keeps A\'s change on the server', prefs.theme === 'dark', prefs.theme);
    const bTicks = ids(recordsOf(await readDb(B.page)).ticks);
    const sTicks = ids(live(await rowsOf(server, 'progressLog')).filter(r => r.id.startsWith('rc:')));
    check('REL-02: B\'s refused change still arrived, with the next', bTicks.length >= 2 && bTicks.every(id => sTicks.includes(id)), { bTicks, sTicks });
  } catch (e) {
    check(`REL-02 ran to its end (${e.message.split('\n')[0]})`, false);
  }
  await A.context.close(); await B.context.close();
  await server.stop();
}

// ── REL-11: each installed version beside the candidate ─────────────────
const VERSIONS = [['quietdock', '9ff4cfb, 23 Nov'], ['nav21', 'b0c320b, 25 Nov'], ['nav22', '4499e22, 8 Dec'], ['prod', '9529bc6, production']];
let port = 8885;
for (const [name, about] of VERSIONS) {
  const candidate = await startServer({ port, now: DRIVE_NOW });
  const old = await startServer({ port: port + 3, dist: `old-${name}`, upstream: port + 1, now: DRIVE_NOW });
  port += 10;
  const A = await device(candidate); const O = await device(old);
  const tag = `REL-11 ${name} (${about})`;
  try {
    await withTakeaway(A);
    await correction(A, 'First version of the correction.');
    // A second revision of the same attempt.
    await A.page.locator('.v3c-card').getByRole('button', { name: /^Edit the correction/ }).click();
    await A.page.getByRole('dialog', { name: 'Log my return' }).getByLabel('One correction to keep').fill('Second version of the correction.');
    await A.page.getByRole('dialog', { name: 'Log my return' }).getByRole('button', { name: /Save note/ }).click();
    await sleep(3500);
    const before = live(await rowsOf(candidate, 'content')).filter(r => r.id.startsWith('cc:'));
    check(`${tag}: the candidate's two revisions are on the server`, before.length === 2);

    // The old version joins, takes everything, then makes changes offline.
    await openApp(O.page, old.base); await sleep(3500);
    const held = recordsOf(await readDb(O.page));
    check(`${tag}: the old version keeps the records it doesn't know (both revisions on the device)`, held.corrections.length === 2);
    await O.context.setOffline(true);
    await tick(O);
    await O.page.getByRole('button', { name: /^More/ }).click();
    await O.page.getByRole('menuitemcheckbox', { name: 'Dark theme' }).click();
    await O.context.setOffline(false);
    await focus(O.page); await sleep(4000);
    const after = live(await rowsOf(candidate, 'content')).filter(r => r.id.startsWith('cc:'));
    check(`${tag}: the old version's sync leaves both revisions on the server, unchanged`,
      after.length === 2 && after.every(r => before.some(b => b.id === r.id && b.payload === r.payload && b.updated_at === r.updated_at)));
    check(`${tag}: the old version's changes reach the server`, live(await rowsOf(candidate, 'progressLog')).some(r => r.id.startsWith('rc:')));
    // The candidate takes the old version's changes; its correction still shows its latest revision.
    await focus(A.page); await sleep(3500);
    check(`${tag}: the candidate takes the old version's changes`, recordsOf(await readDb(A.page)).ticks.length >= 1
      && await A.page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark');
    await toTakeaways(A.page); await toConversation(A.page);
    check(`${tag}: the candidate still shows the latest revision, no conflict`, (await A.page.locator('.v3c-card').innerText()).includes('Second version of the correction.')
      && !(await A.page.locator('.v3c-card').innerText()).includes('Changed on two devices'));

    // A tab left open on the old version while the candidate is deployed keeps working and syncing.
    await old.useDist('v3');
    await tick(O); await sleep(3500);
    check(`${tag}: a tab still open on the old version after the deploy keeps syncing`, live(await rowsOf(candidate, 'progressLog')).filter(r => r.id.startsWith('rc:')).length >= 2);
    // The device updates: reloaded, its service worker takes the candidate.
    await O.page.reload(); await sleep(2500); await O.page.reload();
    await O.page.getByRole('navigation', { name: 'Sections' }).waitFor({ timeout: 20000 });
    const updated = await O.page.evaluate(() => [...document.scripts].some(s => /index-/.test(s.src)) && document.title);
    await toIntelligence(O.page); await toTakeaways(O.page); await toConversation(O.page);
    check(`${tag}: updated to the candidate, the device shows the correction's latest revision`, (await O.page.locator('.v3c-card').innerText().catch(() => '')).includes('Second version of the correction.'), updated);
    check(`${tag}: updated, nothing of the device's is lost`, recordsOf(await readDb(O.page)).ticks.length >= 2 && recordsOf(await readDb(O.page)).corrections.length === 2);
    // Rolled back to the old version: it reads everything, and writes without touching the corrections.
    await old.useDist(`old-${name}`);
    await O.page.reload(); await sleep(2500); await O.page.reload();
    await O.page.getByRole('navigation', { name: 'Sections' }).waitFor({ timeout: 20000 });
    await tick(O); await sleep(3500);
    const rolled = live(await rowsOf(candidate, 'content')).filter(r => r.id.startsWith('cc:'));
    check(`${tag}: rolled back, the old version syncs and both revisions stay on the server`, rolled.length === 2
      && recordsOf(await readDb(O.page)).corrections.length === 2);
    // The installed versions' own page asks for Google's typefaces and sign-in script, as in production: refused here.
    const asked = new Set(O.outside.map(u => new URL(u).hostname));
    check(`${tag}: nothing left this computer (the old page's typefaces and sign-in script refused)`,
      A.outside.length === 0 && [...asked].every(h => ['fonts.googleapis.com', 'fonts.gstatic.com', 'accounts.google.com'].includes(h)), [...asked]);
  } catch (e) {
    check(`${tag} ran to its end (${e.message.split('\n')[0]})`, false);
  }
  await A.context.close(); await O.context.close();
  await old.stop(); await candidate.stop();
}

await browser.close();
done({ worker: 'sync-worker/src/index.js under wrangler dev 4.173.1, local D1 in a throwaway folder, outbound refused' });
