#!/usr/bin/env node
// The V3 local server, for previews and checks. Listens on 127.0.0.1 only and answers everything the
// build asks for, so nothing leaves this computer:
//
//   /                     a build (pilot/.out/dist-v3 by default), as Pages would serve it; another can be
//                         swapped in while it runs (a deploy, a rollback: /__pilot/dist)
//   /api/intel/…          Google Drive, played by made-up editions (fixtures/editions.mjs), each listed
//                         once its publication time has passed on this server's clock
//   /api/intake/…, /api/websites/…   "not configured": Instapaper and the websites' look-ups are not played
//   /__sync/sync/…        the sync Worker: the real one (sync-worker/src/index.js run by wrangler dev on a
//                         throwaway local D1, worker-bench.mjs) when WRANGLER is set, else a double in memory with
//                         the same pull and push; both start from fixtures/seed.json
//   /__pilot/simulation   where Open project lands in the local builds: a page that says it is a simulation
//   /__pilot/…            the checks' controls: health, state, reset, clock, a push held, refused or answered
//                         with a lost acknowledgement, a push replayed, the build swapped
//
// Usage:  node pilot/serve.mjs [--port 8807] [--dist pilot/.out/dist-v3] [--now 2026-12-22T09:00:00Z] [--double]
//                              [--sync-upstream <the Worker port of another server, its port + 1>] [--log]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureEditions } from './fixtures/editions.mjs';
import { startRealWorker, PILOT_SYNC_KEY } from './worker-bench.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
};
const PORT = Number(arg('port', process.env.PILOT_PORT || 8807));
let DIST = resolve(arg('dist', join(here, '.out', 'dist-v3')));
const LOG = process.argv.includes('--log');
// A check may start from another made-up dataset (PILOT_SEED_FILE), e.g. with calendars and Todoist set up.
const SEED = process.env.PILOT_SEED_FILE || join(here, 'fixtures', 'seed.json');
const seedData = !process.env.PILOT_NO_SEED && existsSync(SEED) ? JSON.parse(readFileSync(SEED, 'utf8')) : null;

// ── The clock Drive publishes by ───────────────────────────────────────────
let fixedNow = arg('now', null) ? Date.parse(arg('now')) : null;
const now = () => fixedNow ?? Date.now();

// ── The sync backend: the real Worker, else a double ──────────────────────
const STORES = ['projects', 'todos', 'scheduledBlocks', 'practiceItems', 'stories', 'reviews', 'progressLog', 'modules',
  'learning', 'content', 'create_ideas', 'create_posts', 'singletons'];
const CURSOR_LAG_MS = 60 * 1000;

function makeDouble() {
  let db = new Map();
  const reset = () => {
    db = new Map(STORES.map(s => [s, new Map()]));
    let n = 0;
    for (const [store, rows] of Object.entries(seedData?.stores || {})) for (const row of rows) { db.get(store)?.set(row.id, { ...row }); n++; }
    return n;
  };
  const seeded = reset();
  const push = records => {
    const serverAt = new Date().toISOString();
    for (const rec of records) {
      const table = db.get(rec.storeName);
      if (!table) continue;
      const held = table.get(rec.id);
      if (held && !(rec.updatedAt > held.updated_at)) continue; // ON CONFLICT … WHERE excluded.updated_at >
      table.set(rec.id, { id: rec.id, payload: JSON.stringify(rec.payload), updated_at: rec.updatedAt, deleted: rec.deleted ? 1 : 0, server_at: serverAt });
    }
  };
  const pull = since => {
    const records = [];
    for (const [storeName, table] of db) for (const row of table.values()) {
      if ((row.server_at ?? row.updated_at) > since) records.push({ storeName, id: row.id, payload: JSON.parse(row.payload), updatedAt: row.updated_at, deleted: row.deleted === 1 });
    }
    return { records, cursor: new Date(Date.now() - CURSOR_LAG_MS).toISOString() };
  };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  return {
    kind: 'double',
    seeded,
    outbound: [],
    reset,
    rows: async () => Object.fromEntries([...db].map(([s, t]) => [s, [...t.values()].sort((a, b) => a.id.localeCompare(b.id))])),
    fetch: async (path, init = {}) => {
      const url = new URL(path, 'http://sync.local');
      const secret = new Headers(init.headers).get('X-Sync-Secret');
      if (secret !== PILOT_SYNC_KEY) return json({ error: 'Unauthorized' }, 401);
      if (url.pathname === '/sync/push' && init.method === 'POST') { push(JSON.parse(init.body)); return json({ ok: true }); }
      if (url.pathname === '/sync/pull') return json(pull(url.searchParams.get('since') || '1970-01-01T00:00:00.000Z'));
      return new Response('Not Found', { status: 404 });
    },
  };
}

/** Another server's Worker, shared: two builds served side by side sync to one server (REL-11). */
function upstream(port) {
  return {
    kind: 'worker (shared)', seeded: 0, outbound: [],
    reset: async () => 0,
    rows: async () => (await (await fetch(`http://127.0.0.1:${port - 1}/__pilot/state`)).json()).stores,
    fetch: (path, init) => fetch(`http://127.0.0.1:${port}${path}`, init),
  };
}
const shared = arg('sync-upstream', null);
const sync = shared ? upstream(Number(shared))
  : !process.argv.includes('--double') && process.env.WRANGLER ? await startRealWorker({ seed: seedData, port: PORT + 1 }) : makeDouble();
sync.kind ??= 'worker';

// What the checks can make a push go through.
let refusePushes = 0;       // answered 500, nothing written
// The calendar proxy, played here for checks: made-up calendars, and Todoist's requests counted (never sent).
const proxySeen = { ics: [], todoistReads: 0, todoistCreates: [] };
const ICS_EVENTS = {
  household: [['hh-1', 'School concert', '20261222T170000Z', '20261222T180000Z']],
  work: [['wk-1', 'Quarterly business review', '20261222T130000Z', '20261222T140000Z']],
  personal: [['pe-1', 'Dentist', '20261222T103000Z', '20261222T110000Z']],
  // A Household appointment at 10:30 Paris, before the 11:00 habit (agenda.mjs: the other source comes first).
  'household-early': [['hh-1', 'School concert', '20261222T170000Z', '20261222T180000Z'], ['hh-2', 'Plumber visit', '20261222T093000Z', '20261222T100000Z']],
};
const icsOf = feed => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//pilot//made-up//EN',
  ...(ICS_EVENTS[feed] || []).flatMap(([uid, summary, start, end]) => ['BEGIN:VEVENT', `UID:${uid}`, `SUMMARY:${summary}`, `DTSTART:${start}`, `DTEND:${end}`, 'END:VEVENT']),
  'END:VCALENDAR', ''].join('\r\n');
let loseAcks = 0;           // written by the Worker, then the answer is lost (the connection drops)
let held = null;            // { release } : the next push waits until released
let holdNext = false;
const pushes = [];

// ── Drive, played by the fixtures ─────────────────────────────────────────
const EDITIONS = fixtureEditions();
const listed = feedId => EDITIONS
  .filter(e => e.feedId === feedId && Date.parse(e.publishedAt) <= now())
  .map(e => e.file)
  .sort((a, b) => b.name.localeCompare(a.name));

// ── HTTP ──────────────────────────────────────────────────────────────────
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'X-Sync-Secret, Content-Type' };

function send(res, status, body, headers = {}) {
  const json = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, { 'Cache-Control': 'no-store', ...(json && { 'Content-Type': 'application/json; charset=utf-8' }), ...headers });
  res.end(json ? JSON.stringify(body) : body);
}
const fail = (res, status, code, message) => send(res, status, { error: { code, message } });

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

async function serveStatic(req, res, path) {
  const file = normalize(join(DIST, decodeURIComponent(path)));
  if (!file.startsWith(DIST)) return fail(res, 403, 'forbidden', 'Outside the build.');
  let target = file;
  try {
    if ((await stat(target)).isDirectory()) target = join(target, 'index.html');
  } catch {
    // A page of the app: the shell, as Pages' single-page fallback serves it.
    if (extname(path)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    target = join(DIST, 'index.html');
  }
  try {
    const body = await readFile(target);
    const name = target.slice(DIST.length);
    const cache = /\/assets\//.test(name) ? 'public, max-age=31536000, immutable' : 'no-cache';
    send(res, 200, body, { 'Content-Type': TYPES[extname(target)] || 'application/octet-stream', 'Cache-Control': cache });
  } catch {
    send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
  }
}

/** A Worker answer, passed on as it came. */
async function relay(res, answer) {
  const body = Buffer.from(await answer.arrayBuffer());
  res.writeHead(answer.status, { ...CORS, 'Content-Type': answer.headers.get('Content-Type') || 'text/plain', 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname;
  if (LOG) console.log(`${new Date().toISOString().slice(11, 19)} ${req.method} ${path}`);
  try {
    if (path.startsWith('/__sync/')) {
      if (req.method === 'OPTIONS') return send(res, 204, '', CORS);
      const workerPath = path.slice('/__sync'.length) + url.search;
      const headers = { 'X-Sync-Secret': req.headers['x-sync-secret'] || '', 'Content-Type': req.headers['content-type'] || 'application/json' };
      if (req.method === 'POST' && path === '/__sync/sync/push') {
        const body = await readBody(req);
        if (holdNext) {
          holdNext = false;
          await new Promise(release => { held = { release }; });
          held = null;
        }
        if (refusePushes > 0) { refusePushes--; return send(res, 500, { error: 'Refused by the checks.' }, CORS); }
        pushes.push({ at: new Date().toISOString(), body });
        const answer = await sync.fetch(workerPath, { method: 'POST', headers, body });
        if (loseAcks > 0 && answer.ok) { loseAcks--; req.socket.destroy(); return; }
        return relay(res, answer);
      }
      return relay(res, await sync.fetch(workerPath, { method: req.method, headers }));
    }

    if (path.startsWith('/api/intel/')) {
      const [kind, id, ...rest] = path.replace(/^\/api\/intel\/?/, '').split('/');
      if (req.method !== 'GET') return fail(res, 405, 'method', 'Read only.');
      if (rest.length || !id) return fail(res, 404, 'not-found', 'No such path.');
      if (kind === 'feeds') return send(res, 200, { feedId: id, files: listed(id), complete: true });
      if (kind === 'docs') {
        const e = EDITIONS.find(x => x.file.id === id && Date.parse(x.publishedAt) <= now());
        return e ? send(res, 200, { feedId: e.feedId, file: e.file, text: e.text }) : fail(res, 404, 'google', 'File not found.');
      }
      return fail(res, 404, 'not-found', 'No such path.');
    }
    if (path.startsWith('/api/intake/') || path.startsWith('/api/websites/')) {
      return fail(res, 503, 'not-configured', 'Not played by the local server.');
    }
    if (path.startsWith('/api/')) return fail(res, 404, 'not-found', 'No such path.');

    if (path === '/__pilot/proxy' || path === '/__pilot/proxy/') {
      const target = url.searchParams.get('url') || '';
      const feed = ['household-early', 'household', 'work', 'personal'].find(f => target.includes(f));
      proxySeen.ics.push(feed || 'unknown');
      // A calendar that answers late (calendars.mjs: removed while its answer is on its way).
      if (target.includes('slow')) await new Promise(r => setTimeout(r, 3000));
      return feed ? send(res, 200, icsOf(feed), { 'Content-Type': 'text/calendar; charset=utf-8' }) : fail(res, 404, 'not-found', 'No such calendar.');
    }
    if (path.startsWith('/__pilot/proxy/todoist/')) {
      if (req.method === 'POST') {
        const body = JSON.parse((await readBody(req)).toString() || '{}');
        proxySeen.todoistCreates.push(body.content || '');
        return send(res, 200, { id: `task-${proxySeen.todoistCreates.length}`, content: body.content || '', project_id: body.project_id || null });
      }
      proxySeen.todoistReads += 1;
      return send(res, 200, []);
    }
    if (path === '/__pilot/simulation') {
      return send(res, 200, await readFile(join(here, 'simulation.html')), { 'Content-Type': 'text/html; charset=utf-8' });
    }
    if (path === '/__pilot/health') return send(res, 200, { ok: true, sync: sync.kind, seeded: sync.seeded, dist: DIST, now: new Date(now()).toISOString() });
    if (path === '/__pilot/state') return send(res, 200, { stores: await sync.rows(), pushes: pushes.length, outbound: sync.outbound, proxy: proxySeen });
    if (path === '/__pilot/pushes') return send(res, 200, pushes);
    if (req.method === 'POST') {
      switch (path) {
        case '/__pilot/reset': proxySeen.ics.length = 0; proxySeen.todoistReads = 0; proxySeen.todoistCreates.length = 0; pushes.length = 0; refusePushes = 0; loseAcks = 0; holdNext = false; held?.release(); return send(res, 200, { seeded: await sync.reset() });
        case '/__pilot/clock': { const at = url.searchParams.get('at'); fixedNow = at ? Date.parse(at) : null; return send(res, 200, { now: new Date(now()).toISOString() }); }
        case '/__pilot/refuse-push': refusePushes = Number(url.searchParams.get('n') || 1); return send(res, 200, { refusePushes });
        case '/__pilot/lose-ack': loseAcks = Number(url.searchParams.get('n') || 1); return send(res, 200, { loseAcks });
        case '/__pilot/hold-push': holdNext = true; return send(res, 200, { holding: true });
        case '/__pilot/release-push': { const was = !!held; held?.release(); return send(res, 200, { released: was }); }
        case '/__pilot/held': return send(res, 200, { held: !!held });
        case '/__pilot/replay-push': {
          const last = pushes[Number(url.searchParams.get('i') ?? pushes.length - 1)];
          if (!last) return fail(res, 404, 'none', 'No push to replay.');
          const answer = await sync.fetch('/sync/push', { method: 'POST', headers: { 'X-Sync-Secret': PILOT_SYNC_KEY, 'Content-Type': 'application/json' }, body: last.body });
          return send(res, 200, { replayed: answer.ok });
        }
        case '/__pilot/dist': {
          // A deploy or a rollback: the next requests get another build.
          const next = resolve(join(here, '.out', `dist-${url.searchParams.get('name')}`));
          if (!existsSync(next)) return fail(res, 404, 'none', 'No such build.');
          DIST = next;
          return send(res, 200, { dist: DIST });
        }
      }
    }
    return serveStatic(req, res, path);
  } catch (e) {
    return fail(res, 500, 'local', e.message);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`My Planning local server: http://127.0.0.1:${PORT}/  (build ${DIST}${existsSync(DIST) ? '' : ', MISSING: run node pilot/build.mjs'})`);
  console.log(`Sync: ${sync.kind === 'double' ? 'the in-memory double' : 'the real Worker (wrangler dev, throwaway local D1)'}, ${sync.seeded} fixture records${fixedNow ? `; Drive clock fixed at ${new Date(fixedNow).toISOString()}` : ''}. Nothing leaves 127.0.0.1.`);
});

// Stopping the server stops its Worker and deletes its throwaway D1.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => { await sync.dispose?.(); process.exit(0); });
}
