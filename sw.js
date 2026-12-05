/* Toonzi 2D as an installed app (js/io/desktop.js registers this): keeps a full copy of the editor, so it opens and
   works without the internet.
   - Installing it copies every file at once: the ones index.html loads (with their ?v=), the ones in offline.json
     (tutorials, examples, pictures, the rest; made by `node tools/toonzi.mjs offline`) and the fonts. When all is in,
     it saves an 'offline-ready' mark (the Desktop app note shows it).
   - Always asks the network first (updates arrive at once) and uses the copy when it's offline.
   Raise VERSION with each round (as the ?v= in index.html) to start a fresh copy. */
const VERSION = 'toonzi-114';
const FONTS = /fonts\.(googleapis|gstatic)\.com$/;

/** Put each URL in the cache (one that fails doesn't stop the others); returns how many failed. */
async function keep(cache, urls) {
  let bad = 0;
  for (let i = 0; i < urls.length; i += 12) await Promise.all(urls.slice(i, i + 12).map(u => fetch(u, { cache: 'reload' })
    .then(r => { if (!r || !(r.ok || r.type === 'opaque')) throw new Error(r && r.status); return cache.put(u, r); }).catch(() => { bad++; })));
  return bad;
}
async function copyAll() {
  const cache = await caches.open(VERSION), urls = new Set(['./', 'index.html', 'manifest.webmanifest']);
  const page = await fetch('index.html', { cache: 'reload' }).then(r => r.text()).catch(() => '');
  for (const m of page.matchAll(/(?:src|href)="([^"#]+)"/g)) { const u = m[1]; if (/^(data:|mailto:|javascript:)/.test(u)) continue; if (/^https?:/.test(u) && (!FONTS.test(new URL(u).hostname) || new URL(u).pathname === '/')) continue; urls.add(u); } // (not a preconnect's bare address)
  const list = await fetch('offline.json', { cache: 'reload' }).then(r => r.json()).catch(() => null);
  if (list && list.files) list.files.forEach(f => urls.add(f));
  const fonts = [...urls].filter(u => /^https:/.test(u)), own = [...urls].filter(u => !/^https:/.test(u));
  const bad = await keep(cache, own);
  if (!bad) await cache.put('offline-ready', new Response(String(Date.now()))); // the editor's own files are all in
  // the fonts (as well as they come: without them the app uses the system's fonts): their style sheets name the font files
  for (const u of fonts) { await keep(cache, [u]); const css = await fetch(u).then(r => r.text()).catch(() => ''); await keep(cache, [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map(m => m[1])); }
}
self.addEventListener('install', e => { e.waitUntil(copyAll().catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || !/^https?:$/.test(u.protocol)) return;
  if (u.origin !== location.origin && !FONTS.test(u.hostname)) return; // other sites: as usual
  e.respondWith(fetch(r).then(res => {
    if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(r, copy)).catch(() => {}); }
    return res;
  }).catch(() => caches.match(r, { ignoreVary: true }).then(m => m || caches.match(r, { ignoreSearch: true, ignoreVary: true }))
    .then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
