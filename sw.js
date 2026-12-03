// Service worker du Carnet de nage.
// À chaque déploiement, incrémenter CACHE_VERSION (skill deployer), sinon l'iPhone garde l'ancienne version.
const CACHE_VERSION = "carnet-v20261203-2";

// Ce qu'il faut pour ouvrir l'app hors ligne
const PRECACHE = [
  "./", "./index.html", "./store.js", "./predictions.js", "./config.js", "./modeles/index.json", "./vendor/supabase.js", "./manifest.webmanifest",
  "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png",
  "./fonts/krona-one-latin.woff2", "./img/bassin.jpg", "./img/bassin-flou.jpg"   // police et photo : l'app garde son allure hors ligne
];

self.addEventListener("install", ev => {
  // pas de skipWaiting automatique : l'app propose la mise à jour, jamais pendant une saisie
  ev.waitUntil(caches.open(CACHE_VERSION).then(c => c.addAll(PRECACHE)));
});

self.addEventListener("activate", ev => {
  ev.waitUntil((async () => {
    for(const k of await caches.keys()) if(k !== CACHE_VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", ev => { if(ev.data === "SKIP_WAITING") self.skipWaiting(); });

// fichiers qui ne changent pas entre deux versions : icônes, police, photo du fond
const estFixe = url => url.origin === location.origin && /\/(icons|fonts|img)\//.test(url.pathname);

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
  if(estFixe(url)) return ev.respondWith(cacheDabord(req));
  if(url.origin !== location.origin) return;
  if(req.mode === "navigate") return ev.respondWith(reseauDabord(req, "./index.html"));
  ev.respondWith(reseauDabord(req));
});
