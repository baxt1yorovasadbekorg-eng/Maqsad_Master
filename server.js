// Lokal ishga tushirish uchun (Netlify'da netlify/functions/api.mjs ishlaydi)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApi, selfCheck, buildReport, resolveRange, BRAND, weeklyPdf, alertsCheck, goalStatus, scriptsForBot, isMax } from './lib/core.mjs';
import { startBot as startReportBot } from './lib/telegram.mjs';
import { startBot } from './lib/billing.mjs';
import { MAX_VIDEO_BYTES } from './lib/launch.mjs';

const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const PORT = process.env.PORT || 3000;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/manifest+json', '.png': 'image/png' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) {
    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const limit = url.pathname === '/api/launch/video' ? MAX_VIDEO_BYTES : 9 * 1024 * 1024;
      const c = []; let size = 0;
      for await (const x of req) { size += x.length; if (size > limit) { res.writeHead(413, { 'Content-Type': 'application/json' }); return res.end('{"error":"Fayl juda katta"}'); } c.push(x); }
      body = Buffer.concat(c);
    }
    const r = await handleApi(new Request(url, { method: req.method, headers: req.headers, body }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  if (process.env.APP_MODE === 'admin' && /^\/(index\.html)?$/.test(url.pathname)) { res.writeHead(302, { Location: '/admin' }); return res.end(); }
  // admin panel alohida ilovada: hisobot saytidagi /admin o'sha ilovaga yo'naltiriladi
  const HUB_URL = (process.env.ADMIN_HUB_URL ?? 'https://admin-production-4fdaf3ba.up.railway.app').replace(/\/$/, '');
  if (process.env.APP_MODE !== 'admin' && HUB_URL && /^\/(admin\/?|admin\.html|admin-manifest\.json)$/.test(url.pathname)) { res.writeHead(302, { Location: HUB_URL + '/admin' }); return res.end(); }
  if (url.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (url.pathname === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('User-agent: *\nDisallow: /\n'); }
  const rel = url.pathname === '/' ? 'index.html' : /^\/admin\/?$/.test(url.pathname) ? 'admin.html' : normalize(url.pathname).replace(/^[/\\]+/, '');
  if (rel.includes('..') || !MIME[extname(rel)]) { res.writeHead(404); return res.end('Topilmadi'); }
  try {
    const f = await readFile(join(PUBLIC, rel));
    res.writeHead(200, { 'Content-Type': MIME[extname(rel)], 'Cache-Control': 'no-cache' }); res.end(f);
  } catch { res.writeHead(404); res.end('Topilmadi'); }
}).listen(PORT, () => { console.log(`Hisobotchi AI: http://localhost:${PORT}`); selfCheck();
  const report = startReportBot({ buildReport, resolveRange, brand: BRAND, external: true, weekly: weeklyPdf, alerts: alertsCheck, goal: goalStatus, scripts: scriptsForBot, isMax });
  startBot(report?.onUpdate);
});

// deploy almashganda Railway SIGTERM yuboradi: xatosiz, toza to'xtash
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.once(sig, () => {
    console.log(`${sig}: server to'xtatilmoqda`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
