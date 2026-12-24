// ROUTINE V3.1.1, 2: Today's tick circles. Each ring 3:1 or more on the surface it sits on (the card, the next
// habit's tint), light and dark, from its colour (opaque #797F95) and from the pixels drawn at 1x, 2x and 3x; still
// fine (1.5 to 2 px); its target 44 px; a ticked habit's mark 3:1 too. The published 2195618 measured for the record.
// The V3.1 kit's contrast (KIT_V31). Made-up data, Tuesday 22 December 2026 10:00 Paris.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, webkit, isolatedContext, startServer, tally } from './lib.mjs';
import { TUESDAY, openApp, setDark } from './app.mjs';

if (!process.env.KIT_V31) throw new Error('ticks needs KIT_V31: the V3.1 kit\'s qa/verifier.mjs (kept outside the repository).');
const { contraste } = await import(pathToFileURL(process.env.KIT_V31).href);
const { PNG } = createRequire(import.meta.url)(join(process.env.PLAYWRIGHT_CORE, 'lib', 'utilsBundle'));
const { check, done } = tally('ticks');
const hex = a => `#${a.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

const DEVICES = [
  ['Mac 1x', chromium, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }],
  ['Mac 2x', chromium, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }],
  ['iPad', webkit, { viewport: { width: 810, height: 1080 }, hasTouch: true, deviceScaleFactor: 2 }],
  ['iPhone', webkit, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }],
  ['320', webkit, { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }],
];

/** Every tick circle shown: its ring (colour, alpha, width), the surface behind it, its button's size. */
const rings = page => page.evaluate(() => {
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  return [...document.querySelectorAll('.v3t-habit .v3t-circle')].filter(c => c.getBoundingClientRect().width).map(c => {
    const s = getComputedStyle(c).boxShadow;
    const layers = [];
    for (let p = c.parentElement; p; p = p.parentElement) { const bg = parse(getComputedStyle(p).backgroundColor); if (bg && bg[3] > 0) layers.push(bg); if (bg && bg[3] >= 1) break; }
    const b = c.closest('.v3t-check').getBoundingClientRect(); const r = c.getBoundingClientRect();
    return { lead: !!c.closest('.is-lead'), ring: parse(s), width: parseFloat((s.match(/(\d+(?:\.\d+)?)px\s*$/) || s.match(/0px 0px 0px (\d+(?:\.\d+)?)px/) || [])[1]), layers,
      box: { x: r.x, y: r.y, w: r.width, h: r.height }, target: [Math.round(b.width), Math.round(b.height)], name: c.closest('.v3t-habit').textContent.trim().slice(0, 30) };
  });
});

async function measure(dist, name, engine, opts, theme, record) {
  const server = await startServer({ port: 8971, dist, now: TUESDAY });
  const browser = await engine.launch();
  try {
  const { context } = await isolatedContext(browser, { ...opts, colorScheme: theme });
  const page = await context.newPage();
  await openApp(page, server.base, TUESDAY);
  await page.waitForTimeout(2000);
  if (theme === 'dark') { await setDark(page); await page.waitForTimeout(300); }
  // Every habit, the lead one and the rest (a phone shows a few, then the rest on asking).
  const more = page.getByRole('button', { name: /^Show all habits/ });
  if (await more.count()) { await more.click(); await page.waitForTimeout(300); }
  const tag = `${dist === 'candidate' ? '' : `${dist}: `}${name} ${theme}`;
  const list = await rings(page);
  const ratios = [];
  for (const r of list) {
    let bg = [255, 255, 255];
    for (const l of [...r.layers].reverse()) bg = bg.map((c, i) => c * (1 - l[3]) + l[i] * l[3]);
    const ring = bg.map((c, i) => c * (1 - r.ring[3]) + r.ring[i] * r.ring[3]);
    const computed = contraste(hex(ring), hex(bg));
    // As drawn: the ring's core against the surface inside the circle (the same as around it).
    await page.evaluate(y => window.scrollTo(0, 0), 0);
    const el = page.locator('.v3t-habit .v3t-circle').nth(list.indexOf(r));
    await el.scrollIntoViewIfNeeded();
    const png = PNG.sync.read(await el.screenshot());
    const px = (x, y) => { const i = (y * png.width + x) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]]; };
    const inside = px(Math.floor(png.width / 2), Math.floor(png.height / 2));
    let core = 1;
    for (let i = 0; i < png.data.length; i += 4) core = Math.max(core, contraste(hex([png.data[i], png.data[i + 1], png.data[i + 2]]), hex(inside)));
    ratios.push({ name: r.name, lead: r.lead, ring: hex(ring), alpha: r.ring[3], surface: hex(bg), computed: +computed.toFixed(2), drawn: +core.toFixed(2), width: r.width, target: r.target });
  }
  if (record) {
    const low = Math.min(...ratios.map(r => r.computed));
    check(`${tag}: before V3.1.1, the rings measured ${low.toFixed(2)}:1 at the lowest (for the record)`, true, ratios.slice(0, 3));
    return;
  }
  check(`${tag}: tick circles shown (${ratios.length}, the next habit's among them)`, ratios.length >= 2 && ratios.some(r => r.lead) && ratios.some(r => !r.lead), ratios.map(r => r.name));
  for (const kind of [true, false]) {
    const set = ratios.filter(r => r.lead === kind);
    if (!set.length) continue;
    const c = Math.min(...set.map(r => r.computed)), d = Math.min(...set.map(r => r.drawn));
    check(`${tag} · ${kind ? 'the next habit, on its tint' : 'the other habits, on the card'}: ring ${set[0].ring} opaque on ${set[0].surface}, ${c.toFixed(2)}:1, drawn ${d.toFixed(2)}:1`,
      set.every(r => r.alpha === 1 && r.computed >= 3 && r.drawn >= 3), set);
  }
  check(`${tag}: the rings still fine (${[...new Set(ratios.map(r => r.width))].join(', ')} px) and their targets 44 px`,
    ratios.every(r => r.width >= 1.5 && r.width <= 2 && r.target[0] >= 44 && r.target[1] >= 44), ratios.map(r => ({ w: r.width, t: r.target })));
  } finally { await browser.close().catch(() => {}); await server.stop(); }
}

try {
  for (const [name, engine, opts] of DEVICES) for (const theme of ['light', 'dark']) await measure('candidate', name, engine, opts, theme, false);
  for (const theme of ['light', 'dark']) await measure('base-2195618', 'Mac 2x', chromium, DEVICES[1][2], theme, true);
  // A ticked habit's mark (the green check), 3:1 on the card too.
  const server = await startServer({ port: 8971, dist: 'candidate', now: TUESDAY });
  try {
  for (const theme of ['light', 'dark']) {
    const browser = await chromium.launch();
    const { context } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 }, colorScheme: theme });
    const page = await context.newPage();
    await openApp(page, server.base, TUESDAY); await page.waitForTimeout(2000);
    if (theme === 'dark') await setDark(page);
    await page.locator('.v3t-habit .v3t-check').first().click();
    await page.waitForTimeout(600);
    const shown = page.getByRole('button', { name: /^Show completed/ });
    if (await shown.count()) { await shown.click(); await page.waitForTimeout(300); }
    const mark = await page.evaluate(() => {
      const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
      const svg = document.querySelector('.v3t-habit.is-done .v3t-check svg'); if (!svg) return null;
      let bg = null; for (let p = svg.parentElement; p && !bg; p = p.parentElement) { const c = parse(getComputedStyle(p).backgroundColor); if (c[3] >= 1) bg = c; }
      return { mark: parse(getComputedStyle(svg).color), bg };
    });
    const ratio = mark ? contraste(hex(mark.mark), hex(mark.bg)) : 0;
    check(`${theme}: a ticked habit's mark ${mark ? hex(mark.mark) : '-'} on ${mark ? hex(mark.bg) : '-'}, ${ratio.toFixed(2)}:1`, ratio >= 3, mark);
    await browser.close();
  }
  } finally { await server.stop(); }
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false);
}
done({});
