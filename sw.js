/* Critical Puzzles offline cache. Raise VERSION whenever the app files change. */
var VERSION = 'critical-puzzles-v11';
var SHELL = ['./', 'index.html', 'riddles.html', 'riddles-data.js', 'riddles-collect.js', 'strongbox.html', 'strongbox-data.js',
             'kit.js', 'kit.css', 'ambience.js', 'screws.html', 'screws.js', 'burr.html', 'burr.js', 'burr-data.js', 'gridlock.html', 'gridlock.js', 'gridlock-data.js', 'marble.html', 'marble.js', 'boxfit.html', 'boxfit.js', 'hideaway.html', 'hideaway.js', 'hideaway-gen.js',
             'bugreport.js', 'html2canvas.min.js', 'three.min.js', 'manifest.webmanifest',
             'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', function (e) {
  // Fetch every file fresh from the server. Without this the browser can hand back a copy it saved a few
  // minutes earlier, and the saved app ends up with files from two different versions that do not fit together.
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  if (e.request.cache === 'no-store') return; // update checks always go to the network
  e.respondWith(caches.match(e.request).then(function (hit) {
    if (hit) return hit;
    return fetch(e.request).then(function (res) {
      var url = e.request.url;
      if (res && (res.ok || res.type === 'opaque') && (url.indexOf(self.location.origin) === 0 || url.indexOf('fonts.g') > -1)) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put(e.request, copy); });
      }
      return res;
    });
  }));
});
