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
- **Relances** : une par jour au maximum.
- **Interface** : PWA mobile d'abord, dark mode par défaut, textes en français, tutoiement, humour de potes.
- **Pas de messagerie** : l'intégration Messenger se limite aux liens à aperçu riche et au bouton de partage. Pas de bot non officiel.
- **iOS** : le push ne marche que PWA installée sur l'écran d'accueil (iOS 16.4+), d'où l'écran d'installation guidée.

## Environnement

- Seuls Docker, VS Code et Azure CLI sont installés sur la machine. Tout build, test ou script passe par un conteneur.
- La stack n'est pas encore validée (voir « Décisions ouvertes » de la roadmap).

## Documentation

`README.md`, `ROADMAP.md` et `CHANGELOG.md` sont mis à jour dans le même changement que le code à chaque feature.
