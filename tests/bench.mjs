// Shared test bench: a static server for app/, a mocked GitHub API, and simulated devices.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
export const { chromium, devices } = require('playwright');
export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
export const OUT = process.env.SHOTS || path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots');
fs.mkdirSync(OUT, { recursive: true });

// ---- static server
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
export const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
export const BASE = `http://127.0.0.1:${server.address().port}/`;

// ---- mock GitHub (Git Data API subset)
const sha1 = s => crypto.createHash('sha1').update(s).digest('hex');
const gitBlobSha = s => { const b = Buffer.isBuffer(s) ? s : Buffer.from(s, 'utf8'); return sha1(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])); };
export const gh = { blobs: new Map(), trees: new Map(), commits: new Map(), ref: null, calls: 0 };
function putTree(entries) { const s = sha1(JSON.stringify([...entries].sort((a, b) => a.path.localeCompare(b.path)))); gh.trees.set(s, entries); return s; }

async function handle(route) {
  const req = route.request();
  const url = new URL(req.url());
  const m = url.pathname.match(/^\/repos\/me\/vault(.*)$/);
  gh.calls++;
  const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
  if (req.headers()['authorization'] !== 'Bearer good-token') return json(401, { message: 'Bad credentials' });
  if (!m) return json(404, { message: 'Not Found' });
  const p = m[1];
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  const method = req.method();
  if (p === '' && method === 'GET') return json(200, { default_branch: 'main', private: true, permissions: { push: true } });
  if (p === '/git/ref/heads/main') return gh.ref ? json(200, { object: { sha: gh.ref } }) : json(409, { message: 'Git Repository is empty.' });
  if (p === '/contents/README.md' && method === 'PUT') {
    const text = Buffer.from(body.content, 'base64').toString('utf8');
    const bs = gitBlobSha(text); gh.blobs.set(bs, Buffer.from(text));
    const t = putTree([{ path: 'README.md', sha: bs }]);
    const c = sha1('c' + t + Date.now()); gh.commits.set(c, { tree: t, parents: [] }); gh.ref = c;
    return json(201, {});
  }
  let mm;
  if ((mm = p.match(/^\/git\/commits\/(\w+)$/))) { const c = gh.commits.get(mm[1]); return c ? json(200, { sha: mm[1], tree: { sha: c.tree } }) : json(404, {}); }
  if ((mm = p.match(/^\/git\/trees\/(\w+)$/))) {
    const t = gh.trees.get(mm[1]);
    return json(200, { sha: mm[1], truncated: false, tree: t.map(e => ({ path: e.path, type: 'blob', mode: '100644', sha: e.sha })) });
  }
  if ((mm = p.match(/^\/git\/blobs\/(\w+)$/))) return json(200, { content: gh.blobs.get(mm[1]).toString('base64').replace(/(.{60})/g, '$1\n'), encoding: 'base64' });
  if (p === '/git/blobs' && method === 'POST') { const b = Buffer.from(body.content, 'base64'); const bs = gitBlobSha(b); gh.blobs.set(bs, b); return json(201, { sha: bs }); }
  if (p === '/git/trees' && method === 'POST') {
    const map = new Map(gh.trees.get(body.base_tree).map(e => [e.path, e]));
    for (const e of body.tree) {
      if (e.sha === null) map.delete(e.path);
      else if (e.content != null) { const bs = gitBlobSha(e.content); gh.blobs.set(bs, Buffer.from(e.content)); map.set(e.path, { path: e.path, sha: bs }); }
      else { if (!gh.blobs.has(e.sha)) return json(422, { message: 'missing blob' }); map.set(e.path, { path: e.path, sha: e.sha }); }
    }
    return json(201, { sha: putTree([...map.values()]) });
  }
  if (p === '/git/commits' && method === 'POST') { const c = sha1(JSON.stringify(body) + Math.random()); gh.commits.set(c, { tree: body.tree, parents: body.parents }); return json(201, { sha: c }); }
  if (p === '/git/refs/heads/main' && method === 'PATCH') {
    const c = gh.commits.get(body.sha);
    if (!c.parents.includes(gh.ref)) return json(422, { message: 'Update is not a fast forward' });
    gh.ref = body.sha; return json(200, {});
  }
  return json(404, { message: 'unhandled ' + method + ' ' + p });
}

export const browser = await chromium.launch();
export const errors = [];
export async function device(name, opts) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', ...opts });
  await ctx.route('https://api.github.com/**', handle);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/fonts|Failed to load resource/.test(m.text())) errors.push(`${name} console: ${m.text()}`); });
  await page.goto(BASE);
  await page.waitForSelector('.welcome');
  return page;
}
export const check = (cond, msg) => { if (!cond) { console.error('FAIL:', msg); process.exitCode = 1; } else console.log('ok -', msg); };
export const remoteItems = () => { const t = gh.trees.get(gh.commits.get(gh.ref).tree); return t.filter(e => e.path.startsWith('items/')).map(e => JSON.parse(gh.blobs.get(e.sha).toString())); };

export async function connect(page) {
  await page.click('#btn-settings');
  await page.fill('input[name=owner]', 'me');
  await page.fill('input[name=repo]', 'vault');
  await page.fill('input[name=token]', 'good-token');
  await page.click('[data-s=connect]');
  await page.waitForFunction(() => window.carver.sync.getState().status === 'idle' && window.carver.sync.getState().lastSync > 0);
  await page.click('dialog [value=close]');
}
export const syncNow = page => page.evaluate(() => window.carver.runSync());

