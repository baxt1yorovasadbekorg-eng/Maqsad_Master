// Ilova sifatida o'rnatish uchun: sahifalar har doim serverdan olinadi (eski versiya qolmasligi uchun),
// internet yo'q bo'lsa qisqa xabar ko'rsatiladi
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;background:#0f172a;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center"><div><h2>Internet yo\'q</h2><p>Ulanish tiklangach sahifani yangilang.</p></div>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
