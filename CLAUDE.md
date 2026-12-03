# Carnet de nage

PWA personnelle (un seul utilisateur, Valentin) pour noter ses séances de sport et ses records.
Elle s'utilise presque uniquement sur iPhone, depuis l'écran d'accueil. Interface en français.

## Données (ne jamais en perdre)
- Tables `seances` et `pb` (Supabase), avec un cache local pour le hors-ligne.
- Unités : `dist` est toujours en mètres, même pour la course et le vélo (5 km = 5000), et `duree`
  est en secondes.
- `sport` vaut Natation, Course, Vélo, Force, Autre ou Multi.
- Une séance `Multi` a les champs `segments` [{sport, dist, duree}] et `transitions` (s). Dans le
  journal, elle s'affiche comme une seule activité. Dans tous les totaux, chaque étape compte comme
  une séance de son sport : passer par `flat()`.
- Records (`pb`) : `nage` (Crawl, Brasse, Dos, Papillon, 4 nages, Course), `dist` (m), `bassin`
  (25 ou 50, null pour la course), `temps` (s), `date`, `note`. On compare deux records seulement
  s'ils ont la même nage, la même distance et le même bassin.
- Avant toute modification du schéma ou toute migration : faire un export JSON complet, puis
  utiliser le skill `migrer-donnees`.

## Objectif (fixé le 30/11/2026)
- Premier chiffre : nager 1500 m en moins de 30 min (allure moyenne sous 2:00 /100 m), sans date.
- Cap à plus long terme : un triathlon au CEPSUM (Université de Montréal) : piscine et piste de course
  sur place, mais pas encore de vélo avec une distance mesurable.
- Une nouvelle fonction doit accélérer la saisie ou servir cet objectif.

## Séances types
- Table `types` (`nom`, `sport` sans Multi, `dist` en m, `titre` = détail collé depuis la note de Valentin),
  section « Mes séances types » en bas du Journal. Seules ces séances sont proposées dans
  « Reprendre une séance type ». Ne jamais les déduire du journal : une séance faite peut différer.
- Indépendante de `seances` : la modifier ou la supprimer ne touche aucune séance, et elle n'entre
  dans aucun total.

## Règles
- JS vanilla, sans framework. Toute nouvelle dépendance doit être justifiée.
- À chaque déploiement, incrémenter la version du cache du service worker (skill `deployer`).
  Sinon l'iPhone garde l'ancienne version.
- Un seul mode d'affichage depuis le 02/12/2026 : photo du bassin en fond, cartes en verre fumé, textes clairs.
  Pas de mode clair. Tester à 390 px de large, avec l'encoche (safe-area), en vérifiant la lisibilité sur la photo.
- Afficher les durées au format « 1h15 » ou « 45 min », et les allures en m:ss.
- Écrire les formules en texte brut dans les réponses et les commentaires.

## Skills du projet
- `verifier-iphone` : vérifier qu'un changement marche en PWA sur iPhone.
- `deployer` : publier une nouvelle version sans casser le cache.
- `migrer-donnees` : modifier le schéma ou importer des données sans perte.
- `modele-prediction` : ajouter ou mettre à jour une prédiction (formule ou modèle entraîné en Python).
