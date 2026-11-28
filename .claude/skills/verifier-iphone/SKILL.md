---
name: verifier-iphone
description: Vérifier qu'un changement du Carnet de nage fonctionne comme PWA installée sur iPhone (affichage mobile, hors-ligne, installation, stockage). À utiliser avant chaque déploiement et quand Valentin signale un bug sur son téléphone.
---

# Vérifier la PWA comme sur un iPhone

## 1. Contrôles automatiques (Playwright, WebKit)
Lancer le serveur local, puis un script Playwright avec le moteur `webkit` (celui de Safari) et l'appareil
`devices["iPhone 15"]` :
- ouvrir l'app, ajouter une séance de natation, puis une séance Multi à 3 étapes, puis recharger : les deux
  séances doivent toujours être là ;
- passer hors ligne (`context.setOffline(true)`), recharger : l'app doit s'afficher et accepter une
  saisie ; repasser en ligne : la saisie doit se synchroniser ;
- vérifier qu'il n'y a ni erreur dans la console ni défilement horizontal
  (`document.documentElement.scrollWidth <= 390`) ;
- faire une capture d'écran de chaque onglet, en clair et en sombre (`colorScheme`), puis les regarder.

## 2. Contrôles du manifeste et de l'installation
- `manifest.webmanifest` : `name`, `short_name` (12 caractères au plus), `start_url`,
  `display: "standalone"`, `background_color`, `theme_color`, icônes 192 et 512.
- Dans le `<head>` : `apple-touch-icon` 180×180 sans transparence, `apple-mobile-web-app-capable`,
  `apple-mobile-web-app-status-bar-style`, viewport avec `viewport-fit=cover`.
- L'en-tête et la barre d'onglets respectent `env(safe-area-inset-*)`.
- `navigator.storage.persist()` est appelé au démarrage, et son résultat est journalisé.

## 3. Ce qui ne se teste qu'à la main
Finir en donnant à Valentin une liste courte à vérifier sur son téléphone :
installer depuis Safari (Partager → Sur l'écran d'accueil), ouvrir en mode avion, ajouter une séance,
réactiver le réseau, vérifier que la séance apparaît dans Supabase.

## Pièges connus sur iOS
- Le stockage d'une PWA est séparé de celui de Safari, et iOS peut le vider : Supabase reste la
  source de vérité, et le bouton d'export JSON doit rester accessible.
- Une PWA ne peut pas accéder à Santé (HealthKit).
- Les notifications ne marchent que pour une app ajoutée à l'écran d'accueil (iOS 16.4 ou plus).
