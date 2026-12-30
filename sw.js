// Guarda só a tela do aplicativo para abrir rápido e sem internet.
// Fotos, vídeos e dados do Supabase nunca passam por aqui.
const CACHE = "nossobau-6", TELA = ["./", "app.js", "notas.js", "lib.js", "config.js", "manifest.webmanifest", "icone-192.png"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(TELA.map(u => new Request(u, { cache: "reload" }))))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  const chave = r.mode === "navigate" ? "./" : u.pathname;
  e.respondWith(fetch(r.mode === "navigate" ? r.url : r, { cache: "no-cache" }).then(x => {
    if (x.ok) { const c = x.clone(); e.waitUntil(caches.open(CACHE).then(k => k.put(chave, c))); }
    return x;
  }).catch(async () => (await caches.match(chave)) || Response.error()));
});
