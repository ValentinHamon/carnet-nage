"""Charge les données du Carnet de nage pour l'analyse.

    python3 analyse/lire_donnees.py                 # depuis Supabase (clé de service dans .env)
    python3 analyse/lire_donnees.py export.json     # depuis un export JSON de l'app

Écrit analyse/donnees/seances.csv (une ligne par séance, Multi éclatée en étapes via flat())
et analyse/donnees/pb.csv. Le dossier analyse/donnees/ n'est jamais commité.

Depuis un notebook :
    from lire_donnees import charger
    seances, pb = charger()          # listes de dicts ; pd.DataFrame(seances) si pandas est installé
"""
import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from carnet import Supabase, flat, lire_env, lire_export, vers_doc  # noqa: E402

DONNEES = Path(__file__).resolve().parent / "donnees"


def charger(chemin=None):
    """Renvoie (séances aplaties, records), avec les mêmes champs et unités que l'app (m, s)."""
    if chemin:
        d = lire_export(chemin)
        docs = {"seances": d["seances"], "pb": d["pb"]}
    else:
        env = lire_env()
        sb = Supabase(env)
        uid = sb.user_id(env["CARNET_EMAIL"])
        docs = {t: {r["id"]: vers_doc(t, r) for r in sb.lignes(t, uid)} for t in ("seances", "pb")}
    seances = []
    for id_, x in docs["seances"].items():
        if x.get("sport") == "Multi":
            continue
        seances.append({"id": id_, **x})
    for e in flat({k: v for k, v in docs["seances"].items() if v.get("sport") == "Multi"}):
        seances.append({"id": f"{e['parent']}:{e['sport']}", **e})
    pb = [{"id": i, **x} for i, x in docs["pb"].items()]
    seances.sort(key=lambda x: x.get("date") or "")
    pb.sort(key=lambda x: x.get("date") or "")
    return seances, pb


def ecrire_csv(nom, lignes, colonnes):
    DONNEES.mkdir(exist_ok=True)
    with open(DONNEES / nom, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=colonnes, extrasaction="ignore")
        w.writeheader()
        w.writerows(lignes)


if __name__ == "__main__":
    seances, pb = charger(sys.argv[1] if len(sys.argv) > 1 else None)
    ecrire_csv("seances.csv", seances, ["id", "date", "sport", "dist", "duree", "effort", "nom", "titre", "parent", "source"])
    ecrire_csv("pb.csv", pb, ["id", "date", "nage", "dist", "bassin", "temps", "note"])
    print(f"{len(seances)} séances (Multi éclatées) et {len(pb)} records écrits dans {DONNEES.relative_to(Path.cwd()) if DONNEES.is_relative_to(Path.cwd()) else DONNEES}")
