// The flag off (ROUTINE V3 02 §6): the same pilot branch built without VITE_V3, and with VITE_V3=false, must
// show no V3 control and write nothing of the pilot's, while saving, the meeting kit and the reader work as
// in production. The pilot's code is in the build as a chunk nothing imports: this checks it is never loaded.
import { chromium, isolatedContext, readDb, startServer, tally } from './lib.mjs';
import { EDITION, TUESDAY, openApp, recordsOf, toConversation, toIntelligence, toTakeaways } from './app.mjs';

const { check, done } = tally('flag-off');
const browser = await chromium.launch();
let port = 8841;

for (const dist of ['off', 'false']) {
  const server = await startServer({ port: port++, dist, now: TUESDAY });
  const { context, outside } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const loaded = [];
  page.on('request', r => { if (/CoachingCard/.test(r.url())) loaded.push(r.url()); });
  // The service worker precaches every file of the build, the unused chunk included: noted, not loaded by the page.
  const precached = [];
  context.on('request', r => { if (/CoachingCard/.test(r.url()) && r.serviceWorker()) precached.push(r.url()); });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const tag = `VITE_V3 ${dist === 'off' ? 'absent' : '"false"'}:`;
  try {
    await openApp(page, server.base, TUESDAY);
    await page.waitForTimeout(2000);
    await toIntelligence(page);
    await page.getByRole('button', { name: /Open edition/ }).first().click();
    await page.getByRole('heading', { name: EDITION }).waitFor();
    check(`${tag} the reader opens the brief`, true);
    check(`${tag} the memo's save reads "Save", as in production`,
      await page.getByRole('button', { name: 'Save question for a cfo' }).count() === 1
      && await page.getByRole('button', { name: /Keep a takeaway/ }).count() === 0);
    await page.getByRole('button', { name: 'Save question for a cfo' }).scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Save question for a cfo' }).click();
    check(`${tag} saving works ("Saved")`, await page.getByRole('button', { name: 'Remove saved question for a cfo' }).count() === 1);
    await toTakeaways(page);
    await toConversation(page);
    check(`${tag} Use in conversation is the production one`, await page.getByText('Make this usable in the room.').isVisible());
    check(`${tag} no V3 control`, await page.locator('.v3c').count() === 0
      && await page.getByRole('button', { name: /ChatGPT drill|Log my return|New drill/ }).count() === 0);
    await page.getByRole('button', { name: '+ Add to meeting kit' }).click();
    check(`${tag} the meeting kit works`, await page.getByRole('button', { name: /Added to meeting kit/ }).isVisible());
    await page.waitForTimeout(800);
    const db = await readDb(page);
    const r = recordsOf(db);
    check(`${tag} the save and the kit are written as in production`, r.takeaways.length === 1 && r.kit.some(k => k.type === 'intel-kit-member'));
    check(`${tag} nothing of the pilot's is written`, r.corrections.length === 0
      && await page.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith('my-planning-v3-'))));
    check(`${tag} the reading place is kept, nothing marked read`, r.reading.length === 1 && r.readMarks.length === 0);
    check(`${tag} the page never loads the pilot's code`, loaded.length === 0, loaded);
    console.log(`      (${tag} the service worker precached ${precached.length} pilot file(s), as it does every file of the build)`);
    check(`${tag} no request left this computer`, outside.length === 0, outside);
    check(`${tag} no page error`, errors.length === 0, errors);
  } catch (e) {
    check(`${tag} ran to its end (${e.message.split('\n')[0]})`, false);
  }
  await context.close();
  server.stop();
}
await browser.close();
done();
