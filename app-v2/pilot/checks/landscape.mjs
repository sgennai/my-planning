// ROUTINE V3.1.1, 4: an iPhone held sideways, 844 x 390 (WebKit, light and dark). On opening, Today shows its focus's
// Prepare lesson and the next habit whole (its tick included), with a short name and a long one; This week shows
// events in each of its three views, early, mid-morning and late; the view you chose is kept; Briefings shows its
// first edition and Open edition. All above the bottom bar, controls 44 px. Made-up data, Tuesday 22 December 2026.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { webkit, isolatedContext, out, pilot, startServer, tally } from './lib.mjs';
import { TUESDAY, openApp, section, setDark } from './app.mjs';

const { check, done } = tally('landscape');
const DIST = process.env.LANDSCAPE_DIST || 'candidate';
const PHONE = { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
const TIMES = [['06:30', '2026-12-22T05:30:00.000Z'], ['10:00', TUESDAY], ['22:30', '2026-12-22T21:30:00.000Z']];

// A dataset where the next habit's name takes three lines (made up), as in the visual extras.
const seed = JSON.parse(readFileSync(join(pilot, 'fixtures', 'seed.json'), 'utf8'));
const acts = seed.stores.singletons.find(r => r.id === 'routineActivities');
const av = JSON.parse(acts.payload);
av.value.find(a => a.id === 'ra-1100-stack').title = 'Creatine, vitamin D, electrolytes and the long-named afternoon recovery stack';
acts.payload = JSON.stringify(av);
const longSeed = join(out, 'landscape-seed-long.json');
writeFileSync(longSeed, JSON.stringify(seed));

/** Whether an element shows whole above the bottom bar, inside the scrolling area as it opened. */
const whole = (page, sel) => page.evaluate(sel => {
  const e = document.querySelector(sel); if (!e) return { found: false };
  const r = e.getBoundingClientRect(); const m = document.querySelector('.v3s-main').getBoundingClientRect();
  const bar = document.querySelector('.v3s-bottom')?.getBoundingClientRect();
  return { found: true, top: Math.round(r.top), bottom: Math.round(r.bottom), limit: Math.round(Math.min(m.bottom, bar ? bar.top : Infinity, innerHeight)),
    ok: r.height > 0 && r.top >= m.top - 0.5 && r.bottom <= Math.min(m.bottom, bar ? bar.top : Infinity, innerHeight) + 0.5 };
}, sel);
/** The events that show, at least 16 px of them, once every scrolling frame and the grid's own header are counted. */
const shown = page => page.evaluate(() => {
  const m = document.querySelector('.v3s-main').getBoundingClientRect();
  const bar = document.querySelector('.v3s-bottom')?.getBoundingClientRect();
  const limit = Math.min(m.bottom, bar ? bar.top : Infinity, innerHeight);
  const out = [];
  for (const el of document.querySelectorAll('.cal-item, .ag-item')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    let t = Math.max(r.top, m.top), b = Math.min(r.bottom, limit);
    for (let p = el.parentElement; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(s.overflowY) && p !== document.documentElement && p !== document.body) {
        const pr = p.getBoundingClientRect(); t = Math.max(t, pr.top); b = Math.min(b, pr.bottom);
        const head = p.querySelector(':scope > .week-grid-header, :scope .week-grid-header');
        if (head && getComputedStyle(head).position === 'sticky') t = Math.max(t, head.getBoundingClientRect().bottom);
      }
    }
    if (b - t >= 16) out.push(el.textContent.trim().replace(/\s+/g, ' ').slice(0, 28));
  }
  return out;
});
const heights = (page, sel) => page.evaluate(sel => [...document.querySelectorAll(sel)].map(e => Math.round(e.getBoundingClientRect().height)), sel);

const browsers = [];
async function phone(server, theme, at) {
  const browser = await webkit.launch(); browsers.push(browser);
  const { context } = await isolatedContext(browser, { ...PHONE, colorScheme: theme });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', e => { if (!/fonts\.googleapis\.com/.test(e.message)) errors.push(e.message); });
  page.on('dialog', d => d.accept());
  await openApp(page, server.base, at);
  await page.waitForTimeout(2000);
  if (theme === 'dark') { await setDark(page); await page.waitForTimeout(300); }
  return { page, context, errors };
}
async function toWeek(page, view) {
  await section(page, 'Plan');
  await page.locator('h1.plan-v3-title').waitFor();
  if (view) await page.getByRole('button', { name: view, exact: true }).click();
  await page.waitForTimeout(1500);
}

try {
  for (const [label, seedFile] of [['short name', null], ['long name', longSeed]]) {
    if (seedFile) process.env.PILOT_SEED_FILE = seedFile; else delete process.env.PILOT_SEED_FILE;
    const server = await startServer({ port: seedFile ? 8993 : 8991, dist: DIST, now: TUESDAY });
    try {
    for (const theme of ['light', 'dark']) {
      for (const [hour, at] of TIMES) {
        await server.reset();
        const { page, context, errors } = await phone(server, theme, at);
        const tag = `${theme} ${hour} ${label}`;
        try {
        const btn = await whole(page, '.v3t-hero .v3-btn');
        check(`${tag} · Today: Prepare lesson whole on opening (${btn.top}-${btn.bottom}, room to ${btn.limit})`, btn.ok, btn);
        const lead = await whole(page, '.v3t-habit.is-lead');
        const tick = await whole(page, '.v3t-habit.is-lead .v3t-check');
        check(`${tag} · Today: the next habit whole, with its tick (${lead.top}-${lead.bottom}, room to ${lead.limit})`, lead.ok && tick.ok, { lead, tick });
        if (label === 'short name') {
          for (const view of ['Timeline', 'Day', 'Week']) {
            await toWeek(page, view);
            // The view as it opens: from Today again, back to This week.
            await section(page, 'Today'); await page.waitForTimeout(500);
            await toWeek(page, null);
            const on = await page.locator('.plan-seg button.on').innerText();
            const seen = await shown(page);
            check(`${tag} · This week, ${view}: opens on events (${seen.length}: ${seen.slice(0, 2).join(' / ')})`, on === view && seen.length > 0, { on, seen });
          }
          // The choice is kept through a reload, the three views stay.
          await page.getByRole('button', { name: 'Day', exact: true }).click();
          await page.reload(); await page.getByRole('navigation', { name: 'Sections' }).first().waitFor(); await page.waitForTimeout(1500);
          // The theme's switch is in Today's header.
          if (theme === 'dark') { await section(page, 'Today'); await setDark(page); }
          await toWeek(page, null);
          check(`${tag} · This week: the view you chose (Day) kept through a reload, the three views offered`,
            await page.locator('.plan-seg button.on').innerText() === 'Day' && await page.locator('.plan-seg button').count() === 3);
          const sizes = await heights(page, '.plan-back, .plan-controls .plan-textbtn, .plan-controls .plan-iconbtn, .plan-seg button');
          check(`${tag} · This week: its controls 44 px or more (${[...new Set(sizes)].join(', ')})`, sizes.length >= 7 && sizes.every(h => h >= 44), sizes);
          await section(page, 'Briefings');
          await page.locator('.v3b-card').first().waitFor();
          await page.waitForTimeout(800);
          const open = await whole(page, '.v3b-card .v3b-actions .v3-btn.is-primary');
          const title = await whole(page, '.v3b-card .v3b-title');
          check(`${tag} · Briefings: the first edition and its Open edition whole (${open.top}-${open.bottom}, room to ${open.limit})`, open.ok && title.ok, { open, title });
        }
        check(`${tag}: no page error`, errors.length === 0, errors);
        } catch (e) {
          check(`${tag}: ran through (${e.message.split('\n')[0]})`, false);
          await page.screenshot({ path: join(out, `landscape-failure-${theme}-${hour.replace(':', '')}.png`) }).catch(() => {});
        }
        await context.close();
      }
    }
    } finally { await server.stop(); }
  }
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false);
}
for (const b of browsers) await b.close().catch(() => {});
done({});
