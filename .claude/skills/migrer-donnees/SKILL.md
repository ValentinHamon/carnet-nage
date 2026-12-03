---
name: migrer-donnees
description: Modifier le schéma des données du Carnet de nage, ou importer et transformer des séances, sans rien perdre. À utiliser pour tout ajout ou renommage de champ, tout import (export JSON, Apple Watch via Raccourci) ou tout nettoyage en masse.
---

# Migrer les données sans perte

## Avant
1. Exporter toutes les tables en JSON dans `sauvegardes/AAAA-MM-JJ-HHMM.json`. Ce dossier est dans le
   `.gitignore`.
2. Noter les compteurs de référence : nombre de séances, nombre de records, total nagé (m) et total
   couru (m), calculés avec `flat()`. Ce sont les invariants à retrouver après.

## Pendant
- Écrire la migration dans `supabase/migrations/` (SQL daté), jamais à la main dans la console.
- Ajouter des champs plutôt que d'en renommer ou d'en supprimer. Si un renommage est inévitable :
  ajouter le nouveau champ, le remplir, adapter le code pour lire les deux, puis supprimer l'ancien
  dans une migration séparée et plus tardive.
- Garder les mêmes unités (m, s) et les mêmes identifiants de documents.
- Garder RLS active sur chaque table, avec une ligne visible seulement par son propriétaire.
- Pour un import, dédoublonner sur la date, le sport, la distance à 5 % près et la durée à
  2 minutes près. Montrer les doublons probables à Valentin au lieu de les supprimer.
  Exception : séance de la montre face à une séance manuelle, durée à 5 minutes près (la montre compte
  le temps écoulé, pauses comprises ; décidé par Valentin le 03/12/2026).
- Champs prévus pour l'import depuis la montre : `source` ("manuel" ou "montre") et `ext_id`
  (identifiant de l'entraînement dans Santé, unique).

## Après
1. Recalculer les invariants et les comparer à ceux d'avant. Un écart arrête tout : restaurer depuis
   la sauvegarde et expliquer l'écart.
2. Ouvrir l'app (skill `verifier-iphone`) et vérifier les totaux de l'en-tête.
3. Résumer à Valentin ce qui a changé, avec les compteurs avant et après.
