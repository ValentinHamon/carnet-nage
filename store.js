// store.js : seul accès aux données du Carnet de nage.
// Remplace window.claude.use("db"). Cache local (localStorage) + file d'attente hors ligne,
// synchronisée avec Supabase (tables seances, pb et types, RLS par propriétaire).
// types = séances types collées par Valentin, proposées dans « Reprendre une séance ».
//
//   store.list(coll)          -> {id: doc}  (synchrone, depuis le cache)
//   store.get(coll, id)       -> doc | undefined
//   store.set(coll, id, doc)  -> Promise<{ok, why?, error?}>
//   store.delete(coll, id)    -> Promise<...> (suppression douce côté serveur : deleted = true)
//   store.subscribe(coll, cb) -> cb(docs, origine) à chaque changement ; renvoie unsubscribe
//   store.status, store.onStatus(cb), store.enAttente()
//   store.auth.connexion(email, mdp), store.auth.creerCompte(email, mdp), store.auth.deconnexion(), store.auth.user()
//   store.exporter() -> {exporte_le, source, seances, pb} (même format que carnet-donnees.json)
//   store.analyserImport(json) -> {nouveaux, doublons, deja, differents, invalides} ; store.appliquerImport(analyse, avecDoublons)
//   store.demarrer()
(function(){
  "use strict";
  const LS = {seances:"carnet-s", pb:"carnet-pb", types:"carnet-types"};
  const QKEY = "carnet-file", UIDKEY = "carnet-sync-uid";
  const COLLS = ["seances","pb","types"];
  // Colonnes SQL (hors user_id, id, extra, updated, deleted). Tout autre champ va dans `extra`.
  const COLS = {
    seances: ["date","sport","dist","duree","effort","nom","titre","note","segments","transitions","preset","source","ext_id","created"],
    pb: ["nage","dist","bassin","temps","date","note"],
    types: ["nom","sport","dist","titre","created"]
  };
  // Table absente (migration types pas encore lancée) : on garde en local sans bloquer seances et pb.
  let typesAbsente = false;
  const tableAbsente = (coll, e) => (typesAbsente = coll === "types" && !!e && (e.code === "PGRST205" || e.code === "42P01"));

  const readLS = (k, def) => { try{ const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; }catch(e){ return def; } };
  const writeLS = (k, v) => { try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){ console.warn("[store] écriture locale impossible", e); } };

  const cache = {seances: readLS(LS.seances, {}), pb: readLS(LS.pb, {}), types: readLS(LS.types, {})};
  // queue : {"coll/id": {op: "set" | "del" | "ins", n}} ; "ins" = insérer seulement si absent du serveur
  let queue = readLS(QKEY, {}), seq = 0;
  const subs = {seances: new Set(), pb: new Set(), types: new Set()}, statusSubs = new Set();
  let client = null, user = null, status = "local", channel = null;

  const saveCache = coll => writeLS(LS[coll], cache[coll]);
  const saveQueue = () => writeLS(QKEY, queue);
  const keyOf = (coll, id) => coll + "/" + id;
  const splitKey = k => { const i = k.indexOf("/"); return [k.slice(0, i), k.slice(i + 1)]; };
  const notify = (coll, origine) => subs[coll].forEach(cb => { try{ cb(cache[coll], origine); }catch(e){ console.error(e); } });
  function setStatus(s){ if(s === status) return; status = s; statusSubs.forEach(cb => { try{ cb(s); }catch(e){ console.error(e); } }); }
  function enqueue(coll, id, op){ queue[keyOf(coll, id)] = {op, n: ++seq + Date.now()}; saveQueue(); }

  // ---- document de l'app <-> ligne SQL (mêmes champs, mêmes unités)
  function toRow(coll, id, doc, uid){
    const row = {user_id: uid, id, deleted: false}, extra = {};
    for(const [k, v] of Object.entries(doc)){
      if(k === "id" || k === "updated" || k === "user_id" || k === "deleted") continue;
      if(COLS[coll].includes(k)) row[k] = (typeof v === "number" && !isFinite(v)) ? null : v;
      else extra[k] = v;
    }
    for(const k of COLS[coll]) if(!(k in row)) row[k] = null;
    if(coll === "seances"){ if(!row.source) row.source = "manuel"; if(!row.created) row.created = new Date().toISOString(); }
    if(coll === "types" && !row.created) row.created = new Date().toISOString();
    row.extra = Object.keys(extra).length ? extra : null;
    return row;
  }
  function fromRow(coll, row){
    const doc = {};
    for(const k of COLS[coll]){ const v = row[k]; if(v !== null && v !== undefined) doc[k] = v; }
    if(coll === "seances" && doc.source === "manuel") delete doc.source;
    if(row.extra && typeof row.extra === "object") Object.assign(doc, row.extra);
    return doc;
  }

  // ---- API locale
  function list(coll){ return cache[coll]; }
  function get(coll, id){ return cache[coll][id]; }
  function set(coll, id, doc){
    cache[coll][id] = doc; saveCache(coll); enqueue(coll, id, "set"); notify(coll, "local");
    return flush();
  }
  function del(coll, id){
    delete cache[coll][id]; saveCache(coll); enqueue(coll, id, "del"); notify(coll, "local");
    return flush();
  }
  function subscribe(coll, cb){ subs[coll].add(cb); return () => subs[coll].delete(cb); }
  function onStatus(cb){ statusSubs.add(cb); return () => statusSubs.delete(cb); }
  const enAttente = () => Object.keys(queue).length;

  // ---- synchronisation
  let flushing = null, again = false;
  function flush(){
    if(flushing){ again = true; return flushing; }
    flushing = (async () => {
      let r;
      do { again = false; r = await flushOnce(); } while(again && r.ok);
      return r;
    })().finally(() => { flushing = null; });
    return flushing;
  }
  async function flushOnce(){
    if(!client) return {ok: false, why: "local"};
    if(!user){ setStatus("non connecté"); return {ok: false, why: "auth"}; }
    if(!navigator.onLine){ setStatus("hors ligne"); return {ok: false, why: "offline"}; }
    setStatus("synchro");
    try{
      for(const k of Object.keys(queue)){
        const item = queue[k]; if(!item) continue;
        const [coll, id] = splitKey(k);
        if(!COLLS.includes(coll)){ delete queue[k]; continue; }
        const t = client.from(coll);
        let r;
        if(item.op === "del") r = await t.update({deleted: true}).eq("user_id", user.id).eq("id", id);
        else {
          const doc = cache[coll][id];
          if(!doc){ if(queue[k] === item) delete queue[k]; saveQueue(); continue; }
          r = await t.upsert(toRow(coll, id, doc, user.id), {onConflict: "user_id,id", ignoreDuplicates: item.op === "ins"});
        }
        if(r.error){ if(tableAbsente(coll, r.error)){ console.warn("[store] table types absente : gardé sur cet appareil"); continue; } throw r.error; }
        if(queue[k] && queue[k].n === item.n) delete queue[k];   // pas modifié pendant l'envoi
        saveQueue();
      }
      await pull();
      setStatus(Object.keys(queue).some(k => !(typesAbsente && k.startsWith("types/"))) ? "synchro" : "à jour");
      return {ok: true};
    }catch(e){
      console.warn("[store] synchronisation impossible", e);
      setStatus(navigator.onLine ? "erreur" : "hors ligne");
      return {ok: false, why: navigator.onLine ? "error" : "offline", error: e};
    }
  }
  async function pull(){
    for(const coll of COLLS){
      const rows = [];
      for(let from = 0; ; from += 1000){
        const {data, error} = await client.from(coll).select("*").eq("deleted", false).order("id").range(from, from + 999);
        if(error){ if(tableAbsente(coll, error)){ rows.absente = true; break; } throw error; }
        rows.push(...data);
        if(data.length < 1000) break;
      }
      if(rows.absente) continue;
      const next = {};
      for(const row of rows) next[row.id] = fromRow(coll, row);
      // ce qui attend encore d'être envoyé garde sa version locale
      for(const k of Object.keys(queue)){
        const [c, id] = splitKey(k); if(c !== coll) continue;
        if(queue[k].op === "del") delete next[id]; else if(cache[coll][id]) next[id] = cache[coll][id];
      }
      if(!memes(next, cache[coll])){
        cache[coll] = next; saveCache(coll); notify(coll, "distant");
      }
    }
  }
  function memes(a, b){
    const ka = Object.keys(a), kb = Object.keys(b);
    if(ka.length !== kb.length) return false;
    const norm = d => JSON.stringify(Object.keys(d).sort().map(k => [k, d[k]]));
    return ka.every(id => b[id] && norm(a[id]) === norm(b[id]));
  }
  let pullT = null;
  const schedule = () => { clearTimeout(pullT); pullT = setTimeout(flush, 400); };

  // ---- sauvegarde JSON (iOS peut vider le stockage d'une PWA : ce fichier reste indispensable)
  const SPORTS = ["Natation","Course","Vélo","Force","Autre","Multi"], NAGES = ["Crawl","Brasse","Dos","Papillon","4 nages","Course"];
  const isoJour = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  function exporter(){
    return {exporte_le: isoJour(new Date()), source: "Carnet de nage (PWA)",
      seances: JSON.parse(JSON.stringify(cache.seances)), pb: JSON.parse(JSON.stringify(cache.pb)),
      types: JSON.parse(JSON.stringify(cache.types))};
  }
  const proche = (a, b, tol, rel) => (a == null || b == null) ? (a == null && b == null) : Math.abs(a - b) <= (rel ? tol * Math.max(a, b) : tol);
  // règle du skill migrer-donnees : même date, même sport, distance à 5 % près, durée à 2 min près
  const doublon = {
    seances: (x, y) => x.date === y.date && x.sport === y.sport && proche(x.dist, y.dist, .05, true) && proche(x.duree, y.duree, 120),
    pb: (x, y) => x.nage === y.nage && x.dist === y.dist && (x.bassin ?? null) === (y.bassin ?? null) && x.date === y.date && proche(x.temps, y.temps, .005),
    types: (x, y) => x.sport === y.sport && (x.nom || "").trim().toLowerCase() === (y.nom || "").trim().toLowerCase()
  };
  const valide = {
    seances: x => x && typeof x === "object" && /^\d{4}-\d{2}-\d{2}$/.test(x.date || "") && SPORTS.includes(x.sport),
    pb: x => x && typeof x === "object" && /^\d{4}-\d{2}-\d{2}$/.test(x.date || "") && NAGES.includes(x.nage) && x.dist > 0 && x.temps > 0,
    types: x => x && typeof x === "object" && typeof x.nom === "string" && x.nom.trim() !== "" && SPORTS.includes(x.sport) && x.sport !== "Multi"
  };
  function analyserImport(d){
    if(!d || typeof d !== "object" || typeof d.seances !== "object" || typeof d.pb !== "object") throw new Error("Ce fichier n'est pas un export du Carnet de nage.");
    const a = {exporte_le: d.exporte_le || null, nouveaux: {seances: {}, pb: {}, types: {}}, doublons: [], deja: 0, differents: 0, invalides: 0};
    for(const coll of COLLS) for(const [id, doc] of Object.entries(d[coll] || {})){
      if(!valide[coll](doc)){ a.invalides++; continue; }
      const ici = cache[coll][id];
      if(ici){ a.deja++; if(JSON.stringify(ici) !== JSON.stringify(doc)) a.differents++; continue; }
      const sim = Object.entries(cache[coll]).find(([, y]) => doublon[coll](doc, y));
      if(sim) a.doublons.push({coll, id, doc, ressemble: sim[0]});
      else a.nouveaux[coll][id] = doc;
    }
    return a;
  }
  function appliquerImport(a, avecDoublons){
    const lot = {seances: {...a.nouveaux.seances}, pb: {...a.nouveaux.pb}, types: {...a.nouveaux.types}};
    if(avecDoublons) for(const x of a.doublons) lot[x.coll][x.id] = x.doc;
    let n = 0;
    for(const coll of COLLS){
      for(const [id, doc] of Object.entries(lot[coll])){ if(cache[coll][id]) continue; cache[coll][id] = doc; enqueue(coll, id, "set"); n++; }
      saveCache(coll); notify(coll, "local");
    }
    return {n, sync: flush()};
  }

  // ---- connexion par e-mail + mot de passe (un lien e-mail s'ouvrirait dans Safari, pas dans la PWA installée)
  function setUser(u){
    const prev = user && user.id; user = u || null;
    if(channel){ client.removeChannel(channel); channel = null; }
    if(!user){ setStatus(client ? "non connecté" : "local"); return; }
    if(prev !== user.id && localStorage.getItem(UIDKEY) !== user.id){
      // premier passage de ce compte sur cet appareil : rien de local ne doit être perdu
      for(const coll of COLLS) for(const id of Object.keys(cache[coll])) if(!queue[keyOf(coll, id)]) enqueue(coll, id, "ins");
      try{ localStorage.setItem(UIDKEY, user.id); }catch(e){}
    }
    channel = client.channel("carnet-" + user.id);
    for(const coll of COLLS) channel.on("postgres_changes", {event: "*", schema: "public", table: coll, filter: "user_id=eq." + user.id}, schedule);
    channel.subscribe();
    flush();
  }
  const needClient = () => { if(!client) throw new Error("Supabase n'est pas configuré (config.js)."); };
  const auth = {
    user: () => user,
    async connexion(email, password){ needClient();
      const {data, error} = await client.auth.signInWithPassword({email, password});
      if(error) throw error; return data.user; },
    async creerCompte(email, password){ needClient();
      const {data, error} = await client.auth.signUp({email, password});
      if(error) throw error;
      if(!data.session) throw new Error("Compte créé, mais la confirmation par e-mail est activée dans Supabase : désactive-la, puis connecte-toi.");
      return data.user; },
    async deconnexion(){ needClient(); const {error} = await client.auth.signOut(); if(error) throw error; }
  };

  let started = false;
  function demarrer(){
    if(started) return; started = true;
    if(!(navigator.storage && navigator.storage.persist)) console.log("[store] stockage persistant : API non disponible");
    else try{
      navigator.storage.persist().then(r => console.log("[store] stockage persistant :", r)).catch(e => console.log("[store] stockage persistant : refusé", e));
    }catch(e){}
    const cfg = window.CARNET_CONFIG || {};
    if(!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase){ setStatus("local"); return; }
    client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "carnet-auth"}
    });
    setStatus("non connecté");
    // pas d'appel Supabase dans le rappel lui-même (recommandation supabase-js)
    client.auth.onAuthStateChange((ev, session) => {
      const u = session ? session.user : null;
      if((u && u.id) !== (user && user.id)) setTimeout(() => setUser(u), 0);
    });
    addEventListener("online", flush);
    addEventListener("offline", () => setStatus(user ? "hors ligne" : status));
    document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") flush(); });
  }

  window.store = {
    list, get, set, delete: del, subscribe, onStatus, enAttente, demarrer, auth, exporter, analyserImport, appliquerImport,
    get status(){ return status; },
    _interne: {toRow, fromRow, COLS}
  };
})();
