#!/usr/bin/env node
// Builds the V3 Coaching pilot for this computer only (ROUTINE V3 02):
//
//   node pilot/build.mjs            the pilot, VITE_V3=true          → pilot/.out/dist-v3
//   node pilot/build.mjs off        the same build, V3 off (VITE_V3=false) → pilot/.out/dist-off
//   node pilot/build.mjs false      the same build with VITE_V3=false → pilot/.out/dist-false
//   node pilot/build.mjs candidate  the delivery's own configuration (no pilot page, no simulation, the
//                                   flag left as the production build leaves it), syncing to the bench
//                                   only so it can be tried here     → pilot/.out/dist-candidate
//   node pilot/build.mjs candidate-off  the same with VITE_V3=false → pilot/.out/dist-candidate-off
//
// Every variant syncs to the local double only (serve.mjs, 127.0.0.1) with a made-up key, asks for nothing
// outside this computer (PILOT_LOCAL), and reads no .env file of the app's: the environment is set here.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..');
const variant = process.argv[2] || 'v3';
// V3 is on unless VITE_V3=false (src/coaching/flag.ts): "off" is that, as "false" is.
const flag = { v3: 'true', off: 'false', false: 'false', candidate: undefined, 'candidate-off': 'false' }[variant];
const delivery = variant.startsWith('candidate');
if (!['v3', 'off', 'false', 'candidate', 'candidate-off'].includes(variant)) {
  console.error('Usage: node pilot/build.mjs [v3|off|false|candidate|candidate-off]');
  process.exit(2);
}

// Only what the build needs from this shell; nothing else of it reaches the bundle.
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  ...(!delivery && { PILOT_LOCAL: '1' }),
  // Same origin, whatever the port: the double answers beside the app (serve.mjs).
  VITE_SYNC_URL: '/__sync',
  VITE_SYNC_SECRET: 'pilot-local-not-a-secret',
  VITE_PROXY_URL: '',
  ...(!delivery && { VITE_V3_SIMULATION: '/__pilot/simulation' }),
  ...(flag !== undefined && { VITE_V3: flag }),
};
// Vite would also read the app's .env files: the pilot refuses to build beside one, so no real key can slip in.
const envFiles = readdirSync(app).filter(f => f.startsWith('.env') || f === '.dev.vars');
if (envFiles.length) {
  console.error(`Refusing to build: ${envFiles.join(', ')} found in app-v2. The pilot builds without any key file.`);
  process.exit(1);
}
const outDir = join(here, '.out', `dist-${variant}`);
const run = spawnSync('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir'], { cwd: app, env, stdio: 'inherit' });
process.exit(run.status ?? 1);
