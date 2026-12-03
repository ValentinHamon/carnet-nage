"""Crée (ou remplace) le jeton secret du Raccourci « Nage Apple Watch -> Carnet ».

    python3 scripts/jeton_montre.py

Le jeton s'affiche une seule fois : le coller dans le Raccourci (action « Texte »), puis l'oublier.
Supabase ne garde que son empreinte SHA-256 (table jetons_import). Relancer le script invalide
l'ancien jeton : à faire si le Raccourci a été partagé ou le téléphone perdu.
Le jeton permet seulement d'ajouter une nage (fonction importer_montre) : ni lecture ni suppression.
"""
import hashlib
import secrets

from carnet import Supabase, lire_env


def main():
    env = lire_env()
    sb = Supabase(env)
    uid = sb.user_id(env["CARNET_EMAIL"])
    jeton = secrets.token_urlsafe(32)
    empreinte = hashlib.sha256(jeton.encode()).hexdigest()
    sb.requete("POST", "/rest/v1/jetons_import?on_conflict=user_id",
               [{"user_id": uid, "empreinte": empreinte}],
               {"Prefer": "resolution=merge-duplicates,return=minimal"})
    print("Jeton du Raccourci (à coller tel quel, il ne sera plus affiché) :\n")
    print("   " + jeton + "\n")
    print("L'ancien jeton, s'il y en avait un, ne marche plus.")


if __name__ == "__main__":
    main()
