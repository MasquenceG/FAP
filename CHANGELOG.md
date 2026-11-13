# Changelog

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/).

## [Non publié]

### Ajouté

- Dispos : habitudes par créneau (vendredi soir, samedi journée, samedi soir), dispo ponctuelle en un tap, bouton « Pas dispo » pour tout un week-end, calendrier commun des 8 prochains week-ends.
- Sondages de date : création avec les meilleurs créneaux présélectionnés, vote oui / si besoin / non, date calée automatiquement dès que tout le monde a répondu et qu'un créneau réunit 3 présents. Le créateur ou l'admin peut caler ou annuler.
- Accueil « à toi de jouer » : prochaine date calée, sondages à répondre, sondages en attente des autres.
- Navigation par onglets (Accueil, Dispos, Sondage).
- API ASP.NET Core .NET 10 avec base SQLite : les 5 membres sont créés au démarrage, chacun avec son icône et sa clé d'accès.
- Accès par lien personnel (`/#k=...`), sans mot de passe ; l'admin voit et copie les liens des autres.
- Front React en PWA, dark mode, mobile d'abord : écran d'accueil et liste des membres.
- Environnement de dev complet via `docker compose`.
- Image de production de l'API et infrastructure Azure en Bicep (non déployée).

- Cadrage du produit : brainstorm clos (`BRAINSTORM.md`) et roadmap en quatre versions (`ROADMAP.md`).
- Stack technique validée : React + Vite en PWA, API .NET 10, SQLite, Azure, Bicep.
- Documentation de base : `README.md`, `CLAUDE.md`, `CHANGELOG.md`.
