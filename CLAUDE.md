# FAP — contexte pour Claude

## Le produit

Outil d'organisation pour un groupe fermé de 5 potes (26-29 ans). « FAP » est le nom du groupe, hérité d'une ancienne équipe Rainbow Six : le jeu n'a plus aucun rapport avec le produit.

Périmètre et ordre de construction : [ROADMAP.md](ROADMAP.md). Détail des décisions : [BRAINSTORM.md](BRAINSTORM.md) (clos, ne plus le faire évoluer ; les nouvelles décisions vont dans la roadmap).

## Règles produit à respecter

- **Membres fixes** : Masquence (icône PC, seul admin), Mammouth (mammouth), Rider (casque de moto), Quent (grappe de raisin), Kiki (parachute). Pas d'inscription, pas de gestion de comptes.
- **Accès** : un lien personnel par membre, jamais de mot de passe.
- **Invités** : les +1 n'ont pas d'accès et ne votent pas ; c'est le membre qui les invite qui les déclare.
- **Seuils** : une soirée est validée à partir de 3 membres présents (invités non comptés), un voyage à partir de 4.
- **Créneaux** : vendredi soir, samedi journée (dès midi), samedi soir, plus créneau libre.
- **Dispos** : chacun se déclare dispo créneau par créneau, ou par week-end entier. Pas d'habitudes récurrentes : elles ont été retirées car jugées trop compliquées. Un créneau jamais touché reste inconnu (ni libre ni pris) pour les autres.
- **Sondage de date** : présents = « oui » + « si besoin ». Quand les 5 ont répondu à tous les créneaux, le meilleur (le plus de « oui », puis de « si besoin », puis le plus proche) est calé s'il réunit 3 présents. Le créateur ou l'admin peut caler avant, ou annuler. La règle vit dans `PollRules` (API) et est reprise dans `web/src/polls.ts` pour l'affichage.
- **Relances** : une par jour au maximum.
- **Interface** : PWA mobile d'abord, dark mode par défaut, textes en français, tutoiement, humour de potes.
- **Style « Apéro »** (choisi le 2026-11-13 parmi trois directions, l'ancien style étant jugé « outil générique, sans âme ») : fond aubergine, orange et crème, titres en Bricolage Grotesque, texte en DM Sans, formes rondes, grands titres en minuscules sur le ton de la conversation. Les couleurs et polices sont les variables en tête de `web/src/styles.css` : ne pas en introduire d'autres. Les maquettes d'origine sont sur https://claude.ai/artifact/LsAWrHtMPxJ37GVYc3UpKd.
- **Pas de messagerie** : l'intégration Messenger se limite aux liens à aperçu riche et au bouton de partage. Pas de bot non officiel.
- **iOS** : le push ne marche que PWA installée sur l'écran d'accueil (iOS 16.4+), d'où l'écran d'installation guidée.

## Environnement

- Seuls Docker, VS Code et Azure CLI sont installés sur la machine. Tout build, test ou script passe par un conteneur.
- Stack : front React + TypeScript + Vite en PWA (Azure Static Web Apps), API ASP.NET Core .NET 10 (Azure Container Apps), SQLite + EF Core sur Azure Files, Bicep, Web Push VAPID.
- L'API ne doit jamais dépasser une réplique tant que la base est SQLite (un seul writer).

## Code

- `api/Fap.Api` : API minimale. Les routes sous `/api` passent par `MemberFilter` (clé du lien personnel dans l'en-tête `X-Fap-Key`), sauf `/api/health`. `AdminFilter` réserve une route à l'admin.
- `api/Fap.Api/Features` : un fichier par domaine (`Availability.cs`, `Polls.cs`) avec ses routes, ses DTO et ses règles. « Aujourd'hui » vient de `Clock`, à l'heure de Paris.
- Notifications : toujours passer par `Notifier` (il supprime les abonnements révoqués). Les clés VAPID vivent en base (`VapidKeys`), rien à configurer. Les relances sont dans `Reminders`, déclenchées par `ReminderWorker` ; `Reminders:Enabled=false` le coupe (tests).
- Partage : `/s/{jeton}` est la seule route publique avec `/api/health`. Elle sert les balises Open Graph lues par Messenger, puis redirige vers le front. Tout texte saisi par un membre y est échappé.
- Le service worker est généré par vite-plugin-pwa et charge `web/public/push-sw.js` pour le push. Il n'existe pas en dev : utiliser le build servi par `npm run preview` (voir README).
- Icônes des membres : sprites 16×16 en pixel art, sources `.pxs` dans `web/assets-src/icons`, PNG dans `web/public/icons`. Les dessiner avec le skill `pixel-art-aseprite`, jamais par génération d'image, et les afficher à un multiple entier de 16 px.
- `web/src/device.ts` : installation et notifications côté appareil.
- `web/src/pages` : un écran par fichier. Routage maison par chemin d'URL (`src/router.tsx`), membre courant et client d'API via `useSession()`.
- `api/Fap.Api.Tests` : tests d'intégration sur une base SQLite temporaire.
- `web/` : front React. La clé arrive par le fragment `/#k=...`, est rangée dans le stockage local puis retirée de l'URL (`src/session.ts`).
- `infra/main.bicep` : Static Web App, Container App, partage Azure Files.
- Commandes de dev, de test et de migration : voir le README. Toujours lancer les tests de l'API et le build du front avant de commiter.
- Les migrations EF Core sont appliquées au démarrage de l'API.

## Documentation

`README.md`, `ROADMAP.md` et `CHANGELOG.md` sont mis à jour dans le même changement que le code à chaque feature.
