/* مشكاة: service worker بسيط.
 * - بيخزّن هيكل الصفحة (index.html والمانيفست والأيقونات) عشان تفتح لو النت وقع.
 * - شبكة أولاً للصفحة، والكاش بس احتياطي.
 * - مش بيلمس أي طلب لأصل تاني (الريلاي وغيره): المتصفح بيتعامل معاه عادي.
 * - لتحديث الكاش غيّر رقم VERSION.
 */
var VERSION = 'v1';
var PREFIX = 'mishkat-shell-';
var CACHE = PREFIX + VERSION;
var SCOPE_URL = new URL('./', self.location.href).href;
var INDEX_URL = new URL('./index.html', self.location.href).href;
var SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/pwa-icon-192.png',
  './assets/pwa-icon-512.png',
  './assets/pwa-icon-maskable-512.png',
  './assets/pwa-apple-touch-180.png'
].map(function (p) { return new URL(p, self.location.href).href; });

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (u) {
        return cache.add(u).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return k.indexOf(PREFIX) === 0 && k !== CACHE;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function shellKey(req) {
  var url = new URL(req.url);
  if (req.mode === 'navigate' || url.pathname.charAt(url.pathname.length - 1) === '/') return INDEX_URL;
  var hit = SHELL.filter(function (u) { return u === url.href; })[0];
  return hit || null;
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  // أي أصل تاني (الريلاي، جيت هاب، إلخ): ما نتدخلش خالص
  if (url.origin !== self.location.origin) return;
  if (url.href.indexOf(SCOPE_URL) !== 0) return;
  var key = shellKey(req);
  if (!key) return;
  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(key, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(key).then(function (hit) {
        return hit || Response.error();
      });
    })
  );
});
