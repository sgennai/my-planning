// ROUTINE V3.1, 1.2: Personal set up, edited, hidden and removed from Settings, with what each reaches, on the
// local bench (made-up calendars through the stand-in proxy; nothing leaves 127.0.0.1). Two devices (Chromium)
// share the sync double. Tuesday 22 December 2026 10:00 Paris.
//   - a wrong address or a cancel leaves the previous one; the address is never shown back, nor logged;
//   - "Show in agenda" is this device's (the other keeps its own; nothing is written to the data);
//   - a new address and a removal reach the other device; a removal asks first, stops the reads and takes
//     that calendar's events away, Household's stay; an answer that comes back after a removal shows nothing;
//   - offline, the setting stays and the agenda says the calendar couldn't be refreshed;
//   - the storage page says where the data goes; the weather asks for the position only when asked.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, isolatedContext, out, pilot, readDb, startServer, tally, waitFor } from './lib.mjs';
import { TUESDAY, openApp, section } from './app.mjs';

const { check, done } = tally('calendars');
const PORT = 8921;
const base = `http://127.0.0.1:${PORT}`;
const seed = JSON.parse(readFileSync(join(pilot, 'fixtures', 'seed.json'), 'utf8'));
const at = '2026-12-20T09:00:00.000Z';
const single = (id, value) => ({ id, payload: JSON.stringify({ id, value }), updated_at: at, deleted: 0, server_at: at });
const calendars = JSON.parse(seed.stores.singletons.find(r => r.id === 'calendars').payload).value;
seed.stores.singletons = seed.stores.singletons.filter(r => r.id !== 'calendars').concat([
  single('calendars', { ...calendars, proxyUrl: `${base}/__pilot/proxy`, householdIcs: 'https://calendar.example/household.ics', workIcs: 'https://calendar.example/work.ics' }),
]);
const seedFile = join(out, 'calendars-seed.json');
writeFileSync(seedFile, JSON.stringify(seed));
process.env.PILOT_SEED_FILE = seedFile;

// The app's known asks, refused here: Google's fonts and sign-in script, and the forecast once a place is set.
const KNOWN = new Set(['fonts.googleapis.com', 'fonts.gstatic.com', 'accounts.google.com', 'api.open-meteo.com']);
const ADDRESS = 'https://calendar.example/personal.ics';
const ADDRESS_2 = 'https://calendar.example/personal-second.ics';
const server = await startServer({ port: PORT, dist: process.env.CAL_DIST || 'candidate', now: TUESDAY });
const proxy = async () => (await (await fetch(`${base}/__pilot/state`)).json()).proxy;
const serverPersonal = async () => {
  const rows = (await server.state()).stores.content || [];
  const r = rows.find(x => x.id === 'cal:personal');
  return r ? { deleted: !!(r.deleted || r._deleted), url: (() => { try { return JSON.parse(r.payload).url; } catch { return r.payload?.url; } })() } : null;
};
const browser = await chromium.launch();

async function device() {
  const { context, outside } = await isolatedContext(browser, { viewport: { width: 1280, height: 900 } });
  // How often the page asks for the position (navigator.geolocation), counted from inside.
  await context.addInitScript(() => {
    window.__geo = 0;
    const g = navigator.geolocation;
    if (g) {
      const real = g.getCurrentPosition.bind(g);
      g.getCurrentPosition = (...a) => { window.__geo += 1; return real(...a); };
    }
  });
  const page = await context.newPage();
  const errors = [], logs = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => logs.push(m.text()));
  page.on('dialog', d => d.dismiss());
  await openApp(page, base, TUESDAY);
  await page.waitForTimeout(2500);
  return { context, page, outside, errors, logs };
}
const agenda = async page => { await section(page, 'Today'); await page.locator('.v3t-agenda').waitFor(); return page.locator('.v3t-agenda').innerText(); };
async function settings(page, row) {
  await page.locator('.v3s-account').click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.waitFor();
  if (row) await dlg.getByRole('button', { name: new RegExp(`^${row}`) }).click();
  return dlg;
}
const closeSettings = page => page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
const focus = page => page.evaluate(() => window.dispatchEvent(new Event('focus')));

try {
  const A = await device();
  const B = await device();

  // ── Before: Household shown, Work hidden, Personal offered ─────────────
  let text = await agenda(A.page);
  check('Today: Household shown, Work hidden by default, Personal offered', /School concert/.test(text) && !/Quarterly business review/.test(text) && /Set up your personal calendar/.test(text), text);
  const root = await settings(A.page);
  const rootText = await root.innerText();
  check('Settings opens on the calendars with their state: Personal not set up, Household connected, Work hidden',
    /Personal\s*Not set up/.test(rootText) && /Household\s*Connected/.test(rootText) && /Work\s*Hidden/.test(rootText), rootText);
  check('the panel is opaque: nothing of the page behind reads through it', await A.page.locator('.v3c-panel.v3g').evaluate(el => getComputedStyle(el).backgroundColor).then(c => /rgb\(\d+, \d+, \d+\)$|rgba\(\d+, \d+, \d+, 1\)/.test(c)));
  await closeSettings(A.page);

  // ── Set up from Today's link: a wrong address first, nothing saved ──────
  await section(A.page, 'Today');
  await A.page.getByRole('button', { name: 'Set up your personal calendar' }).click();
  let dlg = A.page.getByRole('dialog', { name: 'Personal' });
  await dlg.waitFor();
  await dlg.getByLabel('Address (iCal)').fill('calendar.example/personal');
  await dlg.getByRole('button', { name: 'Save address' }).click();
  check('a wrong address is refused, said, and nothing is saved', await dlg.getByRole('alert').count() === 1 && !(await readDb(A.page)).content?.some(r => r.id === 'cal:personal'));
  await dlg.getByLabel('Address (iCal)').fill(ADDRESS);
  await dlg.getByRole('button', { name: 'Save address' }).click();
  await waitFor(async () => /Connected/.test(await dlg.innerText()) || null, { timeout: 10000, what: 'Personal connected' });
  const shown = await dlg.innerText();
  check('saved: Personal connected; the address shown masked, its host only', /Connected/.test(shown) && /calendar\.example/.test(shown) && !shown.includes('/personal.ics') && /Edit address/.test(shown), shown);
  check('the address is in its own synced record', (await readDb(A.page)).content?.find(r => r.id === 'cal:personal')?.url === ADDRESS);
  await closeSettings(A.page);
  text = await agenda(A.page);
  check('Today shows its event, beside Household', /Dentist/.test(text) && /Personal/.test(text) && /School concert/.test(text), text);

  // ── Edit: wrong then cancel keep the address; a new one replaces it ─────
  dlg = await settings(A.page, 'Personal');
  await dlg.getByRole('button', { name: 'Edit address' }).click();
  await dlg.getByLabel('New address (iCal)').fill('not an address');
  await dlg.getByRole('button', { name: 'Save address' }).click();
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  check('a wrong new address then Cancel: the previous address stays', (await readDb(A.page)).content?.find(r => r.id === 'cal:personal')?.url === ADDRESS);
  await dlg.getByRole('button', { name: 'Edit address' }).click();
  await dlg.getByLabel('New address (iCal)').fill(ADDRESS_2);
  await dlg.getByRole('button', { name: 'Save address' }).click();
  await A.page.waitForTimeout(800);
  check('a new address replaces it, still masked', (await readDb(A.page)).content?.find(r => r.id === 'cal:personal')?.url === ADDRESS_2 && !(await dlg.innerText()).includes('personal-second'));

  // ── Show in agenda: this device only ───────────────────────────────────
  const before = JSON.stringify((await readDb(A.page)).content);
  await dlg.getByRole('switch', { name: 'Show in agenda' }).click();
  check('Show in agenda off: said as this device only', /On this device only/.test(await dlg.innerText()));
  await closeSettings(A.page);
  text = await agenda(A.page);
  check('hidden here: its events leave Today on this device', !/Dentist/.test(text) && /School concert/.test(text), text);
  check('hiding writes nothing to the synced data', JSON.stringify((await readDb(A.page)).content) === before);
  await section(A.page, 'Plan');
  await A.page.getByRole('button', { name: 'Week', exact: true }).click();
  check("This week's Personal chip says hidden too", await A.page.locator('.cal-toggles').getByRole('button', { name: /^Personal/ }).getAttribute('aria-pressed') === 'false');

  // ── The other device: the address arrived, its own choice is to show ────
  await waitFor(async () => (await serverPersonal())?.url === ADDRESS_2 || null, { timeout: 15000, what: 'the address on the server' });
  await focus(B.page); await B.page.waitForTimeout(3500);
  text = await agenda(B.page);
  check('the other device: the new address reached it, and it shows Personal (its own choice)', /Dentist/.test(text), text);

  // ── Remove: asks first; Cancel keeps; Remove stops the reads ───────────
  dlg = await settings(A.page, 'Personal');
  await dlg.getByRole('switch', { name: 'Show in agenda' }).click();          // shown again here
  await dlg.getByRole('button', { name: 'Remove from My Planning' }).click();
  check('Remove asks first, saying the events stay with the provider', /Nothing is deleted from your calendar/.test(await dlg.getByRole('group', { name: 'Remove Personal?' }).innerText()));
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  check('Cancel keeps it', (await readDb(A.page)).content?.some(r => r.id === 'cal:personal'));
  await dlg.getByRole('button', { name: 'Remove from My Planning' }).click();
  await dlg.getByRole('button', { name: 'Remove calendar' }).click();
  await A.page.waitForTimeout(600);
  const afterRemove = { text: await dlg.innerText(), rec: (await readDb(A.page)).content?.find(r => r.id === 'cal:personal') ?? null };
  // Removed on this device: no live record (a removal is kept as a mark for the sync to carry, as every removal is).
  check('removed: Not set up, no live record on this device', /Not set up/.test(afterRemove.text) && (!afterRemove.rec || afterRemove.rec._deleted || afterRemove.rec.deleted), { text: afterRemove.text.slice(0, 200), rec: afterRemove.rec });
  await closeSettings(A.page);
  const reads = (await proxy()).ics.filter(f => f === 'personal').length;
  await A.page.reload(); await A.page.getByRole('navigation', { name: 'Sections' }).first().waitFor(); await A.page.waitForTimeout(2500);
  text = await agenda(A.page);
  check('after a reload: no Personal event, Household kept, and Personal no longer read', !/Dentist/.test(text) && /School concert/.test(text) && (await proxy()).ics.filter(f => f === 'personal').length === reads, text);
  await waitFor(async () => (await serverPersonal())?.deleted || null, { timeout: 15000, what: 'the removal on the server' });
  await focus(B.page); await B.page.waitForTimeout(3500);
  text = await agenda(B.page);
  check('the other device: the removal reached it, its events gone', !/Dentist/.test(text) && /Set up your personal calendar/.test(text), text);

  // ── A late answer after a removal shows nothing ─────────────────────────
  dlg = await settings(A.page, 'Personal');
  await dlg.getByLabel('Address (iCal)').fill('https://calendar.example/personal-slow.ics');
  await dlg.getByRole('button', { name: 'Save address' }).click();
  await A.page.waitForTimeout(400);           // its read is on its way (3 s)
  await dlg.getByRole('button', { name: 'Remove from My Planning' }).click();
  await dlg.getByRole('button', { name: 'Remove calendar' }).click();
  await closeSettings(A.page);
  await A.page.waitForTimeout(4500);
  text = await agenda(A.page);
  check('a read that answers after the removal shows nothing', !/Dentist/.test(text), text);

  // ── Offline: the setting stays, the agenda says what it couldn't do ─────
  dlg = await settings(A.page, 'Personal');
  await dlg.getByLabel('Address (iCal)').fill(ADDRESS);
  await dlg.getByRole('button', { name: 'Save address' }).click();
  await closeSettings(A.page);
  await A.page.waitForTimeout(1500);
  await A.context.setOffline(true);
  await A.page.reload(); await A.page.getByRole('navigation', { name: 'Sections' }).first().waitFor({ timeout: 15000 }); await A.page.waitForTimeout(2500);
  text = await agenda(A.page);
  dlg = await settings(A.page, 'Personal');
  const offText = await dlg.innerText();
  check('offline: Personal stays set up, and says it couldn\'t be refreshed rather than "connected"', /calendar\.example/.test(offText) && /Couldn't refresh/.test(offText), offText);
  check('offline: Today says so too', /Personal calendar couldn't be refreshed/.test(text), text);
  // The network back: one tap reads it again, and it is connected.
  await A.context.setOffline(false);
  await dlg.getByRole('button', { name: 'Try again' }).click();
  await waitFor(async () => /Connected/.test(await dlg.innerText()) || null, { timeout: 15000, what: 'Personal read again' }).catch(() => null);
  check('network back: Try again reads it, connected again', /Connected/.test(await dlg.innerText()));
  await closeSettings(A.page);
  text = await agenda(A.page);
  check('and Today shows its event again', /Dentist/.test(text), text);

  // ── Where the data goes; Advanced keeps every setting ───────────────────
  dlg = await settings(A.page, 'Sync and backup');
  const storage = await dlg.innerText();
  check('Sync and backup: on this device first, sync on, a backup is a file you keep; never "exclusively on this device"',
    /saved in this browser first/.test(storage) && /other devices/.test(storage) && /Download a backup/.test(storage) && /Restore from a backup/.test(storage) && !/exclusively on this device/.test(storage), storage);
  await dlg.locator('.v3c-panel-back').click();
  await dlg.getByRole('button', { name: /^Advanced settings/ }).click();
  await dlg.getByRole('button', { name: 'Open all settings' }).click();
  const legacy = A.page.getByRole('dialog', { name: 'Settings' });
  await legacy.waitFor();
  const legacyText = await legacy.innerText();
  check('Advanced: the full window opens, opaque, with its storage line corrected', !/exclusively on this device/.test(legacyText) && /Saved on this device first/.test(legacyText)
    && await A.page.locator('.settings-modal').evaluate(el => getComputedStyle(el).backdropFilter === 'none'), legacyText.slice(0, 300));
  await A.page.keyboard.press('Escape');

  // ── The weather: never asked on opening This week ───────────────────────
  await A.page.evaluate(() => { window.__geo = 0; });
  await section(A.page, 'Plan');
  await A.page.waitForTimeout(1500);
  check('opening This week asks for no position', await A.page.evaluate(() => window.__geo) === 0);
  await A.page.getByRole('button', { name: 'Set up weather' }).click();
  dlg = A.page.getByRole('dialog', { name: 'Weather' });
  await dlg.waitFor();
  check('Set up weather opens its page, still without asking', await A.page.evaluate(() => window.__geo) === 0);
  await dlg.getByRole('button', { name: 'Use my current location' }).click();
  await waitFor(async () => /wasn't shared/.test(await dlg.innerText()) || null, { timeout: 15000, what: 'the refusal' });
  check('asked once on the press; a refusal is said and leaves no place', await A.page.evaluate(() => window.__geo) === 1);
  await dlg.getByLabel('Name (optional)').fill('Plouhinec');
  await dlg.getByLabel('Latitude').fill('47.99');
  await dlg.getByLabel('Longitude').fill('-4.49');
  await dlg.getByRole('button', { name: 'Save place' }).click();
  await A.page.waitForTimeout(500);
  const weather = (await readDb(A.page)).singletons?.find(r => r.id === 'weather')?.value;
  check('a place typed is saved', weather?.label === 'Plouhinec' && weather?.source === 'manual', weather);
  await dlg.getByRole('button', { name: 'Use my current location' }).click();
  await waitFor(async () => /Plouhinec is kept/.test(await dlg.innerText()) || null, { timeout: 15000, what: 'the refusal with a place kept' });
  check('a refusal keeps the place already chosen', (await readDb(A.page)).singletons?.find(r => r.id === 'weather')?.value?.label === 'Plouhinec');
  await A.context.grantPermissions(['geolocation']);
  await A.context.setGeolocation({ latitude: 48.39, longitude: -4.49 });
  await dlg.getByRole('button', { name: 'Use my current location' }).click();
  await waitFor(async () => /Location saved/.test(await dlg.innerText()) || null, { timeout: 15000, what: 'the location' });
  check('a position shared is saved as the place', (await readDb(A.page)).singletons?.find(r => r.id === 'weather')?.value?.source === 'geolocation');

  // ── Nothing told or sent that should not be ─────────────────────────────
  check('no address of a calendar in the console', !A.logs.concat(B.logs).some(l => /calendar\.example\//.test(l)), A.logs.concat(B.logs).filter(l => /calendar\.example/.test(l)));
  check('no page error', A.errors.length === 0 && B.errors.length === 0, [...A.errors, ...B.errors]);
  const hosts = [...new Set([...A.outside, ...B.outside].map(u => new URL(u).host))].filter(h => !KNOWN.has(h));
  check('nothing left this computer but the app\'s known asks, refused', hosts.length === 0, hosts);
} catch (e) {
  check(`ran to its end (${e.message.split('\n')[0]})`, false);
}
await browser.close();
await server.stop();
done({});
