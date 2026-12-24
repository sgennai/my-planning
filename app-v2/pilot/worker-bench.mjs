// The real sync Worker (sync-worker/src/index.js) for the checks, run the way the project's own harnesses run
// it: `wrangler dev` with a local D1 in a throwaway folder, made from sync-worker/schema.sql, its migrations
// and the fixture seed (worker-checks.mjs wraps it so that its outbound requests are refused). Wrangler is
// found through WRANGLER (its bin), never installed by the app; it runs with telemetry off and every request
// beyond this computer sent to a proxy that answers nothing. The server's storage is read straight from the
// D1 SQLite file, independently of any screen.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const worker = join(here, '..', '..', 'sync-worker');
const config = join(here, 'wrangler.checks.toml');
export const PILOT_SYNC_KEY = 'pilot-local-not-a-secret';
const STORES = ['projects', 'todos', 'scheduledBlocks', 'practiceItems', 'stories', 'reviews', 'progressLog', 'modules',
  'learning', 'content', 'create_ideas', 'create_posts', 'singletons'];

const isolatedEnv = () => ({
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  WRANGLER_SEND_METRICS: 'false',
  WRANGLER_LOG: 'warn',
  NO_UPDATE_NOTIFIER: '1',
  HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', NO_PROXY: '127.0.0.1,localhost',
  http_proxy: 'http://127.0.0.1:9', https_proxy: 'http://127.0.0.1:9', no_proxy: '127.0.0.1,localhost',
});

const sqlText = v => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);

function seedSql(seed) {
  const lines = [];
  for (const [store, rows] of Object.entries(seed?.stores || {})) {
    if (!STORES.includes(store)) continue;
    for (const r of rows) {
      lines.push(`INSERT INTO ${store} (id, payload, updated_at, deleted, server_at) VALUES (${sqlText(r.id)}, ${sqlText(r.payload)}, ${sqlText(r.updated_at)}, ${r.deleted ? 1 : 0}, ${sqlText(r.server_at)});`);
    }
  }
  return lines.join('\n');
}

export async function startRealWorker({ seed, port = 8790 + Math.floor(Math.random() * 100) } = {}) {
  const wrangler = process.env.WRANGLER;
  if (!wrangler) throw new Error('Set WRANGLER to a wrangler bin (see pilot/README.md).');
  let dir = null;
  let proc = null;
  let seeded = 0;

  const run = args => {
    const r = spawnSync(wrangler, args, { cwd: here, env: isolatedEnv(), encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed: ${(r.stderr || r.stdout).slice(-400)}`);
  };

  async function up() {
    dir = mkdtempSync(join(tmpdir(), 'my-planning-d1-'));
    const d1 = ['d1', 'execute', 'my-planning-db', '--local', '--persist-to', dir, '--config', config, '--yes'];
    run([...d1, '--file', join(worker, 'schema.sql')]);
    for (const m of readdirSync(join(worker, 'migrations')).sort()) {
      // The schema already carries the migrations' columns; one that fails as a duplicate is the same state.
      try { run([...d1, '--file', join(worker, 'migrations', m)]); } catch (e) { if (!/duplicate column/i.test(e.message)) throw e; }
    }
    const sql = seedSql(seed);
    seeded = sql ? sql.split('\n').length : 0;
    if (sql) { const f = join(dir, 'seed.sql'); writeFileSync(f, sql); run([...d1, '--file', f]); }
    proc = spawn(wrangler, ['dev', '--config', config, '--local', '--ip', '127.0.0.1', '--port', String(port),
      '--persist-to', dir, '--var', `SYNC_SECRET:${PILOT_SYNC_KEY}`, '--inspector-port', String(port + 1000), '--show-interactive-dev-session=false'],
    { cwd: here, env: isolatedEnv(), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let log = '';
    proc.stdout.on('data', d => { log += d; });
    proc.stderr.on('data', d => { log += d; });
    for (let i = 0; i < 150; i++) {
      try { if ((await fetch(`http://127.0.0.1:${port}/sync/pull`)).status === 401) return; } catch { /* not up yet */ }
      await new Promise(r => setTimeout(r, 200));
    }
    throw new Error(`wrangler dev did not start: ${log.slice(-600)}`);
  }

  async function down() {
    // wrangler dev runs workerd as children: the whole group goes, or workerd keeps the ports and a later server on
    // them talks to an old Worker.
    if (proc) {
      const gone = proc.exitCode === null ? new Promise(r => proc.once('exit', r)) : Promise.resolve();
      try { process.kill(-proc.pid, 'SIGTERM'); } catch { /* already gone */ }
      await Promise.race([gone, new Promise(r => setTimeout(r, 3000))]);
      try { process.kill(-proc.pid, 'SIGKILL'); } catch { /* gone */ }
      proc = null;
    }
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = null; }
  }

  function sqliteFile() {
    const base = join(dir, 'v3', 'd1', 'miniflare-D1DatabaseObject');
    const f = existsSync(base) ? readdirSync(base).find(n => n.endsWith('.sqlite')) : null;
    if (!f) throw new Error('No local D1 file found.');
    return join(base, f);
  }

  await up();
  return {
    kind: 'worker',
    get seeded() { return seeded; },
    outbound: [],
    port,
    async reset() { await down(); await up(); return seeded; },
    /** Every row of every table, read from the D1 file itself. */
    async rows() {
      const { DatabaseSync } = await import('node:sqlite');
      const db = new DatabaseSync(sqliteFile(), { readOnly: true });
      const out = {};
      for (const t of STORES) out[t] = db.prepare(`SELECT id, payload, updated_at, deleted, server_at FROM ${t} ORDER BY id`).all().map(r => ({ ...r }));
      db.close();
      return out;
    },
    fetch: (path, init) => fetch(`http://127.0.0.1:${port}${path}`, init),
    dispose: down,
  };
}
