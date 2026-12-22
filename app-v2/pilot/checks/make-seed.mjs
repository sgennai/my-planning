// Makes pilot/fixtures/seed.json: the dataset every fresh pilot browser pulls on its first launch, as a new
// device joining would. It is the app's own first-launch defaults (from the source, nothing of anyone's),
// pushed by a throwaway browser to an empty sync double, plus two made-up Interview Prep questions and a
// made-up story to link a correction to. Every record is dated 20 December 2026, before the days the
// checks play. Run once, after `node pilot/build.mjs`; the server reads the file at start.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, isolatedContext, pilot, startServer, waitFor } from './lib.mjs';

const SEED_AT = '2026-12-20T09:00:00.000Z';
const server = await startServer({ port: 8790, seed: false });
const browser = await chromium.launch();
try {
  const { context, outside } = await isolatedContext(browser);
  const page = await context.newPage();
  await page.goto(server.base);
  await page.getByRole('navigation').first().waitFor();
  const pushed = await waitFor(async () => {
    const s = await server.state();
    return (s.stores.singletons?.length && s.stores.practiceItems?.length) ? s : null;
  }, { timeout: 30000, what: 'the first launch to push its defaults' });
  console.log(`defaults pushed: ${Object.entries(pushed.stores).map(([k, v]) => `${k} ${v.length}`).join(', ')}`);
  if (outside.length) throw new Error(`requests outside this computer: ${outside.join(', ')}`);

  const interviewCategory = pushed.stores.practiceItems
    .map(r => JSON.parse(r.payload)).find(p => p.track === 'interview')?.categoryId ?? null;
  const fixtures = {
    practiceItems: [
      { id: 'pq-pilot-scale', track: 'interview', categoryId: interviewCategory, prompt: 'Would you scale this pilot?', answer: {}, status: 'draft', confidence: 2, tags: ['pilot fixture'], linkedStoryIds: ['st-pilot-payback'] },
      { id: 'pq-pilot-measure', track: 'interview', categoryId: interviewCategory, prompt: 'How do you measure an AI pilot before you scale it?', answer: {}, status: 'draft', confidence: 2, tags: ['pilot fixture'], linkedStoryIds: [] },
    ],
    stories: [
      { id: 'st-pilot-payback', title: 'The support pilot we paused, then scaled', summary: 'A made-up story for the V3 pilot.', situation: '', action: '', result: '', learning: '', metrics: '', whereToUse: '', tags: ['pilot fixture'] },
    ],
  };
  const stores = {};
  for (const [store, rows] of Object.entries(pushed.stores)) {
    stores[store] = rows.map(r => ({ ...r, updated_at: SEED_AT, server_at: SEED_AT }));
  }
  for (const [store, records] of Object.entries(fixtures)) {
    for (const record of records) {
      stores[store].push({ id: record.id, payload: JSON.stringify({ ...record, createdAt: SEED_AT }), updated_at: SEED_AT, deleted: 0, server_at: SEED_AT });
    }
  }
  const file = join(pilot, 'fixtures', 'seed.json');
  writeFileSync(file, JSON.stringify({ about: 'V3 pilot fixture: the app\'s first-launch defaults and made-up Interview Prep items. No personal data.', at: SEED_AT, stores }, null, 0));
  console.log(`seed written: ${file}`);
  await context.close();
} finally {
  await browser.close();
  server.stop();
}
