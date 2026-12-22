// What every pilot check shares: playwright-core (from PLAYWRIGHT_CORE, never a dependency of the app), the
// local server, browser contexts that can reach 127.0.0.1 only (anything else is refused and recorded), and
// read-only looks at a context's own IndexedDB. Fresh contexts every time: no profile, no real data.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

export const here = dirname(fileURLToPath(import.meta.url));
export const pilot = join(here, '..');
export const out = join(pilot, '.out', 'checks');
mkdirSync(out, { recursive: true });

const require = createRequire(import.meta.url);
const pwPath = process.env.PLAYWRIGHT_CORE;
if (!pwPath) throw new Error('Set PLAYWRIGHT_CORE to a playwright-core 1.60.0 folder (see pilot/README.md).');
const pw = require(pwPath);

/**
 * A browser whose every request beyond this computer fails at the process: a proxy that answers nothing
 * stands for the network (the service worker's requests included, which a page's routes don't see).
 */
const isolate = engine => ({
  name: () => engine.name(),
  launch: (options = {}) => engine.launch({ ...options, proxy: { server: 'http://127.0.0.1:9', bypass: '127.0.0.1' } }),
});
export const chromium = isolate(pw.chromium);
export const webkit = isolate(pw.webkit);

export async function startServer({ port, dist = 'v3', now, seed = true, upstream } = {}) {
  const args = [join(pilot, 'serve.mjs'), '--port', String(port), '--dist', join(pilot, '.out', `dist-${dist}`)];
  if (now) args.push('--now', now);
  if (upstream) args.push('--sync-upstream', String(upstream));
  const env = { ...process.env, ...(seed ? {} : { PILOT_NO_SEED: '1' }) };
  const proc = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const base = `http://127.0.0.1:${port}`;
  // The real Worker (wrangler dev) takes a few seconds to come up.
  for (let i = 0; i < 300; i++) {
    try { if ((await fetch(`${base}/__pilot/health`)).ok) break; } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  return {
    base,
    stop: () => new Promise(done => { if (proc.exitCode !== null) return done(); proc.once('exit', done); proc.kill('SIGTERM'); }),
    state: async () => (await fetch(`${base}/__pilot/state`)).json(),
    clock: async at => (await fetch(`${base}/__pilot/clock${at ? `?at=${encodeURIComponent(at)}` : ''}`, { method: 'POST' })).json(),
    reset: async () => (await fetch(`${base}/__pilot/reset`, { method: 'POST' })).json(),
    refusePush: async (n = 1) => (await fetch(`${base}/__pilot/refuse-push?n=${n}`, { method: 'POST' })).json(),
    replayPush: async i => (await fetch(`${base}/__pilot/replay-push${i === undefined ? '' : `?i=${i}`}`, { method: 'POST' })).json(),
    pushes: async () => (await fetch(`${base}/__pilot/pushes`)).json(),
    holdPush: async () => (await fetch(`${base}/__pilot/hold-push`, { method: 'POST' })).json(),
    releasePush: async () => (await fetch(`${base}/__pilot/release-push`, { method: 'POST' })).json(),
    held: async () => (await (await fetch(`${base}/__pilot/held`, { method: 'POST' })).json()).held,
    loseAck: async (n = 1) => (await fetch(`${base}/__pilot/lose-ack?n=${n}`, { method: 'POST' })).json(),
    useDist: async name => (await fetch(`${base}/__pilot/dist?name=${name}`, { method: 'POST' })).json(),
    health: async () => (await fetch(`${base}/__pilot/health`)).json(),
  };
}

/** A fresh context whose requests can reach this computer only; every other one is refused and listed. */
export async function isolatedContext(browser, options = {}) {
  const context = await browser.newContext({ serviceWorkers: 'allow', ...options });
  const outside = [];
  await context.route(url => {
    const u = new URL(url);
    return !(u.protocol === 'blob:' || u.protocol === 'data:' || (u.hostname === '127.0.0.1'));
  }, route => { outside.push(route.request().url()); return route.abort('blockedbyclient'); });
  return { context, outside };
}

/** This page's own IndexedDB, store by store, read only. */
export function readDb(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('my-planning-db');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const names = [...db.objectStoreNames];
      const tx = db.transaction(names, 'readonly');
      const out = {};
      let left = names.length;
      for (const n of names) {
        const req = tx.objectStore(n).getAll();
        req.onsuccess = () => { out[n] = req.result; if (--left === 0) { db.close(); resolve(out); } };
      }
    };
  }));
}

export const byId = rows => Object.fromEntries((rows || []).map(r => [r.id, r]));

/** What changed between two reads of a device's database: added, removed and changed ids, per store. */
export function diffDb(before, after, { ignore = [] } = {}) {
  const out = {};
  for (const store of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = byId(before[store]); const b = byId(after[store]);
    const added = Object.keys(b).filter(id => !(id in a) && !ignore.includes(id));
    const removed = Object.keys(a).filter(id => !(id in b) && !ignore.includes(id));
    const changed = Object.keys(b).filter(id => id in a && !ignore.includes(id) && JSON.stringify(a[id]) !== JSON.stringify(b[id]));
    if (added.length || removed.length || changed.length) out[store] = { added, removed, changed };
  }
  return out;
}

export async function waitFor(fn, { timeout = 15000, every = 150, what = 'condition' } = {}) {
  const until = Date.now() + timeout;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, every));
  }
}

/** A tally of checks, written to .out/checks/<name>.json, failing the process if any failed. */
export function tally(name) {
  const results = [];
  const check = (label, ok, detail) => { results.push({ label, ok: !!ok, ...(detail !== undefined && { detail }) }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail !== undefined && !ok ? `  — ${JSON.stringify(detail).slice(0, 300)}` : ''}`); return !!ok; };
  const done = extra => {
    const failed = results.filter(r => !r.ok).length;
    writeFileSync(join(out, `${name}.json`), JSON.stringify({ name, at: new Date().toISOString(), passed: results.length - failed, failed, results, ...extra }, null, 2));
    console.log(`\n${name}: ${results.length - failed} passed, ${failed} failed`);
    return failed;
  };
  return { check, done };
}
