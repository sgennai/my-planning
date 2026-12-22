// Tuesday 22 and Wednesday 23 December 2026, after the simulated publications (ROUTINE V3 02 §6): two
// editions are due on the Tuesday in Paris, three on the Wednesday; Customer Engagement, which runs on
// Monday, Wednesday and Friday, raises nothing on the Tuesday. Then the question kept on the Tuesday keeps
// its edition and section. Drive's clock (serve.mjs) and the page's are set to the same moment.
import { chromium, isolatedContext, readDb, startServer, tally } from './lib.mjs';
import { EDITION, QUESTION, TUESDAY, WEDNESDAY, keep, openApp, paris, recordsOf, toConversation, toIntelligence, toTakeaways } from './app.mjs';

const { check, done } = tally('days');
const browser = await chromium.launch();
const seen = {};

async function today(at, port) {
  const server = await startServer({ port, now: at });
  const { context, outside } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await openApp(page, server.base, at);
  await toIntelligence(page);
  await page.getByRole('button', { name: /Open edition/ }).first().waitFor();
  await page.waitForTimeout(1200);
  const feeds = {};
  for (const [key, label] of [['aic', 'AI CHALLENGE'], ['eai', 'ENTERPRISE AI'], ['ce', 'CUSTOMER ENGAGEMENT']]) {
    await page.getByRole('button', { name: new RegExp(label, 'i') }).first().click();
    feeds[key] = {
      pill: (await page.locator('.today-pill').first().innerText()).replace(/\s+/g, ' ').trim(),
      title: (await page.locator('.today-title').first().innerText()).trim(),
    };
  }
  const publishing = await page.locator('.intel-publishing li').evaluateAll(lis => lis.map(li => li.innerText.replace(/\s+/g, ' ').trim()));
  const alerts = await page.locator('.intel-status.is-alert').count();
  await page.locator('.intel-publishing-open').click();
  const checked = (await page.getByText(/^Checked with Drive$/).first().locator('xpath=..').innerText()).replace(/\s+/g, ' ');
  await page.keyboard.press('Escape');
  return { server, context, page, outside, feeds, publishing, alerts, checked };
}

try {
  // ── Tuesday 22 December, 10:00 in Paris ──────────────────────────────────
  const tue = await today(TUESDAY, 8811);
  seen.tuesday = { at: paris(TUESDAY), feeds: tue.feeds, publishing: tue.publishing, alerts: tue.alerts, feedStatus: tue.checked };
  check('Tuesday: AI Challenge shows the day\'s edition', tue.feeds.aic.pill === '• Latest edition' && tue.feeds.aic.title === EDITION, tue.feeds.aic);
  check('Tuesday: Enterprise AI shows the day\'s edition', tue.feeds.eai.pill === '• Latest edition', tue.feeds.eai);
  check('Tuesday: Customer Engagement shows Monday\'s, as the latest, not as missing', tue.feeds.ce.pill === '• Latest · Mon 21 Dec', tue.feeds.ce);
  check('Tuesday: two runs published today, Customer Engagement has no run today',
    /AI Challenge.*Published at 08:14/.test(tue.publishing[0]) && /Enterprise AI.*Published at 09:03/.test(tue.publishing[1])
    && /Customer Engagement.*No run today · next Wed 23 Dec/.test(tue.publishing[2]), tue.publishing);
  check('Tuesday: no publishing alert, Customer Engagement\'s included', tue.alerts === 0);
  check('Feed status says when Drive was last asked (the time only: the known gap, unchanged here)', /Checked with Drive at \d\d:\d\d/.test(tue.checked), tue.checked);

  // The question and section kept on the Tuesday.
  await tue.page.getByRole('button', { name: /AI CHALLENGE/i }).first().click();
  await tue.page.getByRole('button', { name: /Open edition/ }).first().click();
  await tue.page.getByRole('heading', { name: EDITION }).waitFor();
  await keep(tue.page, 'question for a cfo');
  await toTakeaways(tue.page);
  await toConversation(tue.page);
  const card = tue.page.locator('.v3c-card');
  await card.waitFor();
  const t = recordsOf(await readDb(tue.page)).takeaways[0];
  check('the question kept is the source\'s, word for word', (await card.locator('.v3c-question').innerText()).trim() === QUESTION);
  check('it keeps its edition, its day and its section',
    t?.editionTitle === EDITION && t?.editionDate === '2026-12-22' && t?.sectionTitle === 'Executive discovery questions' && t?.label === 'Question for a CFO', t);
  check('Tuesday: nothing left this computer', tue.outside.length === 0, tue.outside);
  await tue.context.close();
  tue.server.stop();

  // ── Wednesday 23 December, 10:00 in Paris ────────────────────────────────
  const wed = await today(WEDNESDAY, 8812);
  seen.wednesday = { at: paris(WEDNESDAY), feeds: wed.feeds, publishing: wed.publishing, alerts: wed.alerts };
  check('Wednesday: the three feeds show the day\'s edition',
    ['aic', 'eai', 'ce'].every(k => wed.feeds[k].pill === '• Latest edition'), wed.feeds);
  check('Wednesday: three runs published today',
    wed.publishing.every(line => /Published at/.test(line)) && wed.publishing.length === 3, wed.publishing);
  check('Wednesday: no publishing alert', wed.alerts === 0);
  check('Wednesday: nothing left this computer', wed.outside.length === 0, wed.outside);
  await wed.context.close();
  wed.server.stop();

  // ── Tuesday 07:00, before the morning's runs: waiting, never missing ─────
  const early = await today('2026-12-22T06:00:00.000Z', 8813);
  seen.tuesdayEarly = { at: paris('2026-12-22T06:00:00.000Z'), feeds: early.feeds, publishing: early.publishing, alerts: early.alerts };
  check('Tuesday 07:00: AI Challenge still shows Monday\'s, and its run is expected, not missing',
    early.feeds.aic.pill === '• Latest · Mon 21 Dec' && /Expected around 08:12/.test(early.publishing[0]), { pill: early.feeds.aic.pill, line: early.publishing[0] });
  check('Tuesday 07:00: no alert', early.alerts === 0);
  await early.context.close();
  early.server.stop();
} catch (e) {
  check(`the days ran to their end (${e.message.split('\n')[0]})`, false);
}
await browser.close();
done({ seen });
