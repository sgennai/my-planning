#!/usr/bin/env node
// Builds the versions already installed on devices, for the compatibility checks (REL-11), exactly as they
// were committed, with the local sync settings only: each commit is exported (git archive) to a scratch
// folder outside the repo, given this worktree's node_modules (same package-lock) and built into
// pilot/.out/dist-old-<name>. Nothing of theirs is changed; they are served by serve.mjs like any build.
//   node pilot/build-old.mjs [name …]     names: quietdock (9ff4cfb), nav21 (b0c320b), nav22 (4499e22), prod (9529bc6)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..');
export const OLD = { quietdock: '9ff4cfb', nav21: 'b0c320b', nav22: '4499e22', prod: '9529bc6' };
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(OLD);

for (const name of names) {
  const commit = OLD[name];
  if (!commit) { console.error(`unknown version ${name}`); process.exit(2); }
  const out = join(here, '.out', `dist-old-${name}`);
  const work = mkdtempSync(join(tmpdir(), `my-planning-${name}-`));
  const sh = (cmd, cwd) => {
    const r = spawnSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });
    if (r.status !== 0) throw new Error(`${cmd}: ${(r.stderr || r.stdout).slice(-400)}`);
  };
  try {
    sh(`git archive ${commit} app-v2 | tar -x -C "${work}"`, join(app, ".."));
    sh(`cp -Rc "${join(app, 'node_modules')}" "${join(work, 'app-v2', 'node_modules')}" && rm -rf "${join(work, 'app-v2', 'node_modules', '.vite')}"`, app);
    if (existsSync(join(work, 'app-v2', '.env.local'))) throw new Error('a key file came with the archive');
    const r = spawnSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], {
      cwd: join(work, 'app-v2'), encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: process.env.HOME, VITE_SYNC_URL: '/__sync', VITE_SYNC_SECRET: 'pilot-local-not-a-secret', VITE_PROXY_URL: '' },
    });
    if (r.status !== 0) throw new Error(`build ${name}: ${(r.stderr || r.stdout).slice(-400)}`);
    console.log(`${name} (${commit}) → ${out}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
