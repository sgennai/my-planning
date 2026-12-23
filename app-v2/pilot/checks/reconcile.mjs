// The weekly reconciliation against the REAL Worker (wrangler dev, throwaway local D1), two devices on made-up
// data: A removes an episode and edits another's note; B, offline meanwhile with the old copies, comes back and
// reconciles (forced, as a device that never made one). Nothing removed comes back, nothing older replaces newer,
// and A, B and the server agree. Needs WRANGLER and PLAYWRIGHT_CORE, like integrity.mjs.
import { chromium, isolatedContext, readDb, startServer, tally, waitFor } from './lib.mjs';
import { openApp, section } from './app.mjs';

if (!process.env.WRANGLER) throw new Error('reconcile needs WRANGLER (the real Worker).');
const { check, done } = tally('reconcile');
const browser = await chromium.launch();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const focus = page => page.evaluate(() => window.dispatchEvent(new Event('focus')));
const server = await startServer({ port: 8895 });
const rows = async () => ((await server.state()).stores.content || []).filter(r => r.id.startsWith('li:'));
const live = list => list.filter(r => !(r.deleted || r._deleted));
const items = async page => ((await readDb(page)).content || []).filter(r => r.id?.startsWith('li:') && !r._deleted);

async function device() {
  const { context, outside } = await isolatedContext(browser, { viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await openApp(page, server.base);
  await sleep(3000);
  return { context, page, outside, errors };
}
async function addEpisode(page, title) {
  await section(page, 'Podcasts');
  await page.getByRole('button', { name: /Add episode/ }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Link to the episode').fill(`https://podcast.example/${encodeURIComponent(title)}`);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
}

try {
  const A = await device();
  const B = await device();
  await addEpisode(A.page, 'To remove');
  await addEpisode(A.page, 'To edit');
  await sleep(3500);
  await focus(B.page); await sleep(3500);
  check('both devices and the server hold the two episodes', (await items(B.page)).length === 2 && live(await rows()).length === 2);

  // B goes offline with its copies; A removes one episode and edits the other's note.
  await B.context.setOffline(true);
  await section(A.page, 'Podcasts');
  const edited = A.page.locator('.v3l-item', { hasText: 'To edit' });
  await edited.getByLabel('Note').click();
  await edited.getByLabel('Note').fill('Newer, written on A');
  await A.page.getByRole('heading', { name: 'Podcasts', exact: true }).click(); // the note is kept on leaving it
  await A.page.locator('.v3l-item', { hasText: 'To remove' }).getByRole('button', { name: 'Remove' }).click();
  await sleep(3500);
  const afterA = await rows();
  const removedId = afterA.find(r => (r.deleted || r._deleted))?.id;
  check('A\'s removal and edit reach the server', !!removedId && live(afterA).length === 1 && JSON.stringify(live(afterA)[0].payload).includes('Newer, written on A'));

  // B comes back and reconciles: everything pulled, what the server lacks or holds older sent.
  await B.page.evaluate(() => localStorage.removeItem('my-planning-sync-reconciled'));
  await B.context.setOffline(false);
  await B.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await focus(B.page);
  await waitFor(async () => (await B.page.evaluate(() => localStorage.getItem('my-planning-sync-reconciled'))) || null, { timeout: 20000, what: 'B\'s reconciliation' });
  await sleep(3000);
  const server2 = await rows();
  check('after B\'s reconciliation the removed episode stays removed on the server', server2.some(r => r.id === removedId && (r.deleted || r._deleted)) && live(server2).length === 1);
  check('and the server keeps A\'s newer note', JSON.stringify(live(server2)[0]?.payload || {}).includes('Newer, written on A'));
  const onB = await items(B.page);
  check('B drops the removed episode and takes the newer note', onB.length === 1 && onB[0].note === 'Newer, written on A', onB.map(i => [i.id, i.note]));
  await focus(A.page); await sleep(3000);
  const onA = await items(A.page);
  check('A, B and the server agree', onA.length === 1 && onA[0].id === onB[0].id && onA[0].note === onB[0].note);
  check('no request left this computer', A.outside.length === 0 && B.outside.length === 0, [...A.outside, ...B.outside]);
  check('no page error', A.errors.length === 0 && B.errors.length === 0, [...A.errors, ...B.errors]);
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false);
}
await browser.close();
await server.stop();
done({});
