"""Outils communs aux scripts du Carnet de nage (bibliothèque standard uniquement).

- lecture de .env (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CARNET_EMAIL)
- accès REST à Supabase avec la clé de service (jamais dans l'app, seulement sur le Mac)
- conversion document <-> ligne, identique à store.js
- flat() et invariants (nombre de séances, de records, totaux nagé / couru / vélo en m)
"""
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
SAUVEGARDES = RACINE / "sauvegardes"

# Mêmes colonnes que store.js (COLS) et que supabase/migrations/ (init, puis types)
COLS = {
    "seances": ["date", "sport", "dist", "duree", "effort", "nom", "titre", "note", "segments",
                "transitions", "preset", "source", "ext_id", "created"],
    "pb": ["nage", "dist", "bassin", "temps", "date", "note"],
    "types": ["nom", "sport", "dist", "titre", "created"],   # 20261130_types.sql
}


def lire_env():
    env = {}
    f = RACINE / ".env"
    if f.exists():
        for ligne in f.read_text(encoding="utf-8").splitlines():
            ligne = ligne.strip()
            if ligne and not ligne.startswith("#") and "=" in ligne:
                k, v = ligne.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    env.update({k: v for k, v in os.environ.items() if k.startswith(("SUPABASE_", "CARNET_"))})
    manque = [k for k in ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "CARNET_EMAIL") if not env.get(k)]
    if manque:
        raise SystemExit(f"Il manque dans .env : {', '.join(manque)}")
    return env


class Supabase:
    def __init__(self, env):
        self.url = env["SUPABASE_URL"].rstrip("/")
        self.cle = env["SUPABASE_SERVICE_ROLE_KEY"]

    def requete(self, methode, chemin, corps=None, entetes=None):
        h = {"apikey": self.cle, "Content-Type": "application/json", "Accept": "application/json"}
        if self.cle.startswith("eyJ"):  # ancienne clé JWT : aussi dans Authorization
            h["Authorization"] = "Bearer " + self.cle
        h.update(entetes or {})
        data = json.dumps(corps).encode() if corps is not None else None
        req = urllib.request.Request(self.url + chemin, data=data, method=methode, headers=h)
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                txt = r.read().decode()
                return json.loads(txt) if txt else None
        except urllib.error.HTTPError as e:
            raise SystemExit(f"Supabase a refusé {methode} {chemin} : {e.code} {e.read().decode()[:400]}")

    def user_id(self, email):
        page = 1
        while True:
            r = self.requete("GET", f"/auth/v1/admin/users?page={page}&per_page=200")
            users = r.get("users", []) if isinstance(r, dict) else r
            for u in users:
                if (u.get("email") or "").lower() == email.lower():
                    return u["id"]
            if len(users) < 200:
                raise SystemExit(f"Aucun compte Supabase pour {email}. Connecte-toi d'abord une fois dans l'app.")
            page += 1

    def lignes(self, table, uid, avec_supprimees=False):
        out, debut = [], 0
        while True:
            q = f"/rest/v1/{table}?user_id=eq.{uid}&order=id"
            if not avec_supprimees:
                q += "&deleted=eq.false"
            r = self.requete("GET", q, entetes={"Range": f"{debut}-{debut + 999}"})
            out += r
            if len(r) < 1000:
                return out
            debut += 1000

    def inserer(self, table, lignes):
        """Insère sans jamais écraser : une ligne déjà présente (même user_id, id) est ignorée."""
        for i in range(0, len(lignes), 500):
            self.requete("POST", f"/rest/v1/{table}?on_conflict=user_id,id", lignes[i:i + 500],
                         {"Prefer": "resolution=ignore-duplicates,return=minimal"})


def vers_ligne(coll, id_, doc, uid):
    ligne, extra = {"user_id": uid, "id": id_, "deleted": False}, {}
    for k, v in doc.items():
        if k in ("id", "updated", "user_id", "deleted"):
            continue
        (ligne if k in COLS[coll] else extra)[k] = v
    for k in COLS[coll]:
        ligne.setdefault(k, None)
    if coll == "seances":
        ligne["source"] = ligne["source"] or "manuel"
        ligne["created"] = ligne["created"] or datetime.now(timezone.utc).isoformat()
    ligne["extra"] = extra or None
    return ligne


def vers_doc(coll, ligne):
    doc = {k: ligne[k] for k in COLS[coll] if ligne.get(k) is not None}
    if coll == "seances" and doc.get("source") == "manuel":
        del doc["source"]
    if isinstance(ligne.get("extra"), dict):
        doc.update(ligne["extra"])
    return doc


def flat(seances):
    """Comme flat() dans index.html : une séance Multi compte comme une séance par étape."""
    out = []
    for id_, x in seances.items():
        if x.get("sport") == "Multi" and isinstance(x.get("segments"), list):
            for g in x["segments"]:
                out.append({"date": x.get("date"), "sport": g.get("sport"), "dist": g.get("dist"),
                            "duree": g.get("duree"), "effort": x.get("effort"), "parent": id_})
        else:
            out.append(x)
    return out


def invariants(seances, pbs):
    f = flat(seances)
    tot = lambda sport: sum(float(x.get("dist") or 0) for x in f if x.get("sport") == sport)
    return {"seances": len(seances), "records": len(pbs),
            "nage_m": tot("Natation"), "course_m": tot("Course"), "velo_m": tot("Vélo")}


def afficher(titre, inv):
    km = f"{inv['nage_m'] / 1000:.1f}".replace(".", ",")
    print(f"{titre} : {inv['seances']} séances, {inv['records']} temps de records, "
          f"{km} km nagés ({inv['nage_m']:.0f} m), {inv['course_m']:.0f} m courus, {inv['velo_m']:.0f} m à vélo")


def lire_export(chemin):
    d = json.loads(Path(chemin).read_text(encoding="utf-8"))
    if not isinstance(d.get("seances"), dict) or not isinstance(d.get("pb"), dict):
        raise SystemExit("Fichier inattendu : il faut un objet avec « seances » et « pb ».")
    return d


def horodatage():
    return datetime.now().strftime("%Y-%m-%d-%H%M")
