// The delivery candidate (QA, "Livrable"; MISSION, lot 4), built with the delivery's own configuration
// (pilot/build.mjs candidate: no pilot page, no simulation, the flag as the production build leaves it) and
// synced to the bench only. On Chromium, made-up data, Tuesday 22 December 2026 10:00 Paris:
//   - its files: no pilot page, fixture, simulation, local address or Mac path inside;
//   - a fresh install; Open project goes to the link configured (stopped here, never opened);
//   - an offline launch after the first visit, a tick made offline, the network back and the tick sent;
//   - an upgrade from the production build (9529bc6) with its cache: data kept, V3 after the update;
//   - a rollback to the production build: data kept, V3's records kept on the device and the server;
//   - V3 off by configuration (VITE_V3=false): the app as before, no V3 record written.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, isolatedContext, pilot, readDb, startServer, tally, waitFor } from './lib.mjs';
import { TUESDAY, keep, openApp, recordsOf, section, toIntelligence, toTakeaways } from './app.mjs';

const { check, done } = tally('deliver');
const dist = name => join(pilot, '.out', `dist-${name}`);
const files = dir => readdirSync(dir, { recursive: true }).map(String).filter(f => statSync(join(dir, f)).isFile());
const LINK = 'https://project.example/executive-english';

// ── The files ──────────────────────────────────────────────────────────────
const FORBIDDEN = [
  ['the pilot\'s pages', /__pilot/], ['the simulation', /Simulation|simulation\.html/], ['a local address', /127\.0\.0\.1|localhost:\d/],
  ['a Mac path', /\/Users\/[a-z]/], ['a fixture edition', /When an AI pilot stops paying for itself|Outcome pricing reaches support pilots/],
  ['a made-up check value', /made-up-check-value|calendar\.example|project\.example/],
];
const found = {};
for (const f of files(dist('candidate'))) {
  if (!/\.(js|html|css|json|webmanifest)$/.test(f)) continue;
  const text = readFileSync(join(dist('candidate'), f), 'utf8');
  for (const [what, re] of FORBIDDEN) if (re.test(text)) (found[what] ||= []).push(f);
}
check('the candidate\'s files hold no pilot page, simulation, local address, Mac path, fixture or made-up value', Object.keys(found).length === 0, found);
const v3Chunks = files(dist('candidate')).filter(f => /Root-|CoachingScreen-|CareerScreen-|LibraryScreen-/.test(f));
check('the candidate carries V3 (its places are in the build)', v3Chunks.length >= 4, v3Chunks);
const swText = readFileSync(join(dist('candidate'), 'sw.js'), 'utf8');
check('its service worker has no pilot exception', !swText.includes('__pilot'));

const server = await startServer({ port: 8861, dist: 'candidate', now: TUESDAY });
const browser = await chromium.launch();
const outsideHosts = list => [...new Set(list.map(u => new URL(u).host))];
// The app as before asks Google for its fonts and sign-in script; the bench refuses them like anything else.
const KNOWN = new Set(['fonts.googleapis.com', 'fonts.gstatic.com', 'accounts.google.com']);

try {
  // ── A fresh install, then Open project ──────────────────────────────────
  const { context, outside } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openApp(page, server.base, TUESDAY);
  await page.waitForTimeout(3000);
  check('fresh install: V3 opens on Today', await page.locator('.v3s').count() === 1 && await page.locator('.v3t').count() === 1);
  await waitFor(() => page.evaluate(() => !!navigator.serviceWorker?.controller || navigator.serviceWorker.ready.then(() => true)), { what: 'the service worker' });
  await page.reload();
  await page.getByRole('navigation', { name: 'Sections' }).first().waitFor();
  check('fresh install: the service worker controls the page after a reload', await page.evaluate(() => !!navigator.serviceWorker.controller));

  await page.evaluate(link => localStorage.setItem('my-planning-v3-project-link', link), LINK);
  await section(page, 'Coaching');
  await page.getByRole('button', { name: /Prepare lesson/ }).click();
  const lesson = page.getByRole('dialog').last();
  await lesson.waitFor();
  const popup = page.waitForEvent('popup', { timeout: 5000 }).catch(() => null);
  await lesson.getByRole('button', { name: /Open project/ }).click();
  const opened = await popup;
  await page.waitForTimeout(800);
  const target = opened ? opened.url() : null;
  check('Open project goes to the link configured, never a simulation', (target === LINK || outside.includes(LINK)) && !(target || '').includes('__pilot'), { target, outside });
  if (opened && !opened.isClosed()) await opened.close();
  await page.keyboard.press('Escape');

  // ── Offline after the first visit, a tick, then the network back ────────
  await section(page, 'Today');
  await page.waitForTimeout(1000);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('navigation', { name: 'Sections' }).first().waitFor({ timeout: 15000 });
  check('offline: the app opens from the device after the first visit', await page.locator('.v3t').count() === 1);
  const ticks0 = recordsOf(await readDb(page)).ticks.length;
  await page.getByRole('button', { name: /Tap to tick\.$/ }).first().click();
  await page.waitForTimeout(800);
  check('offline: a tick is kept on the device', recordsOf(await readDb(page)).ticks.length > ticks0);
  const local = recordsOf(await readDb(page)).ticks.map(t => t.id).sort();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  const sent = await waitFor(async () => {
    const s = await server.state();
    const ids = (s.stores.progressLog || []).filter(r => r.id.startsWith('rc:') && !(r._deleted || r.deleted)).map(r => r.id).sort();
    return local.every(id => ids.includes(id)) ? ids : null;
  }, { timeout: 20000, what: 'the offline tick to reach the server' }).catch(() => null);
  check('network back: the tick made offline reaches the server', !!sent);
  check('fresh install: nothing left this computer but the app\'s known asks, all refused',
    outsideHosts(outside).every(h => KNOWN.has(h) || h === new URL(LINK).host), outsideHosts(outside));
  check('fresh install: no page error', errors.length === 0, errors);
  await context.close();

  // ── Upgrade from the production build, with its cache ───────────────────
  await server.reset();
  await server.useDist('old-prod');
  const up = await isolatedContext(browser, { viewport: { width: 1440, height: 900 } });
  const p2 = await up.context.newPage();
  await openApp(p2, server.base, TUESDAY);
  await p2.waitForTimeout(3000);
  await p2.reload();
  await p2.getByRole('navigation', { name: 'Sections' }).first().waitFor();
  check('upgrade: the production build runs first, as before V3', await p2.locator('.v3s').count() === 0 && await p2.evaluate(() => !!navigator.serviceWorker.controller));
  const before = await readDb(p2);
  await server.useDist('candidate');
  await p2.reload();
  await p2.waitForTimeout(3000);
  await p2.reload();
  await p2.getByRole('navigation', { name: 'Sections' }).first().waitFor();
  await p2.waitForTimeout(1500);
  check('upgrade: after the update the candidate runs (V3)', await p2.locator('.v3s').count() === 1);
  const after = await readDb(p2);
  const kept = store => (before[store] || []).every(r => (after[store] || []).some(x => x.id === r.id));
  check('upgrade: every record of the production build is still on the device', ['content', 'progressLog', 'practiceItems', 'stories', 'singletons'].every(kept));

  // V3 records made on the candidate: a takeaway, a podcast episode, the personal calendar.
  await toIntelligence(p2);
  await p2.getByRole('button', { name: /Open edition/ }).first().click();
  await keep(p2, 'question for a cfo');
  await section(p2, 'Podcasts');
  await p2.getByRole('button', { name: /Add episode/ }).click();
  await p2.getByLabel('Title').fill('Pricing agents');
  await p2.getByLabel('Link to the episode').fill('https://podcast.example/ep/12');
  await p2.getByRole('button', { name: 'Add', exact: true }).click();
  await p2.waitForTimeout(2500);
  const v3Ids = (await readDb(p2)).content.filter(r => /^(li:|is:)/.test(r.id) && !r._deleted).map(r => r.id);
  await waitFor(async () => {
    const s = await server.state();
    return v3Ids.every(id => (s.stores.content || []).some(r => r.id === id)) || null;
  }, { timeout: 20000, what: 'V3 records to reach the server' });

  // ── Rollback to the production build ────────────────────────────────────
  await server.useDist('old-prod');
  await p2.reload();
  await p2.waitForTimeout(3000);
  await p2.reload();
  await p2.getByRole('navigation', { name: 'Sections' }).first().waitFor();
  await p2.waitForTimeout(3000);
  check('rollback: the production build runs again', await p2.locator('.v3s').count() === 0);
  const back = await readDb(p2);
  check('rollback: V3\'s records stay on the device', v3Ids.every(id => (back.content || []).some(r => r.id === id && !r._deleted)), v3Ids);
  await p2.evaluate(() => window.dispatchEvent(new Event('focus')));
  await p2.waitForTimeout(4000);
  const s = await server.state();
  check('rollback: and on the server, after the old build has synced', v3Ids.every(id => (s.stores.content || []).some(r => r.id === id && !(r._deleted || r.deleted))));
  check('rollback: nothing left this computer but the known asks', outsideHosts(up.outside).every(h => KNOWN.has(h) || h === 'podcast.example'), outsideHosts(up.outside));
  await up.context.close();

  // ── V3 off by configuration ─────────────────────────────────────────────
  await server.reset();
  await server.useDist('candidate-off');
  const off = await isolatedContext(browser, { viewport: { width: 1440, height: 900 } });
  const p3 = await off.context.newPage();
  await openApp(p3, server.base, TUESDAY);
  await p3.waitForTimeout(3000);
  check('VITE_V3=false: the app as before (no V3 shell)', await p3.locator('.v3s').count() === 0);
  await toIntelligence(p3);
  await p3.getByRole('button', { name: /Open edition/ }).first().click();
  await p3.getByRole('button', { name: /^Save question for a cfo|^Save .*cfo/i }).first().click().catch(async () => keep(p3, 'question for a cfo'));
  await toTakeaways(p3);
  await p3.waitForTimeout(1500);
  const offContent = (await readDb(p3)).content || [];
  check('VITE_V3=false: no V3 record is written', !offContent.some(r => /^(cc:|li:|cal:)/.test(r.id)), offContent.map(r => r.id));
  check('VITE_V3=false: the kept bar and the drill shortcut are absent', await p3.getByRole('region', { name: 'Kept in Takeaways' }).count() === 0);
  await off.context.close();
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false);
}
await browser.close();
await server.stop();
done({});
