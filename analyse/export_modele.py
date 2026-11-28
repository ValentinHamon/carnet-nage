"""Entraîne un modèle et l'exporte vers modeles/<nom>.json pour predictions.js (skill modele-prediction).

    python3 analyse/export_modele.py [export.json]

Modèle de départ : allure séance de natation (s/100 m) selon la distance, l'effort et l'ancienneté.
Règles :
  - au moins 30 exemples pertinents, sinon on garde les formules et on le dit ;
  - validation temporelle : entraînement sur le passé, test sur les 4 dernières semaines ;
  - comparaison à une référence naïve (moyenne de l'entraînement) : un modèle qui ne la bat pas
    n'est pas exporté.
Format exporté (lu par predictions.predireLineaire) :
  {type: "lineaire", titre, unite, variables, moyennes, ecarts_types, coefficients, intercept,
   metriques: {mae_test, mae_reference, gain}, n_exemples, n_test, entraine_le}
"""
import json
import sys
from datetime import date, timedelta
from pathlib import Path

from lire_donnees import charger

RACINE = Path(__file__).resolve().parent.parent
MODELES = RACINE / "modeles"
SEUIL = 30
NOM, TITRE, UNITE = "allure_natation", "Allure séance attendue (natation)", "s/100 m"
VARIABLES = ["dist", "effort", "jours"]


def exemples(seances):
    nat = [x for x in seances if x.get("sport") == "Natation" and (x.get("dist") or 0) > 0
           and (x.get("duree") or 0) > 0 and (x.get("effort") or 0) > 0]
    if not nat:
        return []
    d0 = date.fromisoformat(str(nat[0]["date"]))
    return [{"date": str(x["date"]), "dist": float(x["dist"]), "effort": float(x["effort"]),
             "jours": (date.fromisoformat(str(x["date"])) - d0).days,
             "y": float(x["duree"]) / float(x["dist"]) * 100} for x in nat]


def main():
    seances, _ = charger(sys.argv[1] if len(sys.argv) > 1 else None)
    ex = exemples(seances)
    print(f"Exemples pertinents (natation avec distance, durée et effort) : {len(ex)}")
    if len(ex) < SEUIL:
        print(f"Moins de {SEUIL} exemples : pas d'entraînement. Les formules restent utilisées dans l'app.")
        return

    import numpy as np  # importés seulement quand il y a de quoi entraîner
    from sklearn.linear_model import Ridge
    from sklearn.metrics import mean_absolute_error

    coupure = (date.fromisoformat(ex[-1]["date"]) - timedelta(days=28)).isoformat()
    train = [e for e in ex if e["date"] <= coupure]
    test = [e for e in ex if e["date"] > coupure]
    if len(train) < SEUIL or len(test) < 3:
        print(f"Découpage temporel trop mince ({len(train)} pour entraîner, {len(test)} pour tester) : pas d'export.")
        return
    X = lambda l: np.array([[e[v] for v in VARIABLES] for e in l])
    y = lambda l: np.array([e["y"] for e in l])
    mu, sd = X(train).mean(0), X(train).std(0)
    sd[sd == 0] = 1
    m = Ridge(alpha=1.0).fit((X(train) - mu) / sd, y(train))
    mae = mean_absolute_error(y(test), m.predict((X(test) - mu) / sd))
    mae_ref = mean_absolute_error(y(test), np.full(len(test), y(train).mean()))
    print(f"MAE test : {mae:.1f} {UNITE} ; référence naïve (moyenne) : {mae_ref:.1f} {UNITE} ; "
          f"{len(train)} exemples d'entraînement, {len(test)} de test")
    if mae >= mae_ref:
        print("Le modèle ne bat pas la référence : il n'est pas exporté.")
        return
    MODELES.mkdir(exist_ok=True)
    (MODELES / f"{NOM}.json").write_text(json.dumps({
        "type": "lineaire", "titre": TITRE, "unite": UNITE, "variables": VARIABLES,
        "moyennes": mu.tolist(), "ecarts_types": sd.tolist(), "coefficients": m.coef_.tolist(),
        "intercept": float(m.intercept_),
        "metriques": {"mae_test": round(mae, 2), "mae_reference": round(mae_ref, 2), "gain": round(1 - mae / mae_ref, 3)},
        "n_exemples": len(train), "n_test": len(test), "entraine_le": date.today().isoformat()},
        ensure_ascii=False, indent=1), encoding="utf-8")
    index = MODELES / "index.json"
    noms = json.loads(index.read_text()) if index.exists() else []
    index.write_text(json.dumps(sorted(set(noms) | {NOM})))
    print(f"Exporté : modeles/{NOM}.json (gain de {1 - mae / mae_ref:.0%} sur la référence)")


if __name__ == "__main__":
    main()
