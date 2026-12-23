# FAP — contexte pour Claude

## Le produit

Outil d'organisation pour un groupe fermé de 5 potes (26-29 ans). « FAP » est le nom du groupe, hérité d'une ancienne équipe Rainbow Six : le jeu n'a plus aucun rapport avec le produit.

Périmètre et ordre de construction : [ROADMAP.md](ROADMAP.md). Détail des décisions : [BRAINSTORM.md](BRAINSTORM.md) (clos, ne plus le faire évoluer ; les nouvelles décisions vont dans la roadmap).

## Règles produit à respecter

- **Membres fixes** : Masquence (icône PC, seul admin), Mammouth (mammouth), Rider (casque de moto), Quent (joint), Kiki (parachute). Pas d'inscription, pas de gestion de comptes.
- **Accès** : un lien personnel par membre, jamais de mot de passe.
- **Invités** : les +1 n'ont pas d'accès et ne votent pas ; c'est le membre qui les invite qui les déclare.
- **Seuils** : une soirée est validée à partir de 3 membres présents (invités non comptés), un voyage à partir de 4.
- **Créneaux** : vendredi soir, samedi journée (dès midi), samedi soir, plus créneau libre.
- **Dispos** : chacun se déclare dispo créneau par créneau, ou par week-end entier. Pas d'habitudes récurrentes : elles ont été retirées car jugées trop compliquées. Un créneau jamais touché reste inconnu (ni libre ni pris) pour les autres.
- **Sondage de date** : présents = « oui » + « si besoin ». Quand les 5 ont répondu à tous les créneaux, le meilleur (le plus de « oui », puis de « si besoin », puis le plus proche) est calé s'il réunit 3 présents. Le créateur ou l'admin peut caler avant, ou annuler. La règle vit dans `features/polls.ts` (API) et est reprise dans `web/src/polls.ts` pour l'affichage.
- **Soirée** : pas une entité, c'est un sondage calé. Hôte, invités et « qui amène quoi » n'existent que sur un sondage calé (409 sinon). N'importe quel membre peut désigner l'hôte ou attribuer une ligne ; chacun ne déclare que ses propres invités (0 à 9, hors seuil des 3 présents). Une ligne se supprime par son créateur ou l'admin (50 par soirée).
- **Chez qui ?** : l'hôte suggéré est, parmi les présents, celui qui a reçu le moins récemment d'après les soirées passées avec un hôte ; jamais reçu passe d'abord, puis plus petit identifiant. Règle dans `suggestHost` (API).
- **Fiche lieu** : au plus une par membre (table `places`). Couchages = en plus du lit de l'hôte, qui s'ajoute pour comparer aux présents + invités.
- **Agenda** : soir 19h00-23h59, journée 12h00-18h00, heure de Paris, génération dans `web/src/calendar.ts`.
- **Relances** : une par jour au maximum.
- **Voyages** : seul l'admin en crée un. Étapes dans l'ordre : dates, budget, destination, logement (options + vote d'approbation, clos par l'admin), puis transport et checklist (sans option). Un voyage se fait à partir de 4 membres : un membre peut se retirer (lecture seule, ne vote plus, plus relancé), l'API signale `belowMinimum` sans rien bloquer. Prix par personne d'un logement = total / (membres qui partent + leurs invités), arrondi au supérieur. Semaines de vacances : samedi à samedi, proposées à partir de 6 semaines d'avance (`LEAD_WEEKS`), `possible` et `booked` tiennent, rien = inconnu ; règle dans `rankWeeks`.
- **Commandements** : une liste de règles sans historique, lue par tous et gérée par l'admin seul : ajout, modification du texte, suppression et ordre (`PUT /api/rules/order`, `position`, un ajout arrive en dernier). 140 caractères, 50 au plus (409 au-delà). Un ajout prévient les 4 autres, modifier, supprimer et réordonner ne préviennent personne. Plus de propositions ni de pouces (retirés à la demande du groupe le 2026-11-14).
- **Anniversaires** : mois et jour sans année ; un 29 février se fête le 28 hors année bissextile (`birthdayIn`). Rappels aux 4 autres à J-7 et le jour même, une fois chacun, hors limite des relances quotidiennes.
- **Cagnotte cadeau** : l'outil ne gère aucun paiement, il coche qui a remboursé. Part = montant / 4 (acheteur compris), arrondi au supérieur (`giftShare`). **Le fêté ne doit rien voir** : liste filtrée, 404 sur toute route, aucune notification. Toute nouvelle route de cagnotte doit passer par `findVisible`.
- **Roue de décision** : tout dans le navigateur, rien côté API (`web/src/wheel.ts`, `crypto.getRandomValues`, `prefers-reduced-motion` respecté).
- **Interface** : PWA mobile d'abord, dark mode par défaut, textes en français, tutoiement, humour de potes.
- **Style « Apéro »** (choisi le 2026-11-13 parmi trois directions, l'ancien style étant jugé « outil générique, sans âme ») : fond aubergine, orange et crème, titres en Bricolage Grotesque, texte en DM Sans, formes rondes, grands titres en minuscules sur le ton de la conversation. Les couleurs et polices sont les variables en tête de `web/src/styles.css` : ne pas en introduire d'autres. Les maquettes d'origine sont sur https://claude.ai/artifact/LsAWrHtMPxJ37GVYc3UpKd.
- **Pas de messagerie** : l'intégration Messenger se limite aux liens à aperçu et au bouton de partage. Pas de bot non officiel.
- **iOS** : le push ne marche que PWA installée sur l'écran d'accueil (iOS 16.4+), d'où l'écran d'installation guidée.

## Environnement

- Seuls Docker et VS Code sont installés sur la machine. Tout build, test ou script passe par un conteneur.
- Stack : front React + TypeScript + Vite en PWA (GitHub Pages), API TypeScript sur Deno avec Hono (une Edge Function Supabase, `api`), Postgres de Supabase, `pg_cron` pour les relances, Web Push VAPID.
- **Rester dans l'offre gratuite de Supabase** (500 000 appels par mois, 500 Mo de base) : pas de rafraîchissement périodique côté front, pas de fichier stocké, pas de service payant.
- Le dépôt est **public** : jamais de clé personnelle, de secret ni d'adresse d'un membre dans un fichier ou un commit.

## Code

- `supabase/functions/api/core.ts` : le socle. Dépendances remplaçables par les tests (`Deps`), dates, lecture des entrées (`text`, `int`, `date`, `oneOf`…), erreurs (`invalid` 400, `conflict` 409…), notifications, et la classe `Api` qui déclare les routes. Une route reçoit un `Ctx` (membre identifié par `X-Fap-Key`, base, corps, `today` à l'heure de Paris). `{ admin: true }` la réserve à l'admin.
- Toute écriture (POST, PUT, DELETE) tourne dans une transaction, une seule à la fois (`lockWrites`) : lire puis écrire y est sûr. Une erreur lancée annule tout. Toujours passer par le `sql` du `Ctx`, jamais par `deps.sql`.
- `supabase/functions/api/features` : un fichier par domaine, avec ses règles (fonctions pures exportées), ses lectures et ses routes. `polls.ts`, `soiree.ts` (hôte, invités, items, lieux, historique), `weeks.ts`, `trips.ts` (règles, DTO, participation, archive), `trip-stages.ts` (options, votes, clôture), `trip-logistics.ts` (voitures, tâches), `rules.ts`, `birthdays.ts`, `gifts.ts`, `push.ts`, `reminders.ts`.
- Une date est un texte `AAAA-MM-JJ` partout, de la base au JSON : elle se compare telle quelle. Les colonnes `snake_case` arrivent en `camelCase` (`postgres.camel`).
- Notifications : toujours par `ctx.notify`, qui envoie après la transaction et supprime les abonnements révoqués. Les clés VAPID sont générées par l'API et gardées dans `fap.app_settings`.
- Relances : `pg_cron` appelle `POST /api/cron/reminders` avec le secret `cron.secret` de `fap.app_settings`, chaque heure en soirée ; `runReminders` ne fait rien avant 18 h à Paris et n'envoie jamais deux fois.
- Base : schéma `fap`, hors de la Data API, RLS activé sans policy. Seule l'API y accède. Toute nouvelle table va dans `fap` avec RLS activé. Ne jamais modifier une migration déjà jouée, en ajouter une.
- `supabase/functions/tests` : tests d'intégration sur une base Postgres neuve par fichier (`harness.ts`), avec les vraies migrations. Un test qui avance l'horloge (`app.time.now`) ou atteint un plafond a son `startApp()` à lui.
- Partage : `web/src/share.ts`. Le lien est `/?sondage={id}`, l'aperçu Messenger vient des balises Open Graph de `web/index.html`, les mêmes pour tous (ni Supabase gratuit ni GitHub Pages ne servent de HTML dynamique).
- GitHub Pages sert l'appli à la racine de `fap.masquence.fr`, et la servirait sous `/FAP/` sans ce domaine : dans le front, toute adresse construite à la main passe par `web/src/base.ts`. `404.html` est une copie de `index.html`, pour que les liens profonds ouvrent l'appli.
- Le service worker est généré par vite-plugin-pwa et charge `web/public/push-sw.js` pour le push. Il n'existe pas en dev : utiliser le build servi par `npm run preview` (voir README).
- Icônes des membres : sprites 20×20 en pixel art, sources `.pxs` dans `web/assets-src/icons`, PNG dans `web/public/icons`. Les dessiner avec le skill `pixel-art-aseprite`, jamais par génération d'image, et les afficher à un multiple entier de 20 px.
- Voyages côté front : le détail est découpé en `TripPage.tsx` et `Trip*Card.tsx` ; `web/src/trips.ts` porte les étapes et leurs libellés.
- Vie du groupe côté front : une page par fonction sous `/groupe/...` (`Commandements`, `Anniversaires`, `Cagnottes`, `Roue`), `GroupHeader` pour le retour et le titre.
- `web/src/device.ts` : installation et notifications côté appareil.
- `web/src/pages/SoireeCards.tsx` : les cartes d'une date calée (chez qui, invités, qui amène quoi, agenda), affichées par `PollPage`. Navigation : Accueil, Dispos, Voyages, Groupe (`/groupe` liste six entrées : commandements, anniversaires, cagnottes, roue, chez-moi, soirées passées).
- `web/src/pages` : un écran par fichier. Routage maison par chemin d'URL (`src/router.tsx`), membre courant et client d'API via `useSession()`.
- `web/` : front React. La clé arrive par le fragment `/#k=...`, est rangée dans le stockage local puis retirée de l'URL (`src/session.ts`).
- `.github/workflows/deploy.yml` : tests, puis mise en ligne à chaque push sur `main`. Ne pousser sur `main` et ne déployer que sur demande explicite.
- Commandes de dev, de test et de migration : voir le README. Toujours lancer les tests de l'API et le build du front avant de commiter.

## Documentation

`README.md`, `ROADMAP.md` et `CHANGELOG.md` sont mis à jour dans le même changement que le code à chaque feature.
