// ROUTINE V3.1.1, 1: Articles and Websites as Podcasts and Webinars, in both themes: the same ground, header
// (title, line, back to the Library on a narrow screen) and pieces, every word at 4.5:1 (3:1 large) on what it
// sits on (the V3.1 kit's verifierContraste, KIT_V31), controls 44 px, fields 16 px; the reader's paper keeps its
// own setting (as on the published 2195618); with V3 off, Intake is as before. Made-up data: the fixture, six
// made-up websites, five made-up articles in this device's Instapaper copy (nothing asked of Instapaper).
// Tuesday 22 December 2026 10:00 Paris; Mac (Chromium), iPad, iPhone, 320 px (WebKit).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, webkit, isolatedContext, out, pilot, startServer, tally } from './lib.mjs';
import { TUESDAY, isV3, openApp, section, setDark } from './app.mjs';

if (!process.env.KIT_V31) throw new Error('library-theme needs KIT_V31: the V3.1 kit\'s qa/verifier.mjs (kept outside the repository).');
const { verifierContraste } = await import(pathToFileURL(process.env.KIT_V31).href);
const { check, done } = tally('library-theme');

// The dataset: the fixture and six made-up websites, two pinned.
const seed = JSON.parse(readFileSync(join(pilot, 'fixtures', 'seed.json'), 'utf8'));
const at = '2026-12-20T09:00:00.000Z';
const site = (n, name, url, more = {}) => ({
  id: `ws:check-${n}`, type: 'intake-website', v: 1, url, name, description: `A made-up site for the checks, number ${n}.`,
  category: 'Research', tags: ['made-up'], note: '', pinned: false, pinRank: 0, logo: null, createdAt: at, editedAt: at, stamps: {}, ...more,
});
const sites = [
  site(1, 'Field Notes', 'https://notes.example/', { pinned: true, pinRank: 1 }),
  site(2, 'Market Signals', 'https://signals.example/', { pinned: true, pinRank: 2, category: 'News' }),
  site(3, 'Pricing Lab', 'https://pricing.example/'),
  site(4, 'Service Desk Review', 'https://desk.example/', { description: '' }),
  site(5, 'Quarterly Planning Guide', 'https://planning.example/', { note: 'Read before the review.' }),
  site(6, 'Customer Voice', 'https://voice.example/', { category: 'News' }),
];
seed.stores.content.push(...sites.map(s => ({ id: s.id, payload: JSON.stringify(s), updated_at: at, deleted: 0, server_at: at })));
const seedFile = join(out, 'library-theme-seed.json');
writeFileSync(seedFile, JSON.stringify(seed));
process.env.PILOT_SEED_FILE = seedFile;

// Five made-up articles in this device's copy of Instapaper's library, the first with its body.
const savedAt = Date.parse('2026-12-20T08:00:00Z') / 1000;
const ARTICLES = [
  ['Why support pilots stall after the first month', 'A made-up piece on what changes once the novelty goes.'],
  ['Pricing an outcome, not a seat', 'A made-up piece on how a resolved case becomes the unit.'],
  ['The review rate nobody tracks', 'A made-up piece on the cost of checking the machine.'],
  ['Three questions for a sceptical finance lead', 'A made-up piece for a meeting.'],
  ['What a good escalation looks like', 'A made-up piece on the handover to a person.'],
].map(([title, description], i) => ({
  id: 9100 + i, url: `https://reading.example/${i + 1}`, title, description, image: null, author: 'A. Writer', savedAt: savedAt - i * 3600,
  publishedAt: null, archived: false, liked: false, folderId: null, tags: [], category: 0, instapaperProgress: 0, privateSource: null,
  imageSig: null, domain: 'reading.example', firstSeenAt: Date.parse(at), removedAt: null, content: i === 0 ? 'cached' : 'none', words: 640, lead: null,
}));
const BODY = { id: 9100, html: Array.from({ length: 8 }, (_, i) => `<p>Made-up paragraph ${i + 1}: a support pilot is judged on what a resolved case costs, and on how often a person still has to look.</p>`).join(''), images: [], words: 640, paywalled: false, direction: 'ltr', fetchedAt: Date.parse(at) };
async function putArticles(page) {
  await page.evaluate(async ({ arts, body }) => {
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open('my-planning-intake', 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('articles', { keyPath: 'id' }); d.createObjectStore('bodies', { keyPath: 'id' }); d.createObjectStore('meta'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    const tx = db.transaction(['articles', 'bodies'], 'readwrite');
    arts.forEach(a => tx.objectStore('articles').put(a));
    tx.objectStore('bodies').put(body);
    await new Promise(r => { tx.oncomplete = r; });
    db.close();
  }, { arts: ARTICLES, body: BODY });
}

/** Each visible word's colour and what it sits on, composed through every translucent layer up to an opaque one. */
const words = (page, root, skip) => page.evaluate(([root, skip]) => {
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const found = [];
  for (const r0 of document.querySelectorAll(root)) {
    const walker = document.createTreeWalker(r0, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!n.textContent.trim() || seen.has(el)) continue;
      seen.add(el);
      // Inactive controls (Save before an address) are exempt from contrast (WCAG 1.4.3).
      if ((skip && el.closest(skip)) || el.closest('.ik-vh, .v3-vh, [aria-hidden="true"], :disabled, [aria-disabled="true"]')) continue;
      const st = getComputedStyle(el); const box = el.getBoundingClientRect();
      if (!box.width || !box.height || st.visibility === 'hidden') continue;
      const layers = []; let image = false; let op = 1;
      for (let p = el; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        op *= Number(s.opacity);
        if (s.backgroundImage !== 'none' && !s.backgroundImage.includes('data:image/svg')) image = true;
        const bg = parse(s.backgroundColor);
        if (bg[3] > 0 && layers.every(l => l[3] < 1)) layers.push(bg);
      }
      found.push({ text: n.textContent.trim().slice(0, 36), color: parse(st.color), layers, image, op, size: parseFloat(st.fontSize), weight: Number(st.fontWeight) || 400 });
    }
  }
  return found;
}, [root, skip]);
const hex = a => `#${a.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
function legible(tag, list) {
  let min = Infinity; const low = []; let images = 0;
  for (const w of list) {
    if (w.image) { images += 1; continue; }
    let bg = [255, 255, 255];
    for (const l of [...w.layers].reverse()) bg = bg.map((c, i) => c * (1 - l[3]) + l[i] * l[3]);
    const a = w.color[3] * w.op;
    const fg = bg.map((c, i) => c * (1 - a) + w.color[i] * a);
    const large = w.size >= 24 || (w.size >= 18.66 && w.weight >= 700);
    try { const r = verifierContraste({ texte: hex(fg), fond: hex(bg), grand: large }); min = Math.min(min, r); }
    catch (e) { low.push(`${w.text}: ${e.message.split('\n')[0]}`); }
  }
  check(`${tag}: every word readable (${list.length - images} measured, the lowest ${min === Infinity ? '-' : min.toFixed(2)}:1; ${images} on a site's picture left to it)`, low.length === 0 && list.length - images > 0, low.slice(0, 8));
}
const style = (page, sel, props) => page.locator(sel).first().evaluate((el, props) => { const s = getComputedStyle(el); return Object.fromEntries(props.map(p => [p, s[p]])); }, props);
const ground = (page, sel) => page.locator(sel).first().evaluate(el => {
  for (let p = el; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.backgroundImage !== 'none' || !/rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor)) return { color: s.backgroundColor, image: s.backgroundImage !== 'none' }; }
  return null;
});

const DEVICES = [
  ['Mac', chromium, { viewport: { width: 1440, height: 900 } }, ['light', 'dark']],
  ['iPad', webkit, { viewport: { width: 810, height: 1080 }, hasTouch: true }, ['dark']],
  ['iPhone', webkit, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, ['light', 'dark']],
  ['320', webkit, { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }, ['dark']],
];
const server = await startServer({ port: 8961, dist: process.env.LIB_DIST || 'candidate', now: TUESDAY });
const browsers = [];
try {
  for (const [name, engine, opts, themes] of DEVICES) {
    for (const theme of themes) {
      await server.reset();
      const browser = await engine.launch(); browsers.push(browser);
      const { context } = await isolatedContext(browser, { ...opts, colorScheme: theme });
      const page = await context.newPage();
      // WebKit's service worker reports the refused web font as an error (the same in deliver.mjs): not the app's.
      const errors = []; page.on('pageerror', e => { if (!/fonts\.googleapis\.com/.test(e.message)) errors.push(e.message); });
      page.on('dialog', d => d.accept());
      await openApp(page, server.base, TUESDAY);
      await page.waitForTimeout(1500);
      await putArticles(page);
      await page.reload(); await page.getByRole('navigation', { name: 'Sections' }).first().waitFor();
      await page.waitForTimeout(1500);
      if (theme === 'dark') await setDark(page);
      await page.waitForTimeout(400);
      const tag = `${name} ${theme}`;
      const narrow = await page.evaluate(() => !matchMedia('(min-width: 1001px)').matches);

      // Podcasts, the reference.
      await section(page, 'Podcasts');
      await page.getByRole('heading', { name: 'Podcasts', exact: true }).waitFor();
      const ref = { ground: await ground(page, '.v3p h1'), title: await style(page, '.v3p h1', ['fontSize', 'fontWeight', 'fontFamily', 'color']), sub: await style(page, '.v3p .v3p-sub', ['color', 'fontSize']) };

      for (const place of ['Articles', 'Websites']) {
        await section(page, place);
        await page.getByRole('heading', { level: 1, name: place, exact: true }).waitFor();
        await page.waitForTimeout(600);
        const h1 = `.ik h1`;
        const g = await ground(page, h1);
        check(`${tag} · ${place}: the page's ground is Podcasts' (${g?.color}), with no glow`, g && !g.image && g.color === ref.ground.color, { g, ref: ref.ground });
        const t = await style(page, h1, ['fontSize', 'fontWeight', 'fontFamily', 'color']);
        check(`${tag} · ${place}: its title as Podcasts' (${t.fontSize} ${t.fontWeight})`, JSON.stringify(t) === JSON.stringify(ref.title), { t, ref: ref.title });
        const sub = await style(page, '.ik .v3p-sub', ['color', 'fontSize']);
        check(`${tag} · ${place}: its line as Podcasts'`, JSON.stringify(sub) === JSON.stringify(ref.sub), { sub, ref: ref.sub });
        check(`${tag} · ${place}: no eyebrow above the title any more`, await page.locator('.ik-eyebrow, .ws-eyebrow').filter({ hasText: /^Library$/ }).count() === 0);
        const back = page.locator('.ik .v3p-back');
        check(`${tag} · ${place}: ${narrow ? 'a way back to the Library, as Podcasts' : 'no back (the sidebar holds the Library), as Podcasts'}`, (await back.count()) === (narrow ? 1 : 0));

        if (place === 'Articles') {
          await page.locator('.ik-articles').waitFor();
          check(`${tag} · Articles: the made-up articles listed`, await page.locator('.ik-articles > li').count() === ARTICLES.length);
          for (const mode of ['List', 'Bento']) {
            await page.getByRole('group', { name: 'Layout' }).getByRole('button', { name: mode }).click();
            await page.waitForTimeout(400);
            legible(`${tag} · Articles ${mode}`, await words(page, '.ik-library', null));
          }
          const sizes = await page.evaluate(() => [...document.querySelectorAll('.ik .v3p-back, .ik-sync, .ik-inoreader, .ik-modes button')].map(e => Math.round(e.getBoundingClientRect().height)));
          check(`${tag} · Articles: its header's controls 44 px or more (${sizes.join(', ')})`, sizes.length >= 4 && sizes.every(h => h >= 44), sizes);
          const field = await style(page, '.ik-search input', ['fontSize']);
          check(`${tag} · Articles: the search field at 16 px or more`, parseFloat(field.fontSize) >= 16, field);
        } else {
          await page.locator('.ws-pins').waitFor();
          legible(`${tag} · Websites`, await words(page, '.ws', '.ws-tile, .ws-art, .ws-logo'));
          await page.locator('.ws-mode').getByRole('button').last().click();
          await page.waitForTimeout(300);
          legible(`${tag} · Websites, the other layout`, await words(page, '.ws', '.ws-tile, .ws-art, .ws-logo'));
          const sizes = await page.evaluate(() => [...document.querySelectorAll('.ik .v3p-back, .ws-tools .ws-btn, .ws-search')].map(e => Math.round(e.getBoundingClientRect().height)));
          check(`${tag} · Websites: its header's controls 44 px or more (${sizes.join(', ')})`, sizes.length >= 2 && sizes.every(h => h >= 44), sizes);
          await page.locator('.ws-tools .ws-btn.is-primary').click();
          const sheet = page.locator('.ws-sheet[open]');
          await sheet.waitFor();
          await page.waitForTimeout(300);
          const panel = await page.evaluate(() => { const d = document.createElement('div'); d.style.background = 'var(--v3-panel)'; document.querySelector('.v3s').appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; });
          const sbg = await style(page, '.ws-sheet[open]', ['backgroundColor']);
          check(`${tag} · Websites: Add website's sheet on the theme's panel (${panel})`, sbg.backgroundColor === panel, { sbg, panel });
          legible(`${tag} · Websites, Add website's sheet`, await words(page, '.ws-sheet[open]', '.ws-art, .ws-logo, .ws-preview'));
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
        }
        if (narrow) {
          await back.click();
          check(`${tag} · ${place}: back leads to the Library`, await page.locator('.v3l-family').first().isVisible().catch(() => false));
        }
      }
      check(`${tag}: no page error`, errors.length === 0, errors);
      await context.close();
    }
  }

  // The reader's paper keeps its own setting: on the published V3.1 and here, the same paper in each app theme,
  // by default (light until a paper is chosen) and with Sepia chosen.
  const paperOf = async (dist, appTheme, sepia) => {
    const s2 = await startServer({ port: 8963, dist, now: TUESDAY });
    try {
    const browser = await chromium.launch(); browsers.push(browser);
    const { context } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 }, colorScheme: appTheme });
    const page = await context.newPage();
    await openApp(page, s2.base, TUESDAY);
    await page.waitForTimeout(1200);
    await putArticles(page);
    if (sepia) await page.evaluate(() => { localStorage.setItem('my-planning-intake-reader', JSON.stringify({ theme: 'sepia', themeChosen: true })); });
    await page.reload(); await page.getByRole('navigation', { name: 'Sections' }).first().waitFor();
    await page.waitForTimeout(1200);
    if (appTheme === 'dark') await setDark(page);
    await section(page, 'Articles');
    // The reader read in one go while it shows (on the bench Instapaper isn't configured: the library opens again
    // from this device's copy now and then, on 2195618 as here, and the reader with it).
    await page.locator('.ik-open').first().click();
    const look = await (await page.waitForFunction(() => {
      const el = document.querySelector('.ikr'); const sc = el?.querySelector('.ikr-scroll'); if (!sc) return null;
      return { theme: el.dataset.theme, paper: el.dataset.paper, ground: getComputedStyle(sc).backgroundColor, ink: getComputedStyle(el.querySelector('h1') || sc).color };
    }, null, { timeout: 20000, polling: 50 })).jsonValue();
    await context.close();
    return look;
    } finally { await s2.stop(); }
  };
  for (const sepia of [false, true]) {
    const looks = {};
    for (const dist of ['base-2195618', process.env.LIB_DIST || 'candidate']) for (const t of ['light', 'dark']) looks[`${dist} ${t}`] = await paperOf(dist, t, sepia);
    const vals = Object.values(looks).map(l => JSON.stringify(l));
    check(`the reader's paper ${sepia ? 'with Sepia chosen' : 'by default'}: the same in the app's light and dark themes, and as on the published 2195618 (${looks[Object.keys(looks)[0]].paper} paper ${looks[Object.keys(looks)[0]].ground}, ink ${looks[Object.keys(looks)[0]].ink})`, new Set(vals).size === 1, looks);
  }

  // The Articles reader stays open: in V3 asking for the whole screen moved the page to another parent, so the
  // page was mounted again and the reader closed and opened in a loop (2195618 measured for the record).
  const steady = async (dist, name, engine, opts, theme) => {
    const s4 = await startServer({ port: 8967, dist, now: TUESDAY });
    try {
      const browser = await engine.launch(); browsers.push(browser);
      const { context } = await isolatedContext(browser, { ...opts, colorScheme: theme });
      const page = await context.newPage();
      await openApp(page, s4.base, TUESDAY); await page.waitForTimeout(1200);
      await putArticles(page);
      await page.reload(); await page.getByRole('navigation', { name: 'Sections' }).first().waitFor(); await page.waitForTimeout(1200);
      if (theme === 'dark') await setDark(page);
      await section(page, 'Articles');
      await page.locator('.ik-open').first().click();
      await page.waitForFunction(() => !!document.querySelector('.ikr-scroll'), null, { timeout: 15000, polling: 50 });
      await page.evaluate(() => { window.__ik = document.querySelector('.ik'); });
      const frames = [];
      for (let k = 0; k < 20; k++) {
        frames.push(await page.evaluate(() => (document.querySelector('.ikr-scroll') ? 'R' : 'L') + (document.querySelector('.ik') === window.__ik ? '' : '*') + (document.querySelector('.v3s.is-bare') ? '' : '-')));
        await page.waitForTimeout(300);
      }
      let back = null;
      if (frames.every(f => f === 'R')) {
        await page.getByRole('button', { name: 'Back to Articles' }).click();
        await page.waitForTimeout(400);
        const after = [];
        for (let k = 0; k < 6; k++) { after.push(await page.evaluate(() => (document.querySelector('.ikr-scroll') ? 'R' : 'L') + (document.querySelector('.v3s.is-bare') ? 'b' : ''))); await page.waitForTimeout(300); }
        back = { after, shell: await page.locator('.v3s-side, .v3s-bottom').count() };
      }
      await context.close();
      return { frames: frames.join(' '), back };
    } finally { await s4.stop(); }
  };
  for (const [name, engine, opts] of [['Mac', chromium, { viewport: { width: 1440, height: 900 } }], ['iPhone', webkit, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
    for (const theme of ['light', 'dark']) {
      const r = await steady(process.env.LIB_DIST || 'candidate', name, engine, opts, theme);
      check(`${name} ${theme} · the Articles reader stays open, whole screen, the same page throughout (6 s: ${r.frames.split(' ').filter(f => f === 'R').length}/20)`, r.frames.split(' ').every(f => f === 'R'), r.frames);
      check(`${name} ${theme} · back to Articles: the library and the shell's bar stay (no reader again)`, !!r.back && r.back.after.every(f => f === 'L') && r.back.shell >= 1, r.back);
    }
  }
  const before = await steady('base-2195618', 'Mac', chromium, { viewport: { width: 1440, height: 900 } }, 'light');
  check(`for the record, 2195618: the reader in ${before.frames.split(' ').filter(f => f === 'R').length} of 20 frames (L = the library opening again)`, true, before.frames);

  // With V3 off, Intake is as before: its row of places, its eyebrow, its glows.
  {
    const s3 = await startServer({ port: 8965, dist: 'candidate-off', now: TUESDAY });
    try {
    const browser = await chromium.launch(); browsers.push(browser);
    const { context } = await isolatedContext(browser, { viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await openApp(page, s3.base, TUESDAY);
    await page.waitForTimeout(1200);
    check('V3 off: the app as before (no V3 shell)', !(await isV3(page)));
    await section(page, 'Intake');
    await page.locator('.ik').waitFor();
    await page.waitForTimeout(800);
    const glow = await page.locator('.ik').evaluate(el => getComputedStyle(el).backgroundImage);
    check('V3 off: Intake keeps its row of places, its eyebrow and its glows', await page.locator('.ik-places').count() === 1 && /radial-gradient/.test(glow) && await page.locator('.v3p-back, .v3p-head').count() === 0, { glow: glow.slice(0, 40) });
    await context.close();
    } finally { await s3.stop(); }
  }
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false);
}
for (const b of browsers) await b.close().catch(() => {});
await server.stop();
done({});
