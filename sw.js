// New Skin : service worker (servi à /sw.js) : notifications + démarrage sans réseau.
// Page : toujours le réseau d'abord ; la copie gardée ne sert que hors connexion. Fichiers /assets/ : gardés (leur nom change à chaque version).
// Jamais de données en cache, aucune requête autre que GET.
const CACHE = 'newskin-coquille-v1';
const COQUILLE = '/__coquille';
const MAX_ASSETS = 80;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('newskin-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

async function garder(req, rep) {
  try {
    const c = await caches.open(CACHE);
    if (rep.redirected) rep = new Response(await rep.blob(), { status: rep.status, statusText: rep.statusText, headers: rep.headers });
    await c.put(req, rep);
    const cles = (await c.keys()).filter((r) => new URL(r.url).pathname.startsWith('/assets/'));
    for (const r of cles.slice(0, Math.max(0, cles.length - MAX_ASSETS))) await c.delete(r);
  } catch (e) { /* stockage plein : on continue sans copie */ }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const rep = await fetch(req);
        if (rep.ok && (rep.headers.get('content-type') || '').includes('text/html')) event.waitUntil(garder(COQUILLE, rep.clone()));
        return rep;
      } catch (e) {
        const copie = await caches.match(COQUILLE);
        if (copie) return copie;
        throw e;
      }
    })());
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const copie = await caches.match(req);
      if (copie) return copie;
      const rep = await fetch(req);
      if (rep.ok) event.waitUntil(garder(req, rep.clone()));
      return rep;
    })());
  }
});

// Le texte reçu est déjà neutre (rien d'intime sur l'écran verrouillé) : on l'affiche tel quel.
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(d.title || 'New Skin', {
    body: d.body || '', icon: '/images/icone-192.png', badge: '/images/icone-192.png',
    tag: d.tag || 'rendez-vous', renotify: !!d.tag, data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const cible = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const fenetres = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const f of fenetres) {
      if (new URL(f.url).origin === self.location.origin) { await f.focus(); if ('navigate' in f) await f.navigate(cible); return; }
    }
    await self.clients.openWindow(cible);
  })());
});
