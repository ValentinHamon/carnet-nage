// Service worker du Carnet de nage.
// À chaque déploiement, incrémenter CACHE_VERSION (skill deployer), sinon l'iPhone garde l'ancienne version.
const CACHE_VERSION = "carnet-v20261128-4";

// Ce qu'il faut pour ouvrir l'app hors ligne
const PRECACHE = [
  "./", "./index.html", "./store.js", "./predictions.js", "./config.js", "./modeles/index.json", "./vendor/supabase.js", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"
];

const POLICES = "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Barlow:wght@400;500;600&display=swap";

// Les polices aussi, pour que l'app garde son allure hors ligne dès la première ouverture.
// Un échec ici ne bloque pas l'installation.
async function precachePolices(cache){
  try{
    const res = await fetch(POLICES, {mode: "cors"}); if(!res.ok) return;
    await cache.put(POLICES, res.clone());
    const urls = [...(await res.text()).matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map(m => m[1]);
    await Promise.all(urls.map(u => fetch(u, {mode: "cors"}).then(r => r.ok && cache.put(u, r)).catch(() => {})));
  }catch(e){}
}

self.addEventListener("install", ev => {
  // pas de skipWaiting automatique : l'app propose la mise à jour, jamais pendant une saisie
  ev.waitUntil(caches.open(CACHE_VERSION).then(async c => { await c.addAll(PRECACHE); await precachePolices(c); }));
});

self.addEventListener("activate", ev => {
  ev.waitUntil((async () => {
    for(const k of await caches.keys()) if(k !== CACHE_VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", ev => { if(ev.data === "SKIP_WAITING") self.skipWaiting(); });

const estPolice = url => url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
const estIcone = url => url.origin === location.origin && url.pathname.includes("/icons/");

async function cacheDabord(req){
  const hit = await caches.match(req);
  if(hit) return hit;
  const res = await fetch(req);
  if(res.ok || res.type === "opaque") (await caches.open(CACHE_VERSION)).put(req, res.clone());
  return res;
}
async function reseauDabord(req, cle){
  try{
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(req, {signal: ctrl.signal}); clearTimeout(t);
    if(res.ok) (await caches.open(CACHE_VERSION)).put(cle || req, res.clone());
    return res;
  }catch(e){
    const hit = await caches.match(cle || req, {ignoreSearch: true});
    if(hit) return hit;
    throw e;
  }
}

self.addEventListener("fetch", ev => {
  const req = ev.request;
  if(req.method !== "GET") return;
  const url = new URL(req.url);
  if(url.hostname.endsWith(".supabase.co") || url.hostname.endsWith(".supabase.in")) return;  // jamais en cache
  if(estPolice(url) || estIcone(url)) return ev.respondWith(cacheDabord(req));
  if(url.origin !== location.origin) return;
  if(req.mode === "navigate") return ev.respondWith(reseauDabord(req, "./index.html"));
  ev.respondWith(reseauDabord(req));
});
