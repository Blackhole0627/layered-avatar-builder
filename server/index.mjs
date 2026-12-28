/**
 * Avatar + test server.
 * - Serves the built client from DIST_DIR.
 * - Stores one record per user ID (avatar, answers, progress) in SQLite.
 * - Scores the test on the server, so the scoring matrix never reaches the browser.
 * - Renders the final avatar as a PNG at /avatar/<id>.png
 */
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { cleanAvatar, renderAvatar } from './avatar.mjs';
import { missingQuestions, scoreTest } from './scoring.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const env = (k, d) => process.env[k] ?? d;
const PORT = Number(env('PORT', 3000));
const HOST = env('HOST', '127.0.0.1');
const DIST = resolve(env('DIST_DIR', join(ROOT, 'dist')));
const CONTENT = resolve(env('CONTENT_DIR', join(ROOT, 'content')));
const DATA = resolve(env('DATA_DIR', join(ROOT, 'data')));
const ID_PARAM = env('ID_PARAM', 'id');
const FRAME_ANCESTORS = env('FRAME_ANCESTORS', '');

const ID_RE = /^[A-Za-z0-9._@-]{1,100}$/;
const MAX_BODY = 64 * 1024;

mkdirSync(DATA, { recursive: true });

// ---------- content ----------
const manifest = JSON.parse(readFileSync(join(DIST, 'assets/manifest.json'), 'utf8'));
const test = JSON.parse(readFileSync(join(CONTENT, 'test.json'), 'utf8'));

// Optional images in dist/assets/test: p<n>.webp (question), p<n>_<key>.webp (answer), r_<code>.webp (personality).
const IMG_DIR = join(DIST, 'assets/test');
const imageFiles = new Set(existsSync(IMG_DIR) ? readdirSync(IMG_DIR) : []);
const imgSrc = (name) => (imageFiles.has(name) ? `assets/test/${name}` : undefined);

/**
 * Questions without the scoring codes. Answer images are used only when every answer of the
 * question has one, and the question gets the aspect ratio of its images so nothing is cropped badly.
 */
async function publicTest() {
  const questions = [];
  for (const q of test.questions) {
    const names = q.options.map((o) => `p${q.n}_${o.key}.webp`);
    const complete = names.every((n) => imageFiles.has(n));
    let ratio;
    if (complete) {
      const meta = await sharp(join(IMG_DIR, names[0])).metadata();
      ratio = Math.round((meta.width / meta.height) * 1000) / 1000;
    }
    questions.push({
      n: q.n,
      stage: q.stage,
      text: q.text,
      image: imgSrc(`p${q.n}.webp`),
      imageRatio: ratio,
      // the pictures already contain the answer text, so the text is only kept for screen readers
      imageOnly: complete && q.imageOnly ? true : undefined,
      options: q.options.map((o, i) => ({ key: o.key, text: o.text, image: complete ? `assets/test/${names[i]}` : undefined })),
    });
  }
  return { questions };
}
const PUBLIC_TEST = JSON.stringify(await publicTest());

const personality = (code) => {
  const p = test.personalities.find((x) => x.code === code);
  return p
    ? { code: p.code, emoji: p.emoji, name: p.name, description: p.description, superpower: p.superpower, image: imgSrc(`r_${p.code.toLowerCase()}.webp`) }
    : null;
};

// ---------- database ----------
const db = new DatabaseSync(join(DATA, 'avatar.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    avatar TEXT NOT NULL DEFAULT '{}',
    answers TEXT NOT NULL DEFAULT '{}',
    progress TEXT NOT NULL DEFAULT '{}',
    result TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at TEXT
  );
`);
const qGet = db.prepare('SELECT * FROM users WHERE id = ?');
const qUpsert = db.prepare(`
  INSERT INTO users (id, avatar, answers, progress, result, completed_at)
  VALUES (:id, :avatar, :answers, :progress, :result, CASE WHEN :result IS NULL THEN NULL ELSE datetime('now') END)
  ON CONFLICT(id) DO UPDATE SET
    avatar = excluded.avatar,
    answers = excluded.answers,
    progress = excluded.progress,
    result = excluded.result,
    updated_at = datetime('now'),
    completed_at = CASE
      WHEN excluded.result IS NULL THEN NULL
      WHEN users.result IS excluded.result THEN users.completed_at
      ELSE datetime('now') END
`);

const load = (id) => {
  const row = qGet.get(id);
  return row
    ? { avatar: JSON.parse(row.avatar), answers: JSON.parse(row.answers), progress: JSON.parse(row.progress), result: row.result }
    : { avatar: {}, answers: {}, progress: {}, result: null };
};

function cleanAnswers(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const q of test.questions) {
    const v = input[q.n];
    if (q.options.some((o) => o.key === v)) out[q.n] = v;
  }
  return out;
}

function cleanProgress(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  for (const s of manifest.stages) {
    const p = input[s];
    if (!p || typeof p !== 'object') continue;
    if (!['avatar', 'test', 'done'].includes(p.step)) continue;
    out[s] = { step: p.step, q: Number.isInteger(p.q) && p.q >= 0 && p.q < 50 ? p.q : 0 };
  }
  return out;
}

const view = (rec) => ({
  avatar: rec.avatar,
  answers: rec.answers,
  progress: rec.progress,
  missing: missingQuestions(test, rec.answers),
  result: rec.result ? personality(rec.result) : null,
});

// ---------- http helpers ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8',
};

function baseHeaders() {
  const h = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
  if (FRAME_ANCESTORS) h['Content-Security-Policy'] = `frame-ancestors ${FRAME_ANCESTORS}`;
  return h;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...baseHeaders(), ...headers });
  res.end(body);
}
const json = (res, status, data) => send(res, status, JSON.stringify(data), { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' });

function readBody(req) {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        fail(Object.assign(new Error('too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        ok(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        fail(Object.assign(new Error('bad json'), { status: 400 }));
      }
    });
    req.on('error', fail);
  });
}

// index.html gets the runtime config injected, so the ID param can change without a rebuild
let indexHtml = null;
function getIndex() {
  if (!indexHtml) {
    const cfg = JSON.stringify({ idParam: ID_PARAM }).replace(/</g, '\\u003c');
    indexHtml = readFileSync(join(DIST, 'index.html'), 'utf8').replace('</head>', `<script>window.__CFG=${cfg}</script></head>`);
  }
  return indexHtml;
}

async function serveStatic(req, res, pathname) {
  if (pathname === '/' || pathname === '/index.html') {
    return send(res, 200, req.method === 'HEAD' ? '' : getIndex(), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
  }
  const file = normalize(join(DIST, decodeURIComponent(pathname)));
  if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, 'Not found');
  const ext = extname(file).toLowerCase();
  const cache = pathname.startsWith('/assets/') && /-[A-Za-z0-9_-]{8,}\.(js|css)$/.test(pathname)
    ? 'public, max-age=31536000, immutable'
    : ext === '.json' || ext === '.html' ? 'no-cache' : 'public, max-age=86400';
  const body = await readFile(file);
  const headers = { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': cache, 'Accept-Ranges': 'bytes' };
  // Safari only plays audio from servers that answer byte ranges
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    const size = body.length;
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) return send(res, 416, '', { 'Content-Range': `bytes */${size}` });
    return send(res, 206, req.method === 'HEAD' ? '' : body.subarray(start, end + 1), { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}` });
  }
  send(res, 200, req.method === 'HEAD' ? '' : body, headers);
}

// ---------- routes ----------
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const path = url.pathname;

  if (path === '/api/health') return json(res, 200, { ok: true });

  if (path === '/api/test' && req.method === 'GET') {
    return send(res, 200, PUBLIC_TEST, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-cache' });
  }

  let m = path.match(/^\/api\/session\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (!ID_RE.test(id)) return json(res, 400, { error: 'invalid id' });
    if (req.method === 'GET') return json(res, 200, view(load(id)));
    if (req.method === 'PUT' || req.method === 'POST') {
      const body = await readBody(req);
      const rec = load(id);
      if ('avatar' in body) rec.avatar = cleanAvatar(manifest, body.avatar);
      if ('answers' in body) rec.answers = { ...rec.answers, ...cleanAnswers(body.answers) };
      if ('progress' in body) rec.progress = { ...rec.progress, ...cleanProgress(body.progress) };
      rec.result = scoreTest(test, rec.answers);
      qUpsert.run({
        id,
        avatar: JSON.stringify(rec.avatar),
        answers: JSON.stringify(rec.answers),
        progress: JSON.stringify(rec.progress),
        result: rec.result,
      });
      return json(res, 200, view(rec));
    }
    return json(res, 405, { error: 'method not allowed' });
  }

  m = path.match(/^\/avatar\/([^/]+)\.png$/);
  if (m && (req.method === 'GET' || req.method === 'HEAD')) {
    const id = decodeURIComponent(m[1]);
    if (!ID_RE.test(id)) return send(res, 400, 'invalid id');
    const row = qGet.get(id);
    if (!row) return send(res, 404, 'not found');
    const png = await renderAvatar({
      manifest,
      avatar: JSON.parse(row.avatar),
      assetsDir: join(DIST, 'assets'),
      cacheDir: join(DATA, 'renders'),
    });
    const headers = { 'Content-Type': 'image/png', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' };
    if (url.searchParams.has('download')) headers['Content-Disposition'] = 'attachment; filename="mi-avatar.png"';
    return send(res, 200, req.method === 'HEAD' ? '' : png, headers);
  }

  if (path.startsWith('/api/')) return json(res, 404, { error: 'not found' });
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  return serveStatic(req, res, path);
}

createServer((req, res) => {
  handle(req, res).catch((err) => {
    const status = err.status ?? 500;
    if (status === 500) console.error(err);
    if (!res.headersSent) json(res, status, { error: status === 500 ? 'server error' : err.message });
    else res.end();
  });
}).listen(PORT, HOST, () => console.log(`listening on http://${HOST}:${PORT} (id param: ${ID_PARAM})`));
