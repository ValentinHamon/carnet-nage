# Analyse et modèles de prédiction

Entraînement en Python, inférence en JavaScript dans l'app (`predictions.js`). Voir le skill `modele-prediction`.

## Lire les données
```
python3 analyse/lire_donnees.py              # depuis Supabase (clé de service dans .env)
python3 analyse/lire_donnees.py export.json  # depuis un export JSON de l'app
```
Écrit `analyse/donnees/seances.csv` (Multi éclatées en étapes, comme `flat()`) et `analyse/donnees/pb.csv`.
`analyse/donnees/` n'est jamais commité. Unités : m et s.

Dans un notebook : `from lire_donnees import charger` puis `pd.DataFrame(charger()[0])`.

## Entraîner et exporter un modèle
```
python3 -m venv analyse/.venv && analyse/.venv/bin/pip install -r analyse/requirements.txt
analyse/.venv/bin/python analyse/export_modele.py
```
- Au moins 30 exemples pertinents, sinon les formules restent en place.
- Validation temporelle : test sur les 4 dernières semaines, jamais de découpage aléatoire.
- Le modèle n'est exporté (`modeles/<nom>.json`, ajouté à `modeles/index.json`) que s'il bat la
  référence naïve (moyenne).
- Après un export : déployer avec le skill `deployer`.

## Formules utilisées dans l'app (sans entraînement)
```
Riegel :           T_1500 = T_400 x (1500 / 400) ^ 1,06   (fourchette : exposant 1,04 à 1,08)
Vitesse critique : CSS (m/s) = (400 - 200) / (T_400 - T_200) ; allure CSS /100 m = 100 / CSS
Charge séance :    charge = effort x durée (min)
Ratio de charge :  ratio = charge des 7 derniers jours / (charge des 28 derniers jours / 4)
```
