"""Affiche les invariants du Carnet de nage, calculés avec flat().

    python3 scripts/compteurs.py                  # depuis Supabase (clé de service dans .env)
    python3 scripts/compteurs.py export.json      # depuis un export JSON de l'app
    python3 scripts/compteurs.py --attendu 27 6 48900   # échoue si séances / records / mètres nagés diffèrent
"""
import sys

from carnet import Supabase, afficher, invariants, lire_env, lire_export, vers_doc


def main():
    args = sys.argv[1:]
    attendu = None
    if "--attendu" in args:
        i = args.index("--attendu")
        attendu = tuple(float(x) for x in args[i + 1:i + 4])
        args = args[:i] + args[i + 4:]
    if args:
        d = lire_export(args[0])
        inv, src = invariants(d["seances"], d["pb"]), args[0]
    else:
        env = lire_env()
        sb = Supabase(env)
        uid = sb.user_id(env["CARNET_EMAIL"])
        docs = {t: {r["id"]: vers_doc(t, r) for r in sb.lignes(t, uid)} for t in ("seances", "pb")}
        inv, src = invariants(docs["seances"], docs["pb"]), "Supabase"
    afficher(src, inv)
    if attendu:
        obtenu = (inv["seances"], inv["records"], inv["nage_m"])
        if any(abs(a - b) > 1e-6 for a, b in zip(attendu, obtenu)):
            raise SystemExit(f"ÉCART : attendu {attendu}, obtenu {obtenu}")
        print("OK : conforme à l'attendu.")


if __name__ == "__main__":
    main()
