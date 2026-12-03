# Raccourci « Nage Apple Watch → Carnet »

À la fin d'une nage avec l'Apple Watch, la séance arrive seule dans le Journal, marquée « montre » et
« effort ? ». Il reste à ouvrir la séance pour noter l'effort (et une note si besoin).

Comment ça marche : Raccourcis ne sait pas lire un entraînement entier, mais il lit les échantillons
« Distance de nage » que la montre enregistre pendant la nage.
- distance = somme des échantillons du jour ;
- durée = du début du premier échantillon à la fin du dernier ;
- une séance par jour de nage. Relancer le raccourci le même jour ne crée pas de doublon :
  il complète la séance si la montre n'avait pas fini de synchroniser (tant que l'effort n'est pas noté).

Limites :
- une seule nage par jour : le raccourci additionne toute la nage du jour et ne distingue pas deux
  nages. Pour une deuxième nage le même jour : si l'effort de la première est déjà noté, rien ne change
  (`deja`) ; sinon les deux sont fusionnées avec le temps de pause entre elles (ou refusées si plus de
  4 h les séparent : « plusieurs nages aujourd'hui »). Dans tous les cas, noter la deuxième à la main
  et corriger la première si besoin ;
- iOS bloque l'accès à Santé quand l'iPhone est verrouillé. Si l'iPhone est verrouillé dans le casier
  à la fin de la nage, l'automatisation ne trouve rien et l'affiche en notification : lance alors le
  raccourci à la main une fois l'iPhone déverrouillé, le même jour ;
- une nage qui finit dans la dernière minute avant minuit n'est pas trouvée (sans objet au CEPSUM,
  fermé bien avant) : la noter à la main ;
- la course et le vélo restent à noter à la main.

## 1. Une fois, sur le Mac : créer le jeton

```
python3 scripts/jeton_montre.py
```

Copier le jeton affiché (il ne sera plus montré). Il permet seulement d'ajouter une nage : il ne lit,
ne modifie et ne supprime rien. Relancer le script le remplace (par exemple si le téléphone est perdu).

## 2. Le raccourci, sur l'iPhone

App Raccourcis > « + » > nommer « Nage → Carnet ». Ajouter dans l'ordre :

1. **Attendre** : 60 secondes (le temps que la montre synchronise).
2. **Rechercher des échantillons Santé** : Type = Distance de nage ; filtre « Date de début est
   aujourd'hui » ; Trier par Date de début, Le plus ancien d'abord ; Unité = m (si l'option est proposée).
3. **Si** « Échantillons santé » *n'a aucune valeur* : **Afficher la notification** « Carnet : aucune
   nage trouvée. Si l'iPhone était verrouillé, relance le raccourci. », puis **Arrêter ce raccourci**.
   Fin si.
4. **Obtenir l'élément de la liste** : Premier élément de « Échantillons santé ».
   **Obtenir les détails des échantillons Santé** : Date de début. **Formater la date** : ISO 8601,
   avec l'heure. **Définir la variable** `debut`.
5. **Obtenir l'élément de la liste** : Dernier élément de « Échantillons santé ».
   **Obtenir les détails** : Date de fin. **Formater la date** : ISO 8601, avec l'heure.
   **Définir la variable** `fin`.
6. **Obtenir les détails des échantillons Santé** : Valeur, sur « Échantillons santé ».
   **Calculer les statistiques** : Somme. **Définir la variable** `dist`.
7. **Obtenir le contenu de l'URL** :
   - URL : `https://fdwxxlrveganfnidomve.supabase.co/rest/v1/rpc/importer_montre`
   - Méthode : POST
   - En-têtes : `apikey` = `sb_publishable_oAsF6mPM95W-CtSF-K0nVw_15o93mr7` (la clé publique de
     config.js) ; `Content-Type` = `application/json`
   - Corps de la requête : JSON, avec 4 champs :
     `jeton` (Texte : le jeton de l'étape 1), `debut` (Texte : variable debut),
     `fin` (Texte : variable fin), `dist` (Nombre : variable dist)
8. **Afficher la notification** : « Carnet : » suivi du « Contenu de l'URL ».

Tester : lancer le raccourci un jour où tu as nagé. La notification doit contenir `"statut":"ajoutee"`
(ou `"deja"` la deuxième fois), et la séance apparaît dans le Journal.

Si la distance est environ 9 % trop grande (1640 au lieu de 1500), Santé compte en yards : régler
l'unité en mètres à l'étape 2 ou la longueur du bassin en mètres sur la montre, ou multiplier par 0,9144
à l'étape 6.

## 3. L'automatisation

Raccourcis > Automatisation > « + » > **Entraînement Apple Watch** > **Se termine** > **Tous les sports
aquatiques** > **Exécuter immédiatement** > choisir « Nage → Carnet ».

Si l'automatisation ne part pas ou ne trouve rien (iPhone verrouillé), lancer le raccourci à la main,
iPhone déverrouillé, le même jour avant minuit.

## Réponses possibles

- `statut: ajoutee` : nouvelle séance ; `completee` : séance du jour complétée ; `deja` : rien à faire
  (séance du jour déjà complète, effort déjà noté ou séance supprimée).
- `jeton inconnu` : jeton mal copié ou remplacé, refaire l'étape 1.
- `nage invalide` : moins de 25 m, moins d'une minute ou plus de 4 h : vérifier les étapes 4 à 6.
- `plusieurs nages aujourd'hui` : la première nage du jour est déjà là ; noter la suivante à la main.
- Doublon : si tu avais déjà noté la nage à la main, le Journal affiche « doublon ? » ; ouvre la séance
  et supprime l'une des deux.
