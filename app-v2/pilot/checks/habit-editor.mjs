// ROUTINE V3.1, 1.1.4: Routine is the one place a habit is created and changed. From This week, a habit's
// default opens Routine's editor on that habit ("Edit in Routine"); a change made there is what This week,
// Today and Routine show; nothing of its history, timer or recurrence is lost; the day's exceptions stay in
// This week. Made-up data, Chromium, Tuesday 22 December 2026 10:00 Paris.
import { chromium, isolatedContext, readDb, startServer, tally } from './lib.mjs';
import { TUESDAY, openApp, section } from './app.mjs';

const { check, done } = tally('habit-editor');
const server = await startServer({ port: 8951, dist: process.env.HABIT_DIST || 'candidate', now: TUESDAY });
const browser = await chromium.launch();
const activity = async (page, id) => ((await readDb(page)).singletons?.find(r => r.id === 'routineActivities')?.value || []).find(a => a.id === id);
try {
  const { context } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await openApp(page, server.base, TUESDAY);
  await page.waitForTimeout(2500);

  // A tick first, so there is history to keep.
  await page.getByRole('button', { name: /^Creatine \+ Vitamin D: Not done/ }).click();
  await page.waitForTimeout(600);
  const before = await activity(page, 'ra-1100-stack');
  const micro = await activity(page, 'ra-micro-strength');

  await section(page, 'Plan');
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  await page.locator('.ag-item', { hasText: 'Creatine + Vitamin D' }).locator('.ag-card').click();
  check('This week keeps the day\'s exceptions with the habit (skip, move, edit this occurrence)',
    await page.getByText('Skip this occurrence').count() === 1 && await page.getByText('Edit this occurrence').count() === 1);
  check('This week no longer has its own editor of the habit: Edit in Routine', await page.getByText('Edit future routine').count() === 0 && await page.getByText('Edit in Routine').count() === 1);
  await page.getByText('Edit in Routine').click();
  const editor = page.getByRole('dialog', { name: 'Routine settings' });
  await editor.waitFor();
  check('Edit in Routine opens Routine\'s editor on that habit', await editor.getByLabel('Name').inputValue() === 'Creatine + Vitamin D');
  const home = editor.getByRole('switch', { name: 'Only at home' });
  check('Routine\'s editor has what This week\'s had: Only at home', await home.count() === 1);
  await home.click();
  await editor.getByLabel('Name').fill('Creatine + Vitamin D3');
  await editor.getByRole('button', { name: 'Save' }).click();
  await page.waitForTimeout(700);
  const after = await activity(page, 'ra-1100-stack');
  check('the change is saved on the same habit (same id, same timing, its parts kept)',
    after.title === 'Creatine + Vitamin D3' && after.homeOnly === true && after.id === before.id
    && JSON.stringify(after.timing) === JSON.stringify(before.timing) && JSON.stringify(after.children) === JSON.stringify(before.children), { before, after });
  const ticks = ((await readDb(page)).progressLog || []).filter(r => /^rc:ra-1100-stack/.test(r.id) && !r._deleted);
  check('its history stays (the tick made before the change)', ticks.length >= 1, ticks.map(r => r.id));
  check('the micro-tracker\'s recurrence and timers elsewhere are untouched', JSON.stringify(await activity(page, 'ra-micro-strength')) === JSON.stringify(micro));
  await editor.getByRole('button', { name: 'Close' }).click().catch(() => {});

  await section(page, 'Plan');
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  check('This week shows the new name', await page.locator('.ag-item', { hasText: 'Creatine + Vitamin D3' }).count() === 1);
  await section(page, 'Today');
  check('Today shows it too, once', await page.locator('.v3t-agenda').getByText('Creatine + Vitamin D3').count() === 1);
  check('no page error', errors.length === 0, errors);
  await context.close();
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false);
}
await browser.close();
await server.stop();
done({});
