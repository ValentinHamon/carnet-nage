---
name: deployer
description: Publier une nouvelle version du Carnet de nage (PWA) en s'assurant que l'iPhone la reçoit bien. À utiliser à chaque mise en ligne.
---

# Déployer une nouvelle version

1. Lancer le skill `verifier-iphone`. Ne pas déployer s'il échoue.
   Faire relire par CodeRabbit (skill `code-review`) tout ce qui n'est pas encore publié :
   `coderabbit review --agent --base-commit <hash de origin/main>`, plus `--uncommitted` s'il reste des
   modifications. Corriger les remarques critical et major avant de déployer, et les autres si elles
   sont justes. Relancer la revue après correction, puis signaler à Valentin ce qui reste.
2. Incrémenter `CACHE_VERSION` dans `sw.js`, au format `carnet-vAAAAMMJJ-n`. Sans ça, l'iPhone continue
   à servir l'ancienne version depuis le cache.
3. Le service worker doit :
   - prendre le réseau d'abord pour `index.html`, avec repli sur le cache en hors-ligne ;
   - prendre le cache d'abord pour les icônes et les polices ;
   - ne jamais mettre en cache les appels à Supabase ;
   - supprimer les anciens caches dans `activate`.
4. Quand une nouvelle version est disponible, l'app affiche « Nouvelle version disponible :
   toucher pour mettre à jour ». Pas de rechargement forcé pendant une saisie.
5. Commiter avec un message court en français (« Ajoute X », « Corrige Y »), puis pousser sur la
   branche de déploiement.
6. Vérifier que l'URL publiée renvoie la nouvelle `CACHE_VERSION`
   (`curl -s <url>/sw.js | grep CACHE_VERSION`).
7. Dire à Valentin, en une phrase, ce qui a changé. Ajouter qu'il doit ouvrir l'app une fois en ligne
   pour recevoir la mise à jour.

Ne jamais commiter de clé de service Supabase : seule la clé « anon » publique va dans le code, et la
protection des données repose sur RLS.
