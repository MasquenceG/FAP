# Changelog

Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/).

## [Non publié]

### Modifié (passage à Supabase et GitHub Pages)

- L'API .NET sur Azure est réécrite en TypeScript dans une Edge Function Supabase, avec le même contrat HTTP. La base SQLite devient un schéma Postgres `fap`, fermé à la Data API. Les données d'Azure ne sont pas reprises : chacun reçoit un nouveau lien personnel et réactive ses notifications.
- Les écritures passent une par une (verrou Postgres) et les notifications partent après la réponse : voter n'attend plus les services de push.
- Les relances sont déclenchées par `pg_cron`, une fois par heure à partir de 18 h.
- Le front est servi par GitHub Pages, sur https://fap.masquence.fr, ou sous `/FAP/` sans domaine perso (`web/src/base.ts`), et déployé à chaque push sur `main`.
- Partage : la page `/s/{jeton}` disparaît, car ni Supabase (offre gratuite) ni GitHub Pages ne servent de page HTML dynamique. Le lien partagé est `/?sondage={id}`, avec un aperçu commun à tous les sondages ; le titre et la date calée partent dans le texte du partage, sauf avec le bouton Messenger, qui n'accepte qu'un lien.
- `GET /api/admin/links` renvoie la clé de chacun, et le front fabrique le lien.

### Corrigé (passage à Supabase)

- Un appareil abonné aux notifications de l'ancien serveur le détecte et propose de les réactiver, au lieu de se croire abonné.
- Le message affiché quand l'API tombe avait ses accents abîmés (`web/src/api.ts`).

### Retiré (passage à Supabase)

- `api/` (.NET), `infra/` (Bicep, script de déploiement Azure) et la configuration Static Web Apps.

### Modifié

- Icônes des membres en 20×20 (au lieu de 16×16) : elles remplissent presque tout le rond, sans changer la taille du rond. Affichées à 20 px (petit) ou 40 px (moyen et grand).
- Icône de Quent : un joint (`joint.pxs`) à la place de la grappe de raisin. L'icône d'un membre existant est remise à jour au démarrage de l'API (`Seed`).

### Corrigé

- Domaine perso : les liens personnels marchent sur https://fap.masquence.fr. L'API n'autorisait en CORS que l'adresse Azure du front ; `App__PublicUrl` pointe maintenant sur le domaine perso (liens personnels, partage Messenger) et `App__ExtraOrigins` garde l'adresse Azure autorisée. Le Bicep déclare le domaine (`customDomain`).

- Icône de l'appli installée : plus de cadre blanc autour du logo sur Android ni sur iOS. Les icônes « maskable » et Apple ont un fond aubergine plein cadre (`web/pwa-assets.config.ts`, `npm run icons`).

- Logo : le A et le P ne se chevauchent plus, l'espace est le même entre F et A qu'entre A et P.

### Ajouté (mise en ligne)

- Premier déploiement sur Azure (groupe `rg-fap`) : le Bicep crée aussi un registre d'images dédié, et `infra/deploy.ps1` enchaîne image de l'API, infrastructure et publication du front.

### Modifié et retiré (V4, retours du groupe)

- Chez-moi : la section s'appelle désormais « Chez-moi » (Groupe et titre de page) et le champ « À savoir » disparaît de la fiche lieu (formulaire, API, carte de soirée, base).
- Les FAP Awards sont retirés à la demande du groupe : page, routes `/api/awards`, tables et clôtures d'année en base. La page Groupe liste six entrées.
- Commandements gérés par l'admin seul, à la demande du groupe : les propositions et les pouces disparaissent (routes `/api/rules/proposals`, tables `RuleProposals` et `ProposalOpinions`, ligne « proposition de règle à trancher » de l'accueil). Tout le monde lit la liste ; l'admin ajoute (`POST /api/rules`, 140 caractères, 50 au plus, les 4 autres sont prévenus), modifie (`PUT /api/rules/{id}`), supprime et réordonne, sans notification. Migration `CommandementsAdmin`.
- Commandements : l'admin réordonne les commandements acceptés avec des boutons monter et descendre (`PUT /api/rules/order`, ids exactement ceux des commandements, sinon 400, aucune notification). Un commandement accepté arrive toujours en dernier.
- Semaines de vacances : la liste (Mes semaines et semaines suggérées d'un voyage) commence 6 semaines après le prochain samedi au lieu de la semaine qui vient (`WeekRules.LeadWeeks`).
- Migration `RetoursV4` : supprime les tables des awards, les lignes `AppSettings` `awards.%` et la colonne `Places.Notes`.

### Ajouté (V4, la vie du groupe)

- Commandements FAP (Groupe > Les commandements) : la liste des règles en vigueur, sans historique. N'importe qui propose une règle ou une modification (140 caractères, 10 propositions en attente au plus) ; chacun lève un pouce pour ou contre, à titre consultatif ; seul l'admin accepte (la règle arrive en fin de liste, ou remplace le texte de celle visée) ou refuse (sans laisser de trace). L'auteur peut retirer sa proposition, l'admin supprime une règle (et les propositions qui la visaient). Notifications : l'admin est prévenu d'une proposition, les 4 autres d'une règle acceptée.
- Anniversaires (Groupe > Les anniversaires) : chacun renseigne mois et jour, sans année (le 29 février est accepté et se fête le 28 hors année bissextile). Liste triée du plus proche au plus lointain. Les 4 autres sont prévenus 7 jours avant puis le jour même, une seule fois chacun (`BirthdayReminders`, dans le travail planifié de 18 h) ; ces rappels ne comptent pas dans la limite d'une relance par jour. Sur l'accueil, une ligne annonce les anniversaires des 7 prochains jours, jamais au fêté.
- Cagnotte cadeau (Groupe > Les cagnottes) : celui qui crée la cagnotte est l'acheteur ; chacun des 3 autres doit un quart du montant arrondi à l'euro supérieur. L'acheteur coche qui l'a remboursé, chacun coche sa part ; l'acheteur ou l'admin clôt ou supprime. Le fêté ne voit rien : la cagnotte est absente de sa liste, toutes ses routes répondent 404, aucune notification. Une ligne par part due dans « À toi de jouer ».
- Roue de décision (Groupe > La roue), entièrement dans le navigateur : les 5 membres décochables et des choix libres (12 au plus, 2 au moins), une roue SVG qui tourne en ralentissant, tirage avec `crypto.getRandomValues`, sans animation si `prefers-reduced-motion`. Géométrie et tirage dans `web/src/wheel.ts`.
- FAP Awards (Groupe > Les FAP Awards) : catégories proposées par tous (20 par an), un vote par catégorie et par membre, secret tant que l'année est ouverte (on ne voit que son vote et le nombre de votants). L'admin clôt l'année : gagnants (ex æquo possibles) et décompte pour tous, plus de vote (409), les 4 autres sont prévenus. Sélecteur pour revoir les années passées.
- La page Groupe liste sept entrées. Sur l'accueil, une ligne « proposition de règle à trancher » pour l'admin.

### Ajouté (V3, les vacances)

- Semaines de vacances : chacun déclare ses 26 prochaines semaines (samedi à samedi) possibles, impossibles ou avec congés posés (Voyages > Mes semaines). Une semaine tient pour qui est possible ou en congés ; l'outil classe celles qui tiennent pour les 5, puis pour 4 (en disant qui manque), congés posés d'abord, puis les plus proches.
- Voyages d'été et de ski, créés par l'admin avec les 5 membres. Six étapes (dates, budget, destination, logement, transport, checklist) ; les quatre premières passent par des options, un vote d'approbation et la clôture par l'admin (option choisie, ou la plus approuvée à défaut, la plus ancienne à égalité). Le voyage passe à « prêt » quand la checklist est close, puis s'archive avec son coût final et le lien de l'album.
- Logements : lien https, prix total et prix par personne (divisé par ceux qui partent, invités compris, arrondi à l'euro supérieur).
- Ski : niveau, location et forfait de chacun avec récapitulatif du groupe ; forfait 6 jours et note (altitude, domaine, ambiance) sur chaque station proposée.
- Transport : une voiture par conducteur, passagers et invités comptés dans les places (409 si c'est plein), liste de ceux qui n'ont pas de voiture.
- Checklist : tâches attribuées avec échéance, disponibles à toutes les étapes. Compte à rebours jusqu'au départ.
- Voyage à moins de 4 : un membre peut se retirer (il garde la lecture, ne vote plus et n'est plus relancé) ; le voyage affiche un avertissement sans rien bloquer.
- Notifications : nouveau voyage, étape close avec ce qui est décidé. Relances étendues : celui qui part sans avoir approuvé d'option à l'étape en cours est relancé (une par jour tous sujets confondus, pas le jour d'ouverture de l'étape). Ligne dans « À toi de jouer » sur l'accueil.

### Modifié (V3)

- La barre du bas passe à quatre onglets (Accueil, Dispos, Voyages, Groupe) : seul l'onglet actif affiche son libellé.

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
