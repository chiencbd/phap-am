/* Service worker: giữ giao diện để mở khi mất mạng và phát các tập đã tải.
   Không chặn luồng mp3 trực tuyến: Safari phát thẳng từ máy chủ, nhờ vậy khoá
   màn hình không phụ thuộc vào việc service worker còn sống hay không. */
const SHELL = 'pa-shell-v1', AUDIO = 'pa-audio', FONT = 'pa-font';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.json', 'catalog.json', 'overrides.json',
  'img/icon-180.png', 'img/icon-192.png', 'img/icon-512.png', 'img/son-thuy.webp', 'img/bia.webp', 'img/bia-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('pa-') && ![SHELL, AUDIO, FONT].includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Safari luôn hỏi mp3 theo khoảng byte (Range), nên phải trả đúng 206.
async function offlineAudio(req) {
  const hit = await (await caches.open(AUDIO)).match(new URL(req.url).pathname);
  if (!hit) return new Response('Chưa tải tập này', { status: 404 });
  const blob = await hit.blob(), size = blob.size;
  const base = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes' };
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (!m) return new Response(blob, { headers: { ...base, 'Content-Length': size } });
  let start = m[1] ? +m[1] : Math.max(0, size - +m[2]), end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  if (start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(blob.slice(start, end + 1, 'audio/mpeg'),
    { status: 206, headers: { ...base, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 } });
}

// Ưu tiên bản mới trên mạng, quá 4 giây hoặc mất mạng thì dùng bản đã giữ.
async function shell(req) {
  const c = await caches.open(SHELL);
  const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
  const old = await c.match(req, { ignoreSearch: true });
  if (!old) return net.catch(() => c.match('index.html'));
  return Promise.race([net, new Promise(r => setTimeout(() => r(old), 4000))]).catch(() => old);
}
async function font(req) {
  const c = await caches.open(FONT), old = await c.match(req);
  if (old) return old;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone());
  return r;
}

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith(font(r));
  if (u.origin !== location.origin) return;
  if (u.pathname.includes('/offline/')) return e.respondWith(offlineAudio(r));
  e.respondWith(shell(r));
});
