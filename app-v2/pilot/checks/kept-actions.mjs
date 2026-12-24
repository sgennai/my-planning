// ROUTINE V3.1.1, 3: after Keep, the panel under the question (ChatGPT drill, View takeaway) never runs past what
// holds it: each button inside the panel, the panel inside the question's card and the screen, nothing scrolling
// sideways; the two side by side when both fit, stacked when they don't; labels whole (the V3.1 kit's
// mesurerLibelle/verifierLibelle, KIT_V31), 44 px. At screen widths from 280 to 1440 px (Chromium and WebKit, light
// and dark, 200 % text on a Mac), in narrowed parents (220 to 300 px), and as the panel floats for a selection.
// Made-up data, Tuesday 22 December 2026 10:00 Paris.
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { chromium, webkit, isolatedContext, out, startServer, tally } from './lib.mjs';
import { TUESDAY, keep, openApp, openFirstEdition, section, setDark } from './app.mjs';

if (!process.env.KIT_V31) throw new Error('kept-actions needs KIT_V31: the V3.1 kit\'s qa/verifier.mjs (kept outside the repository).');
const { mesurerLibelle, verifierLibelle } = await import(pathToFileURL(process.env.KIT_V31).href);
const { check, done } = tally('kept-actions');

/** The panel, its buttons, its parent and the screen, as laid out now. */
const layout = page => page.evaluate(() => {
  const panel = document.querySelector('.intel-kept'); if (!panel) return null;
  const rect = e => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const btns = [...panel.querySelectorAll('.intel-kept-btn')].map(b => ({ ...rect(b), label: b.textContent.trim(), clipped: b.scrollWidth > b.clientWidth + 1 }));
  const scrollers = []; for (let p = panel.parentElement; p; p = p.parentElement) if (p.scrollWidth > p.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(p).overflowX)) scrollers.push(p.className.toString().slice(0, 30));
  return { inline: panel.classList.contains('is-inline'), panel: rect(panel), parent: rect(panel.parentElement), actions: rect(panel.querySelector('.intel-kept-actions')), btns, vw: innerWidth,
    pageWide: document.documentElement.scrollWidth > innerWidth + 1, scrollers };
});
const within = (a, b) => a.l >= b.l - 0.5 && a.r <= b.r + 0.5;
function judge(tag, L) {
  if (!L) { check(`${tag}: the panel shows`, false); return; }
  const rows = new Set(L.btns.map(b => Math.round(b.t))).size;
  const fitSide = L.btns.reduce((s, b) => s, 0);
  const ok = L.btns.length === 2 && L.btns.every(b => within(b, L.panel) && within(b, L.actions) && !b.clipped && b.h >= 44)
    && within(L.panel, { l: 0, r: L.vw }) && (!L.inline || within(L.panel, L.parent)) && !L.pageWide && L.scrollers.length === 0;
  check(`${tag}: both actions inside the panel, the panel inside ${L.inline ? 'the question\'s card and ' : ''}the screen, nothing sideways (${rows === 1 ? 'side by side' : 'stacked'}, panel ${Math.round(L.panel.w)} px)`, ok, L);
  return { rows, fitSide };
}
async function labels(page, tag) {
  const bad = [];
  for (const name of ['ChatGPT drill', 'View takeaway']) {
    try { verifierLibelle(await page.locator('.intel-kept-btn', { hasText: name }).evaluate(mesurerLibelle), name); } catch (e) { bad.push(`${name}: ${e.message.split('\n')[0]}`); }
  }
  check(`${tag}: both labels whole and visible`, bad.length === 0, bad);
}
/** Side by side exactly when both fit at their own width on one line. */
async function sideWhenFits(page, tag) {
  const r = await page.evaluate(() => {
    const a = document.querySelector('.intel-kept-actions'); const bs = [...a.querySelectorAll('.intel-kept-btn')];
    const gap = parseFloat(getComputedStyle(a).columnGap) || 0;
    const natural = bs.map(b => { const c = b.cloneNode(true); c.style.cssText = 'position:absolute;visibility:hidden;width:auto;flex:none;white-space:nowrap'; a.appendChild(c); const w = c.getBoundingClientRect().width; c.remove(); return w; });
    const free = a.getBoundingClientRect().width - (a.querySelector('.intel-kept-x') && getComputedStyle(a.querySelector('.intel-kept-x')).position !== 'absolute' ? a.querySelector('.intel-kept-x').getBoundingClientRect().width + gap : 0);
    return { fits: natural[0] + natural[1] + gap <= free + 0.5, rows: new Set(bs.map(b => Math.round(b.getBoundingClientRect().top))).size, natural, free };
  });
  check(`${tag}: ${r.fits ? 'room for both: side by side' : 'not room for both: stacked'}`, r.fits ? r.rows === 1 : r.rows === 2, r);
}

const WIDTHS = [280, 320, 360, 390, 430, 507, 600, 760, 810, 1024, 1440];
const server = await startServer({ port: 8987, dist: process.env.KEPT_DIST || 'candidate', now: TUESDAY });
const browsers = [];
async function kept(engine, opts, theme) {
  await server.reset();
  const browser = await engine.launch(); browsers.push(browser);
  const { context } = await isolatedContext(browser, { ...opts, colorScheme: theme });
  const page = await context.newPage();
  page.on('dialog', d => d.accept());
  await openApp(page, server.base, TUESDAY);
  await page.waitForTimeout(1500);
  if (theme === 'dark') { await setDark(page); await page.waitForTimeout(300); }
  await section(page, 'Briefings');
  await openFirstEdition(page);
  await page.waitForTimeout(800);
  try { await keep(page, 'question for a cfo'); }
  catch (e) {
    const where = await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /Keep a takeaway: question for a cfo/i.test(x.getAttribute('aria-label') || '')); if (!b) return 'no button'; const r = b.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return `button ${Math.round(r.top)}-${Math.round(r.bottom)} of ${innerHeight}, on top: ${top ? top.tagName.toLowerCase() + '.' + [...top.classList].slice(0, 2).join('.') : 'none'}`; });
    await page.screenshot({ path: join(out, `kept-failure-${Date.now()}.png`) }).catch(() => {});
    throw new Error(`keep: ${where}; ${e.message.split('\n')[0]}`);
  }
  await page.locator('.intel-kept').waitFor();
  await page.waitForTimeout(600);
  return { page, context };
}

try {
  for (const [engineName, engine] of [['Chromium', chromium], ['WebKit', webkit]]) {
    for (const theme of ['dark', 'light']) {
      for (const w of WIDTHS) {
        const touch = w < 1000 && engine === webkit;
        const tag = `${engineName} ${theme} ${w} px`;
        let page, context;
        try { ({ page, context } = await kept(engine, { viewport: { width: w, height: 800 }, hasTouch: touch, isMobile: touch && w < 600 }, theme)); }
        catch (e) {
          const call = (e.message.match(/waiting for ([^\n]+)/) || [])[1] || '';
          check(`${tag}: the edition opened and the question kept (${e.message.split('\n')[0]}; ${call.slice(0, 90)})`, false);
          for (const b of browsers.splice(0)) await b.close().catch(() => {});
          continue;
        }
        judge(tag, await layout(page));
        if (w <= 430 || w === 1440) { await labels(page, tag); await sideWhenFits(page, tag); }
        // Narrowed parents: the question's card at 300, 260 and 220 px (a column, a split view, a large text).
        if (theme === 'dark' && [390, 1024].includes(w)) {
          for (const pw of [300, 260, 220]) {
            await page.evaluate(pw => { const p = document.querySelector('.intel-kept').parentElement; p.style.width = `${pw}px`; p.style.maxWidth = `${pw}px`; }, pw);
            await page.waitForTimeout(150);
            judge(`${tag}, its parent at ${pw} px`, await layout(page));
            await sideWhenFits(page, `${tag}, its parent at ${pw} px`);
          }
          await page.evaluate(() => { const p = document.querySelector('.intel-kept').parentElement; p.style.width = ''; p.style.maxWidth = ''; });
        }
        // The same panel as it floats for a selection (its own place on the screen).
        if (theme === 'dark' && [320, 390, 760, 1440].includes(w)) {
          await page.evaluate(() => document.querySelector('.intel-kept').classList.remove('is-inline'));
          await page.waitForTimeout(150);
          judge(`${tag}, floating`, await layout(page));
          await sideWhenFits(page, `${tag}, floating`);
        }
        await context.close();
      }
    }
  }
  // 200 % text on a Mac (a 720 x 450 window at 2x, as the V3.1 extras).
  const { page, context } = await kept(chromium, { viewport: { width: 720, height: 450 }, deviceScaleFactor: 2 }, 'dark');
  judge('Mac 200 % text', await layout(page));
  await labels(page, 'Mac 200 % text');
  await context.close();
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false);
}
for (const b of browsers) await b.close().catch(() => {});
await server.stop();
done({});
