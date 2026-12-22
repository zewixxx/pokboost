/**
 * Pokboost contient un solveur, un calcul d'équité et de l'ICM : la plupart des rooms interdisent
 * ce genre de logiciel pendant que le leur est ouvert. Règles relevées en décembre 2026, reformulées ;
 * `source` mène au règlement ou, pour une room absente de France, à un article qui le résume.
 */
export interface LiveRoom {
  id: string;
  name: string;
  /** Nom du programme de la room, tel que Windows l'affiche. */
  program: RegExp;
  /** La règle est claire. Sinon aucune n'a été trouvée : la prudence reste conseillée. */
  strict: boolean;
  rule: string;
  /** Comment ranger ses tables chez elle. */
  tables: string;
  source?: string;
}

const UNKNOWN = {
  strict: false,
  rule: "Aucune règle trouvée sur les logiciels d'analyse. Par prudence, ferme Pokboost pendant que tu joues.",
  tables: "Demande à leur service client avant d'utiliser Range-tables.",
};

export const LIVE_ROOMS: readonly LiveRoom[] = [
  {
    id: "winamax",
    name: "Winamax",
    program: /^winamax/i,
    strict: true,
    rule: "Winamax interdit les solveurs et les calculateurs d'équité ou d'ICM, et peut contrôler les programmes ouverts dès que son logiciel tourne.",
    tables: "Dans le Playground, le bouton en forme de grille range les tables et les met à la même taille. Avec plusieurs écrans, ouvre un deuxième Playground.",
    source: "https://www.winamax.fr/cgu-poker",
  },
  {
    id: "pokerstars",
    name: "PokerStars",
    program: /^pokerstars(?!update|uninstall)/i,
    strict: true,
    rule: "PokerStars avertit les joueurs qui ont un outil d'analyse ouvert en même temps que son logiciel, même sans table et même si le solveur est désactivé.",
    tables: "Range-tables range les tables d'un clic : PokerStars autorise les scripts de rangement.",
    source: "https://www.pokerstars.com/poker/room/prohibited/",
  },
  {
    id: "unibet",
    name: "Unibet",
    program: /^unibet/i,
    strict: true,
    rule: "Unibet interdit les logiciels qui calculent la meilleure stratégie et peut repérer les programmes ouverts.",
    tables: "Demande à leur service client avant d'utiliser Range-tables.",
    source: "https://xauth.unibet.fr/fr/document/4/poker/pdf?operateur=34",
  },
  // « casino.exe » : le logiciel du réseau iPoker, dont se sert PMU Poker.
  { id: "pmu", name: "PMU Poker", program: /^(casino|pmu)/i, ...UNKNOWN },
  { id: "betclic", name: "Betclic", program: /^betclic/i, ...UNKNOWN },
  {
    id: "ggpoker",
    name: "GGPoker",
    program: /^(ggnet|ggpoker)/i,
    strict: true,
    rule: "GGPoker interdit tout logiciel de poker ouvert à côté du sien, même un outil de rangement.",
    tables: "Utilise les outils de Windows : Win + Z (Windows 11), Win + une flèche, ou FancyZones (Microsoft PowerToys).",
    source: "https://www.pokerstrategy.com/fr/news/world-of-poker/ggpoker-interdit-les-outils-de-poker-tiers/",
  },
  {
    id: "partypoker",
    name: "PartyPoker",
    program: /^party(poker|gaming)/i,
    strict: true,
    rule: "PartyPoker n'accepte que quelques outils nommés dans son règlement.",
    tables: "Utilise les outils de Windows : Win + Z (Windows 11) ou Win + une flèche.",
    source: "https://www.pokernews.com/news/promotions/2026/06/does-partypoker-allow-huds-in-2026-51434.htm",
  },
];

export const liveRoom = (id: string): LiveRoom | undefined => LIVE_ROOMS.find((room) => room.id === id);

/** Rooms ouvertes, d'après les noms des programmes en cours (« Winamax.exe »). */
export const roomsFrom = (programs: readonly string[]): LiveRoom[] => LIVE_ROOMS.filter((room) => programs.some((name) => room.program.test(name)));
