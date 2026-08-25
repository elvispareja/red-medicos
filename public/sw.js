/* Service worker mínimo: sólo habilita "instalar app" en Android/Chrome.
   Sin caché offline todavía — cada request va directo a la red. */
self.addEventListener("install", (e) => self.skipWaiting());
self.addEventListener("activate", (e) => self.clients.claim());
self.addEventListener("fetch", () => {});
