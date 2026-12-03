// Vérifie la PWA comme sur un iPhone (skill verifier-iphone).
// Supabase est simulé en mémoire : les tests n'écrivent jamais dans la vraie base.
import { test, expect } from "@playwright/test";
import fs from "node:fs";

const CAPTURES = "tests/captures";
// Données fictives pour les captures (jamais les vraies données)
const jour = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const EXEMPLE = [
  {a: {date: jour(1), sport: "Natation", dist: 2200, duree: 3300, effort: 6, titre: "Pyramide", note: "", nom: ""},
   b: {date: jour(3), sport: "Course", dist: 6000, duree: 2100, effort: 5, titre: "", note: "", nom: ""},
   c: {date: jour(5), sport: "Multi", dist: null, duree: 4800, effort: 8, nom: "Triathlon", titre: "", note: "", preset: "Triathlon", transitions: 240,
       segments: [{sport: "Natation", dist: 750, duree: 900}, {sport: "Vélo", dist: 20000, duree: 2400}, {sport: "Course", dist: 5000, duree: 1260}]},
   d: {date: jour(8), sport: "Force", dist: null, duree: 1800, titre: "", note: "", nom: ""},   // sans effort : « effort ? »
   e: {date: jour(12), sport: "Natation", dist: 1800, duree: 2700, effort: 7, titre: "", note: "", nom: ""},
   f: {date: jour(35), sport: "Natation", dist: 1500, duree: 2400, effort: 5, titre: "", note: "", nom: ""}},
  {p1: {nage: "Crawl", dist: 100, bassin: 25, temps: 96, date: jour(20), note: ""},
   p2: {nage: "Crawl", dist: 100, bassin: 25, temps: 90.5, date: jour(6), note: ""},
   p3: {nage: "Crawl", dist: 400, bassin: 25, temps: 470, date: jour(10), note: ""},
   p4: {nage: "Crawl", dist: 200, bassin: 25, temps: 222, date: jour(9), note: ""}}
];
const UID = "00000000-0000-4000-8000-000000000001";

// ---- faux Supabase : session valide, REST en mémoire, temps réel muet
function jwt(payload){ const b = o => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({alg:"HS256",typ:"JWT"})}.${b(payload)}.sig`; }
async function fauxSupabase(context, {connecte = true, sansTypes = false} = {}){
  const db = {seances: {}, pb: {}, ...(sansTypes ? {} : {types: {}})};
  const exp = Math.floor(Date.now() / 1000) + 3600;
  await context.route(/\/config\.js$/, r => r.fulfill({contentType: "text/javascript",
    body: 'window.CARNET_CONFIG={supabaseUrl:"https://faux.supabase.co",supabaseAnonKey:"sb_publishable_faux"};'}));
  const user = {id: UID, email: "test@exemple.fr", aud: "authenticated", role: "authenticated"};
  if(connecte) await context.addInitScript(s => { if(!localStorage.getItem("carnet-auth")) localStorage.setItem("carnet-auth", s); },
    JSON.stringify({access_token: jwt({sub: UID, role: "authenticated", exp}), token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r", user}));
  await context.route(/\.supabase\.co\/auth\/v1\//, r => r.fulfill({json: user}));
  await context.route(/\.supabase\.co\/rest\/v1\//, async r => {
    const req = r.request(), url = new URL(req.url()), table = url.pathname.split("/").pop();
    const rows = db[table];
    // table pas encore créée (migration types non lancée) : même réponse que PostgREST
    if(!rows) return r.fulfill({status: 404, json: {code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache`}});
    if(req.method() === "GET") return r.fulfill({json: Object.values(rows).filter(x => !x.deleted).sort((a, b) => a.id < b.id ? -1 : 1)});
    if(req.method() === "POST"){
      const ignorer = /ignore-duplicates/.test(req.headers()["prefer"] || "");
      for(const row of [].concat(req.postDataJSON())) if(!(ignorer && rows[row.id])) rows[row.id] = {...row, updated: new Date().toISOString()};
      return r.fulfill({status: 201, body: ""});
    }
    if(req.method() === "PATCH"){
      const id = url.searchParams.get("id").replace(/^eq\./, "");
      if(rows[id]) Object.assign(rows[id], req.postDataJSON());
      return r.fulfill({status: 204, body: ""});
    }
    return r.fulfill({status: 405, body: ""});
  });
  await context.routeWebSocket(/\.supabase\.co\/realtime\//, () => {});
  return db;
}

function surveiller(page){
  const erreurs = [];
  page.on("pageerror", e => erreurs.push(e.message));
  page.on("console", m => { if(m.type() === "error") erreurs.push(m.text()); });
  return erreurs;
}
// hors ligne, le navigateur signale l'échec du « preconnect » vers Google Fonts : sans effet
const vraiesErreurs = (e, horsLigne) => e.filter(x => !(horsLigne && /preconnect|fonts\.googleapis/.test(x)));

async function ajouterNatation(page, m, duree){
  await page.click("[data-act=nopen]");
  await page.click("form[data-form=seance] [data-act=nsport][data-v=Natation]");
  await page.fill("form[data-form=seance] [name=dist]", String(m));
  await page.fill("form[data-form=seance] [name=duree]", duree);
  await page.locator("form[data-form=seance] button[type=submit]").first().click();
}

// Dans WebKit, une page contrôlée par le service worker échappe à l'interception réseau de Playwright :
// les tests qui simulent Supabase bloquent donc le service worker. Le hors-ligne réel est testé à part.
test.describe("avec Supabase simulé", () => {
test.use({serviceWorkers: "block"});

test("une séance de natation et une Multi à 3 étapes survivent au rechargement et partent dans Supabase", async ({page, context}) => {
  const db = await fauxSupabase(context);
  const erreurs = surveiller(page);
  await page.goto("./");
  await ajouterNatation(page, 1500, "35");
  await expect(page.locator("#heroV")).toHaveText("1,5");

  await page.click("[data-act=nopen]");
  await page.click("form[data-form=seance] [data-act=nsport][data-v=Multi]");
  await page.click("form[data-form=seance] [data-act=preset][data-v=Triathlon]");
  const f = page.locator("form[data-form=seance]");
  for(const [i, d, t] of [[0, "750", "15"], [1, "20", "40"], [2, "5", "25"]]){
    await f.locator(`[name=seg-dist-${i}]`).fill(d);
    await f.locator(`[name=seg-dur-${i}]`).fill(t);
  }
  await f.locator("button[type=submit]").first().click();
  await expect(page.locator("#heroV")).toHaveText("2,3");   // 1500 + 750 m nagés, via flat()

  await page.reload();
  await expect(page.locator("#heroV")).toHaveText("2,3");
  await expect.poll(() => Object.values(db.seances).length).toBe(2);
  const multi = Object.values(db.seances).find(x => x.sport === "Multi");
  expect(multi.segments.map(g => [g.sport, g.dist, g.duree])).toEqual([["Natation", 750, 900], ["Vélo", 20000, 2400], ["Course", 5000, 1500]]);
  expect(multi.user_id).toBe(UID);
  expect(vraiesErreurs(erreurs, false)).toEqual([]);
});

test("une saisie hors ligne part dans Supabase au retour du réseau", async ({page, context}) => {
  const db = await fauxSupabase(context);
  const erreurs = surveiller(page);
  await page.goto("./");
  await expect.poll(() => page.evaluate(() => store.status)).toBe("à jour");
  // service worker bloqué ici : on charge toutes les polices avant de couper le réseau (dans l'app, il les met en cache)
  await page.evaluate(() => Promise.all([...document.fonts].map(f => f.load().catch(() => {}))));
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await ajouterNatation(page, 1000, "25");
  await expect(page.locator("#status")).toHaveText("Enregistré sur cet appareil.");
  expect(Object.keys(db.seances)).toHaveLength(0);
  expect(await page.evaluate(() => store.enAttente())).toBe(1);

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => Object.values(db.seances).map(x => x.dist)).toEqual([1000]);
  await expect.poll(() => page.evaluate(() => store.enAttente())).toBe(0);
  expect(vraiesErreurs(erreurs, true)).toEqual([]);
});
});

test("hors ligne : avec le service worker, l'app s'ouvre et accepte une saisie", async ({page, context}) => {
  const erreurs = surveiller(page);   // sans connexion : aucune requête vers Supabase
  await page.goto("./");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("nav.tabs")).toBeVisible();
  await page.evaluate(() => document.fonts.load('44px "Krona One"'));
  const police = await page.evaluate(() => document.fonts.check('44px "Krona One"'));
  expect(police, "police des chiffres disponible hors ligne").toBe(true);
  const fond = await page.evaluate(() => new Promise(ok => { const i = new Image(); i.onload = () => ok(true); i.onerror = () => ok(false); i.src = "img/bassin.jpg"; }));
  expect(fond, "photo du fond disponible hors ligne").toBe(true);
  await ajouterNatation(page, 1000, "25");
  await expect(page.locator("#status")).toHaveText("Enregistré sur cet appareil.");
  await page.reload();
  await expect(page.locator("#heroV")).toHaveText("1,0");
  expect(await page.evaluate(() => store.enAttente())).toBe(1);
  expect(vraiesErreurs(erreurs, true)).toEqual([]);
});

// un seul mode (sombre, photo en fond) depuis le 02/12/2026 : on vérifie aussi qu'un iPhone réglé en clair garde ce rendu
for(const colorScheme of ["light"]){
  test(`affichage (iPhone réglé en ${colorScheme}) : chaque onglet, sans défilement horizontal ni erreur`, async ({browser}) => {
    const context = await browser.newContext({...test.info().project.use, colorScheme});
    await fauxSupabase(context, {connecte: false});
    await context.addInitScript(([s, pb]) => { localStorage.setItem("carnet-s", JSON.stringify(s)); localStorage.setItem("carnet-pb", JSON.stringify(pb)); }, EXEMPLE);
    const page = await context.newPage();
    const erreurs = surveiller(page);
    await page.goto("./");
    fs.mkdirSync(CAPTURES, {recursive: true});
    await expect(page.locator("#journal .noeff")).toHaveCount(1);
    for(const onglet of ["journal", "totaux", "records", "predictions"]){
      await page.click(`#tab-${onglet}`);
      await page.waitForTimeout(150);
      const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      expect(sw, `défilement horizontal dans ${onglet}`).toBeLessThanOrEqual(iw);
      await page.screenshot({path: `${CAPTURES}/${onglet}.png`});
      const [nw, nsw] = await page.locator("nav.tabs").evaluate(n => [n.clientWidth, n.scrollWidth]);
      expect(nsw, "les 4 onglets tiennent sur une ligne").toBeLessThanOrEqual(nw);
    }
    // carte 1500 m : Riegel depuis le 400 m (470 s), exposant 1,06
    await page.click("#tab-predictions");
    await expect(page.locator("#predList")).toContainText(Math.floor(470 * Math.pow(1500 / 400, 1.06) / 60) + ":");
    await expect(page.locator("#predList")).toContainText("Allure CSS");
    expect(vraiesErreurs(erreurs, false)).toEqual([]);
    await context.close();
  });
}

test("« Refaire aujourd'hui » préremplit une nouvelle séance sans toucher l'originale", async ({page, context}) => {
  await fauxSupabase(context, {connecte: false});
  await context.addInitScript(([s, pb]) => { if(!localStorage.getItem("carnet-s")){ localStorage.setItem("carnet-s", JSON.stringify(s)); localStorage.setItem("carnet-pb", JSON.stringify(pb)); } }, EXEMPLE);
  const erreurs = surveiller(page);
  await page.goto("./");
  const auj = await page.evaluate(() => TODAY);
  const n0 = Object.keys(EXEMPLE[0]).length;

  // natation
  await page.click("[data-act=eopen][data-id=a]");
  await page.click("[data-act=redo]");
  const f = page.locator("#addWrap form[data-form=seance]");
  await expect(f.locator("[name=dist]")).toHaveValue("2200");
  await expect(f.locator("[name=duree]")).toHaveValue("55 min");
  await expect(f.locator("[name=date]")).toHaveValue(auj);
  await expect(f.locator("[name=effort]")).toHaveValue("");
  await f.locator("[data-act=eff][data-v='6']").click();
  await f.locator("button[type=submit]").first().click();
  const apres = await page.evaluate(() => store.list("seances"));
  expect(Object.keys(apres)).toHaveLength(n0 + 1);
  const nouvelle = Object.entries(apres).find(([id]) => !(id in EXEMPLE[0]))[1];
  expect([nouvelle.date, nouvelle.sport, nouvelle.dist, nouvelle.duree, nouvelle.effort]).toEqual([auj, "Natation", 2200, 3300, 6]);
  expect(apres.a).toEqual(EXEMPLE[0].a);

  // Multi : les 3 étapes sont recopiées
  await page.click("[data-act=eopen][data-id=c]");
  await page.click("[data-act=redo]");
  for(const [i, v] of [[0, "750"], [1, "20"], [2, "5"]]) await expect(f.locator(`[name=seg-dist-${i}]`)).toHaveValue(v);
  await f.locator("[data-act=eff][data-v='7']").click();
  await f.locator("button[type=submit]").first().click();
  const multis = Object.values(await page.evaluate(() => store.list("seances"))).filter(x => x.sport === "Multi");
  expect(multis).toHaveLength(2);
  const m = multis.find(x => x.date === auj);
  expect(m.segments).toEqual(EXEMPLE[0].c.segments);
  expect(m.effort).toBe(7);
  expect(vraiesErreurs(erreurs, false)).toEqual([]);
});

test("nage importée de la montre : signalée, doublon probable montré, effort ajouté sans perdre source ni ext_id", async ({page, context}) => {
  await fauxSupabase(context, {connecte: false});
  const montre = {date: jour(1), sport: "Natation", dist: 2150, duree: 3240, source: "montre", ext_id: "nage:2026-12-02T12:00:00Z", created: "2026-12-02T12:00:00Z", duree_ecoulee: 3240};
  const s = {...EXEMPLE[0], m1: montre};
  await context.addInitScript(([s, pb]) => { if(!localStorage.getItem("carnet-s")){ localStorage.setItem("carnet-s", JSON.stringify(s)); localStorage.setItem("carnet-pb", JSON.stringify(pb)); } }, [s, EXEMPLE[1]]);
  const erreurs = surveiller(page);
  await page.goto("./");

  // a (2200 m en 55 min, notée à la main la veille) et m1 (2150 m en 54 min) : doublon probable
  const ligne = page.locator("[data-act=eopen][data-id=m1]");
  await expect(ligne).toContainText("montre");
  await expect(ligne).toContainText("effort ?");
  await expect(ligne).toContainText("doublon ?");
  await expect(page.locator("[data-act=eopen][data-id=a]")).not.toContainText("doublon ?");
  await expect(page.locator("[data-act=eopen][data-id=e]")).not.toContainText("doublon ?");
  // allure /100 m à côté de la durée, natation seulement : 2200 m en 55 min -> 2:30 ; 1800 m en 45 min -> 2:30
  await expect(page.locator("[data-act=eopen][data-id=a]")).toContainText("2:30 /100 m");
  await expect(page.locator("[data-act=eopen][data-id=m1]")).toContainText("2:31 /100 m");
  await expect(page.locator("[data-act=eopen][data-id=b]")).not.toContainText("/100 m");
  // cas réel du 01/12/2026 : 48:00 notées à la main, 50:56 de temps écoulé à la montre (écart < 5 min)
  await page.evaluate(([j]) => { store.set("seances", "r1", {date: j, sport: "Natation", dist: 2100, duree: 2880, effort: 7});
    store.set("seances", "r2", {date: j, sport: "Natation", dist: 2100, duree: 3056, source: "montre", ext_id: "nage:r"}); }, [jour(20)]);
  await expect(page.locator("[data-act=eopen][data-id=r2]")).toContainText("doublon ?");
  await page.evaluate(() => { store.set("seances", "r3", {date: "2020-01-01", sport: "Natation", dist: 2100, duree: 2880});
    store.set("seances", "r4", {date: "2020-01-01", sport: "Natation", dist: 2100, duree: 3200, source: "montre", ext_id: "nage:s"}); });
  await expect(page.locator("[data-act=eopen][data-id=r4]")).not.toContainText("doublon ?");   // 5 min 20 d'écart

  await ligne.click();
  const f = page.locator("form[data-form=seance][data-id=m1]");
  await expect(f).toContainText("Importée de l'Apple Watch");
  await expect(f).toContainText("Doublon probable");
  await expect(f).toContainText("Temps écoulé à la montre : 54 min");
  // pause de 3 min : Valentin corrige la durée ; le temps écoulé de la montre reste gardé
  await f.locator("[name=duree]").fill("51 min");
  await f.locator("[data-act=eff][data-v='7']").click();
  await f.locator("button[type=submit]").first().click();
  const x = await page.evaluate(() => store.get("seances", "m1"));
  expect([x.effort, x.source, x.ext_id, x.dist, x.duree, x.duree_ecoulee]).toEqual([7, "montre", montre.ext_id, 2150, 3060, 3240]);

  // la copie d'une nage de la montre est une séance manuelle
  await page.click("[data-act=eopen][data-id=m1]");
  await page.click("[data-act=redo]");
  await page.locator("#addWrap form[data-form=seance] button[type=submit]").first().click();
  const copie = Object.entries(await page.evaluate(() => store.list("seances"))).find(([id]) => !(id in s))[1];
  expect(copie.source).toBeUndefined();
  expect(copie.ext_id).toBeUndefined();
  expect(vraiesErreurs(erreurs, false)).toEqual([]);
});

test.describe("séances types", () => {
test.use({serviceWorkers: "block"});

test("collée dans « Mes séances types », reprise puis adaptée, la séance type reste intacte", async ({page, context}) => {
  const db = await fauxSupabase(context);
  await context.addInitScript(([s, pb]) => { if(!localStorage.getItem("carnet-s")){ localStorage.setItem("carnet-s", JSON.stringify(s)); localStorage.setItem("carnet-pb", JSON.stringify(pb)); } }, EXEMPLE);
  const erreurs = surveiller(page);
  await page.goto("./");
  const add = page.locator("#addWrap form[data-form=seance]");

  // aucune séance type : le menu n'existe pas, même si des séances du journal ont un nom
  await page.click("[data-act=nopen]");
  await expect(page.locator("#f-rep")).toHaveCount(0);
  await add.locator("[data-act=topen]").click();

  // Valentin colle sa séance : le nom vient de la 1re ligne
  const tf = page.locator("#typesWrap form[data-form=type]");
  await tf.locator("[name=titre]").fill("Pyramide\n200 échauffement\n100-200-300-400-300-200-100\n200 retour au calme");
  await tf.locator("[name=dist]").fill("2000");
  await tf.locator("button[type=submit]").click();
  await expect(page.locator(".types-list li")).toHaveCount(1);
  await expect(page.locator("#typesDet summary")).toHaveText("Mes séances types (1)");
  const [tid, type] = Object.entries(await page.evaluate(() => store.list("types")))[0];
  expect([type.nom, type.sport, type.dist]).toEqual(["Pyramide", "Natation", 2000]);
  await expect.poll(() => db.types[tid]?.nom).toBe("Pyramide");

  // le menu la propose ; on la reprend en ajoutant 200 m
  await page.selectOption("#f-rep", "0");
  await expect(add.locator("[name=dist]")).toHaveValue("2000");
  await expect(add.locator("[name=titre]")).toHaveValue(/100-200-300/);
  await add.locator("[name=dist]").fill("2200");
  await add.locator("[name=duree]").fill("50 min");
  await add.locator("[data-act=eff][data-v='6']").click();
  await add.locator("button[type=submit]").first().click();
  const tout = await page.evaluate(() => store.list("seances"));
  const nouvelle = Object.entries(tout).find(([id]) => !(id in EXEMPLE[0]))[1];
  expect([nouvelle.nom, nouvelle.dist, nouvelle.duree, nouvelle.effort]).toEqual(["Pyramide", 2200, 3000, 6]);
  expect((await page.evaluate(id => store.get("types", id), tid)).dist).toBe(2000);

  // « Noter cette séance » depuis la liste préremplit aussi
  await page.click(`[data-act=tuse][data-id="${tid}"]`);
  await expect(add.locator("[name=dist]")).toHaveValue("2000");
  await page.click("[data-act=ncancel]");

  // suppression en deux temps ; les séances du journal ne bougent pas
  const n = Object.keys(await page.evaluate(() => store.list("seances"))).length;
  await page.click(`[data-act=tedit][data-id="${tid}"]`);
  await page.click(`[data-act=tdel][data-id="${tid}"]`);
  await page.click(`[data-act=tdel][data-id="${tid}"]`);
  await expect(page.locator(".types-list li")).toHaveCount(0);
  expect(Object.keys(await page.evaluate(() => store.list("seances")))).toHaveLength(n);
  await expect.poll(() => db.types[tid]?.deleted).toBe(true);
  expect(vraiesErreurs(erreurs, false)).toEqual([]);
});

test("sans la table types côté Supabase, les séances se synchronisent quand même", async ({page, context}) => {
  const db = await fauxSupabase(context, {sansTypes: true});
  await page.goto("./");
  await page.click("[data-act=nopen]");
  await page.click("[data-act=topen]");
  const tf = page.locator("#typesWrap form[data-form=type]");
  await tf.locator("[name=nom]").fill("Séance 2");
  await tf.locator("[name=dist]").fill("1800");
  await tf.locator("button[type=submit]").click();
  await page.click("[data-act=ncancel]");
  await ajouterNatation(page, 1500, "35 min");
  await expect.poll(() => Object.keys(db.seances).length).toBe(1);
  await expect.poll(() => page.evaluate(() => store.status)).toBe("à jour");
  expect(Object.values(await page.evaluate(() => store.list("types")))[0].nom).toBe("Séance 2");
  await page.reload();
  await expect(page.locator(".types-list li")).toHaveCount(1);
});
});

test("carte Objectif 1500 m : écart, allure cible, équivalents et courbe", async ({page, context}) => {
  await fauxSupabase(context, {connecte: false});
  await context.addInitScript(([s, pb]) => { if(!localStorage.getItem("carnet-s")){ localStorage.setItem("carnet-s", JSON.stringify(s)); localStorage.setItem("carnet-pb", JSON.stringify(pb)); } }, EXEMPLE);
  const erreurs = surveiller(page);
  await page.setViewportSize({width: 390, height: 844});   // largeur de référence du CLAUDE.md
  await page.goto("./");
  await page.click("#tab-predictions");
  const c = page.locator("#predList .pred.obj");
  // bande du haut : 1500 x 1800 / 1908 = 1415 m à 30:00 (arrondi à 5 m), et le prochain test
  const g = page.locator("#goal");
  await expect(g).toContainText("31:48estimé1:48 à gagner");
  await expect(g).toContainText("À 30:00, tu en serais à 1 415 m sur 1 500.");
  await expect(g).toContainText("Prochain test : un 400 m chronométré");
  // le détail est replié : seuls l'écart, la date et le prochain test sont visibles
  await expect(c.locator("details.how-det")).not.toHaveAttribute("open", "");
  await expect(c.getByText("Riegel (ton 400 m)")).toBeHidden();
  // 400 m en 7:50 : T_1500 = 470 x (1500 / 400) ^ 1,06 = 1908 s (31:48), soit 1:48 à gagner sur 30:00
  await expect(c.locator(".best")).toHaveText("1:48à gagner");
  await expect(c).toContainText("Estimé 31:48");
  await expect(c).toContainText("2:00 /100 m");
  await expect(c).toContainText("200 m en 3:33");
  await expect(c).toContainText("400 m en 7:23");
  // CSS = (400 - 200) / (470 - 222) = 0,806 m/s, soit 2:04 /100 m, donc 1500 m ≈ 2:04 x 15 = 31:00
  await expect(c).toContainText("Riegel (ton 400 m)31:48");
  await expect(c).toContainText("Vitesse critique (2:04 /100 m × 15)31:00");
  // le 400 m est le plus ancien record utile : un seul point, pas encore de courbe
  await expect(c.locator("svg.chart")).toHaveCount(0);
  await expect(c).toContainText("La courbe de ton estimation apparaîtra");
  // un nouveau 400 m plus rapide aujourd'hui : 2 points, la courbe apparaît
  await page.evaluate(() => store.set("pb", "p5", {nage: "Crawl", dist: 400, bassin: 25, temps: 450, date: TODAY, note: ""}));
  await expect(c.locator("svg.chart")).toHaveCount(1);
  await expect(c.locator("svg.chart circle")).toHaveCount(2);
  // date probable : 2 tests de 400 m à 10 jours d'écart ne suffisent pas (il en faut 14)
  await expect(c.locator(".rep li", {hasText: "Date probable"})).toContainText("Il faut un 2ᵉ test");
  await expect(c).toContainText("Date probable : il faut un deuxième 400 m crawl chronométré en bassin 25 m");
  // un 400 m plus ancien (8:10 il y a 24 jours) : 3 tests sur 24 jours, progression mesurée
  await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 24); const p = n => String(n).padStart(2, "0");
    store.set("pb", "p6", {nage: "Crawl", dist: 400, bassin: 25, temps: 490, date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, note: ""}); });
  await expect(c.locator(".rep li", {hasText: "Date probable"})).toContainText(/Vers le \d+ \S+/);
  await expect(c).toContainText("d'après 3 tests de 400 m");
  await expect(c).toContainText("Fourchette : entre");
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(iw).toBe(390);
  expect(sw).toBeLessThanOrEqual(iw);
  expect(vraiesErreurs(erreurs, false)).toEqual([]);
});

test("rappel de test dans le Journal : date conseillée, saisie préremplie, disparaît une fois le chrono noté", async ({page, context}) => {
  await fauxSupabase(context, {connecte: false});
  await context.addInitScript(([s, pb]) => { if(!localStorage.getItem("carnet-s")){ localStorage.setItem("carnet-s", JSON.stringify(s)); localStorage.setItem("carnet-pb", JSON.stringify(pb)); } }, EXEMPLE);
  const erreurs = surveiller(page);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto("./");
  // dernier 400 m il y a 10 jours : conseillé 14 jours après, donc dans 4 jours ; le rappel s'affiche 7 jours avant
  const r = page.locator("#rappelWrap .rappel");
  await expect(r).toContainText("Test 400 m conseillé à partir du");
  await expect(r).toContainText("Crawl, bassin 25 m · repère objectif 7:23 · dernier le");
  await expect(page.locator("#goal")).toContainText("Prochain test : un 400 m chronométré, à partir du");
  // « Noter le chrono » ouvre Records avec 400 m, crawl, bassin 25 déjà choisis
  await r.getByRole("button", {name: "Noter le chrono"}).click();
  await expect(page.locator("#view-records")).toBeVisible();
  const f = page.locator("form[data-form=pb]");
  await expect(f.locator("[data-act=pbdist][data-v='400']")).toHaveAttribute("aria-pressed", "true");
  await expect(f.locator("[data-act=pbbassin][data-v='25']")).toHaveAttribute("aria-pressed", "true");
  await f.locator("[name=temps]").fill("7:40");
  await f.locator("button[type=submit]").click();
  // chrono noté aujourd'hui : prochain test dans 14 jours, rappel masqué
  await page.click("#tab-journal");
  await expect(page.locator("#journal .month").first()).toBeVisible();
  await expect(r).toHaveCount(0);
  // sans aucun chrono : un 400 m dès aujourd'hui
  await page.evaluate(() => { for(const id of Object.keys(pbs)) store.delete("pb", id); });
  await expect(r).toContainText("Test 400 m conseillé dès aujourd'hui");
  await expect(r).toContainText("pas encore de chrono sur cette distance");
  const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(sw).toBeLessThanOrEqual(iw);
  expect(vraiesErreurs(erreurs, false)).toEqual([]);
});

test("barre du bas : onglets à portée du pouce, « + » selon l'onglet, masquée pendant la saisie", async ({page, context}) => {
  await fauxSupabase(context, {connecte: false});
  await page.setViewportSize({width: 390, height: 844});
  await page.goto("./");
  const barre = page.locator(".tabbar");
  const b = await barre.boundingBox();
  expect(Math.round(b.y + b.height)).toBe(844);   // collée en bas de l'écran
  // depuis Totaux, le « + » ouvre la saisie d'une séance dans le Journal
  await page.click("#tab-totaux");
  await expect(page.locator("#fab")).toHaveAttribute("aria-label", "Noter une séance");
  await page.click("#fab");
  await expect(page.locator("#tab-journal")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("form[data-form=seance]")).toBeVisible();
  // clavier ouvert : la barre disparaît, puis revient
  await page.focus("form[data-form=seance] [name=dist]");
  await expect(barre).toBeHidden();
  await page.locator("form[data-form=seance] [name=dist]").blur();
  await expect(barre).toBeVisible();
  // dans Records, le « + » note un temps
  await page.click("#tab-records");
  await expect(page.locator("#fab")).toHaveAttribute("aria-label", "Noter un temps");
  await page.click("#fab");
  await expect(page.locator("#pbAddWrap form")).toBeVisible();
});

test("manifeste et balises d'installation", async ({page, request}) => {
  const m = await (await request.get("manifest.webmanifest")).json();
  expect(m.name).toBeTruthy();
  expect(m.short_name.length).toBeLessThanOrEqual(12);
  expect(m.start_url).toBeTruthy();
  expect(m.display).toBe("standalone");
  expect(m.background_color).toBeTruthy();
  expect(m.theme_color).toBeTruthy();
  expect(m.icons.map(i => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for(const i of m.icons) expect((await request.get(i.src)).ok()).toBe(true);

  await page.goto("./");
  const head = await page.evaluate(() => ({
    touch: document.querySelector("link[rel=apple-touch-icon]")?.getAttribute("href"),
    capable: document.querySelector("meta[name=apple-mobile-web-app-capable]")?.content,
    barre: document.querySelector("meta[name=apple-mobile-web-app-status-bar-style]")?.content,
    viewport: document.querySelector("meta[name=viewport]")?.content
  }));
  expect(head.capable).toBe("yes");
  expect(head.barre).toBeTruthy();
  expect(head.viewport).toContain("viewport-fit=cover");
  // apple-touch-icon : 180 x 180, sans canal alpha (type de couleur PNG 2 = RGB)
  const png = await (await request.get(head.touch)).body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20), png[25]]).toEqual([180, 180, 2]);
  // safe-area et persistance du stockage
  const css = await page.evaluate(() => [...document.styleSheets].flatMap(s => { try{ return [...s.cssRules].map(r => r.cssText); }catch(e){ return []; } }).join("\n"));
  expect(css).toContain("safe-area-inset-top");
  expect(css).toContain("safe-area-inset-bottom");
  expect(fs.readFileSync("store.js", "utf8")).toContain("navigator.storage.persist()");
});
