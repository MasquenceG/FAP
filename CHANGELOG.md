# Changelog

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/).

## [Non publié]

### Ajouté (V2, la soirée complète)

- Fiches lieux : chaque membre peut renseigner son « chez-moi » (nom, adresse, couchages, parking, notes) depuis Groupe > Mon chez-moi.
- Chez qui ? : sur une date calée, tout le monde peut désigner l'hôte. L'appli suggère celui qui a reçu le moins récemment parmi les présents (jamais reçu passe avant). La fiche lieu s'affiche, avec le compte de couchages face aux présents et aux invités.
- Invités : chaque membre déclare ses +1 par soirée (0 à 9). Ils ne comptent pas dans le seuil des 3 présents.
- Qui amène quoi : liste partagée par soirée (50 lignes au plus), chacun peut s'en charger, se désister ou attribuer ; le créateur de la ligne ou l'admin la supprime.
- Export calendrier : fichier .ics généré dans le navigateur et lien Google Agenda (soir de 19h à 23h59, journée de 12h à 18h, heure de Paris).
- Historique : Groupe > Les soirées passées, avec la date, l'hôte, les présents et les invités. Le billet de l'accueil indique chez qui c'est.

### Modifié

- La barre du bas devient Accueil, Dispos, Groupe : l'onglet Sondage disparaît, « Lancer un sondage » reste sur l'accueil.
- Nouveau style « Apéro », plus chaleureux : fond aubergine, orange et crème, titres en Bricolage Grotesque, formes rondes. La prochaine date s'affiche comme un billet, les choses à faire comme de grosses pilules orange, la navigation flotte en bas de l'écran. Le ton des textes est plus familier (« t'es là quand ? », « fait le mort »).
- Dans les listes de créneaux, on ne voit plus que ceux qui sont dispo, en pile ; la différence entre « pas dispo » et « on ne sait pas » n'est plus affichée.
- Icône de l'appli aux nouvelles couleurs.
- Écran Dispos simplifié : on touche un créneau pour se dire dispo ou l'enlever, et le bouton du week-end prend ou enlève les trois créneaux d'un coup.

### Retiré

- Les habitudes (« libre en général le vendredi soir »), trop compliquées à l'usage.

### Ajouté

- Icônes des membres en pixel art (PC, mammouth, casque de moto, grappe de raisin, parachute), à la place des emojis.
- Notifications push : un nouveau sondage prévient les autres, une date calée prévient tout le monde. Les clés du serveur sont générées toutes seules au premier démarrage.
- Relances : chaque jour à 18 h, ceux qui n'ont pas répondu à un sondage reçoivent une notification (une par jour au plus, à partir du lendemain). Mur de la honte sur l'accueil.
- Partage : chaque sondage a un lien public qui affiche un aperçu (titre, état des votes ou date calée) dans Messenger, puis ouvre l'appli. Boutons « Partager dans Messenger » et partage vers une autre appli.
- Installation : carte « Installe l'appli » (bouton sur Android, marche à suivre sur iPhone) et champ pour coller son lien perso dans l'appli installée.
- Dispos : dispo par créneau en un tap, calendrier commun des 8 prochains week-ends.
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
