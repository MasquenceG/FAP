# FAP

L'outil d'organisation d'un groupe de 5 potes : Masquence, Mammouth, Rider, Quent et Kiki.

## À quoi ça sert

- **Trouver une date** : calendrier de dispos commun et sondages express pour les soirées.
- **Organiser la soirée** : chez qui, qui amène quoi, combien d'invités.
- **Organiser les vacances** d'été et de ski : dates, logement, transport, checklist.
- **Faire vivre le groupe** : les commandements FAP, anniversaires, cagnotte cadeau, roue de décision.

Ce n'est pas une messagerie : le groupe garde Messenger, et l'outil y partage des liens à aperçu riche.

## Principes

- PWA installée sur le téléphone, mobile d'abord, dark mode par défaut.
- Un lien personnel par membre, aucun mot de passe.
- Un seul admin : Masquence.

## État

La V1 tourne en local : dispos de chacun, sondages de date, date calée automatiquement, notifications et relances, partage vers Messenger, installation guidée. La V2 aussi : une fois la date calée, on choisit chez qui (avec suggestion de tour), on déclare ses invités, on répartit qui amène quoi, on exporte vers son agenda ; chacun a une fiche « chez-moi » et l'historique garde les soirées passées. La V3 aussi : l'admin lance un voyage d'été ou de ski, le groupe déclare ses semaines possibles, puis chaque étape (dates, budget, destination, logement) se règle par un vote avant le transport en voiture, la checklist et l'archive du voyage. La V4 aussi : la page Groupe accueille les commandements (règles proposées par tous, tranchées par l'admin), les anniversaires avec leurs rappels, la cagnotte cadeau cachée au fêté, la roue de décision (les FAP Awards ont été retirés à la demande du groupe, et l'admin peut réordonner les commandements). Rien n'est encore déployé : les notifications, l'aperçu Messenger et l'installation restent à valider sur de vrais téléphones. Chaque membre a son icône en pixel art.

- [ROADMAP.md](ROADMAP.md) : ce qui sera construit, version par version.
- [BRAINSTORM.md](BRAINSTORM.md) : le détail des décisions de cadrage.
- [CHANGELOG.md](CHANGELOG.md) : l'historique des changements.

## En ligne

- Front : https://fap.masquence.fr (CNAME vers https://ashy-forest-0a5055603.8.azurestaticapps.net, qui marche aussi ; paramètre `customDomain` du Bicep). Les liens personnels et de partage sont construits sur le domaine perso (`App__PublicUrl`), l'adresse Azure reste autorisée en CORS (`App__ExtraOrigins`).
- API : https://fap-api.livelysand-4b99ee8b.francecentral.azurecontainerapps.io
- Tout est dans le groupe de ressources `rg-fap` (France Central) : Static Web App, Container App, registre d'images, stockage de la base, journaux.

Déployer la version du checkout courant (image de l'API, infrastructure, front) :

```bash
powershell -ExecutionPolicy Bypass -File infra/deploy.ps1
```

Afficher ton lien personnel d'admin en production (il donne accès aux liens des quatre autres) :

```bash
"https://fap.masquence.fr/#k=" + (az containerapp secret show -n fap-api -g rg-fap --secret-name admin-key --query value -o tsv)
```

## Développement

Stack : React + TypeScript + Vite (PWA), API ASP.NET Core .NET 10, SQLite, Azure, Bicep.

Rien n'est installé en local hormis Docker : build, tests et exécution passent par des conteneurs.

| Dossier | Contenu |
| --- | --- |
| `api/` | API ASP.NET Core, base SQLite, tests |
| `web/` | Front React en PWA |
| `infra/` | Infrastructure Azure en Bicep |

Lancer l'appli (front sur http://localhost:5173, API sur http://localhost:8080) :

```bash
docker compose up -d
```

Afficher les liens personnels de dev (ouvre celui de Masquence pour être admin) :

```bash
docker compose logs api | Select-String "Lien de"
```

Lancer les tests de l'API :

```bash
docker compose run --rm api dotnet test /src/Fap.slnx
```

Vérifier et builder le front :

```bash
docker compose run --rm web npm run build
```

Servir le build de production à la place du serveur de dev, pour tester le service worker et les notifications (arrête d'abord le front avec `docker compose stop web`) :

```bash
docker compose run --rm --service-ports web sh -c "npm install && npm run build && npm run preview"
```

Créer une migration de base après un changement de modèle (remplace `NomDeLaMigration`) :

```bash
docker compose run --rm api sh -c "dotnet tool install -g dotnet-ef --version '10.0.*' && /root/.dotnet/tools/dotnet-ef migrations add NomDeLaMigration"
```

Tout arrêter :

```bash
docker compose down
```

### Icônes des membres

Les icônes sont des sprites 16×16 en pixel art. Leur source est un fichier texte par icône dans `web/assets-src/icons/` (un caractère par pixel), le PNG utilisé par l'appli est dans `web/public/icons/`. Après une retouche, reconstruire le PNG avec l'outil Aseprite dockerisé de la machine et le copier dans l'appli (remplace les deux `pc` par le nom de l'icône) :

```bash
& "C:\Users\maxgo\source\claude-code\pixel-art\ase.ps1" build web\assets-src\icons\pc.pxs --out web\assets-src\icons\build; Copy-Item web\assets-src\icons\build\pc.png web\public\icons\
```

L'appli les affiche toujours à un multiple entier de 16 px (16, 32 ou 48) pour garder des pixels nets.

### Accès

Chaque membre a une clé secrète, portée par son lien personnel (`/#k=...`). La clé est générée au premier démarrage. Celle de l'admin peut être imposée par la variable `App__AdminKey`, ce qui lui permet d'entrer la première fois puis de récupérer les liens des autres depuis l'appli.

### Urls
Masquence (admin) : http://localhost:5173/#k=urGacNmE0NiGunanna64EOJ4Tt-lsxyQsGAu5Ti3-ZU
Mammouth : http://localhost:5173/#k=dR2xPROL-Y4U7ajcP87LM9IfDE9dQfY6S2GHZLFM7LY
Rider : http://localhost:5173/#k=nIY0UTQPaKAa7AcP4W0fuCIc-4HCjxihm0vuSpwvd3c
Quent : http://localhost:5173/#k=QxZYz0fgzmKN55CVQwGxWIevYeMDC3wnvYh_lEl1NuE
Kiki : http://localhost:5173/#k=zxmBEkhxwScVGkRNw8f-RbLGKibsY4RvALeBiTncReY