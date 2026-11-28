# Carnet de nage : passage en app iPhone + Mac (PWA)

## Étape 0, avant tout
Déplace le contenu du dossier `skills-a-installer/` vers `.claude/skills/` (un sous-dossier par skill, chacun
avec son `SKILL.md`), puis supprime `skills-a-installer/`. Lis ensuite `CLAUDE.md`.

## Contexte
- `carnet-actuel.html` : l'app actuelle, une page unique en JS vanilla qui tournait comme artifact sur claude.ai.
  Elle lit et écrit ses données via `window.claude.use("db")`, avec deux collections : `seances` et `pb`.
  En dehors de claude.ai, cet objet n'existe pas.
- `carnet-donnees.json` : export complet des données au 28/11/2026 (27 séances, 6 temps de records).
  Garde les mêmes champs et les mêmes identifiants.
- Utilisateur unique : moi, presque uniquement sur iPhone (Safari, depuis l'écran d'accueil).
- Lis d'abord `CLAUDE.md` et les skills de `.claude/skills/` : ils fixent les règles du projet.
- Sports : Natation, Course, Vélo, Force, Autre, et « Multi » (multisport). Une séance Multi a un tableau
  `segments` [{sport, dist (m), duree (s)}] et un champ `transitions` (s). Elle s'affiche comme une seule
  activité dans le journal, mais chaque étape compte comme une séance de son sport dans tous les totaux
  (fonction `flat()`). Garde ce comportement.

## Objectif de cette étape
Garder exactement l'interface et les fonctions actuelles, mais :
1. Ouvrir l'app sans passer par claude.ai, avec une icône sur l'écran d'accueil de l'iPhone.
2. Ne jamais perdre de données : Supabase sert de sauvegarde, et c'est aussi la source que je lirai
   depuis Python sur mon Mac pour les modèles de prédiction.
3. Préparer l'ajout de prédictions.

## Étapes, dans l'ordre
1. Crée un dépôt git `carnet-nage` et copie `carnet-actuel.html` en `index.html`, sans modifier son interface.
2. Isole tout accès aux données dans un module `store.js` (get, list, set, delete, subscribe).
   Remplace les appels à `window.claude.use("db")` par ce module.
3. Synchronisation : utilise Supabase en offre gratuite, avec deux tables `seances` et `pb`, l'authentification
   par lien e-mail et une règle RLS qui limite chaque ligne à son propriétaire. Garde le cache local existant
   (localStorage ou IndexedDB) pour que l'app s'ouvre et enregistre hors ligne, puis se resynchronise.
   Si tu proposes une autre solution gratuite, explique pourquoi avant de l'utiliser.
4. Écris un script d'import qui charge `carnet-donnees.json` dans Supabase. Vérifie ensuite qu'on retrouve
   27 séances, 6 temps et 48,9 km nagés au total.
5. Ajoute des boutons « Exporter mes données (JSON) » et « Importer » dans l'app : Safari peut vider le
   stockage d'une PWA, donc cette sauvegarde reste indispensable.
6. Rends l'app installable en PWA : `manifest.webmanifest`, icônes (192, 512 et apple-touch-icon 180),
   `service worker` pour le hors-ligne, et `theme-color`.
7. Vérifie avec le skill `verifier-iphone`, puis déploie avec le skill `deployer` (GitHub Pages ou
   Cloudflare Pages, gratuit). Donne-moi le lien et les étapes pour « Ajouter à l'écran d'accueil ».
8. Ajoute un 4e onglet « Prédictions » avec le skill `modele-prediction`, en commençant par les formules
   (temps estimé sur 1500 m, allure CSS, ratio de charge). Prépare aussi le dossier `analyse/` pour
   entraîner des modèles plus tard.

## Hors périmètre pour l'instant
- App native Swift et App Store.
- Import automatique depuis l'Apple Watch. Une PWA ne peut pas lire Santé (HealthKit).
  Plus tard, je testerai un Raccourci iOS qui lit les entraînements de natation et les envoie à Supabase.
  Ne fais rien là-dessus maintenant, mais garde un schéma de données compatible
  (champ `source` = "manuel" | "montre", et un identifiant d'entraînement facultatif).

## Contraintes
- Coût : 0 € (pas de compte Apple Developer).
- Pas de framework lourd. Le JS vanilla actuel convient. Un bundler ne se justifie que s'il apporte
  quelque chose de précis.
- Interface en français, identique à l'actuelle.
