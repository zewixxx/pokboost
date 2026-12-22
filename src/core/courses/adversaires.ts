import type { CourseModule } from "./types";

export const ADVERSAIRES: CourseModule = {
  id: "adversaires",
  title: "Battre ses adversaires",
  level: "Avancé",
  description: "Théorie ou adaptation, statistiques, profils, choix des tables et travail au solveur.",
  lessons: [
    {
      id: "theorie-et-adaptation",
      title: "Théorie de base et adaptation",
      minutes: 7,
      goal: "Savoir quand suivre la théorie et quand s'en écarter.",
      blocks: [
        { kind: "texte", text: "La stratégie d'**équilibre** (GTO) est celle qu'aucun adversaire ne peut battre. Elle ne cherche pas à gagner le plus : elle garantit de ne pas pouvoir être exploité. Le jeu **exploitant** s'en écarte exprès, pour punir une erreur précise." },
        { kind: "tableau", head: ["Ce que fait l'adversaire", "Équilibre", "Adaptation"], rows: [
          ["Se couche trop au flop", "Miser une partie du temps", "Miser presque toujours, petit"],
          ["Paie trop à la river", "Un bluff pour deux valeurs", "Zéro bluff, mises plus grosses"],
          ["Ne bluffe jamais", "Défendre la moitié des mains", "Payer seulement avec de vraies mains"],
          ["Sur-relance sans arrêt", "Continuer une fois sur deux", "4-bet plus souvent, payer plus large"],
        ] },
        { kind: "texte", text: "En pratique : pars de l'équilibre contre un inconnu, et adapte-toi dès que tu as une **preuve**. Une preuve, c'est une statistique fiable ou un abattage, pas une impression." },
        { kind: "attention", text: "S'adapter ouvre une faille de ton côté. Si tu cesses de bluffer contre un payeur, un bon joueur le remarquera. Contre lui, reviens à l'équilibre." },
      ],
      keep: [
        "Équilibre par défaut, adaptation sur preuve.",
        "Aux petites limites, l'adaptation rapporte bien plus que la perfection théorique.",
        "Toute adaptation crée une faille : surveille-la.",
      ],
      quiz: [
        { question: "Contre un joueur que tu ne connais pas, tu joues…", choices: ["Le plus près possible de l'équilibre", "Très bluffeur"], answer: 0, why: "Sans information, la stratégie impossible à exploiter est la plus sûre." },
        { question: "Il paie 70 % des mises à la river. Tes bluffs…", choices: ["Augmentent", "Disparaissent"], answer: 1, why: "Un bluff du pot doit passer une fois sur deux : il ne passe que 30 %." },
      ],
    },
    {
      id: "lire-les-statistiques",
      title: "Lire les statistiques d'un joueur",
      minutes: 8,
      goal: "Interpréter cinq chiffres sans se faire piéger par un petit échantillon.",
      blocks: [
        { kind: "tableau", head: ["Statistique", "Ce qu'elle mesure", "Bon joueur, 6-max"], rows: [
          ["VPIP", "Mains où il met de l'argent avant le flop", "21 à 28 %"],
          ["PFR", "Mains qu'il relance avant le flop", "17 à 23 %"],
          ["3-bet", "Sur-relances quand il le peut", "7 à 11 %"],
          ["Fold au 3-bet", "Abandons quand on le sur-relance", "42 à 57 %"],
          ["AF", "Mises et relances ÷ suivis, après le flop", "2 à 3,5"],
          ["WTSD", "Flops vus qui vont à l'abattage", "25 à 31 %"],
        ] },
        { kind: "texte", text: "L'**écart entre VPIP et PFR** en dit plus que chaque chiffre seul. 24/20 : il entre en relançant, joueur solide. 40/12 : il suit presque tout, c'est un payeur." },
        { kind: "titre", text: "La taille de l'échantillon" },
        { kind: "texte", text: "Le VPIP se stabilise en une centaine de mains. Le fold au 3-bet, lui, demande des centaines de mains : il faut que le joueur ait ouvert **et** qu'on l'ait sur-relancé. Après 5 occasions, « 80 % » ne veut rien dire." },
        { kind: "astuce", text: "L'application affiche la marge d'erreur et grise les statistiques trop jeunes. Fie-toi à elles seulement quand elles passent « fiables »." },
      ],
      keep: [
        "VPIP/PFR d'abord, puis l'écart entre les deux.",
        "Compte les occasions, pas les mains.",
        "Une statistique jeune est un hasard, pas une lecture.",
      ],
      quiz: [
        { question: "Un joueur à 45/8 sur 300 mains est…", choices: ["Un payeur", "Un joueur solide", "Un maniaque"], answer: 0, why: "Il entre dans presque un coup sur deux, mais ne relance presque jamais." },
        { question: "Fold au 3-bet : 100 % sur 3 occasions. Tu en conclus…", choices: ["Qu'il faut le sur-relancer tout le temps", "Rien pour l'instant"], answer: 1, why: "Trois occasions ne permettent aucune conclusion." },
      ],
      practice: { to: "adversaires", label: "Voir les statistiques de ses adversaires" },
    },
    {
      id: "profils",
      title: "Les profils et comment les battre",
      minutes: 7,
      goal: "Reconnaître cinq styles et appliquer la bonne réponse.",
      blocks: [
        { kind: "tableau", head: ["Profil", "VPIP / PFR type", "La réponse"], rows: [
          ["Très serré", "12 / 10", "Vole ses blindes, fuis ses relances"],
          ["Solide", "24 / 20", "Évite les gros pots sans la position"],
          ["Large agressif", "30 / 25", "Paie plus large, laisse-le bluffer"],
          ["Payeur", "42 / 12", "Mise gros pour la valeur, jamais de bluff"],
          ["Hyper agressif", "55 / 40", "Resserre, paie avec tes mains moyennes"],
        ] },
        { kind: "texte", text: "Le **payeur** est ton meilleur client. Contre lui, une paire supérieure mise trois fois, même avec un kicker moyen. N'essaie jamais de lui faire comprendre quoi que ce soit : il n'écoute pas, il paie." },
        { kind: "texte", text: "Le joueur **très serré** ne te donne rien à l'abattage, mais il te laisse ses blindes à chaque tour. Quand il se réveille avec une relance après le flop, crois-le." },
        { kind: "attention", text: "Contre l'**hyper agressif**, la tentation est de répondre par la même folie. Fais l'inverse : laisse-le construire le pot, et paie. C'est inconfortable, et c'est ce qui rapporte." },
      ],
      keep: [
        "Payeur : valeur, valeur, valeur.",
        "Serré : vole-le, puis crois-le.",
        "Hyper agressif : laisse-le bluffer.",
      ],
      quiz: [
        { question: "Un joueur très serré relance ta mise à la turn. Tu as une paire supérieure.", choices: ["Je paie", "Je passe"], answer: 1, why: "Ses relances montrent presque toujours deux paires ou mieux." },
        { question: "Paire supérieure, kicker moyen, contre un payeur. À la river il checke.", choices: ["Je checke pour l'abattage", "Je mise encore pour la valeur"], answer: 1, why: "Il paiera avec des paires plus faibles : c'est la mise que beaucoup oublient." },
      ],
      practice: { to: "jouer", label: "S'entraîner contre un profil précis" },
    },
    {
      id: "choisir-ses-tables",
      title: "Choisir ses tables et son siège",
      minutes: 5,
      goal: "Gagner plus sans mieux jouer.",
      blocks: [
        { kind: "texte", text: "Le dixième meilleur joueur du monde, assis avec les neuf premiers, perd. Ton gain dépend de la **différence de niveau**, pas de ton niveau. Choisir sa table est donc une compétence de poker à part entière." },
        { kind: "liste", items: [
          "Cherche un **pot moyen élevé** et beaucoup de joueurs par flop : des payeurs sont là.",
          "Repère un joueur à plus de 40 % de VPIP, et assieds-toi **à sa gauche** : tu parleras après lui presque à chaque main.",
          "Quitte une table où tu ne vois plus aucun joueur faible, même si tu gagnes.",
        ] },
        { kind: "texte", text: "L'argent circule dans le sens de la parole : des joueurs qui parlent avant vers ceux qui parlent après. Les agressifs et les solides, mieux vaut les avoir **à ta droite** ; les serrés, à ta gauche, pour voler leurs blindes." },
        { kind: "attention", text: "Jouer une limite trop haute « parce qu'on s'ennuie » annule en une soirée des semaines de bonne sélection." },
      ],
      keep: [
        "On gagne grâce aux erreurs des autres : va où il y en a.",
        "Joueurs larges à ta droite, joueurs serrés à ta gauche.",
        "Partir d'une mauvaise table est une bonne décision.",
      ],
      quiz: [
        { question: "Où s'asseoir par rapport à un joueur très large ?", choices: ["À sa gauche", "À sa droite"], answer: 0, why: "Tu parles après lui : tu le vois entrer avant de décider." },
        { question: "Tu as 25 % de VPIP, les cinq autres sont entre 22 et 26. La table est…", choices: ["Excellente", "À quitter"], answer: 1, why: "Que des joueurs solides : il n'y a personne pour perdre." },
      ],
    },
    {
      id: "travailler-au-solveur",
      title: "Travailler avec un solveur",
      minutes: 8,
      goal: "Tirer une règle d'une solution, au lieu de la réciter.",
      blocks: [
        { kind: "texte", text: "Un **solveur** calcule l'équilibre pour deux ranges, un board et des tailles de mise donnés. Il ne sait rien de ton adversaire : il répond exactement à la question que tu poses, même si elle est mauvaise." },
        { kind: "liste", ordered: true, items: [
          "**Entre des ranges réalistes.** C'est 80 % du travail. Pars des tableaux, puis enlève ce qui aurait été joué autrement.",
          "**Regarde d'abord les fréquences globales** : mise-t-on souvent ? Gros ou petit ?",
          "**Regarde ensuite les familles** : que font les paires supérieures ? les tirages ? les mains sans rien ?",
          "**Change une seule chose** : la turn, la taille, une range. Ce qui change t'apprend la règle.",
          "**Écris une phrase.** « Sur une turn qui complète la quinte, je ralentis avec mes paires. »",
        ] },
        { kind: "attention", text: "Beaucoup de mains sont **indifférentes** : 60 % de mises, 40 % de checks, même EV. N'apprends pas ces pourcentages. Cherche plutôt les mains où une option perd nettement." },
        { kind: "texte", text: "Le solveur de l'application traite les **turns et les rivers** en tête-à-tête, avec chaque main précise et une erreur inférieure à 1 % du pot. Les flops demanderaient des heures de calcul dans un navigateur : pour eux, l'outil Équité montre l'avantage de range." },
      ],
      keep: [
        "Mauvaises ranges, mauvaise réponse.",
        "Des familles et des raisons, pas des pourcentages.",
        "Une phrase de règle par séance.",
      ],
      quiz: [
        { question: "Une main mise 55 % et checke 45 %, avec la même EV. Que retenir ?", choices: ["Il faut miser exactement 55 % du temps", "Les deux options se valent"], answer: 1, why: "L'indifférence signifie que tu ne perds rien, quel que soit ton choix." },
        { question: "Qu'est-ce qui change le plus le résultat ?", choices: ["Les ranges de départ", "Le nombre d'itérations"], answer: 0, why: "Le calcul est exact, mais il répond aux ranges que tu lui donnes." },
      ],
      practice: { to: "solveur", label: "Ouvrir le solveur" },
    },
  ],
};
