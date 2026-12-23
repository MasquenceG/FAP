# FAP

L'outil d'organisation d'un groupe de 5 potes : Masquence, Mammouth, Rider, Quent et Kiki.

## À quoi ça sert

- **Trouver une date** : calendrier de dispos commun et sondages express pour les soirées.
- **Organiser la soirée** : chez qui, qui amène quoi, combien d'invités.
- **Organiser les vacances** d'été et de ski : dates, logement, transport, checklist.
- **Faire vivre le groupe** : les commandements FAP, anniversaires, cagnotte cadeau, roue de décision.

Ce n'est pas une messagerie : le groupe garde Messenger, et l'outil y partage des liens à aperçu.

## Principes

- PWA installée sur le téléphone, mobile d'abord, dark mode par défaut.
- Un lien personnel par membre, aucun mot de passe.
- Un seul admin : Masquence.

## État

Les versions V1 à V4 sont faites : dispos, sondages de date, notifications et relances ; chez qui, invités, qui amène quoi, export agenda ; voyages étape par étape ; commandements, anniversaires, cagnotte cadeau, roue de décision. Les notifications, l'aperçu Messenger et l'installation restent à valider sur de vrais téléphones.

- [ROADMAP.md](ROADMAP.md) : ce qui sera construit, version par version.
- [BRAINSTORM.md](BRAINSTORM.md) : le détail des décisions de cadrage.
- [CHANGELOG.md](CHANGELOG.md) : l'historique des changements.

## En ligne

- Front : GitHub Pages, https://fap.masquence.fr
- API : Edge Function Supabase `api`, https://ndhhurtgrjqolglqtowx.supabase.co/functions/v1/api
- Base : Postgres du même projet Supabase, schéma `fap`

Un push sur `main` lance les tests puis met le front en ligne (`.github/workflows/deploy.yml`). Dans Settings > Pages, la source doit être « GitHub Actions ». Il déploie aussi l'API si le secret de dépôt `SUPABASE_ACCESS_TOKEN` existe ([créer un jeton](https://supabase.com/dashboard/account/tokens)). Sans lui, l'API se déploie à la main, depuis la racine du dépôt :

```bash
docker run --rm -it -v "${PWD}:/app" -w /app -e SUPABASE_ACCESS_TOKEN node:22 npx -y supabase@3.8.0 functions deploy api --remote=ndhhurtgrjqolglqtowx --use-api --yes
```

Une nouvelle migration (`supabase/migrations`) se joue à la main, avant l'API qui en dépend, dans le [SQL Editor](https://supabase.com/dashboard/project/ndhhurtgrjqolglqtowx/sql/new).

Afficher ton lien personnel d'admin, dans ce même SQL Editor (il donne accès aux liens des quatre autres) :

```sql
select 'https://fap.masquence.fr/#k=' || access_key from fap.members where is_admin;
```

Révoquer le lien d'un membre, s'il a fuité :

```sql
update fap.members set access_key = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') where name = 'Rider';
```

Domaine perso : `fap.masquence.fr` est déclaré dans Settings > Pages, et son CNAME pointe vers `masquenceg.github.io`. « Enforce HTTPS » doit y être coché : sans HTTPS, ni installation ni notifications. Si l'adresse change, relancer le workflow ; chacun doit alors rouvrir son lien personnel et réactiver ses notifications.

### Rester dans l'offre gratuite

| Limite Supabase | Ce que FAP consomme |
| --- | --- |
| 500 000 appels d'Edge Functions par mois | Quelques milliers : pas de rafraîchissement automatique, et le navigateur garde le préliminaire CORS deux heures |
| 500 Mo de base | Moins d'un Mo de données : ni photo ni fichier |
| Pause après 7 jours sans activité | Le cron du soir interroge la base 7 fois par jour. Supabase ne garantit pas que ça suffise : il prévient par mail avant une pause, et un clic sur « Resume project » relance le projet |

GitHub Pages et Actions sont gratuits tant que le dépôt est public.

## Développement

Stack : React + TypeScript + Vite (PWA), API TypeScript sur Deno (Supabase Edge Functions, Hono), Postgres.

Rien n'est installé en local hormis Docker : build, tests et exécution passent par des conteneurs.

| Dossier | Contenu |
| --- | --- |
| `supabase/functions/api` | L'API |
| `supabase/functions/tests` | Ses tests d'intégration |
| `supabase/migrations` | Le schéma de la base et le cron |
| `web/` | Front React en PWA |

Lancer l'appli (front sur http://localhost:5173, API sur http://localhost:8000) :

```bash
docker compose up -d
```

Afficher les liens personnels de dev (ouvre celui de Masquence pour être admin) :

```bash
docker compose exec db psql -U postgres -tc "select name, 'http://localhost:5173/#k=' || access_key from fap.members order by id"
```

Prendre en compte un changement de l'API :

```bash
docker compose restart api
```

Lancer les tests de l'API (chaque fichier crée puis supprime sa propre base) :

```bash
docker compose run --rm api test -A supabase/functions/tests
```

Vérifier et builder le front :

```bash
docker compose run --rm web npm run build
```

Servir le build de production à la place du serveur de dev, pour tester le service worker et les notifications (arrête d'abord le front avec `docker compose stop web`). `VITE_API_URL` vide le branche sur l'API locale, sinon il parlerait à la production :

```bash
docker compose run --rm --service-ports -e VITE_API_URL= web sh -c "npm install && npm run build && npm run preview"
```

Changer le schéma : ajouter un fichier `AAAAMMJJHHMMSS_nom.sql` dans `supabase/migrations`, sans jamais modifier une migration déjà jouée en ligne. En local, elles sont jouées à la création de la base, à effacer pour repartir de zéro :

```bash
docker compose down -v
```

Tout arrêter en gardant les données :

```bash
docker compose down
```

### Icônes des membres

Les icônes sont des sprites 20×20 en pixel art. Leur source est un fichier texte par icône dans `web/assets-src/icons/` (un caractère par pixel), le PNG utilisé par l'appli est dans `web/public/icons/`. Après une retouche, reconstruire le PNG avec l'outil Aseprite dockerisé de la machine et le copier dans l'appli (remplace les deux `pc` par le nom de l'icône) :

```bash
& "C:\Users\maxgo\source\claude-code\pixel-art\ase.ps1" build web\assets-src\icons\pc.pxs --out web\assets-src\icons\build; Copy-Item web\assets-src\icons\build\pc.png web\public\icons\
```

L'appli les affiche toujours à un multiple entier de 20 px (20 ou 40) pour garder des pixels nets.

### Accès

Chaque membre a une clé secrète, portée par son lien personnel (`/#k=...`). Les clés sont tirées au sort par la migration qui crée la base, et n'existent que là : ne jamais en écrire une dans ce dépôt, qui est public. L'admin retrouve les liens de tous sur son accueil.
