// BOOKMATCH — service worker : l'app s'ouvre vite, et même hors connexion
// Changer VERSION à chaque mise en ligne force la mise à jour chez les lecteurs.
const VERSION = "bm-v70";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icons/icon-192-v4.png", "icons/apple-touch-icon-v4.png",
  ...Array.from({ length: 10 }, (_, n) => `sprites/s${n}.jpg`)];

// Installation : on garde la coquille de l'app et les planches de couvertures
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
// Activation : on supprime les anciennes versions
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== "bm-img").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Données (Supabase) : toujours en direct
  if (url.hostname.endsWith("supabase.co")) return;
  // Page de l'app : réseau d'abord (pour avoir la dernière version), sinon la copie gardée
  if (req.mode === "navigate" || url.pathname.endsWith("/index.html")) {
    e.respondWith(fetch(req, { cache: "no-cache" }).then((r) => { const c = r.clone(); caches.open(VERSION).then((x) => x.put("index.html", c)); return r; })
      .catch(() => caches.match("index.html")));
    return;
  }
  // Scripts de l'app : réseau d'abord (toujours la dernière version), copie gardée hors connexion
  if (url.origin === location.origin && url.pathname.endsWith(".js") && !url.pathname.endsWith("sw.js")) {
    e.respondWith(fetch(req, { cache: "no-cache" }).then((r) => { const c = r.clone(); caches.open(VERSION).then((x) => x.put(req, c)); return r; })
      .catch(() => caches.match(req)));
    return;
  }
  // Couvertures et polices : copie gardée d'abord (affichage instantané), réseau sinon
  const isImg = req.destination === "image" || /\/(covers|sprites|icons)\//.test(url.pathname);
  const isFont = url.hostname.includes("fonts.g");
  if (isImg || isFont || url.origin === location.origin) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      if (r && (r.ok || r.type === "opaque")) { const c = r.clone(); caches.open(isImg ? "bm-img" : VERSION).then((x) => x.put(req, c)); }
      return r;
    }).catch(() => hit)));
  }
});

// ---------- Notifications ----------
// Réception : on affiche la notification envoyée par le serveur (titre, texte, page à ouvrir)
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "BookMatch", {
    body: d.body || "", tag: d.tag || "bookmatch", data: { url: d.url || "./" },
    icon: "icons/icon-192-v4.png", badge: "icons/icon-192-v4.png"
  }));
});
// Toucher la notification : on rouvre l'app (ou on la ramène au premier plan) sur la bonne page
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.registration.scope));
    if (open) { open.postMessage({ bmOpen: url }); return open.focus(); }
    return self.clients.openWindow(url);
  }));
});
