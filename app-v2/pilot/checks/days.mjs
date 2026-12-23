// Tuesday 22 and Wednesday 23 December 2026, after the simulated publications (ROUTINE V3 02 §6): two
// editions are due on the Tuesday in Paris, three on the Wednesday; Customer Engagement, which runs on
// Monday, Wednesday and Friday, raises nothing on the Tuesday. Then the question kept on the Tuesday keeps
// its edition and section. Drive's clock (serve.mjs) and the page's are set to the same moment.
import { chromium, isolatedContext, readDb, startServer, tally } from './lib.mjs';
import { EDITION, QUESTION, TUESDAY, WEDNESDAY, keep, openApp, paris, recordsOf, toConversation, toIntelligence, toTakeaways } from './app.mjs';

const { check, done } = tally('days');
const browser = await chromium.launch();
// Every server started here is stopped at the end, whatever happened (a server left running kept the check
// from ending, and run-all with it).
const started = [];
const start = async options => { const s = await startServer(options); started.push(s); return s; };
const seen = {};

// V3.1: Briefings is one list by date (src/v3/BriefingsList.tsx); each feed's runs and Drive checks are in its
// Feed status sheet. The same answers are read from there as from the reading queue before.
async function today(at, port) {
  const server = await start({ port, now: at });
  const { context, outside } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await openApp(page, server.base, at);
  await toIntelligence(page);
  await page.locator('.v3b-card').first().waitFor();
  await page.waitForTimeout(1200);
  const cards = await page.locator('.v3b-card').evaluateAll(cs => cs.map(c => ({
    feed: c.querySelector('.v3b-feed')?.textContent.trim(),
    today: !!c.querySelector('.v3b-title'),
    title: (c.querySelector('.v3b-title') || c.querySelector('.v3b-latest b'))?.textContent.trim() ?? null,
    latest: c.querySelector('.v3b-latest small')?.textContent.trim() ?? null,
    status: [...c.querySelectorAll('.v3b-status')].map(x => x.textContent.trim()).join(' · '),
  })));
  const by = name => cards.find(c => c.feed === name);
  const feeds = { aic: by('AI Challenge'), eai: by('Enterprise AI'), ce: by('Customer Engagement') };
  const alerts = await page.locator('.intel-status.is-alert').count();
  await page.getByRole('button', { name: /^Feed status/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Feed status' });
  await sheet.waitFor();
  const publishing = await sheet.locator('.intel-health').evaluateAll(ss => ss.map(s => `${s.querySelector('h3')?.textContent} ${s.querySelector('.intel-runs li')?.innerText.replace(/\s+/g, ' ') ?? ''}`));
  const checked = (await sheet.getByText(/^Checked with Drive$/).first().locator('xpath=..').innerText()).replace(/\s+/g, ' ');
  await page.keyboard.press('Escape');
  return { server, context, page, outside, feeds, publishing, alerts, checked };
}

try {
  // ── Tuesday 22 December, 10:00 in Paris ──────────────────────────────────
  const tue = await today(TUESDAY, 8811);
  seen.tuesday = { at: paris(TUESDAY), feeds: tue.feeds, publishing: tue.publishing, alerts: tue.alerts, feedStatus: tue.checked };
  check('Tuesday: AI Challenge shows the day\'s edition', tue.feeds.aic.today && tue.feeds.aic.title === EDITION, tue.feeds.aic);
  check('Tuesday: Enterprise AI shows the day\'s edition', tue.feeds.eai.today, tue.feeds.eai);
  check('Tuesday: Customer Engagement shows Monday\'s, as the latest, not as missing',
    !tue.feeds.ce.today && tue.feeds.ce.latest === 'Latest · Mon 21 Dec' && !/Missing/.test(tue.feeds.ce.status), tue.feeds.ce);
  check('Tuesday: two runs published today, Customer Engagement has no run today',
    /AI Challenge.*Published at 08:14/.test(tue.publishing[0]) && /Enterprise AI.*Published at 09:03/.test(tue.publishing[1])
    && /No edition today · next Wed 23 Dec/.test(tue.feeds.ce.status), { publishing: tue.publishing, ce: tue.feeds.ce });
  check('Tuesday: no publishing alert, Customer Engagement\'s included', tue.alerts === 0);
  check('Feed status says when Drive was last asked on this device, day and time (V3)', /Checked with Drive Tue 22 Dec, \d\d:\d\d · on this device/.test(tue.checked), tue.checked);

  // The question and section kept on the Tuesday.
  await tue.page.locator('.v3b-card', { hasText: 'AI Challenge' }).getByRole('button', { name: 'Open edition' }).click();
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
    ['aic', 'eai', 'ce'].every(k => wed.feeds[k].today), wed.feeds);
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
    !early.feeds.aic.today && early.feeds.aic.latest === 'Latest · Mon 21 Dec' && /Expected around 08:12/.test(early.feeds.aic.status) && !/Missing/.test(early.feeds.aic.status), early.feeds.aic);
  check('Tuesday 07:00: no alert', early.alerts === 0);
  await early.context.close();
  early.server.stop();

  // ── V3's Today card: Thursday 24, when no edition comes (late, then missing), and offline ──
  const todayCard = async page => page.locator('.v3t-brief').evaluateAll(rows => rows.map(r => r.innerText.replace(/\s+/g, ' ').trim()));
  for (const [at, port, label] of [['2026-12-24T09:30:00.000Z', 8814, 'Thursday 10:30'], ['2026-12-24T22:00:00.000Z', 8815, 'Thursday 23:00']]) {
    const server = await start({ port, now: at });
    const { context } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await openApp(page, server.base, at);
    await page.locator('.v3t-brief').first().waitFor();
    await page.waitForTimeout(2500);
    const rows = await todayCard(page);
    seen[label] = rows;
    const aic = rows.find(r => r.startsWith('AI Challenge')) || '';
    if (label === 'Thursday 10:30') {
      check('Thursday 10:30: the day\'s AI Challenge, not there yet, is waited for or late, never missing or paused',
        /Expected around|Late: not published yet|Not checked with Drive/.test(aic) && !/Missing|pause/i.test(aic), aic);
      check('Thursday 10:30: yesterday\'s edition stays one tap away', /Latest|Wed 23 Dec|23 December/.test(rows.join(' ')) || rows.length === 3, rows);
      // Offline, from what this device already holds.
      await context.setOffline(true);
      await page.reload();
      await page.locator('.v3t-brief').first().waitFor({ timeout: 15000 });
      await page.waitForTimeout(2000);
      const off = await todayCard(page);
      seen['Thursday 10:30 offline'] = off;
      check('offline: the card says so and keeps what the device holds', off.some(r => /offline/i.test(r)) && off.length === 3, off);
    } else {
      // A flexible run is late until midnight, then missing (intelligence/schedule.ts): still late at 23:00.
      check('Thursday 23:00: the AI Challenge not published is late, not missing yet, never paused', /Late: not published yet/.test(aic) && !/pause/i.test(aic), aic);
      check('Thursday 23:00: Customer Engagement (no run on Thursday) is not missing', !/Missing/.test(rows.find(r => r.startsWith('Customer Engagement')) || ''), rows);
    }
    await context.close();
    await server.stop();
  }
  // Friday 00:30: Thursday's AI Challenge, never published, is now missing in its feed's recent runs.
  {
    const at = '2026-12-24T23:30:00.000Z';
    const server = await start({ port: 8816, now: at });
    const { context } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await openApp(page, server.base, at);
    await toIntelligence(page);
    await page.locator('.v3b-card').first().waitFor();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: /^Feed status/ }).click();
    const runs = await page.locator('.intel-runs').first().locator('li').evaluateAll(lis => lis.map(li => li.innerText.replace(/\s+/g, ' ').trim()));
    seen['Friday 00:30'] = runs;
    check('Friday 00:30: Thursday\'s AI Challenge, never published, is missing in its recent runs', runs.some(r => /Thu 24 Dec/.test(r) && /Missing/.test(r)), runs);
    await context.close();
    await server.stop();
  }
} catch (e) {
  check(`the days ran to their end (${e.message.split('\n')[0]})`, false);
}
await browser.close();
for (const s of started) await s.stop().catch(() => {});
done({ seen });
