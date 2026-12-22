/**
 * Service d'arrière-plan du site : garde l'application entière pour l'utiliser sans connexion.
 * Les mains et les réglages ne passent jamais ici. `FILES` et `VERSION` sont remplis à la compilation.
 */
const VERSION = "__VERSION__";
const FILES = __FILES__;
const CACHE = `pokboost-${VERSION}`;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => /^(pokboost|projet-pok)-/.test(key) && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// La nouvelle version attend l'accord de l'utilisateur : jamais de rechargement au milieu d'une main.
self.addEventListener("message", (event) => {
  if (event.data === "activer") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  const target = request.mode === "navigate" ? "./index.html" : request;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(target, { ignoreSearch: request.mode === "navigate" })).then((saved) => saved ?? fetch(request)));
});
