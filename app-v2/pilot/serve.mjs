#!/usr/bin/env node
// The V3 Coaching pilot's local server (ROUTINE V3 02). Listens on 127.0.0.1 only and answers everything
// the pilot's build asks for, so nothing leaves this computer:
//
//   /                     the pilot build (pilot/.out/dist-v3 by default), as Pages would serve it
//   /api/intel/…          Google Drive, played by made-up editions (fixtures/editions.mjs), each listed
//                         once its publication time has passed on this server's clock
//   /api/intake/…, /api/websites/…   "not configured": Instapaper and the websites' look-ups are not part of it
//   /__sync/sync/…        a double of the sync Worker (sync-worker/src/index.js): the same pull and push,
//                         last-write-wins on updated_at, server_at and the trailing cursor, in memory, starting
//                         from fixtures/seed.json when there is one; never the real Worker or D1
//   /__pilot/simulation   where Open project lands: a page that says it is a simulation, and contacts nothing
//   /__pilot/…            the checks' controls: health, state, reset, clock, a refused push
//
// Usage:  node pilot/serve.mjs [--port 8807] [--dist pilot/.out/dist-v3] [--now 2026-12-22T09:00:00Z] [--log]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureEditions } from './fixtures/editions.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : fallback;
};
const PORT = Number(arg('port', process.env.PILOT_PORT || 8807));
const DIST = resolve(arg('dist', join(here, '.out', 'dist-v3')));
const LOG = process.argv.includes('--log');
/** The pilot build's sync key: a fixed, made-up value, never a real one. */
export const PILOT_SYNC_KEY = 'pilot-local-not-a-secret';
const SEED = join(here, 'fixtures', 'seed.json');

// ── The clock Drive publishes by ───────────────────────────────────────────
let fixedNow = arg('now', null) ? Date.parse(arg('now')) : null;
const now = () => fixedNow ?? Date.now();

// ── The sync double ────────────────────────────────────────────────────────
const STORES = ['projects', 'todos', 'scheduledBlocks', 'practiceItems', 'stories', 'reviews', 'progressLog', 'modules',
  'learning', 'content', 'create_ideas', 'create_posts', 'singletons'];
const CURSOR_LAG_MS = 60 * 1000;
let db = new Map();
let refusePushes = 0;
const pushes = [];

function loadSeed() {
  db = new Map(STORES.map(s => [s, new Map()]));
  if (process.env.PILOT_NO_SEED || !existsSync(SEED)) return 0;
  const seed = JSON.parse(readFileSync(SEED, 'utf8'));
  let n = 0;
  for (const [store, rows] of Object.entries(seed.stores || {})) {
    for (const row of rows) { db.get(store)?.set(row.id, { ...row }); n++; }
  }
  return n;
}
const seeded = loadSeed();

function push(records) {
  const serverAt = new Date().toISOString();
  let written = 0;
  for (const rec of records) {
    const table = db.get(rec.storeName);
    if (!table) continue;
    const held = table.get(rec.id);
    // ON CONFLICT … WHERE excluded.updated_at > table.updated_at
    if (held && !(rec.updatedAt > held.updated_at)) continue;
    table.set(rec.id, { id: rec.id, payload: JSON.stringify(rec.payload), updated_at: rec.updatedAt, deleted: rec.deleted ? 1 : 0, server_at: serverAt });
    written++;
  }
  return written;
}

function pull(since) {
  const cursor = new Date(Date.now() - CURSOR_LAG_MS).toISOString();
  const records = [];
  for (const [storeName, table] of db) {
    for (const row of table.values()) {
      if ((row.server_at ?? row.updated_at) > since) {
        records.push({ storeName, id: row.id, payload: JSON.parse(row.payload), updatedAt: row.updated_at, deleted: row.deleted === 1 });
      }
    }
  }
  return { records, cursor };
}

const dump = () => ({ stores: Object.fromEntries([...db].map(([s, t]) => [s, [...t.values()]])) });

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

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname;
  if (LOG) console.log(`${new Date().toISOString().slice(11, 19)} ${req.method} ${path}`);
  try {
    // The sync double.
    if (path.startsWith('/__sync/')) {
      if (req.method === 'OPTIONS') return send(res, 204, '', CORS);
      if (req.headers['x-sync-secret'] !== PILOT_SYNC_KEY) return send(res, 401, { error: 'Unauthorized' }, CORS);
      if (req.method === 'POST' && path === '/__sync/sync/push') {
        const body = await readBody(req);
        if (refusePushes > 0) { refusePushes--; return send(res, 500, { error: 'Refused by the pilot (a check asked for it).' }, CORS); }
        const records = JSON.parse(body);
        pushes.push({ at: new Date().toISOString(), body });
        push(records);
        return send(res, 200, { ok: true }, CORS);
      }
      if (req.method === 'GET' && path === '/__sync/sync/pull') {
        return send(res, 200, pull(url.searchParams.get('since') || '1970-01-01T00:00:00.000Z'), CORS);
      }
      return send(res, 404, 'Not Found', CORS);
    }

    // Google Drive, read only, played by the fixtures.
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
      return fail(res, 503, 'not-configured', 'Not part of the V3 pilot.');
    }
    if (path.startsWith('/api/')) return fail(res, 404, 'not-found', 'No such path.');

    // The pilot's own pages and the checks' controls (this computer only).
    if (path === '/__pilot/simulation') {
      return send(res, 200, await readFile(join(here, 'simulation.html')), { 'Content-Type': 'text/html; charset=utf-8' });
    }
    if (path === '/__pilot/health') return send(res, 200, { ok: true, seeded, dist: DIST, now: new Date(now()).toISOString() });
    if (path === '/__pilot/state') return send(res, 200, { ...dump(), pushes: pushes.length });
    if (path === '/__pilot/pushes') return send(res, 200, pushes);
    if (req.method === 'POST' && path === '/__pilot/reset') { pushes.length = 0; refusePushes = 0; return send(res, 200, { seeded: loadSeed() }); }
    if (req.method === 'POST' && path === '/__pilot/clock') {
      const at = url.searchParams.get('at');
      fixedNow = at ? Date.parse(at) : null;
      return send(res, 200, { now: new Date(now()).toISOString() });
    }
    if (req.method === 'POST' && path === '/__pilot/refuse-push') { refusePushes = Number(url.searchParams.get('n') || 1); return send(res, 200, { refusePushes }); }
    if (req.method === 'POST' && path === '/__pilot/replay-push') {
      // The same write sent again, exactly as a device sent it (a retried push).
      const last = pushes[Number(url.searchParams.get('i') ?? pushes.length - 1)];
      if (!last) return fail(res, 404, 'none', 'No push to replay.');
      const written = push(JSON.parse(last.body));
      return send(res, 200, { replayed: true, written });
    }
    if (req.method === 'POST' && path === '/__pilot/insert') {
      const { store, record, updatedAt } = JSON.parse(await readBody(req));
      push([{ storeName: store, id: record.id, payload: record, updatedAt: updatedAt || new Date().toISOString(), deleted: false }]);
      return send(res, 200, { ok: true });
    }

    return serveStatic(req, res, path);
  } catch (e) {
    return fail(res, 500, 'pilot', e.message);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`V3 Coaching pilot: http://127.0.0.1:${PORT}/  (build ${DIST}${existsSync(DIST) ? '' : ', MISSING: run node pilot/build.mjs'})`);
  console.log(`Sync double: ${seeded} fixture records${fixedNow ? `; Drive clock fixed at ${new Date(fixedNow).toISOString()}` : ''}. Nothing leaves 127.0.0.1.`);
});
