// Every check of the V3 pilot, one after the other, from fresh builds: the results go to
// pilot/.out/checks/<check>.json and a summary to pilot/.out/checks/summary.json.
//   PLAYWRIGHT_CORE=<playwright-core 1.60.0 folder> node pilot/checks/run-all.mjs [--no-build]
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { here, out, pilot } from './lib.mjs';

if (!process.argv.includes('--no-build')) {
  for (const v of ['v3', 'off', 'false', 'candidate', 'candidate-off']) {
    const b = spawnSync(process.execPath, [join(pilot, 'build.mjs'), v], { stdio: 'ignore' });
    if (b.status !== 0) { console.error(`build ${v} failed`); process.exit(1); }
  }
}
// V3.1: agenda (with KIT_V31), calendars, coaching, habit-editor and legibility (KIT_V31) run on the candidate.
// V3.1.1: library-theme, ticks and kept-actions (KIT_V31), landscape, safe-areas (an iPhone 13 Pro held sideways);
// library-theme and ticks also read the published V3.1 (pilot/.out/dist-base-2195618, kept from its delivery).
const CHECKS = ['flag-off', 'days', 'journey', 'shortcut', 'places', 'resilience', 'two-browsers', 'devices', 'agenda', 'calendars', 'coaching', 'habit-editor', 'legibility',
  'library-theme', 'ticks', 'kept-actions', 'landscape', 'safe-areas'];
const summary = [];
for (const name of CHECKS) {
  // A check that crashes before writing its result counts as failed (never an older result read instead).
  rmSync(join(out, `${name}.json`), { force: true });
  const r = spawnSync(process.execPath, [join(here, `${name}.mjs`)], { stdio: 'inherit', env: process.env });
  const result = existsSync(join(out, `${name}.json`)) ? JSON.parse(readFileSync(join(out, `${name}.json`), 'utf8')) : { passed: 0, failed: 1 };
  summary.push({ check: name, passed: result.passed, failed: result.failed || (r.status ? 1 : 0), exit: r.status });
}
writeFileSync(join(out, 'summary.json'), JSON.stringify({ at: new Date().toISOString(), summary }, null, 2));
console.table(summary);
process.exit(summary.some(s => s.failed) ? 1 : 0);
