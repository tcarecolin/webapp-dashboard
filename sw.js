/* dashboard service worker : network-first, jamais cross-origin */
"use strict";
var CACHE = "dashboard-static-v10";
var ASSETS = ["./", "./manifest.json", "./app.js", "./style.css", "./favicon.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(
          keys.filter(function (k) { return k !== CACHE; })
            .map(function (k) { return caches.delete(k); })
        );
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  var url = new URL(req.url);
  /* cross-origin (api.github.com, open-meteo) : ne JAMAIS intercepter */
  if (url.origin !== self.location.origin) return;
  /* seules les requetes GET same-origin sont gerees */
  if (req.method !== "GET") return;
  e.respondWith(
    fetch(req)
      .then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      })
      .catch(function () {
        /* navigation : fallback sur la page cachee */
        if (req.mode === "navigate") {
          return caches.match("./").then(function (r) {
            return r || Response.error();
          });
        }
        return caches.match(req).then(function (r) {
          return r || Response.error();
        });
      })
  );
});
