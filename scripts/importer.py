"""Importe un export JSON du Carnet de nage dans Supabase, sans rien écraser ni supprimer.

    python3 scripts/importer.py [sauvegardes/carnet-donnees.json] [--essai] [--forcer]

Étapes (skill migrer-donnees) :
 1. sauvegarde complète des tables dans sauvegardes/AAAA-MM-JJ-HHMM.json ;
 2. invariants avant (serveur et fichier) ;
 3. insertion des seules lignes nouvelles. Les identifiants déjà présents sont ignorés. Les doublons
    probables (même date, même sport, distance à 5 % près, durée à 2 min près) sont listés et ne sont
    pas importés, sauf avec --forcer ;
 4. invariants après, comparés à l'attendu. Un écart arrête tout et indique comment revenir en arrière.
--essai : n'écrit rien dans Supabase.
"""
import json
import sys

from carnet import (SAUVEGARDES, Supabase, afficher, horodatage, invariants, lire_env, lire_export,
                    vers_doc, vers_ligne)


def proche(a, b, tol_rel=None, tol_abs=None):
    if a is None or b is None:
        return a is None and b is None
    a, b = float(a), float(b)
    if tol_rel is not None:
        return abs(a - b) <= tol_rel * max(a, b)
    return abs(a - b) <= tol_abs


def doublon_seance(x, y):
    return (str(x.get("date")) == str(y.get("date")) and x.get("sport") == y.get("sport")
            and proche(x.get("dist"), y.get("dist"), tol_rel=0.05)
            and proche(x.get("duree"), y.get("duree"), tol_abs=120))


def doublon_pb(x, y):
    return all(x.get(k) == y.get(k) for k in ("nage", "dist", "bassin")) and str(x.get("date")) == str(y.get("date")) \
        and proche(x.get("temps"), y.get("temps"), tol_abs=0.005)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    essai, forcer = "--essai" in sys.argv, "--forcer" in sys.argv
    chemin = args[0] if args else str(SAUVEGARDES / "carnet-donnees.json")
    env = lire_env()
    sb = Supabase(env)
    uid = sb.user_id(env["CARNET_EMAIL"])
    fichier = lire_export(chemin)

    # 1. sauvegarde
    brut = {t: sb.lignes(t, uid, avec_supprimees=True) for t in ("seances", "pb")}
    SAUVEGARDES.mkdir(exist_ok=True)
    stamp = horodatage()
    sauvegarde = SAUVEGARDES / f"{stamp}.json"
    sauvegarde.write_text(json.dumps({"exporte_le": stamp, "source": "Supabase (avant import)", "lignes": brut},
                                     ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Sauvegarde : {sauvegarde.relative_to(SAUVEGARDES.parent)}")

    # 2. invariants avant
    actifs = {t: {r["id"]: vers_doc(t, r) for r in brut[t] if not r["deleted"]} for t in ("seances", "pb")}
    tous_ids = {t: {r["id"] for r in brut[t]} for t in ("seances", "pb")}
    avant = invariants(actifs["seances"], actifs["pb"])
    afficher("Serveur avant", avant)
    afficher("Fichier      ", invariants(fichier["seances"], fichier["pb"]))

    # 3. tri : nouveau / déjà présent / doublon probable
    a_inserer = {"seances": {}, "pb": {}}
    deja, doublons = 0, []
    for t, test in (("seances", doublon_seance), ("pb", doublon_pb)):
        for id_, doc in fichier[t].items():
            if id_ in tous_ids[t]:
                deja += 1
                continue
            sim = next((i for i, y in actifs[t].items() if test(doc, y)), None)
            if sim and not forcer:
                doublons.append((t, id_, sim, doc))
                continue
            a_inserer[t][id_] = doc
    n_new = sum(len(v) for v in a_inserer.values())
    print(f"À importer : {len(a_inserer['seances'])} séances, {len(a_inserer['pb'])} records. "
          f"Déjà présents (même identifiant) : {deja}. Doublons probables écartés : {len(doublons)}.")
    for t, id_, sim, doc in doublons:
        print(f"  doublon probable [{t}] {id_} ressemble à {sim} : {json.dumps(doc, ensure_ascii=False)}")
    if doublons:
        print("  -> relance avec --forcer pour les importer quand même.")
    if essai or not n_new:
        print("Essai : rien n'a été écrit." if essai else "Rien à importer.")
        return

    for t in ("seances", "pb"):
        sb.inserer(t, [vers_ligne(t, i, d, uid) for i, d in a_inserer[t].items()])
    journal = SAUVEGARDES / f"{stamp}-import-ids.json"
    journal.write_text(json.dumps({t: list(v) for t, v in a_inserer.items()}, indent=1), encoding="utf-8")

    # 4. invariants après
    apres_actifs = {t: {r["id"]: vers_doc(t, r) for r in sb.lignes(t, uid)} for t in ("seances", "pb")}
    apres = invariants(apres_actifs["seances"], apres_actifs["pb"])
    ajout = invariants(a_inserer["seances"], a_inserer["pb"])
    attendu = {k: avant[k] + ajout[k] for k in avant}
    afficher("Serveur après", apres)
    ecarts = {k: (attendu[k], apres[k]) for k in attendu if abs(attendu[k] - apres[k]) > 1e-6}
    if ecarts:
        print(f"ÉCART avec l'attendu : {ecarts}")
        print(f"Les identifiants insérés sont dans {journal.name} ; la sauvegarde d'avant est {sauvegarde.name}.")
        raise SystemExit(1)
    print("Invariants vérifiés : avant + import = après.")


if __name__ == "__main__":
    main()
