// Two isolated browsers on one sync double (ROUTINE V3 02 §4 and §6): the same attempt replicated stays one
// correction; two attempts started apart, offline, are both kept; the same attempt changed on both, offline,
// shows as a conflict on both, nothing silently overwritten, until one version is kept. Simulated: the sync
// Worker and D1 (the double in serve.mjs reproduces their pull, push and last-write-wins, not their code),
// and when a sync runs (a focus event stands for coming back to the app).
import { join } from 'node:path';
import { chromium, isolatedContext, out, readDb, startServer, tally, waitFor } from './lib.mjs';
import { TUESDAY, keep, openApp, recordsOf, toConversation, toIntelligence, toTakeaways } from './app.mjs';

const { check, done } = tally('two-browsers');
const server = await startServer({ port: 8831, now: TUESDAY });
const browser = await chromium.launch();
const devices = {};
for (const name of ['A', 'B']) {
  const { context, outside } = await isolatedContext(browser, { viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  devices[name] = { context, outside, page, card: page.locator('.v3c-card') };
}
const { A, B } = devices;
const sync = async d => { await d.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await d.page.waitForTimeout(1800); };
const attempts = async d => {
  const by = new Map();
  for (const c of recordsOf(await readDb(d.page)).corrections) by.set(c.attemptId, [...(by.get(c.attemptId) || []), c]);
  return by;
};
const serverCc = async () => ((await server.state()).stores.content || []).filter(r => r.id.startsWith('cc:'));
async function toCard(d) {
  await toIntelligence(d.page);
  await toTakeaways(d.page);
  await toConversation(d.page);
  await d.card.waitFor();
}
async function drill(d, text, from = 'New drill') {
  await d.card.getByRole('button', { name: from }).click();
  await d.page.getByRole('dialog', { name: 'ChatGPT drill' }).getByRole('button', { name: /Log my return/ }).click();
  const ret = d.page.getByRole('dialog', { name: 'Log my return' });
  await ret.getByLabel('One correction to keep').fill(text);
  await ret.getByRole('button', { name: /Save note/ }).click();
  await d.page.locator('.v3c-box-title.is-saved').waitFor();
}
try {
  // A keeps the question and logs a first correction; B, a fresh browser, joins.
  await openApp(A.page, server.base, TUESDAY);
  await A.page.waitForTimeout(2500);
  await toIntelligence(A.page);
  await A.page.getByRole('button', { name: /Open edition/ }).first().click();
  await keep(A.page, 'question for a cfo');
  await toTakeaways(A.page);
  await toConversation(A.page);
  await drill(A, 'First correction, from A.', 'ChatGPT drill');
  await sync(A);
  await waitFor(async () => (await serverCc()).length === 1, { what: 'A\'s correction on the double' });
  await openApp(B.page, server.base, TUESDAY);
  await B.page.waitForTimeout(2500);
  await toCard(B);
  check('B, another browser, sees A\'s takeaway and correction', (await B.card.innerText()).includes('First correction, from A.'));

  // ── The same attempt replicated ───────────────────────────────────────────
  const at = (await server.pushes()).findIndex(p => p.body.includes('"cc:'));
  await server.replayPush(at);
  await server.replayPush(at);
  await sync(A); await sync(B);
  check('the same attempt replicated twice stays one correction, on the server and on both', (await serverCc()).length === 1
    && (await attempts(A)).size === 1 && (await attempts(B)).size === 1);

  // ── Two attempts started apart, both offline ──────────────────────────────
  await A.context.setOffline(true); await B.context.setOffline(true);
  await drill(A, 'A, offline: lead with the review rate.');
  await drill(B, 'B, offline: ask about call-backs first.');
  await A.context.setOffline(false); await B.context.setOffline(false);
  await sync(A); await sync(B); await sync(A);
  const a2 = await attempts(A); const b2 = await attempts(B);
  check('two attempts started apart offline are both kept, on both browsers', a2.size === 3 && b2.size === 3, { A: a2.size, B: b2.size });
  const bTexts = await B.card.locator('.v3c-correction-text').allInnerTexts();
  check('…and both are readable', bTexts.includes('A, offline: lead with the review rate.') && bTexts.includes('B, offline: ask about call-backs first.'), bTexts);

  // ── The same attempt changed on both, offline ─────────────────────────────
  // The first correction is the oldest: the last in the list on both.
  const first = [...a2.entries()].find(([, revs]) => revs.some(r => r.correction === 'First correction, from A.'))[0];
  await A.context.setOffline(true); await B.context.setOffline(true);
  await A.card.getByRole('button', { name: /^Edit the correction/ }).last().click();
  await A.page.getByRole('dialog', { name: 'Log my return' }).getByLabel('One correction to keep').fill('First correction, as changed on A.');
  await A.page.getByRole('dialog', { name: 'Log my return' }).getByRole('button', { name: /Save note/ }).click();
  await B.card.getByRole('button', { name: /^Edit the correction/ }).last().click();
  await B.page.getByRole('dialog', { name: 'Log my return' }).getByLabel('One correction to keep').fill('First correction, as changed on B.');
  await B.page.getByRole('dialog', { name: 'Log my return' }).getByRole('button', { name: /Save note/ }).click();
  await A.context.setOffline(false); await B.context.setOffline(false);
  await sync(A); await sync(B); await sync(A);
  const conflictA = await A.card.locator('.v3c-conflict').innerText().catch(() => '');
  const conflictB = await B.card.locator('.v3c-conflict').innerText().catch(() => '');
  check('the same attempt changed on both shows as a conflict on A, both versions there',
    conflictA.includes('Changed on two devices') && conflictA.includes('as changed on A') && conflictA.includes('as changed on B'), conflictA);
  check('…and on B', conflictB.includes('as changed on A') && conflictB.includes('as changed on B'), conflictB);
  const revs = (await attempts(A)).get(first);
  check('nothing was overwritten: the original and both changes are all on record', revs?.length === 3, revs?.map(r => r.correction));
  await A.page.screenshot({ animations: 'disabled', path: join(out, 'shots', 'mac-conflict.png') });

  // Keeping one settles it everywhere.
  const keepA = A.card.locator('.v3c-version', { hasText: 'as changed on A' }).getByRole('button', { name: 'Keep this version' });
  await keepA.click();
  await A.page.waitForTimeout(500);
  await sync(A); await sync(B);
  const settledB = await B.card.innerText();
  check('after Keep this version on A, B shows no conflict and the version kept',
    !settledB.includes('Changed on two devices') && settledB.includes('First correction, as changed on A.'), settledB.slice(0, 400));
  check('the version not kept stays on record', (await attempts(B)).get(first)?.some(r => r.correction === 'First correction, as changed on B.'));
  for (const [n, d] of Object.entries(devices)) {
    const r = recordsOf(await readDb(d.page));
    check(`${n}: no read mark, no habit ticked`, r.readMarks.length === 0 && r.ticks.length === 0);
    check(`${n}: no request left this computer`, d.outside.length === 0, d.outside);
  }
} catch (e) {
  check(`two browsers ran to their end (${e.message.split('\n')[0]})`, false);
  await A.page.screenshot({ path: join(out, 'shots', 'two-browsers-failure-A.png') }).catch(() => {});
  await B.page.screenshot({ path: join(out, 'shots', 'two-browsers-failure-B.png') }).catch(() => {});
}
await browser.close();
server.stop();
done({ simulated: ['the sync Worker and D1 (a local double with the same pull, push and last-write-wins)', 'when a sync runs (a focus event)', 'Google Drive (fixture editions)'] });
