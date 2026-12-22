// The pilot on emulated devices (ROUTINE V3 02 §5 and §6): a Mac (Chromium), an iPad in both orientations and
// an iPhone in both (WebKit, Playwright's, with touch), light and dark. For each: the card and both states of
// the panel are photographed and measured: the panel's width, radius and inner margin, every target at 44px or
// more, every field at 16px or more, the panel inside the screen, the focus kept in the panel and given back,
// Reduce Motion, and text contrast from the computed colours. On the phones a keyboard is simulated by taking
// its height off the window. All of this is emulation: no claim here is made for a physical device.
import { join } from 'node:path';
import { chromium, isolatedContext, out, startServer, tally, webkit } from './lib.mjs';
import { TUESDAY, keep, openApp, toConversation, toIntelligence, toTakeaways } from './app.mjs';

const { check, done } = tally('devices');
const MATRIX = [
  { name: 'mac', engine: chromium, opts: { viewport: { width: 1440, height: 900 } }, themes: ['light', 'dark'], inner: 28 },
  { name: 'ipad-portrait', engine: webkit, opts: { viewport: { width: 810, height: 1080 }, hasTouch: true }, themes: ['light', 'dark'], inner: 28 },
  { name: 'ipad-landscape', engine: webkit, opts: { viewport: { width: 1080, height: 810 }, hasTouch: true }, themes: ['light'], inner: 28 },
  { name: 'iphone-portrait', engine: webkit, opts: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }, themes: ['light', 'dark'], inner: 18, keyboard: 336 },
  { name: 'iphone-landscape', engine: webkit, opts: { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }, themes: ['light'], inner: 18, keyboard: 170 },
];
const server = await startServer({ port: 8851, now: TUESDAY });
const measures = {};

/** Targets under 44px and fields under 16px within a box, and whether the box fits the window. */
const measure = (page, selector) => page.evaluate(sel => {
  const box = document.querySelector(sel);
  if (!box) return null;
  const r = box.getBoundingClientRect();
  const cs = getComputedStyle(box);
  const small = [...box.querySelectorAll('button, a[href], input, select, textarea')]
    .filter(el => el.offsetParent !== null && !el.closest('[hidden]'))
    .map(el => {
      // A box inside its label is reached through the whole label.
      const target = el.type === 'checkbox' && el.closest('label') ? el.closest('label') : el;
      const b = target.getBoundingClientRect();
      return { el: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40), w: Math.round(b.width), h: Math.round(b.height) };
    })
    .filter(x => x.h < 44 || x.w < 44);
  const tiny = [...box.querySelectorAll('input, select, textarea')]
    .filter(el => el.offsetParent !== null && el.type !== 'checkbox')
    .map(el => ({ el: el.id || el.tagName, size: parseFloat(getComputedStyle(el).fontSize) }))
    .filter(x => x.size < 16);
  return {
    x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height),
    inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5,
    radius: cs.borderTopLeftRadius, padding: cs.paddingLeft, scrolls: box.scrollHeight > box.clientHeight + 1,
    animation: cs.animationName, small, tiny,
  };
}, selector);

/** Contrast of the text that matters against the panel, from the computed colours (sRGB, WCAG). */
const contrast = page => page.evaluate(() => {
  const lum = c => {
    const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
  const panel = document.querySelector('.v3c-panel');
  if (!panel) return {};
  const bg = getComputedStyle(panel).backgroundColor;
  const out = {};
  for (const [name, sel] of [['eyebrow', '.v3c-eyebrow'], ['title', '.v3c-panel-title'], ['meta', '.v3c-meta'], ['label', '.v3c-label'], ['status', '.v3c-status'], ['link', '.v3c-link']]) {
    const el = panel.querySelector(sel);
    if (el) out[name] = ratio(getComputedStyle(el).color, bg);
  }
  const primary = panel.querySelector('.v3c-btn.is-primary');
  if (primary) out.primaryButton = ratio(getComputedStyle(primary).color, getComputedStyle(primary).backgroundColor);
  return out;
});

for (const d of MATRIX) {
  const browser = await d.engine.launch();
  for (const theme of d.themes) {
    const key = `${d.name}-${theme}`;
    const shot = name => join(out, 'shots', `${key}-${name}.png`);
    await server.reset(); // every device starts from the fixture alone
    const { context, outside } = await isolatedContext(browser, d.opts);
    const page = await context.newPage();
    const m = measures[key] = {};
    try {
      await openApp(page, server.base, TUESDAY);
      await page.waitForTimeout(2000);
      if (theme === 'dark') {
        await page.getByRole('button', { name: /^More/ }).click();
        await page.getByRole('menuitemcheckbox', { name: 'Dark theme' }).click();
      }
      await toIntelligence(page);
      await page.getByRole('button', { name: /Open edition/ }).first().click();
      await keep(page, 'question for a cfo');
      await toTakeaways(page);
      await toConversation(page);
      const card = page.locator('.v3c-card');
      await card.waitFor();
      await card.getByLabel('Conversation role').selectOption('challenge');
      await card.scrollIntoViewIfNeeded();
      await page.waitForTimeout(2200); // the toast gone
      await card.screenshot({ animations: 'disabled', path: shot('card') });
      m.card = await measure(page, '.v3c-card');
      check(`${key}: the card's targets are 44px or more`, m.card.small.length === 0, m.card.small);
      check(`${key}: the card's fields are 16px or more`, m.card.tiny.length === 0, m.card.tiny);
      check(`${key}: the card's inner margin is ${d.inner}px`, m.card.padding === `${d.inner}px`, m.card.padding);

      // ChatGPT drill
      const opener = card.getByRole('button', { name: 'ChatGPT drill' });
      await opener.click();
      const panel = page.locator('.v3c-panel');
      await panel.waitFor();
      await page.screenshot({ animations: 'disabled', path: shot('drill') });
      m.drill = await measure(page, '.v3c-panel');
      m.contrast = await contrast(page);
      check(`${key}: the panel is 560px wide at most, 20px round`, m.drill.width <= 560 && m.drill.radius === '20px', { width: m.drill.width, radius: m.drill.radius });
      check(`${key}: the panel's inner margin is ${d.inner}px`, m.drill.padding === `${d.inner}px`, m.drill.padding);
      check(`${key}: the panel is inside the screen`, m.drill.inside, m.drill);
      check(`${key}: the panel's targets are 44px or more`, m.drill.small.length === 0, m.drill.small);
      check(`${key}: the panel's fields are 16px or more`, m.drill.tiny.length === 0, m.drill.tiny);
      check(`${key}: text contrast 4.5:1 or more (computed colours)`, Object.values(m.contrast).every(v => v >= 4.5), m.contrast);
      const trapped = [];
      for (let i = 0; i < 14; i++) {
        await page.keyboard.press('Tab');
        trapped.push(await page.evaluate(() => !!document.activeElement?.closest('.v3c-panel')));
      }
      check(`${key}: Tab stays in the panel`, trapped.every(Boolean));
      await page.keyboard.press('Escape');
      await panel.waitFor({ state: 'detached' });
      await page.waitForTimeout(150);
      const back = await page.evaluate(() => document.activeElement?.textContent?.trim());
      check(`${key}: closing gives the focus back (to Resume draft, which replaces ChatGPT drill)`, back === 'Resume draft', back);

      // Log my return
      await card.getByRole('button', { name: 'Resume draft' }).click();
      await page.getByRole('dialog', { name: 'ChatGPT drill' }).getByRole('button', { name: /Log my return/ }).click();
      const ret = page.getByRole('dialog', { name: 'Log my return' });
      await ret.getByLabel('One correction to keep').fill('Lead with the cost of a correctly resolved case. Then ask how often a customer has to call back.');
      await ret.getByLabel(/Retest date/).fill('2027-01-08');
      await ret.getByLabel('Link to Interview Prep').check();
      await ret.getByLabel('Interview Prep question or story').selectOption({ label: 'Question / Would you scale this pilot?' });
      await page.screenshot({ animations: 'disabled', path: shot('return') });
      m.ret = await measure(page, '.v3c-panel');
      check(`${key}: Log my return fits the screen, targets 44px, fields 16px`, m.ret.inside && m.ret.small.length === 0 && m.ret.tiny.length === 0, m.ret);
      if (d.keyboard) {
        // The keyboard: the window loses its height; the panel stays in what is left and scrolls inside.
        const { width, height } = d.opts.viewport;
        await page.setViewportSize({ width, height: height - d.keyboard });
        await ret.getByLabel('One correction to keep').focus();
        await page.waitForTimeout(300);
        m.keyboard = await measure(page, '.v3c-panel');
        await ret.getByRole('button', { name: /Save note/ }).scrollIntoViewIfNeeded();
        const reachable = await ret.getByRole('button', { name: /Save note/ }).isVisible();
        await page.screenshot({ animations: 'disabled', path: shot('return-keyboard') });
        check(`${key}: with a keyboard, the panel stays on screen and Save note is reached by scrolling inside it`, m.keyboard.inside && reachable, m.keyboard);
        await page.setViewportSize({ width, height });
      }
      await ret.getByRole('button', { name: /Save note/ }).click();
      await page.locator('.v3c-box-title.is-saved').waitFor();
      await page.waitForTimeout(2200);
      await page.locator('.v3c-state').scrollIntoViewIfNeeded();
      await page.screenshot({ animations: 'disabled', path: shot('saved') });
      m.saved = await measure(page, '.v3c-card');
      check(`${key}: the saved state's targets are 44px or more`, m.saved.small.length === 0, m.saved.small);

      // Reduce Motion: the panel arrives without moving.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await card.getByRole('button', { name: 'New drill' }).click();
      m.reduced = await measure(page, '.v3c-panel');
      check(`${key}: Reduce Motion stills the panel`, m.reduced.animation === 'none', m.reduced.animation);
      await page.keyboard.press('Escape');
      check(`${key}: no request left this computer`, outside.length === 0, outside);
    } catch (e) {
      check(`${key}: ran to its end (${e.message.split('\n')[0]})`, false);
      await page.screenshot({ path: shot('failure') }).catch(() => {});
    }
    await context.close();
  }
  await browser.close();
}
server.stop();
done({ measures, emulation: 'Chromium 148 for the Mac; Playwright WebKit 26.4 with touch for the iPad and iPhone. No physical device.' });
