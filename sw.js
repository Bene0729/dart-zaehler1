// Offline-Modus: legt alle Dateien der App auf dem Gerät ab.
// Bei einer neuen Version hier VERSION erhöhen (und überall ?v=… anpassen).
const VERSION = '4';
const CACHE = 'dart-zaehler-v' + VERSION;
const FONT_CACHE = 'dart-zaehler-fonts';
const V = '?v=' + VERSION;
const FILES = [
  './', './index.html', './manifest.webmanifest', './icon-180.png', './icon-512.png',
  './style.css' + V,
  ...['app', 'board', 'bot', 'caller', 'cam', 'core', 'fx', 'game', 'play', 'stats', 'statsui', 'tour', 'tourui', 'vision'].map(f => `./${f}.js${V}`)
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // einzeln laden, damit eine fehlende Datei nicht alles verhindert
    await Promise.all(FILES.map(f => c.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('dart-zaehler-') && k !== CACHE && k !== FONT_CACHE) await caches.delete(k);
    await self.clients.claim();
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'sw-activated', version: VERSION });
  })());
});

// Seite: erst Netz (max. 4 s), sonst gespeicherte Version
async function page(e) {
  const c = await caches.open(CACHE);
  const net = fetch(e.request).then(res => {
    if (res.ok && (res.headers.get('content-type') || '').includes('html')) c.put('./index.html', res.clone());
    return res;
  });
  e.waitUntil(net.then(() => {}, () => {}));
  try {
    return await Promise.race([net, new Promise((_, no) => setTimeout(no, 4000))]);
  } catch {
    return (await c.match('./index.html')) || (await c.match('./')) || net;
  }
}

// Dateien der App: erst Speicher, sonst Netz (und merken)
async function asset(req) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === 'basic') {
    const c = await caches.open(CACHE);
    c.put(req, res.clone());
  }
  return res;
}

// Schriften: gespeicherte sofort, im Hintergrund auffrischen
async function font(e) {
  const c = await caches.open(FONT_CACHE);
  const hit = await c.match(e.request);
  const net = fetch(e.request).then(res => {
    if (res.ok || res.type === 'opaque') c.put(e.request, res.clone());
    return res;
  });
  if (hit) { e.waitUntil(net.then(() => {}, () => {})); return hit; }
  return net;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') e.respondWith(page(e));
    else e.respondWith(asset(req));
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(font(e));
  }
});
