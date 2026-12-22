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
  await page.getByRole('navigation', { name: 'Sections' }).waitFor();
}

export async function section(page, name) {
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
}

export async function toIntelligence(page) {
  await section(page, 'Intel');
  await page.getByRole('tab', { name: /^Takeaways/ }).first().waitFor();
}

export async function toToday(page) {
  await page.getByRole('tab', { name: /^Today$/ }).first().click();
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
