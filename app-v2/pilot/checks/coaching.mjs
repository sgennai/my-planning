// ROUTINE V3.1, 3 "Coaching": on made-up corrections (the fixture plus three made-up records), a device set to
// French (fr-FR, Europe/Paris), Chromium, Tuesday 22 December 2026 10:00 Paris:
//   - a correction changed on two devices shows both versions until one is chosen, from Coaching itself; a
//     double click chooses once; offline, the choice is kept and sent when the network is back; both versions
//     stay in its history;
//   - a correction from an article goes back to its passage (its place was kept): Articles opens it, or says
//     the article isn't on this device; a correction whose takeaway is gone stays, and says so;
//   - the dates read in British English whatever the device's language, the retest date kept as a day.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, isolatedContext, out, pilot, readDb, startServer, tally, waitFor } from './lib.mjs';
import { TUESDAY, openApp, section } from './app.mjs';

const { check, done } = tally('coaching');
const PORT = 8941;
const seed = JSON.parse(readFileSync(join(pilot, 'fixtures', 'seed.json'), 'utf8'));
const at = '2026-12-22T08:00:00.000Z';
const row = rec => ({ id: rec.id, payload: JSON.stringify(rec), updated_at: rec.savedAt || at, deleted: 0, server_at: rec.savedAt || at });
const article = {
  id: 'is:made-up-article', type: 'intel-saved', kind: 'passage', feedId: 'intake', driveFileId: 'ia:910001', editionTitle: 'Pricing agents in support',
  editionDate: '2026-12-21', editionTime: null, sourceUrl: 'https://article.example/pricing-agents', sectionId: null, sectionTitle: null, label: null,
  text: 'Price the outcome, not the conversation.', note: '', tags: [], savedAt: '2026-12-21T09:00:00.000Z',
  source: { kind: 'intake-article', bookmarkId: 910001, url: 'https://article.example/pricing-agents', title: 'Pricing agents in support', publication: 'article.example', author: null, published: null, annotationId: 'hl-1',
    anchor: { quote: 'Price the outcome, not the conversation.', prefix: '', suffix: '', start: 120, end: 161, startBlock: null, endBlock: null } },
};
const correction = (attemptId, revId, takeawayId, text, extra = {}) => ({
  id: `cc:${attemptId}:${revId}`, type: 'coach-correction', v: 1, takeawayId, attemptId, revId, supersedes: [], role: 'challenge',
  correction: text, day: '2026-12-21', savedAt: extra.savedAt || '2026-12-21T10:00:00.000Z', retestOn: extra.retestOn ?? null, interview: null,
});
const records = [
  article,
  correction('att-conflict', 'rev-mac', article.id, 'Lead with the cost of a resolved case.', { savedAt: '2026-12-21T10:00:00.000Z', retestOn: '2027-01-08' }),
  correction('att-conflict', 'rev-ipad', article.id, 'Open with the review rate, then the cost.', { savedAt: '2026-12-21T10:05:00.000Z', retestOn: '2027-01-08' }),
  correction('att-gone', 'rev-1', 'is:no-longer-here', 'Ask how often a customer calls back.'),
];
seed.stores.content = [...(seed.stores.content || []), ...records.map(row)];
const seedFile = join(out, 'coaching-seed.json');
writeFileSync(seedFile, JSON.stringify(seed));
process.env.PILOT_SEED_FILE = seedFile;

const server = await startServer({ port: PORT, dist: process.env.COACH_DIST || 'candidate', now: TUESDAY });
const browser = await chromium.launch();
const KNOWN = new Set(['fonts.googleapis.com', 'fonts.gstatic.com', 'accounts.google.com']);
let shotPage = null;
const liveCorrections = db => (db.content || []).filter(r => r.type === 'coach-correction' && !r._deleted);
try {
  const { context, outside } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  const page = await context.newPage();
  shotPage = page;
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.dismiss());
  await openApp(page, server.base, TUESDAY);
  await page.waitForTimeout(2500);
  await section(page, 'Coaching');
  await page.getByRole('heading', { name: 'Corrections' }).waitFor();

  const conflict = page.locator('.v3co-card', { has: page.getByRole('group', { name: 'Changed on two devices' }) });
  const text = await conflict.innerText();
  check('a correction changed on two devices shows both versions, each with Keep this version',
    /Lead with the cost/.test(text) && /Open with the review rate/.test(text) && await conflict.getByRole('button', { name: 'Keep this version' }).count() === 2, text);
  check('the dates read in British English on a French device', /Mon 21 Dec/.test(text) && /January 2027/.test(text) && !/janv|lun\./i.test(text), text);

  // Chosen offline, by a double click: one choice, kept on the device, sent when the network is back.
  await context.setOffline(true);
  await conflict.locator('.v3co-version', { hasText: 'Open with the review rate' }).getByRole('button', { name: 'Keep this version' }).dblclick();
  await page.waitForTimeout(800);
  const db = await readDb(page);
  const conflictRecs = liveCorrections(db).filter(r => r.attemptId === 'att-conflict');
  const chosen = conflictRecs.filter(r => r.supersedes.length === 2);
  check('a double click chooses once: one new version replacing both', chosen.length === 1 && chosen[0].correction === 'Open with the review rate, then the cost.' && chosen[0].supersedes.sort().join() === 'rev-ipad,rev-mac', conflictRecs.map(r => [r.revId, r.supersedes]));
  check('both earlier versions stay on record', conflictRecs.some(r => r.revId === 'rev-mac') && conflictRecs.some(r => r.revId === 'rev-ipad'));
  check('the retest date stays a day', chosen[0]?.retestOn === '2027-01-08', chosen[0]);
  const card = page.locator('.v3co-card', { hasText: 'Open with the review rate' });
  check('the conflict is settled on the page, its history holding the two versions', await page.getByRole('group', { name: 'Changed on two devices' }).count() === 0 && /Earlier versions \(2\)/.test(await card.innerText()));
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  const sent = await waitFor(async () => ((await server.state()).stores.content || []).some(r => r.id === chosen[0]?.id) || null, { timeout: 20000, what: 'the choice to reach the server' }).catch(() => null);
  check('network back: the choice reaches the server', !!sent);

  // A correction whose takeaway is gone stays, and says so.
  check('a correction whose takeaway is gone stays in Coaching, and says so', /no longer in Takeaways: the correction stays here/.test(await page.locator('.v3co-card', { hasText: 'Ask how often a customer calls back' }).innerText()));

  // From an article: back to its passage.
  await card.getByRole('button', { name: 'Back to the passage' }).click();
  await page.waitForTimeout(1500);
  const articles = await page.locator('.ik-title').first().innerText().catch(() => '');
  const note = await page.locator('.ik-jump-note').innerText().catch(() => '');
  check('Back to the passage opens Articles at that article, or says it isn\'t on this device', /Articles/.test(articles) && /isn.t in your Intake library on this device/.test(note), { articles, note });
  check('no page error', errors.length === 0, errors);
  check('nothing left this computer but the app\'s known asks, refused', [...new Set(outside.map(u => new URL(u).host))].every(h => KNOWN.has(h)), outside);
  await context.close();
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false);
  await shotPage?.screenshot({ path: join(out, 'coaching-failure.png') }).catch(() => {});
  console.log(await shotPage?.locator('.v3co-list').innerText().catch(() => '(no list)'));
}
await browser.close();
await server.stop();
done({});
