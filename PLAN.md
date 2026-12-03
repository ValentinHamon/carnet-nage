# Plan du Carnet de nage

Validé par Valentin le 01/12/2026. À mettre à jour au fil de l'avancement (cocher, réordonner, ajouter).
Règle du CLAUDE.md : chaque nouvelle fonction doit accélérer la saisie ou servir l'objectif 1500 m < 30 min.

## Fait
- [x] Date probable de l'objectif dans la carte Objectif (01/12/2026, cache carnet-v20261201-1)

## Design
- [x] 1. En-tête centré sur l'objectif : une bande « 1500 m : estimé, cible, prochain test » à la place
      des 4 cases de totaux (les totaux restent dans l'onglet Totaux).
      Revu le 01/12/2026 à la demande de Valentin : nage au total, course au total et nage de la semaine
      restent au-dessus de la bande Objectif ; mois, vélo et nombre de séances sont dans Totaux.
- [x] 2. Carte Objectif allégée : écart, date probable et prochaine action visibles ; le reste
      (Riegel, vitesse critique, repères, formules) dans « Comment c'est calculé », à déplier.
      Fait le 01/12/2026 : la barre montre où tu serais à 30:00 (1500 x 30:00 / T_1500 estimé) ;
      les totaux sont en haut de l'onglet Totaux.
- [x] 3. Onglets en bas de l'écran, façon iOS, avec un gros bouton « + » pour la saisie.
      Fait le 01/12/2026 : le « + » note une séance (un temps dans Records) ; la barre se masque
      quand le clavier est ouvert.
- [x] 4. Identité visuelle : pousser l'univers ligne d'eau (Barlow Condensed, couleurs lane/rope),
      par exemple une barre de progression en bassin avec un repère tous les 100 m. Revue avec le skill
      `unslop` ou `apple-design`.
      Fait le 01/12/2026 (unslop + apple-design) : fond presque neutre, plus de majuscules espacées,
      chiffres en 600, or lisible (5,3:1), flèches à la place de « Modifier », ligne d'eau entre les mois,
      nageur au bout de la barre Objectif, chronos des records en tableau de chronométrage.
      À faire plus tard : taille de texte iOS (Dynamic Type) ; icône remplie pour l'onglet actif.
- [x] 4 bis. Refonte « bassin vu d'en haut » (02/12/2026, choisie par Valentin sur maquettes) :
      photo d'un bassin en fond (Silas Baisch, Unsplash), nette en haut et floutée sous la liste ;
      cartes en verre fumé ; chiffres en Krona One ; accent jaune des lignes d'eau ; barre d'onglets en
      pilule flottante avec le « + » à côté ; saisie dans une feuille qui monte du bas ; un seul mode
      (sombre). Police et photo hébergées dans l'app pour le hors-ligne. Remplace l'identité du point 4.

## Fonctions
- [x] 5. Import Apple Watch via un Raccourci iOS → Supabase (skill `migrer-donnees`). Distance, durée
      et date automatiques, il ne reste que l'effort et la note.
      Fait le 03/12/2026, natation seulement : Raccourcis ne lit pas les entraînements, seulement les
      échantillons « Distance de nage ». Automatisation « fin d'un sport aquatique » → fonction
      importer_montre (jeton secret, ajout seul), une séance par jour, « montre » et « doublon ? » dans le
      Journal. Guide : docs/raccourci-montre.md. Reste : Valentin crée son jeton et le raccourci.
      Plus tard, si besoin : course (l'échantillon marche + course mélange la marche du quotidien).
      03/12/2026 (suite) : temps écoulé de la montre gardé à part (extra.duree_ecoulee), durée corrigeable
      après une pause ; doublon montre/manuel à 5 min près ; allure /100 m dans les lignes de nage du Journal.
- [x] 6. Rappel de test dans le Journal : « Test 400 m conseillé à partir du … », qui disparaît une fois
      le chrono noté.
      Fait le 01/12/2026 : date = dernier chrono sur la distance + 14 jours ; visible 7 jours avant ;
      1500 m au lieu de 400 m quand l'objectif est à portée ; « Noter le chrono » préremplit Records.
- [ ] 7. Séance type « allure objectif » (ex. 15 × 100 m en 2:00, récup 15 s) : sans code, Valentin
      l'ajoute lui-même dans « Mes séances types ».
