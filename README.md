<img src="public/icons/icon-192.png" width="96" alt="" />

# Pokboost

**Garde la tête froide. Chauffe ton jeu.**

Apprendre le poker, s'entraîner et analyser ses propres parties, du premier cours au solveur.
Gratuit en entier : pas de compte, pas de publicité, pas de version payante. Tes mains restent sur ton appareil.

**[Ouvrir l'application](https://zewixxx.github.io/pokboost/)** · [Télécharger la version Windows](https://github.com/zewixxx/pokboost/releases/latest)

![Accueil : le programme du jour, trois carreaux à allumer](docs/captures/accueil.webp)

## Ce que tu peux faire

**Apprendre**

- 40 leçons courtes, des règles au métier de joueur, chacune avec son quiz.
- Un entraînement à répétition espacée : préflop, tapis ou passe, cotes et outs, équité, décisions à la river.
- Une table contre des adversaires simulés : cash game, Sit & Go, Expresso ou duel, avec un commentaire après chaque décision.

**Analyser tes parties**

- Import de tes historiques, rejeu de chaque main et verdict motivé sur chacune de tes décisions.
- Tes fuites, classées par urgence et accompagnées d'un plan pour les corriger.
- « Rejouer mes erreurs » : tes vraies décisions ratées, remises en situation sans le verdict, mêlées à quelques bons coups, et reposées jusqu'à ce qu'elles soient acquises.
- Gains, marge d'erreur, part de chance des tapis, positions, style de jeu et fiches des adversaires.

**Calculer**

- La barre Boost (Ctrl + K) : écris comme tu parles, « as roi contre dames », « pot 30 mise 15 », « K8s 10 bb petite blinde », et la réponse se calcule sous tes yeux, sur ton appareil. Elle trouve aussi les écrans, les leçons, les mots du poker et les réglages.
- 66 tableaux préflop et un éditeur pour tes propres ranges.
- Équité entre mains et ranges, solveur turn et river.
- Tournoi : tapis ou passe, sur-relance à tapis, ICM et partage des gains, primes, structure.

**Garder le rythme**

- Trois étapes par jour, trois carreaux à allumer : l'emblème de l'accueil chauffe avec ta progression.

**Gérer sa carrière**

- Suivi de bankroll, limites conseillées, simulateur de variance et risque de ruine.
- Journal de séance, routine et objectifs.

| Verdict sur une main | Table contre l'ordinateur |
| --- | --- |
| ![Rejeu d'une main avec le verdict](docs/captures/analyse.webp) | ![Table de jeu, dont le liseré rougit avec le pot](docs/captures/jouer.webp) |
| **Barre Boost : une question, une réponse calculée** | **Sur téléphone** |
| ![Barre Boost](docs/captures/boost.webp) | ![Trois écrans sur téléphone](docs/captures/telephone.webp) |
| **Fuites classées par urgence** | **Tableaux préflop** |
| ![Liste des fuites](docs/captures/fuites.webp) | ![Tableau préflop](docs/captures/ranges.webp) |

## Rooms lues

| Room | Lecture |
| --- | --- |
| Winamax | Mains et résumés de tournois |
| PokerStars | Mains et résumés de tournois, en anglais |
| GGPoker | Archives téléchargées depuis PokerCraft |
| PMU, PartyPoker.fr, Bwin, bet365 (réseau iPoker) | Bêta |
| Betclic, Unibet, PartyPoker hors de France | Bêta |

Seul le Texas Hold'em No Limit est lu. « Bêta » veut dire que la lecture a été écrite d'après des descriptions du format, sans fichier réel sous la main : vérifie quelques mains après le premier import, et [signale ce qui cloche](https://github.com/zewixxx/pokboost/issues).

## Installer

**Navigateur, téléphone, tablette.** [Ouvre l'application](https://zewixxx.github.io/pokboost/) : il n'y a rien à installer. Après la première visite, elle fonctionne sans connexion. Réglages → Application explique comment en faire une icône sur ton écran d'accueil.

**Windows.** [Télécharge](https://github.com/zewixxx/pokboost/releases/latest) l'installeur, ou la version portable qui se lance sans rien installer. Cette version retrouve toute seule tes dossiers de mains. Les fichiers ne sont pas signés, car un certificat est payant : Windows peut donc afficher « Windows a protégé votre ordinateur ». Choisis « Informations complémentaires », puis « Exécuter quand même ».

## Vie privée

L'application n'a ni serveur, ni compte, ni mesure d'audience. Tes mains sont lues, analysées et gardées sur ton appareil. Pense à créer une sauvegarde de temps en temps : Réglages → Données.

La version Windows ne se connecte que si tu le demandes, pour chercher une mise à jour ou télécharger l'assistant local, facultatif.

## Avant et après la partie, jamais pendant

Pokboost contient un solveur, un calcul d'équité et de l'ICM. Les rooms interdisent ce genre de logiciel pendant que le leur est ouvert, parfois même sans table : ferme-le avant de jouer. Il ne lit ni les tables ouvertes ni l'écran. La version Windows te prévient quand une room est ouverte, et Aide → Pendant que tu joues résume les règles de chacune, avec les liens officiels.

**Ranger ses tables.** Le bouton « Ranger mes tables », sur l'accueil et dans le menu Démarrer, ouvre Range-tables et ferme Pokboost. C'est un petit programme séparé, sans aucune aide au jeu : il met toutes tes tables ouvertes à la même taille, sans chevauchement, et peut tout remettre comme avant. Il ne lit que le titre, la place et la taille des fenêtres. PokerStars autorise ce genre d'outil ; Winamax demande qu'on lui pose la question avant, et propose déjà une mosaïque dans son Playground.

## Ce que valent les verdicts

Chaque verdict indique sa méthode et sa fiabilité. Les tapis sont calculés, le turn et la river à deux joueurs passent par un solveur, le préflop suit des tableaux simplifiés, et le flop est une estimation réglée sur le solveur. Les mains adverses sont toujours estimées. Le détail est dans Aide → Méthode et limites.

## Développer

Il faut [Node.js](https://nodejs.org) 20.12 ou plus récent.

```bash
npm install
npm run dev             # site de développement, http://localhost:5173
npm test                # tests
npm run build           # site prêt à publier, dans dist/
npm run electron:dev    # fenêtre Windows en développement
npm run electron:build  # installeur et version portable, dans release/
```

| Dossier | Contenu |
| --- | --- |
| `src/core` | Moteur : cartes, équité, solveur, analyse, lecture des rooms, cours, questions de la barre Boost. Aucun lien avec l'affichage. |
| `src/data` | Stockage local, import, sauvegarde |
| `src/workers` | Calculs en arrière-plan |
| `src/features` | Un dossier par écran |
| `src/ui` | Composants communs, mouvement, sons, dessin par la carte graphique |
| `src/styles` | Couleurs, typographie et mouvement dans `tokens.css`, puis un fichier par famille |
| `electron` | Version Windows |
| `windows/range-tables` | Range-tables, le petit programme qui range les tables (C#, compilé avec les outils livrés dans Windows) |
| `scripts` | Typographie, fonctionnement hors ligne, données générées, vérification de la table (`npm run table:verifier`) |

## Publier

1. Crée un dépôt GitHub public nommé `pokboost` et envoies-y ce dossier, sur la branche `main`.
2. Dans le dépôt : Settings → Pages → Source : **GitHub Actions**. Puis onglet Actions → Site → Run workflow : le site se met en ligne. Relance-le pour le mettre à jour.
3. Pour la version Windows, réécris `.github/notes-de-version.md`, puis pose une étiquette du même numéro que dans `package.json` : `git tag v2.0.0`, puis `git push --tags`. Les deux fichiers apparaissent dans les Releases.

Si ton dépôt porte un autre nom, change `homepage` et `repository` dans `package.json` et les liens de cette page.

## Jeu responsable

Le poker est un jeu d'argent, interdit aux moins de 18 ans. Si le jeu te pèse, Joueurs Info Service répond au 09 74 75 13 13, tous les jours de 8 h à 2 h (appel anonyme et non surtaxé).

## Licence et marques

[MIT](LICENSE). Tu peux utiliser, modifier et partager ce projet librement. Les composants libres utilisés et leurs licences sont listés dans Réglages → Application.

Les polices Mona Sans et Inter sont sous licence libre (OFL).

Pokboost est un projet indépendant : il n'est lié à aucune room ni à aucun opérateur de jeu. Winamax, PokerStars, PMU, Betclic, Unibet, PartyPoker, Bwin et GGPoker sont des marques de leurs propriétaires ; leurs noms servent seulement à dire quels historiques l'application sait lire.

La table, les cartes, les enseignes, les jetons et le logo sont des dessins originaux, faits en CSS, en SVG et en code pour ce projet. Le logo se dessine à partir de `src/app/mark.ts` : `npm run icons` refait toutes les icônes.

Avant décembre 2026, l'application s'appelait Projet-pok. Les mains, les réglages et les sauvegardes de cette époque sont repris tels quels ; c'est pourquoi l'ancien nom reste dans quelques identifiants du code.
