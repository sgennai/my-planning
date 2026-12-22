// Pictures of V3's places, to be looked at (QA, "Revue visuelle"): each place on a Mac and an iPhone, light
// and dark, on made-up data, Tuesday 22 December 2026 at 10:00 in Paris. Pictures only; the checks are elsewhere.
//   node pilot/checks/look.mjs [mac|ipad|iphone …]
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { chromium, webkit, isolatedContext, out, startServer } from './lib.mjs';
import { TUESDAY, keep, openApp } from './app.mjs';

const dir = join(out, 'look');
mkdirSync(dir, { recursive: true });
const DEVICES = {
  mac: { engine: chromium, opts: { viewport: { width: 1440, height: 900 } } },
  ipad: { engine: webkit, opts: { viewport: { width: 810, height: 1080 }, hasTouch: true } },
  iphone: { engine: webkit, opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
};
const pick = process.argv.slice(2).filter(a => DEVICES[a]);
const server = await startServer({ port: 8901, now: TUESDAY });

async function go(page, wide, label, tab) {
  if (wide) await page.getByRole('complementary').getByRole('button', { name: new RegExp(`^${label}`) }).first().click();
  else if (tab) await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: tab }).click();
  await page.waitForTimeout(900);
}

for (const name of pick.length ? pick : Object.keys(DEVICES)) {
  const d = DEVICES[name];
  const browser = await d.engine.launch();
  for (const theme of ['light', 'dark']) {
    await server.reset();
    const { context, outside } = await isolatedContext(browser, { ...d.opts, colorScheme: theme });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const shot = async what => { await page.waitForTimeout(400); await page.screenshot({ animations: 'disabled', path: join(dir, `${name}-${theme}-${what}.png`) }); };
    try {
      await openApp(page, server.base, TUESDAY);
      await page.waitForTimeout(2500);
      if (theme === 'dark') await page.getByRole('button', { name: /Switch to dark theme/ }).click();
      await page.waitForTimeout(1500);
      const wide = await page.evaluate(() => matchMedia('(min-width: 1001px)').matches);
      await shot('today');
      await page.evaluate(() => document.querySelector('.v3s-main')?.scrollTo(0, 99999));
      await shot('today-end');
      await go(page, wide, 'This week', null);
      if (!wide) { await page.getByRole('button', { name: 'This week' }).first().click(); await page.waitForTimeout(900); }
      await shot('week');
      await go(page, wide, 'Briefings', 'Library');
      if (!wide) { await shot('library'); await page.getByRole('button', { name: /^Briefings/ }).click(); await page.waitForTimeout(900); }
      await shot('briefings');
      await page.getByRole('button', { name: /Open edition/ }).first().click();
      await page.waitForTimeout(800);
      await keep(page, 'question for a cfo');
      await page.waitForTimeout(400);
      await shot('reader-kept');
      if (wide) await go(page, wide, 'Takeaways', null);
      else await page.getByRole('tab', { name: /^Takeaways/ }).first().click();
      await page.getByRole('tab', { name: 'Use in conversation' }).click();
      await page.waitForTimeout(800);
      await shot('takeaways');
      await go(page, wide, 'Podcasts', 'Library');
      if (!wide) { await page.getByRole('button', { name: /^Podcasts/ }).click(); await page.waitForTimeout(800); }
      await shot('podcasts');
      await go(page, wide, 'Coaching', 'Coaching');
      await shot('coaching');
      await go(page, wide, 'Career', 'Career');
      await page.getByRole('button', { name: /^Interview preparation/ }).click();
      await shot('career');
      console.log(`${name} ${theme}: ok${outside.length ? `, ${outside.length} outside` : ''}${errors.length ? `, errors: ${errors.join(' | ').slice(0, 300)}` : ''}`);
    } catch (e) {
      console.log(`${name} ${theme}: FAILED ${e.message.split('\n')[0]}`);
      await page.screenshot({ path: join(dir, `${name}-${theme}-failure.png`) }).catch(() => {});
    }
    await context.close();
  }
  await browser.close();
}
await server.stop();
