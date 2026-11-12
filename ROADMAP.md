# Roadmap FAP

Issue du brainstorm clos le 2026-11-12 ([BRAINSTORM.md](BRAINSTORM.md)). Chaque version est utilisable seule. On ne commence une version que quand la précédente est en service chez les 5.

## V0 — Socle technique

- [ ] Choisir et valider la stack (voir « Décisions ouvertes »)
- [ ] Squelette front PWA + API + base, lancé entièrement via Docker
- [ ] Déploiement automatique sur Azure
- [ ] Les 5 membres seedés en base, avec leur icône et leur lien personnel

## V1 — Les dates

Objectif : régler le problème n°1, trouver une date selon les dispos.

- [ ] Accès par lien personnel, sans mot de passe
- [ ] Icône de chaque membre, dark mode par défaut, interface mobile d'abord
- [ ] Écran d'installation guidée de la PWA (obligatoire sur iOS pour les notifications)
- [ ] Écran d'accueil « à toi de jouer » : prochain événement et actions en attente
- [ ] Calendrier de dispos commun : chaque jour montre les 5 icônes, allumées ou éteintes
- [ ] Dispos récurrentes : vendredis et samedis habituellement libres
- [ ] Indispo ponctuelle en un tap
- [ ] Sondage de date express : vendredi soir, samedi journée, samedi soir, plus créneau libre ; réponse oui / non / si besoin
- [ ] Verrouillage de la date : au moins 3 membres présents et tout le monde a répondu
- [ ] Meilleures dates à 4 ou à 3 quand aucune ne marche pour les 5
- [ ] Notifications push
- [ ] Relance quotidienne des retardataires et mur de la honte
- [ ] Liens à aperçu riche pour Messenger (titre, date, état des votes)
- [ ] Bouton « Partager dans Messenger »

## V2 — La soirée complète

- [ ] Chez qui ? : suggestion de celui qui a reçu le moins récemment
- [ ] Fiches lieux : adresse, couchages, parking
- [ ] Qui amène quoi : liste partagée avec attribution
- [ ] Invités : chaque membre déclare ses +1, comptés pour les couchages et la bouffe
- [ ] Export calendrier (.ics / Google Calendar)
- [ ] Historique des soirées : qui était là, chez qui

## V3 — Les vacances

- [ ] Fenêtres de vacances : semaines possibles, impossibles, congés déjà posés ; l'outil sort les semaines à 5 puis à 4
- [ ] Création d'un voyage par l'admin, pipeline par étapes avec un vote à chaque étape : dates, budget, destination, logement, transport, checklist
- [ ] Shortlist de logements : liens Airbnb / Booking, prix par personne invités compris, votes
- [ ] Transport : qui conduit, qui monte avec qui, invités compris
- [ ] Spécial ski : niveaux, location de matos, forfaits, comparatif de stations
- [ ] Checklist et compte à rebours : tâches assignées avec échéances
- [ ] Voyage à 4 : le cinquième garde la lecture mais n'est plus relancé
- [ ] Archives : historique des voyages, coût final, lien vers l'album Google Photos

## V4 — La vie du groupe

- [ ] Les commandements FAP : liste des règles en vigueur
- [ ] Proposer ou amender une règle, pouces consultatifs, décision de l'admin seul
- [ ] Rappels d'anniversaires
- [ ] Cagnotte cadeau : qui a acheté, combien, qui a remboursé ; cachée au fêté
- [ ] Roue de décision
- [ ] FAP Awards annuels : catégories proposées par tous, vote de tous

## Hors périmètre

Messagerie, bot Messenger non officiel, dépenses partagées façon Tricount, tout ce qui touche à Rainbow Six, citations cultes, historique des règles, stockage de photos, paiements.

## Décisions ouvertes

- **Stack** : aucune n'est validée pour ce périmètre. Piste issue d'une réflexion antérieure : React + TypeScript + Vite (PWA) sur Azure Static Web Apps, API ASP.NET Core .NET 10 sur Azure Container Apps, SQLite, Bicep, Web Push VAPID.
