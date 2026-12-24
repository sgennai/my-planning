// ROUTINE V3.1.1: an iPhone 13 Pro held sideways, its safe areas simulated. A Home Screen app (viewport-fit=cover)
// gets 844 x 390 CSS px and env(safe-area-inset-*) = left 47, right 47, bottom 21, top 0, the notch on the left or
// the right (iOS reports the same insets both ways). The CSS's env() values are written as those numbers (the
// service worker blocked, so the files come from the network). Then, light and dark, with a short and a long habit
// name: Today shows Prepare lesson and the next habit whole, This week its controls and events in its three views,
// Briefings its first edition and Open edition, all inside the safe rectangle and above the bottom bar. At 200 %:
// Safari's page zoom (422 x 195 CSS px, the insets halved) and iOS Text Size at the app's largest (2x, through
// -apple-system-body): the same reached by scrolling, and Day's last rows reached by scrolling what a person can
// scroll. Made-up data, Tuesday 22 December 2026 10:00 Paris.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { webkit, isolatedContext, out, pilot, startServer, tally } from './lib.mjs';
import { TUESDAY, openApp, section, setDark } from './app.mjs';

const { check, done } = tally('safe-areas');
const DIST = process.env.SAFE_DIST || 'candidate';
const IPHONE = { top: 0, right: 47, bottom: 21, left: 47 };
const SETUPS = [
  ['notch left', { width: 844, height: 390 }, IPHONE, 3, 1],
  ['notch right', { width: 844, height: 390 }, IPHONE, 3, 1],
  ['page zoom 200 %', { width: 422, height: 195 }, { top: 0, right: 23.5, bottom: 10.5, left: 23.5 }, 6, 1],
  ['Text Size 200 %', { width: 844, height: 390 }, IPHONE, 3, 2],
];

// A dataset where the next habit's name takes several lines (made up).
const seed = JSON.parse(readFileSync(join(pilot, 'fixtures', 'seed.json'), 'utf8'));
const acts = seed.stores.singletons.find(r => r.id === 'routineActivities');
const av = JSON.parse(acts.payload);
av.value.find(a => a.id === 'ra-1100-stack').title = 'Creatine, vitamin D, electrolytes and the long-named afternoon recovery stack';
acts.payload = JSON.stringify(av);
const longSeed = join(out, 'safe-areas-seed-long.json');
writeFileSync(longSeed, JSON.stringify(seed));

const browsers = [];
async function phone(server, viewport, ins, dsf, textScale, theme) {
  const browser = await webkit.launch(); browsers.push(browser);
  const { context } = await isolatedContext(browser, { viewport, isMobile: true, hasTouch: true, deviceScaleFactor: dsf, colorScheme: theme, serviceWorkers: 'block' });
  await context.route(u => u.toString().startsWith('http://127.0.0.1') && /\.css$/.test(new URL(u).pathname), async route => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/env\(\s*safe-area-inset-(top|right|bottom|left)\s*(,\s*[^()]*?)?\)/g, (m, side) => `${ins[side]}px`);
    await route.fulfill({ response: res, body, headers: { ...res.headers(), 'content-type': 'text/css' } });
  });
  // iOS Text Size reaches a page through -apple-system-body (17 px at the usual size).
  if (textScale !== 1) await context.addInitScript(px => {
    const real = window.getComputedStyle;
    window.getComputedStyle = function (el, p) {
      const s = real.call(this, el, p);
      if (el && el.style && /-apple-system-body/.test(el.style.font)) return new Proxy(s, { get: (t, k) => (k === 'fontSize' ? `${px}px` : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
      return s;
    };
  }, 17 * textScale);
  const page = await context.newPage();
  const errors = []; page.on('pageerror', e => { if (!/fonts\.googleapis\.com/.test(e.message)) errors.push(e.message); });
  await openApp(page, server.base, TUESDAY);
  await page.waitForTimeout(2000);
  if (theme === 'dark') { await setDark(page); await page.waitForTimeout(300); }
  return { page, context, errors };
}

/**
 * An element as a person reaches it: every frame they can scroll (overflow auto or scroll) brought to it, innermost
 * first, if asked; then whether it shows whole inside the safe rectangle, above the bottom bar and every frame's edge.
 */
const shows = (page, sel, ins, scroll) => page.evaluate(([sel, ins, scroll]) => {
  const all = document.querySelectorAll(sel); const el = all[all.length - 1];
  if (!el) return { found: false, ok: false };
  if (scroll) for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (!/(auto|scroll)/.test(s.overflowY) || p.scrollHeight <= p.clientHeight) continue;
    const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect();
    if (r.bottom > pr.bottom) p.scrollTop += r.bottom - pr.bottom + 4;
    else if (r.top < pr.top) p.scrollTop -= pr.top - r.top + 4;
  }
  const r = el.getBoundingClientRect();
  const bar = document.querySelector('.v3s-bottom')?.getBoundingClientRect();
  let top = ins.top, bottom = innerHeight - ins.bottom;
  if (bar && !el.closest('.v3s-bottom')) bottom = Math.min(bottom, bar.top);
  for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    if (getComputedStyle(p).overflowY !== 'visible') { const pr = p.getBoundingClientRect(); top = Math.max(top, pr.top); bottom = Math.min(bottom, pr.bottom); }
    const head = p.querySelector(':scope > .week-grid-header');
    if (head && getComputedStyle(head).position === 'sticky' && !el.closest('.week-grid-header')) top = Math.max(top, head.getBoundingClientRect().bottom);
  }
  const ok = r.width > 0 && r.left >= ins.left - 0.5 && r.right <= innerWidth - ins.right + 0.5 && r.top >= top - 0.5 && r.bottom <= bottom + 0.5;
  return { found: true, ok, box: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], room: [ins.left, Math.round(top), innerWidth - ins.right, Math.round(bottom)], text: el.textContent.trim().slice(0, 24) };
}, [sel, ins, scroll]);
/** Events showing 16 px or more inside the safe rectangle and above the bar, frames counted. */
const events = (page, ins) => page.evaluate(ins => {
  const bar = document.querySelector('.v3s-bottom')?.getBoundingClientRect();
  const floor = Math.min(innerHeight - ins.bottom, bar ? bar.top : Infinity);
  let n = 0;
  for (const el of document.querySelectorAll('.cal-item, .ag-item')) {
    const r = el.getBoundingClientRect(); if (!r.width) continue;
    let t = Math.max(r.top, ins.top), b = Math.min(r.bottom, floor);
    const l = Math.max(r.left, ins.left), rr = Math.min(r.right, innerWidth - ins.right);
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      if (getComputedStyle(p).overflowY !== 'visible') { const pr = p.getBoundingClientRect(); t = Math.max(t, pr.top); b = Math.min(b, pr.bottom); }
      const head = p.querySelector(':scope > .week-grid-header'); if (head && getComputedStyle(head).position === 'sticky') t = Math.max(t, head.getBoundingClientRect().bottom);
    }
    if (b - t >= 16 && rr - l >= 16) n++;
  }
  return n;
}, ins);
const toWeek = async (page, view) => {
  await section(page, 'Plan'); await page.locator('h1.plan-v3-title').waitFor();
  await page.getByRole('button', { name: view, exact: true }).click();
  await section(page, 'Today'); await page.waitForTimeout(300);
  await section(page, 'Plan'); await page.waitForTimeout(1500);
};

try {
  for (const [label, seedFile] of [['short name', null], ['long name', longSeed]]) {
    if (seedFile) process.env.PILOT_SEED_FILE = seedFile; else delete process.env.PILOT_SEED_FILE;
    const server = await startServer({ port: seedFile ? 8959 : 8957, dist: DIST, now: TUESDAY });
    try {
      for (const [setup, viewport, ins, dsf, ts] of SETUPS) {
        if (label === 'long name' && setup !== 'notch left') continue;
        for (const theme of setup.startsWith('notch') && label === 'short name' ? ['light', 'dark'] : ['light']) {
          await server.reset();
          const { page, context, errors } = await phone(server, viewport, ins, dsf, ts, theme);
          const tag = `${setup} ${theme} ${label}`;
          const first = setup.startsWith('notch') || (setup === 'Text Size 200 %');   // on the first screen, as opened
          try {
            // Today: as opened at 844 x 390; reached by scrolling at 200 % zoom.
            const today = [];
            for (const [n, s] of [['title', '.v3t-head .v3p-title'], ['header buttons', '.v3t-head .v3p-tools'], ['Prepare lesson', '.v3t-hero .v3-btn'], ['next habit', '.v3t-habit.is-lead'], ['its tick', '.v3t-habit.is-lead .v3t-check'], ['bottom bar', '.v3s-bottom']]) {
              today.push({ n, ...(await shows(page, s, ins, !first)) });
            }
            check(`${tag} · Today: title, buttons, Prepare lesson, the next habit and its tick, the bar inside the safe area${first ? ' on opening' : ', reached by scrolling'}`, today.every(x => x.ok), today.filter(x => !x.ok));
            if (label === 'short name') {
              for (const view of ['Timeline', 'Day', 'Week']) {
                await toWeek(page, view);
                const head = [];
                for (const [n, s] of [['back', '.plan-back'], ['title', 'h1.plan-v3-title'], ['Today', '.plan-controls .plan-textbtn'], ['previous', '.plan-controls .plan-iconbtn'], ['views', '.plan-seg']]) head.push({ n, ...(await shows(page, s, ins, !first)) });
                const n = await events(page, ins);
                check(`${tag} · This week ${view}: header and controls inside the safe area${first ? `, ${n} events on opening` : ''}`, head.every(x => x.ok) && (!first || n > 0), { head: head.filter(x => !x.ok), n });
                if (view === 'Day') {
                  const last = await shows(page, '.plan-day-grid .time-gutter > *', ins, true);
                  check(`${tag} · Day: its last row (${last.text}) reached, whole, above the bar and inside the safe area (${last.box?.join(',')} in ${last.room?.join(',')})`, last.ok, last);
                }
              }
              await section(page, 'Briefings'); await page.locator('.v3b-card').first().waitFor(); await page.waitForTimeout(800);
              const brief = [];
              for (const [n, s] of [['tabs', '.intel-nav-tabs'], ['back', '.v3b-head .v3p-back'], ['first edition', '.v3b-list > :first-child .v3b-title'], ['Open edition', '.v3b-list > :first-child .v3b-actions .v3-btn.is-primary']]) {
                brief.push({ n, ...(await shows(page, s, ins, !(setup.startsWith('notch')))) });
              }
              check(`${tag} · Briefings: the tabs, back, the first edition and its Open edition inside the safe area${setup.startsWith('notch') ? ' on opening' : ', reached by scrolling'}`, brief.every(x => x.ok), brief.filter(x => !x.ok));
            }
            check(`${tag}: no page error`, errors.length === 0, errors);
          } catch (e) {
            check(`${tag}: ran through (${e.message.split('\n')[0]})`, false);
            await page.screenshot({ path: join(out, `safe-areas-failure-${setup.replace(/\W+/g, '-')}-${theme}.png`) }).catch(() => {});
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
