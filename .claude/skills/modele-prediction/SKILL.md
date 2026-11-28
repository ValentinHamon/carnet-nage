---
name: modele-prediction
description: Ajouter ou mettre à jour une prédiction dans le Carnet de nage (temps 1500 m, vitesse critique, charge et fatigue, date d'objectif), par formule ou par un modèle entraîné en Python puis exporté vers la PWA. À utiliser quand Valentin demande une nouvelle prédiction ou veut réentraîner un modèle.
---

# Prédictions

Valentin est étudiant en data/IA. Le but est d'avoir des prédictions honnêtes, avec une architecture
propre : entraînement en Python, inférence en JavaScript dans l'app.

## Architecture
- `analyse/` : notebook ou scripts Python (pandas, scikit-learn) qui lisent les données depuis Supabase
  ou depuis un export JSON. Les données exportées ne sont jamais commitées.
- `analyse/export_modele.py` écrit `modeles/<nom>.json` (coefficients, moyennes et écarts-types de
  normalisation, métriques de validation, date d'entraînement, nombre d'exemples).
- `predictions.js` dans l'app lit ces JSON et calcule la prédiction. Pas d'ONNX ni de TensorFlow.js
  tant qu'un modèle linéaire suffit.
- Chaque carte de prédiction affiche la valeur, un intervalle ou une fourchette, et le nombre de
  données utilisées.

## Prédictions de départ, par formules (pas d'entraînement)
```
Riegel :           T_1500 = T_400 × (1500 / 400) ^ 1,06
Vitesse critique : CSS (m/s) = (400 − 200) / (T_400 − T_200)
                   allure CSS /100 m = 100 / CSS
Charge séance :    charge = effort × durée (min)
Ratio de charge :  ratio = charge des 7 derniers jours / (charge des 28 derniers jours / 4)
```
Utiliser les records de même nage et de même bassin. N'afficher le ratio qu'à partir de 4 semaines
de données. Au-dessus de 1,3, afficher « Hausse rapide de la charge ».

## Modèles entraînés (quand il y a assez de données)
- Seuil minimal : 30 exemples pertinents, sinon garder la formule et le dire.
- Validation temporelle (on entraîne sur le passé et on teste sur les dernières semaines), jamais de
  découpage aléatoire.
- Toujours comparer à une référence naïve (moyenne, ou dernière valeur). Un modèle qui ne bat pas la
  référence n'est pas intégré.
- Exemples utiles : date probable d'un 1500 m continu (régression sur le plus long bloc continu),
  allure séance attendue selon la distance et l'effort.

## Réponse à Valentin
Les métriques (MAE, nombre d'exemples, gain par rapport à la référence) en texte brut, et une phrase
sur les limites.
