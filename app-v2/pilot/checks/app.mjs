// The pilot's gestures, as a person makes them in the app: shared by the checks.
export const QUESTION = 'How does cost per resolution change if the review rate doubles?';
export const EDITION = 'When an AI pilot stops paying for itself';
export const CORRECTION = 'Lead with the cost of a correctly resolved case. Then ask how often a customer has to call back.';
export const INTERVIEW = 'Would you scale this pilot?';
export const PROJECT_LINK = 'https://project.example/executive-english-verbal-mastery';
/** Tuesday 22 December 2026, 10:00 in Paris; Wednesday the 23rd, the same hour. */
export const TUESDAY = '2026-12-22T09:00:00.000Z';
export const WEDNESDAY = '2026-12-23T09:00:00.000Z';

export const CHALLENGE_MESSAGE = [
  'Run a 15-minute executive drill in British English. Leave my daily lesson and its checkpoint unchanged.',
  `Play a sceptical CFO. I want to challenge an assumption. My question is “${QUESTION}”`,
  'Ask me to open. Wait, then raise one objection based on my answer. Ask for a shorter retry and finish with one correction to keep.',
].join('\n\n');

/** Every gesture a check makes on the person's behalf, counted for the two-minute target. */
export function gestures() {
  const list = [];
  return { list, add: (what, kind = 'tap') => list.push({ what, kind, at: Date.now() }) };
}

export async function openApp(page, base, at) {
  // The clock starts there and keeps running: a frozen one would make every save as old as the last sync.
  if (at) await page.clock.setSystemTime(new Date(at));
  await page.goto(base);
  await page.getByRole('navigation', { name: 'Sections' }).first().waitFor();
}

/** Whether the page shows V3's shell (VITE_V3=true) rather than the app as before. */
export const isV3 = page => page.locator('.v3s').count().then(n => n > 0);
const wideV3 = page => page.evaluate(() => matchMedia('(min-width: 1001px)').matches);

/**
 * A place, by its name before V3 or in V3: on a wide screen the sidebar's, on a narrow one the bottom bar's
 * (a Library family through the Library's page).
 */
export async function section(page, name) {
  if (!(await isV3(page))) {
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
    return;
  }
  const v3name = { Intel: 'Briefings', Today: 'Today', Routine: 'Today', Plan: 'This week', Intake: 'Articles' }[name] ?? name;
  if (await wideV3(page)) {
    await page.getByRole('complementary').getByRole('button', { name: new RegExp(`^${v3name}`) }).first().click();
    return;
  }
  const family = ['Briefings', 'Articles', 'Websites', 'Podcasts', 'Webinars', 'Takeaways'].includes(v3name);
  const tab = family ? 'Library' : v3name === 'This week' ? 'Today' : v3name;
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: tab }).click();
  if (family) await page.locator('.v3l-family').filter({ hasText: new RegExp(`^${v3name}`) }).click();
  if (v3name === 'This week') await page.locator('.v3t').getByRole('button', { name: 'This week' }).first().click();
}

export async function toIntelligence(page) {
  await section(page, 'Intel');
  await page.getByRole('tab', { name: /^Takeaways/ }).first().waitFor();
}

/**
 * The AI Challenge edition the list offers: today's by its Open edition, else its latest (V3.1's Briefings
 * offers Open edition for the day's editions only; a check on the real clock may find none today).
 */
export async function openFirstEdition(page) {
  await page.locator('.v3b-card, .intel-reader, .today-q').first().waitFor();
  const v31 = await page.locator('.v3b').count();
  const today = page.getByRole('button', { name: /Open edition/ }).first();
  // V3.1.1: the cards show before Drive has answered; the day's editions bring Open edition a moment later, so
  // it is waited for (deciding on the cards alone sent a check to wait 30 s for an edition that never showed).
  if (v31) await today.waitFor({ timeout: 10000 }).catch(() => {});
  if (!v31 || await today.count()) { await today.click(); return; }
  await page.locator('.v3b-card', { hasText: 'AI Challenge' }).locator('.v3b-latest').click();
}

export async function toToday(page) {
  await page.getByRole('tab', { name: /^(Today|Briefings)$/ }).first().click();
  await page.getByRole('button', { name: /Open edition/ }).first().waitFor();
}

export async function toTakeaways(page) {
  await page.getByRole('tab', { name: /^Takeaways/ }).first().click();
  await page.getByText('Your executive notebook.').waitFor();
}

export async function toConversation(page) {
  await page.getByRole('tab', { name: 'Use in conversation' }).click();
}

export async function keep(page, name) {
  const b = page.getByRole('button', { name: `Keep a takeaway: ${name}` });
  await b.scrollIntoViewIfNeeded();
  await b.click();
}

/** The records of a device's database a check cares about, by kind. */
export function recordsOf(db) {
  const live = rows => (rows || []).filter(r => !r._deleted);
  const content = live(db.content);
  const log = live(db.progressLog);
  return {
    takeaways: content.filter(r => r.type === 'intel-saved'),
    corrections: content.filter(r => r.type === 'coach-correction'),
    kit: content.filter(r => /^intel-kit/.test(r.type || '')),
    readMarks: log.filter(r => r.id.startsWith('ic:')),
    reading: log.filter(r => r.id.startsWith('ir:')),
    ticks: log.filter(r => r.id.startsWith('rc:')),
    dayPlans: log.filter(r => r.id.startsWith('rp:')),
  };
}

/** The Paris time on screen, as the app judges it, for the report. */
export const paris = iso => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The dark theme, as a person turns it on: Today's theme button in V3, the More menu before. */
export async function setDark(page) {
  if (await isV3(page)) {
    // Already dark (the theme follows the system's until chosen): nothing to do.
    if (await page.getByRole('button', { name: /Switch to light theme/ }).count()) return;
    await page.getByRole('button', { name: /Switch to dark theme/ }).click();
    return;
  }
  await page.getByRole('button', { name: /^More/ }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Dark theme' }).click();
}
