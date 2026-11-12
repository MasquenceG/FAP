# Brainstorm FAP — clos le 2026-11-12

Cadrage du produit, issu de trois tours d'annotations entre Masquence et Claude. Ce document est figé : la suite se passe dans [ROADMAP.md](ROADMAP.md). Les hypothèses de la section 3 ont été acceptées telles quelles.

---

## 1. Cadre

- **Les 5** : Masquence (PC), Mammouth (mammouth), Rider (casque de moto), Quent (grappe de raisin), Kiki (parachute). Chacun a son icône partout.
- **Admin** : Masquence seul.
- **Accès** : un lien personnel par pote, zéro mot de passe.
- **Support** : PWA installée par tous (3 Android, 2 iOS), mobile d'abord, dark mode par défaut.
- **Public** : 26-29 ans, doit plaire du premier coup.
- **Problème n°1** : trouver une date selon les dispos.
- **Rythme** : surtout vendredi et samedi, parfois le samedi dès midi (midi, après-midi, soirée).
- **Seuils** : une soirée est validée à partir de 3 présents, un voyage à partir de 4. Les voyages durent une semaine.
- **Invités** : copines et autres potes viennent aux soirées et aux vacances, il faut les compter.
- **Écarté** : Rainbow Six, dépenses partagées, bot Messenger non officiel, messagerie, citations cultes, historique des règles, album photo par soirée.

Point d'attention iOS : les notifications push ne marchent que si la PWA est ajoutée à l'écran d'accueil (iOS 16.4 minimum). Un écran d'installation guidée est prévu pour les deux iPhone.

## 2. Périmètre par version

### V1 — Les dates

- **Accès et identité** : lien personnel, icône de chacun, dark mode.
- **Écran d'accueil « à toi de jouer »** : le prochain événement, puis seulement ce qui attend une action de ta part.
- **Calendrier de dispos commun** : une seule saisie sert aux soirées et aux vacances. Chaque jour montre les 5 icônes, allumées ou éteintes.
- **Dispos récurrentes** : chacun indique ses vendredis et samedis habituellement libres, l'outil propose la prochaine date possible.
- **Indispo ponctuelle en un tap** : « pas dispo ce week-end ».
- **Sondage de date express** : quelques créneaux, réponse oui / non / si besoin en un tap. La date est verrouillée dès que 3 présents sont acquis et que tout le monde a répondu.
- **Meilleure date à 4 ou à 3** : quand aucune date ne marche pour les 5, l'outil montre les meilleures options et qui manquerait.
- **Relance des retardataires** : une notification par jour à celui qui n'a pas voté, avec mur de la honte.
- **Messenger** : liens à aperçu riche (titre, date, état des votes) et bouton « Partager dans Messenger ».
- **Notifications push**.

### V2 — La soirée complète

- **Chez qui ?** : suggère celui qui a reçu le moins récemment.
- **Fiches lieux** : adresse, couchages, parking.
- **Qui amène quoi** : liste partagée avec attribution.
- **Invités** : chacun déclare ses +1 sur la soirée, comptés pour les couchages et la bouffe.
- **Export calendrier** (.ics / Google Calendar).
- **Historique des soirées** : qui était là, chez qui.

### V3 — Les vacances

- **Fenêtres de vacances** : chacun marque ses semaines possibles, impossibles ou « congés déjà posés ». L'outil sort les semaines où les 5 sont libres, puis celles à 4.
- **Pipeline par étapes** : dates, budget, destination, logement, transport, checklist, un vote par étape.
- **Shortlist de logements** : liens Airbnb / Booking, prix par personne (invités compris), votes.
- **Transport** : qui conduit, qui monte avec qui, invités compris.
- **Spécial ski** : niveaux, location, forfaits, comparatif de stations.
- **Checklist et compte à rebours** : tâches assignées avec échéances.
- **Archives** : historique des voyages, coût final, lien vers l'album Google Photos.

### V4 — La vie du groupe

- **Les commandements FAP** : la liste des règles en vigueur, façon tables de la loi (« Personne ne reste seul », « Celui qui a la déter fait »…).
- **Proposer ou amender** : n'importe qui propose une règle ou une modification. Les autres donnent un pouce pour ou contre, toi seul tranches.
- **Rappels d'anniversaires**.
- **Cagnotte cadeau** : qui a acheté le cadeau, combien, et qui l'a déjà remboursé.
- **Roue de décision**.
- **FAP Awards** annuels : tout le monde propose des catégories, tout le monde vote.

---

## 3. Hypothèses par défaut (ne réagis que si c'est faux)

- `[ ]` **H-a. Créneaux d'un week-end** : vendredi soir, samedi journée (dès midi), samedi soir. Pas de dimanche, pas de soirs de semaine par défaut, mais on peut ajouter un créneau libre à la main dans un sondage.
  >
- `[ ]` **H-b. Invités sans accès** : les +1 n'ont ni lien ni compte et ne votent pas. C'est le pote qui les invite qui les déclare (« je viens avec 1 personne »).
  >
- `[ ]` **H-c. Seuil de 3** : le seuil de 3 présents ne compte que les 5 membres, pas les invités.
  >
- `[ ]` **H-d. Qui lance** : n'importe lequel des 5 peut lancer un sondage de soirée. Seul l'admin crée un voyage.
  >
- `[ ]` **H-e. Cagnotte cachée** : le fêté ne voit pas la cagnotte de son propre cadeau. L'outil ne gère aucun paiement, il note juste qui a remboursé.
  >
- `[ ]` **H-f. Commandements** : pas de limite à 10, la liste grandit librement. Une règle refusée disparaît sans laisser de trace.
  >
- `[ ]` **H-g. Voyage à 4** : si un voyage part à 4, le cinquième garde l'accès en lecture au voyage mais n'est plus relancé.
  >
- `[ ]` **H-h. Ton de l'outil** : textes en français, tutoiement, humour de potes assumé (mur de la honte, relances taquines).
  >

## Idées en vrac

Ajoute ici tout ce qui te passe par la tête, une ligne par idée.

-
