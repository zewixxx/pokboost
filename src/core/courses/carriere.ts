import type { CourseModule } from "./types";

export const CARRIERE: CourseModule = {
  id: "carriere",
  title: "Mental et carrière",
  level: "Avancé",
  description: "Capital, variance, tilt, routine : ce qui sépare un bon joueur d'un joueur qui dure.",
  lessons: [
    {
      id: "capital",
      title: "Gérer son capital",
      minutes: 7,
      goal: "Choisir ses limites pour ne jamais tout perdre.",
      blocks: [
        { kind: "texte", text: "Le **capital** (bankroll) est l'argent réservé au poker, séparé de tout le reste. Il a un seul rôle : encaisser les mauvaises séries jusqu'à ce que ton avantage s'exprime. Sans règle, même un joueur gagnant finit ruiné." },
        { kind: "tableau", head: ["Format", "Prudent", "Normal", "Agressif"], rows: [
          ["Cash game 6-max", "50 caves", "30 caves", "20 caves"],
          ["Sit & Go", "100 droits d'entrée", "60", "40"],
          ["Expresso / Spin", "200", "130", "80"],
          ["Tournois, moins de 200 joueurs", "150", "100", "60"],
          ["Tournois, plus de 1 000 joueurs", "400", "250", "150"],
        ] },
        { kind: "liste", items: [
          "**Monter** : dès que tu as assez de caves pour la limite du dessus. Fais un essai de 3 à 5 caves.",
          "**Descendre** : dès que tu passes sous le seuil. Sans discuter, sans « encore une session ».",
          "**Retirer** : un pourcentage fixe, à date fixe, jamais après une grosse perte ni une grosse victoire.",
        ] },
        { kind: "attention", text: "Ne joue jamais avec l'argent du loyer, ni avec de l'argent emprunté. Un capital qu'on a peur de perdre fait prendre de mauvaises décisions." },
      ],
      keep: [
        "30 caves en cash game, 100 à 250 droits d'entrée en tournoi.",
        "Descendre de limite est une règle, pas un échec.",
        "L'argent du poker vit sur un compte à part.",
      ],
      quiz: [
        { question: "Tu as 500 €. Quelle cave maximale en cash game, règle normale ?", choices: ["10 €", "16 €", "50 €"], answer: 1, why: "500 ÷ 30 ≈ 16,6 €. La limite à 10 € la cave (NL10) est la bonne." },
        { question: "Ton capital passe sous le seuil de ta limite. Tu…", choices: ["Joues une dernière session", "Descends tout de suite"], answer: 1, why: "La règle ne sert que si elle s'applique dans les mauvais moments." },
      ],
      practice: { to: "bankroll", label: "Suivre son capital" },
    },
    {
      id: "variance",
      title: "La variance : ce qu'il faut accepter",
      minutes: 7,
      goal: "Savoir à quoi ressemble une mauvaise série normale.",
      blocks: [
        { kind: "texte", text: "La **variance** est l'écart entre ce que tu devrais gagner et ce que tu gagnes. Elle est bien plus grande qu'on ne l'imagine." },
        { kind: "tableau", head: ["Joueur gagnant", "Volume", "Finit perdant", "Pire descente probable"], rows: [
          ["Cash, +5 bb/100", "50 000 mains", "10 %", "1 500 bb (15 caves)"],
          ["Cash, +3 bb/100", "100 000 mains", "15 %", "2 200 bb (22 caves)"],
          ["Tournois 180 joueurs, +15 %", "1 000 tournois", "11 %", "73 droits d'entrée"],
          ["Tournois 1 000 joueurs, +20 %", "500 tournois", "26 %", "70 droits d'entrée"],
        ] },
        { kind: "texte", text: "Ces chiffres viennent du simulateur de l'application, avec un écart type de 90 bb pour 100 mains en cash game. Un joueur sur vingt vit une descente **deux fois pire**." },
        { kind: "texte", text: "Conclusion : sur quelques milliers de mains, ton résultat ne dit presque rien de ton niveau. Regarde plutôt tes **décisions**. La ligne « EV des tapis » enlève une partie de la chance ; la note de décision en enlève bien plus." },
        { kind: "attention", text: "L'inverse est vrai aussi : une bonne série ne prouve rien. C'est souvent après elle qu'on monte trop vite et qu'on cesse de travailler." },
      ],
      keep: [
        "Perdre sur 50 000 mains arrive à un bon joueur sur dix.",
        "Une descente de 15 à 20 caves est normale.",
        "Juge tes décisions, pas ta courbe.",
      ],
      quiz: [
        { question: "Tu perds 8 caves en 5 000 mains. Cela prouve que…", choices: ["Tu joues mal", "Rien à lui seul"], answer: 1, why: "C'est dans la zone normale même pour un joueur gagnant : relis tes mains pour savoir." },
        { question: "Quel indicateur est le moins sensible à la chance ?", choices: ["Le gain en euros", "L'EV perdue par décision"], answer: 1, why: "Elle ne dépend pas des cartes qui tombent." },
      ],
      practice: { to: "bankroll/variance", label: "Simuler sa propre variance" },
    },
    {
      id: "tilt",
      title: "Reconnaître et couper le tilt",
      minutes: 6,
      goal: "Arrêter de jouer avant que les émotions ne jouent à ta place.",
      blocks: [
        { kind: "texte", text: "Le **tilt**, c'est jouer moins bien que ce qu'on sait faire, sous l'effet d'une émotion. Pas seulement la colère : l'ennui, la fatigue, l'euphorie et l'envie de se refaire font les mêmes dégâts." },
        { kind: "titre", text: "Les signes" },
        { kind: "liste", items: [
          "Tu cliques plus vite que d'habitude.",
          "Tu justifies un paiement par « il bluffe forcément ».",
          "Tu ouvres des tables en plus pour récupérer.",
          "Tu regardes ton solde entre les mains.",
        ] },
        { kind: "titre", text: "Le plan, décidé à l'avance" },
        { kind: "liste", ordered: true, items: [
          "**Limite de perte** : trois caves dans la session, et tu arrêtes. Écris-la avant de commencer.",
          "**Pause** : au premier signe, deux minutes debout, loin de l'écran.",
          "**Fin** : au deuxième signe, la session est finie, quel que soit le résultat.",
          "**Note** : écris ce qui t'a fait sortir de ton jeu. Après dix notes, tu connaîtras ton déclencheur.",
        ] },
        { kind: "astuce", text: "Avec une note C au lieu d'une note A, un joueur à +5 bb/100 peut devenir perdant. Une heure de tilt efface dix heures de bon jeu : s'arrêter est la décision la plus rentable de la soirée." },
      ],
      keep: [
        "Le tilt, c'est toute émotion qui décide à ta place.",
        "Une limite de perte écrite avant la session.",
        "Deuxième signe : on ferme les tables.",
      ],
      quiz: [
        { question: "Tu viens de perdre un gros coup avec 80 % de chances de gagner. Le meilleur réflexe :", choices: ["Ouvrir une table de plus", "Deux minutes de pause, et noter la main pour plus tard"], answer: 1, why: "Le coup est bien joué : rien à corriger. Le risque, c'est la main suivante." },
        { question: "L'euphorie d'une grosse session…", choices: ["Est sans danger", "Peut faire jouer trop de mains"], answer: 1, why: "Se sentir invincible élargit les ranges et fait monter de limite trop tôt." },
      ],
      practice: { to: "journal", label: "Ouvrir son journal" },
    },
    {
      id: "routine",
      title: "Une semaine de travail efficace",
      minutes: 6,
      goal: "Organiser son temps entre jouer, revoir et apprendre.",
      blocks: [
        { kind: "texte", text: "Un joueur qui progresse passe à peu près **une heure à étudier pour trois heures de jeu**. Un débutant peut aller jusqu'à une pour une. Le plus important n'est pas la durée, mais la régularité." },
        { kind: "tableau", head: ["Moment", "Quoi", "Combien de temps"], rows: [
          ["Avant de jouer", "Objectif du jour, 10 questions d'échauffement", "10 min"],
          ["Pendant", "Marquer les mains difficiles, sans les analyser", "—"],
          ["Juste après", "Noter son état et sa note de jeu", "3 min"],
          ["Le lendemain", "Revoir les mains marquées et les grosses erreurs", "30 min"],
          ["Une fois par semaine", "Une fuite, une leçon, un exercice", "1 h"],
        ] },
        { kind: "texte", text: "Travaille **une seule fuite à la fois**, pendant une à deux semaines. La page Fuites te donne la plus coûteuse, avec la leçon et l'exercice qui vont avec. Quand sa courbe baisse, passe à la suivante." },
        { kind: "astuce", text: "Les questions ratées reviennent d'elles-mêmes quelques minutes, puis quelques jours plus tard. Dix minutes par jour valent mieux que deux heures le dimanche." },
        { kind: "texte", text: "Parler de ses mains avec un autre joueur motivé accélère tout. Présente la main sans le résultat : sinon, tout le monde juge la fin au lieu de la décision." },
      ],
      keep: [
        "Une heure d'étude pour trois de jeu.",
        "Une fuite à la fois.",
        "Un peu chaque jour plutôt que beaucoup rarement.",
      ],
      quiz: [
        { question: "Quand analyser une main difficile ?", choices: ["Pendant la partie", "Plus tard, à froid"], answer: 1, why: "Pendant la partie, marque-la : l'analyse prend ton attention et vient trop tôt." },
        { question: "Tu as trouvé cinq fuites. Tu…", choices: ["Les corriges toutes en même temps", "Commences par la plus coûteuse"], answer: 1, why: "Une habitude change si on se concentre sur elle seule." },
      ],
      practice: { to: "stats/fuites", label: "Voir ses fuites" },
    },
    {
      id: "devenir-pro",
      title: "Vivre du poker : ce qu'il faut savoir",
      minutes: 8,
      goal: "Décider avec des chiffres, pas avec un rêve.",
      blocks: [
        { kind: "texte", text: "Très peu de joueurs gagnent sur le long terme, et bien moins encore en vivent. Ce n'est pas impossible, mais c'est un métier : horaires, comptabilité, formation continue, et des mois sans salaire." },
        { kind: "titre", text: "Avant d'y penser sérieusement" },
        { kind: "liste", ordered: true, items: [
          "**Une preuve** : au moins 200 000 mains de cash game ou 2 000 tournois gagnants, à la limite qui paierait ton loyer.",
          "**Un capital poker** : le double de la règle habituelle, car tu vas en retirer de l'argent.",
          "**Une réserve de vie** : 6 à 12 mois de dépenses, sur un autre compte.",
          "**Un calcul honnête** : gain par heure × heures réelles, moins les impôts et cotisations.",
          "**Un plan de retour** : à quelle condition tu arrêtes, et ce que tu fais ensuite.",
        ] },
        { kind: "formule", formula: "gain par heure = bb/100 × mains par heure ÷ 100 × grosse blinde", example: "4 bb/100, 250 mains par heure, blinde à 0,50 € : 4 × 2,5 × 0,50 = 5 € de l'heure." },
        { kind: "texte", text: "L'exemple est volontairement modeste : c'est la réalité des petites limites. À côté d'un emploi, le poker peut rester un complément très sain. Beaucoup d'excellents joueurs font ce choix." },
        { kind: "attention", text: "Côté impôts, les gains réguliers d'un joueur dont c'est l'activité habituelle peuvent être imposables en France. Renseigne-toi auprès d'un professionnel avant de te lancer : cette application ne donne pas de conseil fiscal." },
      ],
      keep: [
        "Des résultats prouvés sur un gros volume, d'abord.",
        "Deux réserves séparées : jouer et vivre.",
        "Calcule ton taux horaire réel.",
      ],
      quiz: [
        { question: "Tu gagnes depuis 15 000 mains. Est-ce suffisant pour quitter ton travail ?", choices: ["Oui, si le gain est élevé", "Non, l'échantillon est bien trop petit"], answer: 1, why: "Sur 15 000 mains, la chance pèse plus que le niveau." },
        { question: "6 bb/100, 200 mains par heure, blinde à 1 €. Gain par heure ?", choices: ["6 €", "12 €", "60 €"], answer: 1, why: "6 × 2 × 1 = 12 € de l'heure, avant impôts." },
      ],
    },
    {
      id: "jouer-responsable",
      title: "Garder le contrôle",
      minutes: 4,
      goal: "Savoir repérer quand le jeu cesse d'être un jeu.",
      blocks: [
        { kind: "texte", text: "Le poker est un jeu d'argent, **interdit aux mineurs**. On peut travailler, progresser, et perdre quand même. Pose ces garde-fous avant d'en avoir besoin." },
        { kind: "liste", items: [
          "Fixe des **limites de dépôt et de temps** sur chaque room : elles le proposent toutes en France.",
          "Ne joue jamais pour récupérer une perte, ni pour payer une dette.",
          "Parle de tes résultats à quelqu'un, y compris des mauvais.",
        ] },
        { kind: "titre", text: "Des signes à prendre au sérieux" },
        { kind: "liste", items: [
          "Tu caches tes pertes ou ton temps de jeu.",
          "Tu empruntes pour jouer.",
          "Le jeu abîme ton sommeil, ton travail ou tes proches.",
        ] },
        { kind: "attention", text: "Besoin d'en parler ? **Joueurs Info Service** : 09 74 75 13 13, tous les jours de 8 h à 2 h, appel anonyme et non surtaxé. Tu peux aussi demander une interdiction volontaire de jeux auprès de l'Autorité nationale des jeux." },
      ],
      keep: [
        "Des limites fixées à l'avance, sur chaque room.",
        "On ne joue pas pour se refaire.",
        "Joueurs Info Service : 09 74 75 13 13.",
      ],
      quiz: [
        { question: "Tu as perdu plus que prévu ce mois-ci. Tu…", choices: ["Déposes pour te refaire", "Arrêtes jusqu'au mois prochain"], answer: 1, why: "Une limite qu'on repousse n'en est plus une." },
      ],
    },
  ],
};
