/** Où trouver ses historiques, room par room. Les chemins sont ceux de Windows, puis de macOS. */
export interface RoomHelp {
  id: string;
  name: string;
  beta?: boolean;
  steps: string[];
  folders: { system: "Windows" | "macOS"; path: string }[];
  note?: string;
}

export const ROOMS: readonly RoomHelp[] = [
  {
    id: "winamax",
    name: "Winamax",
    steps: [
      "Joue avec le logiciel Winamax sur ordinateur : il enregistre chaque main tout seul, sans réglage.",
      "Importe le dossier « history » de ton pseudo. Les résumés de tournois, rangés au même endroit, donnent tes gains.",
    ],
    folders: [
      { system: "Windows", path: "%APPDATA%\\winamax\\documents\\accounts\\<pseudo>\\history" },
      { system: "Windows", path: "Documents\\Winamax Poker\\accounts\\<pseudo>\\history" },
      { system: "macOS", path: "~/Library/Application Support/winamax/documents/accounts/<pseudo>/history" },
    ],
    note: "Les mains jouées sur téléphone ne sont pas enregistrées sur l'appareil.",
  },
  {
    id: "pokerstars",
    name: "PokerStars",
    steps: [
      "Dans le logiciel : Paramètres → Historique de jeu → Historique des mains.",
      "Coche « Enregistrer mon historique des mains » et choisis la langue « English » : c'est la seule que l'application sait lire.",
      "Fais de même dans « Résumés de tournois » pour avoir tes gains.",
      "Importe le dossier indiqué sur cet écran. Seules les mains jouées après ce réglage y figurent.",
    ],
    folders: [
      { system: "Windows", path: "%LOCALAPPDATA%\\PokerStars.FR\\HandHistory\\<pseudo>" },
      { system: "macOS", path: "~/Library/Application Support/PokerStarsFR/HandHistory/<pseudo>" },
    ],
  },
  {
    id: "ipoker",
    name: "PMU, PartyPoker.fr, Bwin, bet365",
    beta: true,
    steps: [
      "Le logiciel enregistre tes mains tout seul. Si rien n'apparaît, ouvre ses réglages, rubrique Général, et active l'enregistrement des mains sur l'ordinateur (« Store hand history locally »).",
      "Importe le dossier de ton pseudo indiqué sur cet écran. Les tournois y figurent avec ton classement et ton gain.",
    ],
    folders: [
      { system: "Windows", path: "%LOCALAPPDATA%\\PMU Poker\\data\\<pseudo>\\History\\Data" },
      { system: "Windows", path: "%LOCALAPPDATA%\\bwin Poker France\\data\\<pseudo>\\History\\Data" },
      { system: "Windows", path: "%LOCALAPPDATA%\\PartyPoker.fr\\data\\<pseudo>\\History\\Data" },
    ],
    note: "Ces rooms partagent le réseau iPoker et le même format de fichier. Lecture en version bêta : vérifie quelques mains après le premier import.",
  },
  {
    id: "betclic",
    name: "Betclic",
    beta: true,
    steps: ["Télécharge l'historique de tes mains depuis Betclic, ou demande-le au service client.", "Dépose ici le fichier .txt ou l'archive .zip reçue, telle quelle."],
    folders: [{ system: "Windows", path: "%LOCALAPPDATA%\\Betclic Poker.fr\\data\\<pseudo>\\History\\Data" }],
    note: "Ce dossier ne contient que les mains de l'ancien logiciel, remplacé fin 2024. Lecture en version bêta : vérifie quelques mains après le premier import.",
  },
  {
    id: "unibet",
    name: "Unibet",
    beta: true,
    steps: ["Le logiciel écrit un fichier par table et par tournoi dans ton dossier Documents, au fil du jeu.", "Importe le dossier « Exports » indiqué sur cet écran."],
    folders: [
      { system: "Windows", path: "Documents\\Unibet Poker\\History\\Exports" },
      { system: "macOS", path: "~/Documents/Unibet Poker/History/Exports" },
    ],
    note: "Lecture en version bêta : vérifie quelques mains après le premier import.",
  },
  {
    id: "ggpoker",
    name: "GGPoker",
    steps: [
      "Dans le logiciel, ouvre PokerCraft, puis choisis le type de partie.",
      "Télécharge l'historique des mains : tu obtiens un fichier .zip.",
      "Dépose ce .zip ici tel quel, inutile de l'ouvrir.",
    ],
    folders: [],
    note: "GGPoker masque le nom des adversaires : leurs statistiques ne valent que pour une même table.",
  },
  {
    id: "partypoker",
    name: "PartyPoker hors de France",
    beta: true,
    steps: ["Dans le logiciel : Options → Historique des mains, active l'enregistrement sur l'ordinateur.", "Importe le dossier « HandHistory » indiqué sur cet écran."],
    folders: [
      { system: "Windows", path: "C:\\Programs\\PartyGaming\\PartyPoker\\HandHistory\\<pseudo>" },
      { system: "Windows", path: "C:\\Programs\\PMU\\PMUPoker\\HandHistory\\<pseudo>" },
    ],
    note: "Le second dossier est celui de PMU avant son passage au réseau iPoker, début 2025. Lecture en version bêta : vérifie quelques mains après le premier import.",
  },
];
