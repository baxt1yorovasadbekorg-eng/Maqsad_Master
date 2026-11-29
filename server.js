// Lokal ishga tushirish uchun (Netlify'da netlify/functions/api.mjs ishlaydi)
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApi, selfCheck, buildReport, resolveRange, BRAND } from './lib/core.mjs';
import { startBot } from './lib/telegram.mjs';

const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const PORT = process.env.PORT || 3000;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) {
    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') { const c = []; for await (const x of req) c.push(x); body = Buffer.concat(c); }
    const r = await handleApi(new Request(url, { method: req.method, headers: req.headers, body }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  const rel = url.pathname === '/' ? 'index.html' : normalize(url.pathname).replace(/^[/\\]+/, '');
  if (rel.includes('..') || !MIME[extname(rel)]) { res.writeHead(404); return res.end('Topilmadi'); }
  try {
    const f = await readFile(join(PUBLIC, rel));
    res.writeHead(200, { 'Content-Type': MIME[extname(rel)], 'Cache-Control': 'no-cache' }); res.end(f);
  } catch { res.writeHead(404); res.end('Topilmadi'); }
}).listen(PORT, () => { console.log(`Hisobotchi AI: http://localhost:${PORT}`); selfCheck(); startBot({ buildReport, resolveRange, brand: BRAND }); });
