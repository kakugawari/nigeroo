/* sw.js — ホーム画面に入れたとき、ネットにつながらなくても開けるようにする。
 * ネットにつながっていれば最新を取りにいき、つながらないときだけ取っておいた物を出す
 * (キャッシュ優先にすると「直したのに古い画面が出る」。CLAUDE.md の落とし穴の表)。
 * 字 (Google Fonts) はよそのサイトなので取っておかない。つながらないときは端末の字で出る。
 * 中身を変えたら VERSION を上げる */
const VERSION = 'v4';
const CACHE = 'nigeroo-' + VERSION;
const CORE = [
  './', './index.html', './styles.css', './core.js', './app.js', './ote-core.js', './ote.js', './manifest.json',
  './apple-touch-icon.png', './icon-192.png', './icon-512.png',
  './title.jpg', './piece.png',
  './ch-n.webp', './ch-chk.webp', './ch-ok.webp', './ch-oops.webp', './ch-rec.webp', './ch-over.webp',
  './fonts/zen-antique-75-400-normal.woff2', './fonts/zen-antique-102-400-normal.woff2',
  './fonts/zen-antique-104-400-normal.woff2', './fonts/zen-antique-105-400-normal.woff2',
  './fonts/zen-antique-109-400-normal.woff2', './fonts/zen-antique-116-400-normal.woff2',
  './fonts/koma-3068.woff2', './fonts/koma-99ac.woff2', './fonts/koma-9f8d.woff2',
  './fonts/koma-5168.woff2', './fonts/koma-674f.woff2', './fonts/koma-572d.woff2'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('nigeroo-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    } catch (err) {
      const hit = await caches.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await caches.match('./index.html') : null);
      if (hit) return hit;
      throw err;
    }
  })());
});
