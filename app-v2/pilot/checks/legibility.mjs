// ROUTINE V3.1, 2 and 4.2: what V3.1 changed is read, not only present. On the delivery candidate, made-up data,
// Tuesday 22 December 2026 10:00 Paris, light and dark: Mac (Chromium 1440x900), iPad (WebKit 810x1080),
// iPhone (WebKit 390x844) and a 320 px phone. With the V3.1 kit's tools (KIT_V31 = its qa/verifier.mjs, kept
// outside the repository): each label measured where it is drawn (whole, visible, not cut: mesurerLibelle and
// verifierLibelle), and the contrast of its text on its effective surface (verifierContraste, 4.5:1; colours
// composed through every translucent layer, and read from the rendered pixels under a gradient or an image).
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, webkit, isolatedContext, out, startServer, tally } from './lib.mjs';
import { TUESDAY, keep, openApp, section, setDark } from './app.mjs';

if (!process.env.KIT_V31) throw new Error('legibility needs KIT_V31: the V3.1 kit\'s qa/verifier.mjs (kept outside the repository).');
const { mesurerLibelle, verifierLibelle, verifierContraste } = await import(pathToFileURL(process.env.KIT_V31).href);
const { PNG } = createRequire(import.meta.url)(join(process.env.PLAYWRIGHT_CORE, 'lib', 'utilsBundle'));
const { check, done } = tally('legibility');
const server = await startServer({ port: 8931, dist: process.env.LEG_DIST || 'candidate', now: TUESDAY });

const hex = ([r, g, b]) => `#${[r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** The text's colour and its surface's, composed through every translucent layer up to an opaque one. */
async function colours(locator) {
  const info = await locator.evaluate(el => {
    const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
    const layers = [];
    let image = false;
    for (let p = el; p; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (st.backgroundImage && st.backgroundImage !== 'none') image = true;
      const bg = parse(st.backgroundColor);
      if (bg[3] > 0) layers.push(bg);
      if (bg[3] >= 1 && !image) break;
      if (bg[3] >= 1) break;
    }
    const r = el.getBoundingClientRect();
    return { text: parse(getComputedStyle(el).color), layers, image, box: { x: r.x, y: r.y, width: r.width, height: r.height } };
  });
  // Composed from the bottom (opaque) layer up.
  let bg = [255, 255, 255];
  for (const l of [...info.layers].reverse()) bg = bg.map((c, i) => c * (1 - l[3]) + l[i] * l[3]);
  if (info.image) {
    // Under a gradient or an image: the surface as drawn, the most frequent colour in the label's box.
    const shot = PNG.sync.read(await locator.page().screenshot({ clip: { x: Math.max(0, info.box.x), y: Math.max(0, info.box.y), width: Math.max(1, info.box.width), height: Math.max(1, info.box.height) } }));
    // The glyphs and their smoothed edges set aside (pixels near the text's own colour), the surface is what
    // remains most often under them.
    const t0 = info.text;
    const counts = new Map();
    for (let i = 0; i < shot.data.length; i += 4) {
      const px = [shot.data[i], shot.data[i + 1], shot.data[i + 2]];
      if (Math.hypot(px[0] - t0[0], px[1] - t0[1], px[2] - t0[2]) < 90) continue;
      const k = px.join(',');
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) bg = top[0].split(',').map(Number);
  }
  const t = info.text;
  const text = bg.map((c, i) => c * (1 - t[3]) + t[i] * t[3]);
  return { texte: hex(text), fond: hex(bg), image: info.image };
}

async function readable(label, locator, expected, { large = false } = {}) {
  try {
    await locator.page().evaluate(() => document.fonts.ready.then(() => true));
    await locator.scrollIntoViewIfNeeded();
    verifierLibelle(await locator.evaluate(mesurerLibelle), expected);
    const c = await colours(locator);
    const ratio = verifierContraste({ ...c, grand: large });
    check(`${label}: whole, visible, ${ratio.toFixed(2)}:1`, true);
  } catch (e) {
    const c = await colours(locator).catch(() => null);
    check(`${label}`, false, { error: e.message.split('\n')[0], colours: c });
  }
}

const browsers = [];
async function context(engine, opts, theme) {
  const browser = await engine.launch();
  browsers.push(browser);
  const { context: ctx, outside } = await isolatedContext(browser, { ...opts, colorScheme: theme });
  const page = await ctx.newPage();
  page.on('dialog', d => d.accept());
  await openApp(page, server.base, TUESDAY);
  await page.waitForTimeout(2000);
  if (theme === 'dark') await setDark(page);
  await page.waitForTimeout(500);
  return { browser, page, outside };
}
const wide = page => page.evaluate(() => matchMedia('(min-width: 1001px)').matches);
async function openSettings(page) {
  if (await wide(page)) await page.locator('.v3s-account').click();
  else { await section(page, 'Today'); await page.getByRole('button', { name: /^Menu/ }).click(); }
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await page.getByRole('dialog').waitFor();
}
const opaque = page => page.locator('.v3c-panel').first().evaluate(el => { const m = getComputedStyle(el).backgroundColor.match(/rgba?\(([^)]+)\)/); const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return p.length < 4 || p[3] === 1; });

const DEVICES = [
  ['Mac', chromium, { viewport: { width: 1440, height: 900 } }],
  ['iPad', webkit, { viewport: { width: 810, height: 1080 }, hasTouch: true }],
  ['iPhone', webkit, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
  ['320', webkit, { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }],
];

try {
  for (const [name, engine, opts] of DEVICES) {
    for (const theme of ['light', 'dark']) {
      await server.reset();
      const { browser, page } = await context(engine, opts, theme);
      const tag = `${name} ${theme}`;

      // Takeaways: the card's title "Use in conversation", distinct from the tab of the same name.
      if (name === 'Mac' || name === 'iPad') {
        await section(page, 'Briefings');
        await page.getByRole('button', { name: /Open edition/ }).first().click();
        await page.waitForTimeout(800);
        await keep(page, 'question for a cfo');
        await page.getByRole('region', { name: 'Kept in Takeaways' }).getByRole('button', { name: 'View takeaway' }).click();
        await page.getByRole('tab', { name: 'Use in conversation' }).click();
        await page.waitForTimeout(500);
        await readable(`${tag} · Takeaways card title`, page.locator('.v3c-title').first(), 'Use in conversation', { large: true });
        await readable(`${tag} · Takeaways tab`, page.getByRole('tab', { name: 'My notebook' }), 'My notebook');
        await readable(`${tag} · Takeaways filter`, page.locator('.tk-filter').first(), (await page.locator('.tk-filter').first().innerText()).trim());
        await readable(`${tag} · Takeaways entry`, page.locator('.tk-entry strong').first(), (await page.locator('.tk-entry strong').first().innerText()).replace(/\s+/g, ' ').trim());
        await readable(`${tag} · Takeaways card source`, page.locator('.v3c-source-title').first(), (await page.locator('.v3c-source-title').first().innerText()).trim());
      }

      // Settings: opaque, each category named in full, backup and restore whole.
      await openSettings(page);
      check(`${tag} · Settings panel is opaque`, await opaque(page));
      await readable(`${tag} · Settings row`, page.getByRole('dialog').locator('.v3g-row-label').first(), 'Personal');
      await page.getByRole('dialog').getByRole('button', { name: /^Categories/ }).click();
      const cats = page.getByRole('dialog').locator('.v3g-cats .v3g-row-label');
      for (let i = 0; i < await cats.count(); i++) await readable(`${tag} · category ${i + 1}`, cats.nth(i), (await cats.nth(i).innerText()).replace(/\s+/g, ' ').trim());
      await page.locator('.v3c-panel-back').click();
      await page.getByRole('dialog').getByRole('button', { name: /^Sync and backup/ }).click();
      await readable(`${tag} · Download a backup`, page.getByRole('button', { name: 'Download a backup (JSON)' }), 'Download a backup (JSON)');
      await readable(`${tag} · Restore from a backup`, page.getByRole('button', { name: 'Restore from a backup…' }), 'Restore from a backup…');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);

      // The sync status, short and whole in the sidebar.
      if (await wide(page)) {
        const s = page.locator('.v3s-account-text small');
        await readable(`${tag} · sync status`, s, (await s.innerText()).trim());
      }

      // A panel keeps the page as it was: the focus goes back to what opened it, the page's place is kept, and a
      // click on the dimmed page behind closes the panel without reaching what lies under it.
      if (name === 'Mac' && theme === 'light') {
        await section(page, 'Today');
        await page.locator('.v3s-main').evaluate(m => m.scrollTo(0, 260));
        const add = page.getByRole('button', { name: 'Add to the Inbox' });
        await add.focus();
        // Where the page is when the panel opens (focusing the button may itself bring it into view).
        const opened = await page.locator('.v3s-main').evaluate(m => m.scrollTop);
        await add.press('Enter');
        await page.getByRole('dialog', { name: 'Inbox' }).waitFor();
        await page.keyboard.press('Escape');
        await page.waitForTimeout(400);
        check(`${tag} · Esc closes the panel and the focus goes back to its button`, await page.getByRole('dialog', { name: 'Inbox' }).count() === 0 && await add.evaluate(b => b === document.activeElement));
        // The page's place, kept under a panel opened from beside it (Settings, from the sidebar).
        await page.locator('.v3s-main').evaluate(m => m.scrollTo(0, 260));
        const kept = await page.locator('.v3s-main').evaluate(m => m.scrollTop);
        await page.locator('.v3s-account').click();
        await page.getByRole('menuitem', { name: 'Settings' }).click();
        await page.getByRole('dialog').waitFor();
        await page.keyboard.press('Escape');
        await page.waitForTimeout(400);
        check(`${tag} · the page stays where it was under a panel`, kept > 0 && Math.abs(await page.locator('.v3s-main').evaluate(m => m.scrollTop) - kept) <= 2, { kept, opened });
        check(`${tag} · and the focus goes back to the menu's button`, await page.locator('.v3s-account').evaluate(b => b === document.activeElement));
        await page.locator('.v3s-main').evaluate(m => m.scrollTo(0, 0));
        const lesson = await page.getByRole('button', { name: /Prepare lesson/ }).boundingBox();
        await add.click();
        await page.getByRole('dialog', { name: 'Inbox' }).waitFor();
        const panelBox = await page.locator('.v3c-panel').boundingBox();
        const outsidePanel = lesson && !(lesson.x + lesson.width / 2 > panelBox.x && lesson.x + lesson.width / 2 < panelBox.x + panelBox.width && lesson.y + lesson.height / 2 > panelBox.y && lesson.y + lesson.height / 2 < panelBox.y + panelBox.height);
        if (outsidePanel) {
          await page.mouse.click(lesson.x + lesson.width / 2, lesson.y + lesson.height / 2);
          await page.waitForTimeout(600);
          check(`${tag} · a click on the page behind closes the panel and opens nothing under it`, await page.getByRole('dialog', { name: 'Inbox' }).count() === 0 && await page.getByRole('dialog').count() === 0);
        } else {
          await page.keyboard.press('Escape');
          check(`${tag} · (the page's button lies under the panel: the click-through test needs another spot)`, false);
        }
        // Tab stays inside a panel.
        await add.click();
        await page.getByRole('dialog', { name: 'Inbox' }).waitFor();
        let inside = true;
        for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); inside &&= await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')); }
        check(`${tag} · Tab stays inside the panel`, inside);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
      }

      // The Inbox: opaque, a 16 px field.
      await section(page, 'Today');
      await page.getByRole('button', { name: 'Add to the Inbox' }).click();
      await page.getByRole('dialog', { name: 'Inbox' }).waitFor();
      check(`${tag} · Inbox panel is opaque`, await opaque(page));
      check(`${tag} · Inbox field at 16 px or more`, await page.getByRole('dialog', { name: 'Inbox' }).locator('input').evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 16));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);

      // The weekly review: each phase whole, its position, the note in two rows of five.
      if (await wide(page)) await page.getByRole('button', { name: 'Weekly review' }).first().click();
      else { await page.getByRole('button', { name: /^Menu/ }).click(); await page.getByRole('menuitem', { name: 'Weekly review' }).click(); }
      await page.getByRole('dialog', { name: 'Weekly review' }).waitFor();
      const tabs = page.locator('.reset-phase-tab');
      for (let i = 0; i < await tabs.count(); i++) await readable(`${tag} · review phase ${i + 1}`, tabs.nth(i), (await tabs.nth(i).innerText()).trim());
      await readable(`${tag} · review position`, page.locator('.reset-phase-meta'), (await page.locator('.reset-phase-meta').innerText()).trim());
      const tops = await page.locator('.reset-scale').first().locator('button').evaluateAll(bs => bs.map(b => Math.round(b.getBoundingClientRect().top)));
      check(`${tag} · review note: two rows of five`, tops.length === 10 && new Set(tops.slice(0, 5)).size === 1 && new Set(tops.slice(5)).size === 1 && tops[5] > tops[0], tops);
      const small = await page.locator('.reset-scale-btn, .reset-phase-tab, .reset-exit, .reset-timer-btn').evaluateAll(bs => bs.filter(b => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length);
      check(`${tag} · review targets of 44 px`, small === 0, small);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);

      // This week: named, with its way back where there is no sidebar; Today not claimed current.
      await section(page, 'Plan');
      await readable(`${tag} · This week title`, page.locator('.plan-v3-title'), 'This week', { large: true });
      if (!(await wide(page))) {
        const back = (await page.locator('.plan-back').innerText()).replace(/\s+/g, ' ').trim();
        check(`${tag} · This week's way back names Today`, /Today$/.test(back), back);
        await readable(`${tag} · back to Today`, page.locator('.plan-back'), back);
        check(`${tag} · the bar doesn't present Today as the screen`, await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Today' }).getAttribute('aria-current') === null);
      }

      // Briefings: an edition opens from the first screen.
      await section(page, 'Briefings');
      await page.locator('.v3b').waitFor();
      const first = page.getByRole('button', { name: /^(Open edition|Continue reading)$/ }).first();
      const visible = await first.evaluate(b => { const r = b.getBoundingClientRect(); const bar = document.querySelector('.v3s-bottom'); const limit = bar ? bar.getBoundingClientRect().top : innerHeight; return r.top >= 0 && r.bottom <= limit; });
      check(`${tag} · Briefings: an edition opens from the first screen, above the bar`, visible);
      await readable(`${tag} · Briefings card title`, page.locator('.v3b-title').first(), (await page.locator('.v3b-title').first().innerText()).replace(/\s+/g, ' ').trim());

      await browser.close();
    }
  }
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false);
}
for (const b of browsers) await b.close().catch(() => {});
await server.stop();
done({});
