# Roadmap FAP

Issue du brainstorm clos le 2026-11-12 ([BRAINSTORM.md](BRAINSTORM.md)). Chaque version est utilisable seule. On ne commence une version que quand la précédente est en service chez les 5.

## V0 — Socle technique

- [x] Choisir et valider la stack (voir « Stack »)
- [x] Squelette front PWA + API + base, lancé entièrement via Docker
- [x] Les 5 membres seedés en base, avec leur icône et leur lien personnel
- [x] Image de production de l'API et infrastructure Bicep (validée, pas encore déployée)
- [x] Premier déploiement sur Azure (2026-11-14, `infra/deploy.ps1`)
- [x] Passage d'Azure à Supabase (API, base) et GitHub Pages (front), pour ne plus rien payer (2026-12-23)
- [x] Déploiement automatique à chaque changement sur `main` (`.github/workflows/deploy.yml`). À valider au premier push sur `main`.

## V1 — Les dates

Objectif : régler le problème n°1, trouver une date selon les dispos.

- [x] Accès par lien personnel, sans mot de passe
- [x] Dark mode par défaut, interface mobile d'abord
- [x] Icônes des membres en pixel art (20×20) à la place des emojis provisoires
- [x] Installation guidée de la PWA. Sur iOS, la PWA installée ne partage pas le stockage de Safari : on copie son lien perso avant d'installer, puis on le colle dans l'appli. À valider sur de vrais téléphones.
- [x] Écran d'accueil « à toi de jouer » : prochaine date calée et actions en attente
- [x] Calendrier de dispos commun : chaque créneau des 8 prochains week-ends montre les 5 icônes, allumées ou éteintes
- [x] Dispo en un tap : un créneau, ou tout le week-end avec le bouton Dispo / Pas dispo
- Dispos récurrentes : faites puis retirées le 2026-11-13, trop compliquées à l'usage
- [x] Sondage de date express : vendredi soir, samedi journée, samedi soir, plus créneau libre ; réponse oui / non / si besoin
- [x] Verrouillage de la date : automatique quand tout le monde a répondu et qu'un créneau réunit 3 présents ; le créateur ou l'admin peut aussi caler sans attendre
- [x] Meilleures dates à 4 ou à 3 : les créneaux les plus fournis sont présélectionnés à la création du sondage, avec le compte de présents et qui manque
- [x] Notifications push : nouveau sondage, date calée. À valider sur de vrais téléphones, une fois l'appli déployée.
- [x] Relance quotidienne des retardataires (18 h, une par jour au plus, à partir du lendemain du sondage) et mur de la honte
- [x] Liens à aperçu pour Messenger. L'aperçu est le même pour tous les sondages depuis le passage à GitHub Pages, qui ne sert que des pages fixes ; le titre et la date calée partent dans le texte du partage, sauf avec le bouton Messenger, qui n'accepte qu'un lien. À valider sur Messenger.
- [x] Bouton « Partager dans Messenger »

## V2 — La soirée complète

- [x] Chez qui ? : suggestion de celui qui a reçu le moins récemment
- [x] Fiches lieux : adresse, couchages, parking
- [x] Qui amène quoi : liste partagée avec attribution
- [x] Invités : chaque membre déclare ses +1, comptés pour les couchages et la bouffe
- [x] Export calendrier (.ics / Google Calendar)
- [x] Historique des soirées : qui était là, chez qui

## V3 — Les vacances

- [x] Fenêtres de vacances : semaines possibles, impossibles, congés déjà posés ; l'outil sort les semaines à 5 puis à 4
- [x] Création d'un voyage par l'admin, pipeline par étapes avec un vote à chaque étape : dates, budget, destination, logement, transport, checklist
- [x] Shortlist de logements : liens Airbnb / Booking, prix par personne invités compris, votes
- [x] Transport : qui conduit, qui monte avec qui, invités compris
- [x] Spécial ski : niveaux, location de matos, forfaits, comparatif de stations
- [x] Checklist et compte à rebours : tâches assignées avec échéances
- [x] Voyage à 4 : le cinquième garde la lecture mais n'est plus relancé
- [x] Archives : historique des voyages, coût final, lien vers l'album Google Photos

## V4 — La vie du groupe

- [x] Les commandements FAP : liste des règles en vigueur
- [x] ~~Proposer ou amender une règle, pouces consultatifs, décision de l'admin~~ : propositions et votes retirés à la demande du groupe le 2026-11-14 ; l'admin seul ajoute, modifie, supprime et ordonne
- [x] Rappels d'anniversaires
- [x] Cagnotte cadeau : qui a acheté, combien, qui a remboursé ; cachée au fêté
- [x] Roue de décision
- [x] Ordre des commandements redéfinissable par l'admin
- ~~FAP Awards annuels~~ : retiré à la demande du groupe (V4, retours)

## Hors périmètre

Messagerie, bot Messenger non officiel, dépenses partagées façon Tricount, tout ce qui touche à Rainbow Six, citations cultes, historique des règles, stockage de photos, paiements.

## Stack

Validée le 2026-11-13, backend et hébergement changés le 2026-12-23 pour rester gratuits.

- **Front** : React + TypeScript + Vite, en PWA, hébergé sur GitHub Pages.
- **API** : TypeScript sur Deno avec Hono, une seule Edge Function Supabase.
- **Base** : Postgres de Supabase, schéma `fap`.
- **Relances** : `pg_cron` et `pg_net`, qui appellent l'API en soirée.
- **Notifications** : Web Push VAPID.
