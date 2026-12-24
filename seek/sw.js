/* 離線：安裝時把整個遊戲存起來，之後都從手機讀。更新時先在背景存好新版，等遊戲完全關掉再打開才換，新舊檔案不會混在一起。 */
const VERSION = 'seek-a848f31f32', FILES = ["./", "style.css", "data.js", "data-snow.js", "scenes.js", "text.js", "render.js", "game.js", "img/chars.webp", "img/edge.webp", "img/front.webp", "img/map.png", "img/night.webp", "img/props.webp", "img/scene.webp", "img/snow/chars.webp", "img/snow/edge.webp", "img/snow/front.webp", "img/snow/map.png", "img/snow/night.webp", "img/snow/props.webp", "img/snow/scene.webp", "img/snow/spots.webp", "img/spots.webp", "img/text-0.webp", "img/text-1.webp", "img/text-2.webp", "img/text-3.webp", "img/text-4.webp", "img/text-5.webp", "img/text-6.webp", "img/text-7.webp", "img/text-8.webp", "pwa.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('seek-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
