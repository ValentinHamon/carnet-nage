// predictions.js : calcul des prédictions du Carnet de nage (skill modele-prediction).
// Fonctions pures, sans accès aux données : l'app leur passe les records et la liste flat().
// Unités : distances en m, temps et durées en s.
//
// Formules (texte brut) :
//   Riegel :            T_1500 = T_d x (1500 / d) ^ 1,06      (d = 400 m de préférence)
//   Vitesse critique :  CSS (m/s) = (400 - 200) / (T_400 - T_200) ; allure CSS /100 m = 100 / CSS
//   Charge séance :     charge = effort x durée (min)
//   Ratio de charge :   ratio = charge des 7 derniers jours / (charge des 28 derniers jours / 4)
//   Objectif 1500 m :   écart = T_1500 estimé - temps cible ; allure cible /100 m = temps cible / 15
//   Équivalent :        T_d = temps cible x (d / 1500) ^ 1,06   (Riegel inversé : le record sur d qui « vaut » la cible)
//   Date probable :     jours = (T_1500 estimé - temps cible) / progression ; progression = - pente de T_1500 au fil des tests (même distance, même bassin)
//
// Modèles entraînés (analyse/export_modele.py -> modeles/<nom>.json) : modèle linéaire sur
// variables normalisées, prediction = intercept + somme(coef_i x (x_i - moyenne_i) / ecart_type_i).
(function(){
  "use strict";
  const RIEGEL = 1.06, RIEGEL_MIN = 1.04, RIEGEL_MAX = 1.08;
  const JOUR = 86400000;
  const isoJ = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const ilYa = (n, auj) => { const d = new Date(auj + "T12:00:00"); d.setDate(d.getDate() - n); return isoJ(d); };

  // meilleur temps par (nage, distance, bassin) : on ne compare que des records comparables
  function meilleurs(pbs){
    const m = new Map();
    for(const x of Object.values(pbs)){
      if(!(x.temps > 0)) continue;
      const k = `${x.nage}|${x.dist}|${x.bassin ?? ""}`, cur = m.get(k);
      if(!cur || x.temps < cur.temps) m.set(k, {...x, n: (cur ? cur.n : 0) + 1});
      else cur.n++;
    }
    return [...m.values()];
  }

  // Temps estimé sur 1500 m : depuis le 400 m si possible, sinon depuis le plus long record d'au moins 200 m
  function temps1500(pbs, nage = "Crawl"){
    const parBassin = {};
    for(const r of meilleurs(pbs)) if(r.nage === nage && r.dist >= 200 && r.dist < 1500) (parBassin[r.bassin] ||= []).push(r);
    const choix = Object.values(parBassin).map(l => l.find(r => r.dist === 400) || l.sort((a, b) => b.dist - a.dist)[0]);
    if(!choix.length) return {ok: false, manque: `un temps sur 400 m ${nage.toLowerCase()} (ou au moins 200 m)`};
    choix.sort((a, b) => (b.dist === 400) - (a.dist === 400) || b.dist - a.dist || (b.bassin === 25) - (a.bassin === 25));
    const r = choix[0], f = e => r.temps * Math.pow(1500 / r.dist, e);
    return {ok: true, valeur: f(RIEGEL), bas: f(RIEGEL_MIN), haut: f(RIEGEL_MAX), base: r, depuis400: r.dist === 400, n: 1};
  }

  // Vitesse critique (CSS) : 200 et 400 m de même nage et même bassin
  function css(pbs, nage = "Crawl"){
    const best = meilleurs(pbs).filter(r => r.nage === nage);
    const paires = [25, 50].map(b => [best.find(r => r.dist === 200 && r.bassin === b), best.find(r => r.dist === 400 && r.bassin === b)]).filter(([a, c]) => a && c);
    if(!paires.length){
      const a200 = best.find(r => r.dist === 200), a400 = best.find(r => r.dist === 400);
      return {ok: false, manque: !a400 ? `un temps sur 400 m ${nage.toLowerCase()}${a200 ? ` en bassin de ${a200.bassin} m` : ""}`
        : !a200 ? `un temps sur 200 m ${nage.toLowerCase()} en bassin de ${a400.bassin} m` : "un 200 m et un 400 m dans le même bassin"};
    }
    const [t200, t400] = paires[0];
    if(!(t400.temps > t200.temps)) return {ok: false, manque: "un 400 m plus lent que le 200 m (vérifie les temps)"};
    const v = (400 - 200) / (t400.temps - t200.temps);
    // fourchette : 1 s d'erreur de chronométrage sur chaque temps
    const allure = s => 100 * s / 200;
    return {ok: true, vitesse: v, allure: 100 / v, bas: allure(t400.temps - t200.temps - 2), haut: allure(t400.temps - t200.temps + 2), t200, t400, n: 2};
  }

  // Ratio de charge aiguë / chronique, avec la liste flat() (une étape de Multi compte comme une séance)
  function ratioCharge(liste, aujourdHui){
    const auj = aujourdHui || isoJ(new Date());
    const dates = liste.map(x => x.date).filter(Boolean).sort();
    if(!dates.length) return {ok: false, manque: "des séances notées"};
    const jours = Math.round((new Date(auj) - new Date(dates[0])) / JOUR) + 1;
    if(jours < 28) return {ok: false, manque: `4 semaines de données (il y en a ${Math.floor(jours / 7)})`, jours};
    const d7 = ilYa(6, auj), d28 = ilYa(27, auj);
    const fen = liste.filter(x => x.date >= d28 && x.date <= auj);
    const avec = fen.filter(x => x.effort > 0 && x.duree > 0), sans = fen.length - avec.length;
    const charge = x => x.effort * x.duree / 60;
    const c7 = avec.filter(x => x.date >= d7).reduce((a, x) => a + charge(x), 0);
    const c28 = avec.reduce((a, x) => a + charge(x), 0);
    if(!c28) return {ok: false, manque: "un effort ressenti sur les séances des 4 dernières semaines"};
    const ratio = c7 / (c28 / 4);
    return {ok: true, ratio, c7, chronique: c28 / 4, n: avec.length, sansEffort: sans, alerte: ratio > 1.3};
  }

  // Objectif sur 1500 m : écart entre l'estimation de Riegel et le temps cible, et records équivalents
  function objectif1500(pbs, cible, nage = "Crawl"){
    const t = temps1500(pbs, nage);
    const equiv = d => cible * Math.pow(d / 1500, RIEGEL);
    const best = meilleurs(pbs).filter(r => r.nage === nage);
    const bassin = t.ok ? t.base.bassin : (best.find(r => r.bassin === 25) ? 25 : best.length ? best[0].bassin : 25);
    const reperes = [200, 400].map(d => ({dist: d, cible: equiv(d), record: best.find(r => r.dist === d && r.bassin === bassin) || null}));
    if(!t.ok) return {ok: false, manque: t.manque, cible, allureCible: cible / 15, reperes};
    const ecart = t.valeur - cible;
    // atteint : même l'estimation la plus prudente passe ; à portée : la cible est dans la fourchette
    const etat = t.haut <= cible ? "atteint" : t.bas <= cible ? "portee" : "loin";
    return {ok: true, cible, estimation: t, ecart, etat, allureCible: cible / 15, allureEstimee: t.valeur / 15,
      gainPar100: ecart / 15, reperes, bassin, n: t.n};
  }

  // Estimation du 1500 m telle qu'elle était à chaque date de record : la courbe de progression
  function historique1500(pbs, nage = "Crawl"){
    const liste = Object.values(pbs).filter(x => x && x.date && x.temps > 0);
    const dates = [...new Set(liste.map(x => x.date))].sort(), out = [];
    for(const d of dates){
      const t = temps1500(liste.filter(x => x.date <= d), nage);
      if(!t.ok) continue;
      const prec = out[out.length - 1];
      if(prec && Math.abs(prec.valeur - t.valeur) < 0.5) continue;   // aucun record utile ce jour-là
      out.push({date: d, valeur: t.valeur, bas: t.bas, haut: t.haut, base: t.base});
    }
    return out;
  }

  // Date probable de l'objectif : tendance linéaire des tests sur la même distance et dans le même bassin
  // que la base de l'estimation (en général le 400 m). Chaque test donne T_1500 = T_d x (1500 / d) ^ 1,06.
  //   progression (s/jour) = - pente de la droite des moindres carrés (jours, T_1500)
  //   jours restants = (T_1500 estimé - temps cible) / progression, comptés depuis le dernier test
  // Fourchette : exposants 1,04 et 1,08 et, à partir de 3 tests, progression ± 1 erreur-type.
  // Une droite est optimiste : la progression ralentit en général à l'approche d'une limite.
  const ECART_MIN = 14, HORIZON = 365;
  function date1500(pbs, cible, aujourdHui, nage = "Crawl"){
    const auj = aujourdHui || isoJ(new Date());
    const t = temps1500(pbs, nage);
    if(!t.ok) return {ok: false, manque: t.manque};
    const {dist: d, bassin: b} = t.base, k = Math.pow(1500 / d, RIEGEL);
    const parDate = new Map();   // un point par jour : le meilleur test du jour
    for(const x of Object.values(pbs)) if(x && x.nage === nage && x.dist === d && (x.bassin ?? null) === (b ?? null) && x.temps > 0 && x.date)
      parDate.set(x.date, Math.min(parDate.get(x.date) ?? Infinity, x.temps));
    const pts = [...parDate].sort(([a], [c]) => a < c ? -1 : 1).map(([date, temps]) => ({date, temps, j: Date.parse(date) / JOUR, t1500: temps * k}));
    const base = {base: t.base, n: pts.length, valeur: t.valeur};
    const premier = pts[0], dernier = pts[pts.length - 1];
    if(pts.length < 2 || dernier.j - premier.j < ECART_MIN){
      const des = isoJ(new Date(Date.parse(premier.date) + ECART_MIN * JOUR + 12 * 3600000));
      return {ok: false, ...base, des, manque: `un deuxième ${d} m ${nage.toLowerCase()} chronométré en bassin ${b} m`};
    }
    const n = pts.length, mj = pts.reduce((a, p) => a + p.j, 0) / n, mt = pts.reduce((a, p) => a + p.t1500, 0) / n;
    const sxx = pts.reduce((a, p) => a + (p.j - mj) ** 2, 0);
    const pente = pts.reduce((a, p) => a + (p.j - mj) * (p.t1500 - mt), 0) / sxx;
    let se = 0;
    if(n >= 3){ const sse = pts.reduce((a, p) => a + (p.t1500 - (mt + pente * (p.j - mj))) ** 2, 0); se = Math.sqrt(sse / (n - 2) / sxx); }
    const prog = -pente;   // s gagnées par jour sur l'estimation du 1500 m
    const res = {...base, ok: true, progression: prog * 7, erreur: se * 7, dernier: dernier.date, auj, premier: premier.date};
    if(t.haut <= cible) return {...res, etat: "atteint"};
    if(!(prog > 0)) return {...res, etat: "stagne"};
    // date à laquelle une estimation (valeur, bas ou haut) passe sous la cible, au rythme r (s/jour)
    const quand = (v, r) => {
      if(v <= cible) return auj;
      if(!(r > 0)) return null;
      const j = (v - cible) / r; if(j > HORIZON) return null;
      const dt = new Date(Date.parse(dernier.date) + Math.ceil(j) * JOUR + 12 * 3600000), iso = isoJ(dt);
      return iso < auj ? auj : iso;
    };
    const date = quand(t.valeur, prog);
    return {...res, etat: date ? "date" : "lointain", date, tot: quand(t.bas, prog + se), tard: quand(t.haut, prog - se)};
  }

  // ---- modèles entraînés en Python (modeles/<nom>.json)
  const modeles = {};
  async function chargerModeles(){
    try{
      const r = await fetch("modeles/index.json", {cache: "no-cache"}); if(!r.ok) return modeles;
      for(const nom of await r.json()){
        const m = await (await fetch(`modeles/${nom}.json`, {cache: "no-cache"})).json();
        if(m && m.type === "lineaire") modeles[nom] = m;
      }
    }catch(e){ /* hors ligne ou pas encore de modèle : les formules suffisent */ }
    return modeles;
  }
  function predireLineaire(m, x){
    let y = m.intercept;
    m.variables.forEach((v, i) => { y += m.coefficients[i] * ((x[v] - m.moyennes[i]) / (m.ecarts_types[i] || 1)); });
    const e = m.metriques && m.metriques.mae_test || 0;
    return {valeur: y, bas: y - e, haut: y + e, n: m.n_exemples};
  }

  window.predictions = {temps1500, css, ratioCharge, objectif1500, historique1500, date1500, meilleurs, chargerModeles, predireLineaire, modeles,
    constantes: {RIEGEL, RIEGEL_MIN, RIEGEL_MAX}};
})();
