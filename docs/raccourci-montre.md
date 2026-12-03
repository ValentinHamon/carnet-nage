# Raccourci « Nage Apple Watch → Carnet »

À la fin d'une nage avec l'Apple Watch, la séance arrive seule dans le Journal, marquée « montre » et
« effort ? ». Il reste à ouvrir la séance pour noter l'effort (et une note si besoin).

Comment ça marche : Raccourcis ne sait pas lire un entraînement entier, mais il lit les échantillons
« Distance de nage » que la montre enregistre pendant la nage.
- distance = somme des échantillons du jour ;
- durée = du début du premier échantillon à la fin du dernier, soit le « temps écoulé » de Forme,
  pauses comprises (vérifié le 03/12/2026 : 50:56 importé, 51:06 écoulé, 48:00 d'entraînement). Après
  une pause, corriger la durée en notant l'effort ;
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

Noms des actions tels qu'ils apparaissent sur un iPhone en anglais. App Shortcuts > « + » > nommer
« Swim → Carnet ». Les dates passent par une recherche Santé limitée à 1 échantillon : avec « Get Item
from List », Shortcuts ne propose plus Start Date / End Date (essayé le 03/12/2026).

1. **Wait** : 60 seconds (le temps que la montre synchronise).
2. **Find Health Samples** : Type is Swimming Distance ; Start Date is today ; pas de tri, pas de limite.
   Juste dessous : **Set Variable** `echantillons` (tous les échantillons du jour, repris à l'étape 14).
3. **If** [Health Samples] *does not have any value* :
4. &nbsp;&nbsp;**Show Notification** « Carnet: no swim found. If the iPhone was locked, run it again. »
   (dans la première ligne de l'action, pas dans Title)
5. &nbsp;&nbsp;**Stop This Shortcut**. Otherwise vide. End If.
6. **Find Health Samples** : Swimming Distance, today ; Sort by Start Date, Oldest First ; Limit 1.
7. **Get Details of Health Sample** : Start Date, de [Health Samples] de l'étape 6.
8. **Format Date** : ISO 8601, Include ISO 8601 Time activé.
9. **Set Variable** `debut`.
10. **Find Health Samples** : Swimming Distance, today ; Sort by End Date, Latest First ; Limit 1.
11. **Get Details of Health Sample** : End Date, de [Health Samples] de l'étape 10.
12. **Format Date** : ISO 8601, avec l'heure.
13. **Set Variable** `fin`.
14. **Get Details of Health Sample** : Value, de la variable [echantillons]. Choisir Value d'abord, puis
    l'entrée : sinon Shortcuts masque Value. (Avec Select Variable, l'étape 2 n'était pas sélectionnable.)
15. **Calculate Statistics** : Sum.
16. **Set Variable** `dist` (l'entrée s'appelle « Sum »).
17. **Get Contents of URL** :
   - URL : `https://fdwxxlrveganfnidomve.supabase.co/rest/v1/rpc/importer_montre`
   - Method : POST
   - Headers : `apikey` = `sb_publishable_oAsF6mPM95W-CtSF-K0nVw_15o93mr7` (la clé publique de
     config.js) ; `Content-Type` = `application/json`
   - Request Body : JSON, 4 champs : `jeton` (Text : le jeton de l'étape 1), `debut` (Text : variable
     debut), `fin` (Text : variable fin), `dist` (Number : variable dist)
18. **Show Notification** : « Carnet: » suivi de [Contents of URL].

Pour changer l'entrée d'une action (bulle bleue) : toucher la bulle > Select Variable > toucher l'étape
voulue. Les étapes 3, 6, 10 et 14 partent d'une recherche Santé ; les autres prennent l'étape juste au-dessus.

Tester : lancer le raccourci un jour où tu as nagé. La notification doit contenir `"statut":"ajoutee"`
(ou `"deja"` la deuxième fois), et la séance apparaît dans le Journal.

Si la distance est environ 9 % trop grande (1640 au lieu de 1500), Santé compte en yards : régler
la longueur du bassin en mètres sur la montre.

## 3. L'automatisation

Raccourcis > Automatisation > « + » > **Apple Watch Workout** > **Ends** > **Any Water Sports** >
**Run Immediately** > choisir « Swim → Carnet ».

Si l'automatisation ne part pas ou ne trouve rien (iPhone verrouillé), lancer le raccourci à la main,
iPhone déverrouillé, le même jour avant minuit.

## Réponses possibles

- `statut: ajoutee` : nouvelle séance ; `completee` : séance du jour complétée ; `deja` : rien à faire
  (séance du jour déjà complète, effort déjà noté ou séance supprimée).
- `jeton inconnu` : jeton mal copié ou remplacé, refaire l'étape 1.
- `nage invalide` : moins de 25 m, moins d'une minute ou plus de 4 h : vérifier les étapes 6 à 16.
- `plusieurs nages aujourd'hui` : la première nage du jour est déjà là ; noter la suivante à la main.
- Doublon : si tu avais déjà noté la nage à la main, le Journal affiche « doublon ? » ; ouvre la séance
  et supprime l'une des deux.
