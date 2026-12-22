/**
 * Tableaux préflop de référence.
 *
 * Ce sont des stratégies de base SIMPLIFIÉES : fréquences arrondies, peu de mains mixtes, une taille
 * de relance par situation. Elles suivent les grands principes issus des solveurs, sans prétendre
 * reproduire une solution exacte (celle-ci dépend de la taille, du rake et des adversaires).
 *
 * Les positions sont repérées par le nombre de joueurs qui parlent APRÈS le héros au premier tour
 * (bouton = 2, cutoff = 3…) : c'est ce qui fait une range, pas la taille de la table.
 */
import { classRange, rangeFraction, type ClassRange } from "../range";

export type ChartGame = "cash" | "mtt" | "spin";
export type ChartSituation = "ouverture" | "face-ouverture" | "face-3bet" | "face-limp";
export type ChartActionId = "raise" | "call" | "limp" | "check" | "allin";

export interface ChartSpec {
  id: string;
  game: ChartGame;
  situation: ChartSituation;
  /** Profondeur couverte, en bb. */
  depth: readonly [number, number];
  /** Joueurs derrière le héros (0 = grosse blinde, 1 = petite blinde, 2 = bouton…). */
  hero: number;
  /** Joueurs derrière l'adversaire au moment où il a ouvert (ou sur-relancé). */
  villain?: number;
  /** Duel : la petite blinde est aussi le bouton. */
  headsUp?: boolean;
  /** Face à un 3-bet : le relanceur parle-t-il après nous après le flop ? */
  villainInPosition?: boolean;
  /** Taille conseillée de la relance, en clair. */
  sizing: string;
  raise?: string;
  call?: string;
  limp?: string;
  allin?: string;
  note?: string;
}

const CASH: readonly [number, number] = [60, 1000];
const MTT: readonly [number, number] = [25, 1000];
const SHORT: readonly [number, number] = [12, 25];

// ── Ouvertures (personne n'est entré avant nous) ────────────────────────────────

const OPENINGS: ChartSpec[] = [
  ...(
    [
      [8, "77+, 66:0.5, ATs+, A5s-A4s, KTs+, QTs+, JTs, T9s:0.5, AJo+, KQo:0.5"],
      [7, "66+, A9s+, A5s-A4s, KTs+, QTs+, JTs, T9s, AJo+, KQo"],
      [6, "55+, A8s+, A5s-A3s, K9s+, QTs+, JTs, T9s, 98s:0.5, AJo+, ATo:0.5, KQo, KJo:0.5"],
      [5, "55+, 44:0.5, A2s+, K9s+, K8s:0.5, Q9s+, J9s+, T9s, 98s:0.5, 87s:0.5, 76s:0.5, 65s:0.5, ATo+, KJo+, QJo:0.5"],
      [4, "33+, 22:0.5, A2s+, K6s+, Q8s+, J9s+, J8s:0.5, T8s+, 98s, 87s, 76s, 65s:0.5, 54s:0.5, ATo+, KJo+, KTo:0.5, QJo"],
      [3, "22+, A2s+, K4s+, Q6s+, J8s+, J7s:0.5, T7s+, 97s+, 86s+, 76s, 75s:0.5, 65s, 54s, A9o+, A8o:0.5, KTo+, QTo+, JTo"],
      [2, "22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s:0.5, A2o+, K8o+, K7o:0.5, Q9o+, J9o+, T9o, T8o:0.5, 98o:0.5"],
      [1, "22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 54s, 53s:0.5, A2o+, K9o+, K8o:0.5, Q9o+, J9o+, T9o, 98o:0.5"],
    ] as const
  ).map(
    ([hero, raise]): ChartSpec => ({
      id: `cash-open-${hero}`,
      game: "cash",
      situation: "ouverture",
      depth: CASH,
      hero,
      sizing: hero === 1 ? "3 bb" : "2,5 bb",
      raise,
      ...(hero === 1
        ? { note: "Version « relance ou passe ». Les solveurs ajoutent des limps en petite blinde, pour un gain minime." }
        : {}),
    }),
  ),
  ...(
    [
      [8, "55+, A7s+, A5s-A3s, K9s+, Q9s+, J9s+, T9s, ATo+, KJo+"],
      [7, "44+, A2s+, K8s+, Q9s+, J9s+, T9s, 98s:0.5, ATo+, KJo+"],
      [6, "33+, A2s+, K7s+, Q9s+, Q8s:0.5, J9s+, T9s, T8s:0.5, 98s, 87s:0.5, ATo+, KJo+, KTo:0.5, QJo"],
      [5, "22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 98s, 87s, 76s:0.5, A9o+, KTo+, QJo"],
      [4, "22+, A2s+, K3s+, Q6s+, J8s+, T8s+, 97s+, 87s, 76s, 65s:0.5, A8o+, KTo+, QTo+, JTo:0.5"],
      [3, "22+, A2s+, K2s+, Q4s+, J7s+, T7s+, 97s+, 86s+, 76s, 75s:0.5, 65s, 54s:0.5, A5o+, A4o:0.5, K9o+, QTo+, Q9o:0.5, JTo, T9o:0.5"],
      [2, "22+, A2s+, K2s+, Q2s+, J3s+, T5s+, 95s+, 85s+, 74s+, 64s+, 53s+, 43s, A2o+, K5o+, K4o:0.5, Q8o+, J8o+, T8o+, 98o, 87o:0.5"],
    ] as const
  ).map(
    ([hero, raise]): ChartSpec => ({
      id: `mtt-open-${hero}`,
      game: "mtt",
      situation: "ouverture",
      depth: MTT,
      hero,
      sizing: "2 à 2,3 bb",
      raise,
    }),
  ),
  {
    id: "mtt-open-1",
    game: "mtt",
    situation: "ouverture",
    depth: [12, 1000],
    hero: 1,
    sizing: "3 bb",
    raise:
      "66+, A8s+, A3s-A2s, KTs+, K4s-K2s, QTs+, Q4s-Q2s, JTs, J6s-J5s, T6s, 95s, 85s, 74s, ATo+, KJo+, QJo, A4o-A2o:0.5",
    limp: "55-22, A7s-A4s, K9s-K5s, Q9s-Q5s, J9s-J7s, J4s-J2s, T9s-T7s, T5s-T3s, 98s-96s, 94s, 87s-86s, 84s, 76s-75s, 73s, 65s-63s, 54s-52s, 43s-42s, A9o-A5o, A4o-A2o:0.5, KTo-K2o, QTo-Q3o, JTo-J6o, T9o-T6o, 98o-96o, 87o-85o, 76o-75o, 65o-64o, 54o",
    note: "Avec l'ante, la petite blinde joue environ trois mains sur quatre : elle relance ses meilleures mains et quelques bluffs, et limpe le milieu.",
  },
  ...(
    [
      [8, "66+, A8s+, A5s, KTs+, QTs+, JTs, ATo+, KQo, KJo:0.5"],
      [7, "55+, A7s+, A5s-A4s, K9s+, QTs+, JTs, T9s, ATo+, KJo+"],
      [6, "44+, A4s+, K9s+, Q9s+, J9s+, T9s, ATo+, A9o:0.5, KJo+, KTo:0.5, QJo:0.5"],
      [5, "33+, A2s+, K8s+, Q9s+, J9s+, T8s+, 98s, A9o+, KTo+, QJo"],
      [4, "22+, A2s+, K6s+, Q8s+, J8s+, T8s+, 98s, 87s:0.5, A8o+, KTo+, QTo+, JTo:0.5"],
      [3, "22+, A2s+, K3s+, Q6s+, J7s+, T7s+, 97s+, 87s, 76s:0.5, A4o+, K9o+, QTo+, JTo"],
      [2, "22+, A2s+, K2s+, Q3s+, J5s+, T6s+, 96s+, 86s+, 75s+, 65s, A2o+, K6o+, Q8o+, J8o+, T8o+, 98o"],
    ] as const
  ).map(
    ([hero, raise]): ChartSpec => ({
      id: `mtt-court-open-${hero}`,
      game: "mtt",
      situation: "ouverture",
      depth: SHORT,
      hero,
      sizing: "2 bb",
      raise,
      note: "Sous 25 bb, les petits connecteurs assortis perdent de la valeur : on préfère les cartes hautes et les bloqueurs.",
    }),
  ),
];

// ── Cash game, face à une ouverture ─────────────────────────────────────────────

const vsOpen = (
  game: ChartGame,
  depth: readonly [number, number],
  sizing: string,
  hero: number,
  villain: number,
  raise: string,
  call: string,
  extra: Partial<ChartSpec> = {},
): ChartSpec => ({
  id: `${game}-${hero}-vs-${villain}`,
  game,
  situation: "face-ouverture",
  depth,
  hero,
  villain,
  sizing,
  raise,
  call,
  ...extra,
});

const CASH_VS_OPEN: ChartSpec[] = [
  vsOpen("cash", CASH, "8 bb", 4, 5,
    "JJ+, TT:0.5, AQs+, AJs:0.5, KQs, KJs:0.5, A5s-A4s, AKo, AQo:0.5",
    "TT:0.5, 99-77, 66-55:0.5, AJs:0.5, ATs, KJs:0.5, QJs:0.5, JTs:0.5, T9s:0.5"),
  vsOpen("cash", CASH, "8 bb", 3, 5,
    "JJ+, TT:0.5, AQs+, AJs:0.5, KQs, KJs:0.5, A5s-A4s, AKo, AQo:0.5",
    "TT:0.5, 99-66, 55:0.5, AJs:0.5, ATs, KJs:0.5, KTs:0.5, QJs, JTs, T9s, 98s:0.5, AQo:0.5"),
  vsOpen("cash", CASH, "8 bb", 3, 4,
    "TT+, 99:0.5, AJs+, ATs:0.5, KJs+, KTs:0.5, QJs:0.5, A5s-A3s, 76s:0.5, 65s:0.5, AQo+, AJo:0.25, KQo:0.25",
    "99:0.5, 88-66, 55-44:0.5, ATs:0.5, A9s:0.5, KTs:0.5, QJs:0.5, QTs, JTs, T9s, 98s:0.5, 87s:0.5"),
  vsOpen("cash", CASH, "8 bb", 2, 5,
    "QQ+, JJ:0.5, AKs, AQs:0.5, KQs:0.5, A5s-A4s, AKo, AQo:0.25",
    "JJ:0.5, TT-55, 44-22:0.5, AQs:0.5, AJs-A9s, A8s-A6s:0.5, KQs:0.5, KJs-KTs, K9s:0.5, QTs+, Q9s:0.5, J9s+, T9s, T8s:0.5, 98s, 87s, 76s, 65s, 54s:0.5, AQo:0.75, AJo:0.5, KQo:0.5"),
  vsOpen("cash", CASH, "8 bb", 2, 4,
    "JJ+, TT:0.5, AJs+, KQs:0.5, KJs:0.5, A5s-A3s, 76s:0.25, 65s:0.25, AKo, AQo:0.5, AJo:0.25, KQo:0.25",
    "TT:0.5, 99-44, 33-22:0.5, ATs-A8s, A7s-A6s:0.5, KQs:0.5, KJs:0.5, KTs, K9s:0.5, QTs+, Q9s, J9s+, T8s+, 98s, 97s:0.5, 87s, 76s:0.75, 65s:0.75, 54s, AQo:0.5, AJo:0.75, KQo:0.75"),
  vsOpen("cash", CASH, "8 bb", 2, 3,
    "TT+, 99:0.5, ATs+, A5s-A2s, KJs+, KTs:0.5, K9s:0.5, QJs:0.5, QTs:0.5, 76s:0.5, 65s:0.5, AQo+, AJo:0.5, KQo:0.5, KJo:0.25, A9o:0.25",
    "99:0.5, 88-33, 22:0.5, A9s-A6s, KTs:0.5, K9s:0.5, K8s:0.5, QJs:0.5, QTs:0.5, Q9s, Q8s:0.5, J9s+, J8s:0.5, T8s+, 98s, 97s:0.5, 87s, 86s:0.5, 76s:0.5, 65s:0.5, 54s, AJo:0.5, ATo:0.75, KQo:0.5, KJo:0.5, QJo:0.5"),
  vsOpen("cash", CASH, "11 bb", 1, 5,
    "TT+, AQs+, AJs:0.5, KQs, KJs:0.5, A5s-A4s:0.75, AKo, AQo:0.25",
    "99-88:0.5, AJs:0.5, ATs:0.25, JTs:0.25",
    { note: "En petite blinde, on joue hors de position et la grosse blinde peut encore relancer : 3-bet ou passe, presque jamais suivre." }),
  vsOpen("cash", CASH, "11 bb", 1, 4,
    "99+, AJs+, ATs:0.5, KJs+, QJs:0.5, A5s-A4s, AQo+, KQo:0.25",
    "88-77:0.5, ATs:0.5, JTs:0.5, T9s:0.25",
    { note: "3-bet ou passe, presque jamais suivre : la grosse blinde peut encore relancer." }),
  vsOpen("cash", CASH, "11 bb", 1, 3,
    "88+, 77:0.5, ATs+, A5s-A3s, KTs+, QJs, QTs:0.5, JTs:0.5, T9s:0.5, AJo+, KQo",
    "77:0.5, 66-55:0.5, QTs:0.5, JTs:0.5, T9s:0.5",
    { note: "3-bet ou passe, presque jamais suivre : la grosse blinde peut encore relancer." }),
  vsOpen("cash", CASH, "11 bb", 1, 2,
    "77+, 66:0.5, A9s+, A8s:0.5, A5s-A2s, K9s+, QTs+, Q9s:0.5, JTs, J9s:0.5, T9s, 98s:0.5, 87s:0.5, 76s:0.5, AJo+, ATo:0.5, KQo, KJo:0.5",
    "66:0.5, 55-33:0.5, A8s:0.5, A7s:0.5, Q9s:0.5, J9s:0.5, 98s:0.5, 87s:0.5",
    { note: "Face au bouton, on relance nettement plus large ; suivre reste rare." }),
  vsOpen("cash", CASH, "12 bb", 0, 5,
    "QQ+, JJ:0.5, AKs, AQs:0.5, KQs:0.5, KJs:0.25, A5s-A4s, 76s:0.25, 65s:0.25, AKo",
    "JJ:0.5, TT-22, AQs:0.5, AJs-A6s, A3s-A2s, KQs:0.5, KJs:0.75, KTs-K6s, Q8s+, J8s+, T8s+, T7s:0.5, 97s+, 86s+, 76s:0.75, 75s, 65s:0.75, 64s:0.5, 54s, 53s:0.5, AJo+, AKo:0, KQo"),
  vsOpen("cash", CASH, "12 bb", 0, 4,
    "QQ+, JJ:0.5, AQs+, AJs:0.25, KQs:0.5, KJs:0.25, QJs:0.25, A5s-A4s, 76s:0.25, 65s:0.25, AKo, AQo:0.25",
    "JJ:0.5, TT-22, AJs:0.75, ATs-A6s, A3s-A2s, KQs:0.5, KJs:0.75, KTs-K5s, QJs:0.75, QTs-Q8s, Q7s:0.5, J8s+, T8s+, T7s:0.5, 97s+, 96s:0.5, 86s+, 76s:0.75, 75s, 65s:0.75, 64s, 54s, 53s, 43s:0.5, AQo:0.75, AJo, ATo:0.5, KQo, KJo:0.5, QJo:0.25"),
  vsOpen("cash", CASH, "12 bb", 0, 3,
    "JJ+, TT:0.5, AJs+, ATs:0.5, KQs, KJs:0.5, QTs:0.25, J9s:0.25, T8s:0.25, 97s:0.25, 86s:0.25, 75s:0.25, 65s:0.5, A5s-A3s, AKo, AQo:0.75, AJo:0.25, KQo:0.5",
    "TT:0.5, 99-22, ATs:0.5, A9s-A6s, A2s, KJs:0.5, KTs-K3s, QJs, QTs:0.75, Q9s-Q6s, JTs, J9s:0.75, J8s-J7s, T9s, T8s:0.75, T7s, 98s, 97s:0.75, 96s, 87s, 86s:0.75, 85s, 76s, 75s:0.75, 74s:0.5, 65s:0.5, 64s, 54s, 53s, 43s, AQo:0.25, AJo:0.75, ATo, A9o:0.5, KQo:0.5, KJo, KTo:0.75, QJo, QTo:0.5, JTo:0.75"),
  vsOpen("cash", CASH, "12 bb", 0, 2,
    "TT+, 99:0.5, ATs+, A5s-A3s, KTs+, K7s-K5s:0.25, QJs, QTs:0.5, JTs:0.5, J9s:0.5, T9s:0.5, T8s:0.5, 98s:0.25, 87s:0.5, 76s:0.5, 65s:0.5, 54s:0.5, AJo+, ATo:0.25, KQo, KJo:0.25, A5o-A4o:0.25",
    "99:0.5, 88-22, A9s-A6s, A2s, K9s-K8s, K7s-K5s:0.75, K4s-K2s, QTs:0.5, Q9s-Q2s, JTs:0.5, J9s:0.5, J8s-J5s, T9s:0.5, T8s:0.5, T7s-T6s, 98s:0.75, 97s-95s, 87s:0.5, 86s-85s, 84s:0.5, 76s:0.5, 75s-74s, 65s:0.5, 64s-63s, 54s:0.5, 53s-52s, 43s, ATo:0.75, A9o-A6o, A5o-A4o:0.75, A3o:0.5, KJo:0.75, KTo-K9o, K8o:0.5, QJo-QTo, Q9o, JTo-J9o, T9o, T8o:0.5, 98o, 87o:0.5"),
  vsOpen("cash", CASH, "9 bb", 0, 1,
    "99+, ATs+, A5s-A2s, KTs+, K6s-K4s:0.5, QTs+, Q6s-Q5s:0.5, JTs, J9s:0.5, T9s:0.5, 98s:0.5, 87s:0.5, 76s:0.5, 65s:0.5, AJo+, ATo:0.5, KQo, KJo:0.5, A5o-A4o:0.5, K8o-K7o:0.25",
    "88-22, A9s-A6s, K9s-K7s, K6s-K4s:0.5, K3s-K2s, Q9s-Q7s, Q6s-Q5s:0.5, Q4s-Q2s, J9s:0.5, J8s-J5s, T9s:0.5, T8s-T6s, 98s:0.5, 97s-95s, 87s:0.5, 86s-85s, 76s:0.5, 75s-74s, 65s:0.5, 64s-63s, 54s-53s, 43s, ATo:0.5, A9o-A6o, A5o-A4o:0.5, A3o-A2o, KJo:0.5, KTo-K9o, K8o-K7o:0.75, QJo-Q8o, JTo-J8o, T9o-T8o, 98o-97o, 87o, 76o:0.5",
    { note: "Ici la grosse blinde a la position après le flop : elle défend large, en suivant comme en relançant." }),
];

// ── Cash game, notre ouverture est sur-relancée ─────────────────────────────────

const vs3bet = (
  hero: number,
  villainInPosition: boolean,
  raise: string,
  call: string,
  note?: string,
): ChartSpec => ({
  id: `cash-${hero}-vs-3bet-${villainInPosition ? "ip" : "oop"}`,
  game: "cash",
  situation: "face-3bet",
  depth: CASH,
  hero,
  villainInPosition,
  sizing: villainInPosition ? "24 bb" : "22 bb",
  raise,
  call,
  ...(note ? { note } : {}),
});

const CASH_VS_3BET: ChartSpec[] = [
  vs3bet(5, true,
    "KK+, QQ:0.5, AKs:0.5, A5s:0.5, AKo:0.5",
    "QQ:0.5, JJ-TT, 99:0.5, AKs:0.5, AQs, AJs:0.75, ATs:0.5, KQs, KJs:0.5, QJs:0.25, JTs:0.25, AKo:0.5"),
  vs3bet(5, false,
    "KK+, QQ:0.5, AKs:0.5, A5s:0.5, A4s:0.25, AKo:0.5",
    "QQ:0.5, JJ-77, 66-55:0.5, AKs:0.5, AQs-ATs, A9s:0.25, KQs-KTs, QJs, QTs:0.5, JTs, T9s, 98s:0.5, 87s:0.5, 76s:0.5, AKo:0.5, AQo:0.5",
    "En position contre les blindes, on suit bien plus large : la position compense l'initiative."),
  vs3bet(4, true,
    "KK+, QQ:0.5, AKs:0.5, A5s, A4s:0.25, AKo:0.5",
    "QQ:0.5, JJ-99, 88:0.5, AKs:0.5, AQs-ATs, KQs-KJs, KTs:0.5, QJs:0.5, JTs:0.5, T9s:0.25, AKo:0.5, AQo:0.25"),
  vs3bet(4, false,
    "KK+, QQ:0.5, AKs:0.5, A5s, A4s:0.5, AKo:0.5",
    "QQ:0.5, JJ-66, 55-44:0.5, AKs:0.5, AQs-A9s, A8s:0.25, KQs-KTs, K9s:0.5, QJs-QTs, Q9s:0.25, JTs, J9s:0.5, T9s, T8s:0.25, 98s, 87s, 76s:0.75, 65s:0.5, AKo:0.5, AQo:0.75, AJo:0.25, KQo:0.25"),
  vs3bet(3, true,
    "QQ+, JJ:0.25, AKs:0.5, AQs:0.25, A5s-A4s, KJs:0.25, AKo:0.75, AQo:0.25",
    "JJ:0.75, TT-88, 77:0.5, AKs:0.5, AQs:0.75, AJs-ATs, A9s:0.5, KQs, KJs:0.75, KTs, QJs, QTs:0.5, JTs, T9s:0.5, 98s:0.25, AKo:0.25, AQo:0.5, AJo:0.25, KQo:0.5"),
  vs3bet(3, false,
    "QQ+, JJ:0.25, AKs:0.5, A5s-A4s, A3s:0.5, KTs:0.25, AKo:0.75, AQo:0.25, KQo:0.25",
    "JJ:0.75, TT-55, 44-22:0.5, AKs:0.5, AQs-A8s, A7s-A6s:0.5, KQs-KJs, KTs:0.75, K9s, K8s:0.5, QJs-Q9s, JTs-J9s, T9s-T8s, 98s, 97s:0.5, 87s, 86s:0.5, 76s, 65s, 54s, AKo:0.25, AQo:0.75, AJo:0.75, ATo:0.25, KQo:0.5"),
  vs3bet(2, false,
    "QQ+, JJ:0.5, TT:0.25, AKs:0.5, AQs:0.25, A5s-A3s, K6s-K5s:0.5, KTs:0.25, Q9s:0.25, AKo:0.75, AQo:0.25, AJo:0.25, KQo:0.25, KJo:0.25",
    "JJ:0.5, TT:0.75, 99-33, 22:0.5, AKs:0.5, AQs:0.75, AJs-A6s, A2s:0.5, KQs-KJs, KTs:0.75, K9s-K7s, K6s-K5s:0.5, QJs-QTs, Q9s:0.75, Q8s, JTs-J8s, T9s-T8s, T7s:0.5, 98s-97s, 87s-86s, 76s-75s, 65s-64s, 54s, AKo:0.25, AQo:0.75, AJo:0.75, ATo:0.75, A9o:0.25, KQo:0.75, KJo:0.5, KTo:0.25, QJo:0.5, JTo:0.25"),
  vs3bet(1, true,
    "QQ+, JJ:0.5, AKs:0.5, A5s-A3s, K6s-K5s:0.5, KTs:0.25, AKo:0.75, AQo:0.25, KQo:0.25, A8o:0.25",
    "JJ:0.5, TT-55, 44-22:0.5, AKs:0.5, AQs-A8s, A7s-A6s:0.5, KQs-KJs, KTs:0.75, K9s, K8s:0.5, QJs-Q9s, JTs-J9s, J8s:0.5, T9s-T8s, 98s, 97s:0.5, 87s, 86s:0.5, 76s, 65s, 54s:0.5, AKo:0.25, AQo:0.75, AJo, ATo:0.5, KQo:0.75, KJo:0.5, QJo:0.25"),
];

// ── Tournoi, face à une ouverture ───────────────────────────────────────────────

const MTT_VS_OPEN: ChartSpec[] = [
  vsOpen("mtt", MTT, "3 fois l'ouverture", 4, 7,
    "QQ+, JJ:0.5, AKs, AQs:0.5, A5s-A4s:0.5, KQs:0.25, AKo",
    "JJ:0.5, TT-66, 55-22:0.5, AQs:0.5, AJs-ATs, A9s:0.5, KQs:0.75, KJs-KTs, QJs, QTs:0.5, JTs, T9s, 98s:0.5, AQo, AJo:0.5, KQo:0.5",
    { note: "Valable pour toutes les positions en milieu de parole et au cutoff, face à une ouverture en début de parole." }),
  vsOpen("mtt", MTT, "3 fois l'ouverture", 3, 5,
    "JJ+, TT:0.5, AQs+, AJs:0.5, A5s-A4s, KQs:0.5, KJs:0.25, AKo, AQo:0.5, KQo:0.25",
    "TT:0.5, 99-44, 33-22:0.5, AJs:0.5, ATs-A8s, A7s:0.5, KQs:0.5, KJs:0.75, KTs, K9s:0.5, QJs-QTs, Q9s:0.5, JTs-J9s, T9s, T8s:0.5, 98s, 87s:0.5, 76s:0.5, AQo:0.5, AJo, ATo:0.5, KQo:0.75, KJo:0.5"),
  vsOpen("mtt", MTT, "3 fois l'ouverture", 2, 7,
    "QQ+, JJ:0.5, AKs, AQs:0.5, A5s-A4s:0.5, KQs:0.25, AKo",
    "JJ:0.5, TT-44, 33-22:0.5, AQs:0.5, AJs-A8s, A7s:0.5, KQs:0.75, KJs-KTs, K9s:0.5, QJs-QTs, Q9s:0.5, JTs-J9s, T9s, T8s:0.5, 98s, 87s, 76s:0.5, AQo, AJo, ATo:0.5, KQo, KJo:0.5"),
  vsOpen("mtt", MTT, "3 fois l'ouverture", 2, 4,
    "TT+, AQs+, AJs:0.5, A5s-A3s, KQs:0.5, KJs:0.5, K9s:0.25, QTs:0.25, AKo, AQo:0.75, AJo:0.25, KQo:0.25, KJo:0.25",
    "99-22, AJs:0.5, ATs-A6s, A2s:0.5, KQs:0.5, KJs:0.5, KTs, K9s:0.75, K8s:0.5, QJs, QTs:0.75, Q9s, Q8s:0.5, JTs-J9s, J8s:0.5, T9s-T8s, 98s-97s, 87s, 76s, 65s, 54s:0.5, AQo:0.25, AJo:0.75, ATo, A9o:0.5, KQo:0.75, KJo:0.75, KTo:0.5, QJo, JTo:0.5"),
  vsOpen("mtt", MTT, "3 fois l'ouverture", 2, 3,
    "99+, ATs+, A5s-A2s, KJs+, K9s:0.25, K7s-K6s:0.5, QJs:0.25, QTs:0.5, J9s:0.25, T8s:0.25, AQo+, AJo:0.5, A8o:0.25, KQo:0.5, KJo:0.25, KTo:0.25",
    "88-22, A9s-A6s, KTs, K9s:0.75, K8s, K7s-K6s:0.5, K5s:0.5, QJs:0.75, QTs:0.5, Q9s-Q8s, Q7s:0.5, JTs, J9s:0.75, J8s, J7s:0.5, T9s, T8s:0.75, T7s:0.5, 98s-97s, 87s-86s, 76s-75s, 65s, 54s, AJo:0.5, ATo, A9o, A8o:0.75, A7o:0.5, KQo:0.5, KJo:0.75, KTo:0.75, K9o:0.5, QJo-QTo, JTo, T9o:0.5"),
  vsOpen("mtt", MTT, "3,5 à 4 fois l'ouverture", 1, 7,
    "QQ+, JJ:0.5, AKs, AQs:0.5, A5s-A4s:0.5, KQs:0.5, AKo",
    "JJ:0.5, TT-66, 55-22:0.5, AQs:0.5, AJs-A9s, KQs:0.5, KJs-KTs, QJs-QTs, JTs, T9s, 98s:0.5, AQo, AJo:0.5, KQo:0.5"),
  vsOpen("mtt", MTT, "3,5 à 4 fois l'ouverture", 1, 4,
    "TT+, AQs+, AJs:0.5, A5s-A3s, KQs:0.5, KJs:0.5, QJs:0.25, AKo, AQo:0.75, KQo:0.25",
    "99-44, 33-22:0.5, AJs:0.5, ATs-A7s, KQs:0.5, KJs:0.5, KTs-K9s, QJs:0.75, QTs-Q9s, JTs-J9s, T9s-T8s, 98s, 87s, 76s:0.5, AQo:0.25, AJo, ATo:0.5, KQo:0.75, KJo:0.5, QJo:0.25"),
  vsOpen("mtt", MTT, "3,5 à 4 fois l'ouverture", 1, 2,
    "88+, A9s+, A5s-A2s, KTs+, K6s-K5s:0.5, QTs:0.5, Q8s:0.25, J9s:0.5, T8s:0.5, 97s:0.25, AJo+, ATo:0.5, A5o-A4o:0.25, KQo, KJo:0.5, K9o:0.25",
    "77-22, A8s-A6s, K9s-K7s, K6s-K5s:0.5, QJs, QTs:0.5, Q9s, Q8s:0.5, JTs, J9s:0.5, J8s, T9s, T8s:0.5, T7s:0.5, 98s, 97s:0.5, 87s, 86s:0.5, 76s, 65s, 54s, ATo:0.5, A9o-A8o, A7o:0.5, KJo:0.5, KTo, QJo-QTo, JTo, T9o:0.5"),
  vsOpen("mtt", MTT, "4 fois l'ouverture", 0, 7,
    "QQ+, JJ:0.5, AKs, AQs:0.5, A5s-A4s:0.5, KQs:0.25, K5s:0.25, 76s:0.25, 65s:0.25, AKo:0.75",
    "JJ:0.5, TT-22, AQs:0.5, AJs-A6s, A5s-A4s:0.5, A3s-A2s, KQs:0.75, KJs-K6s, K5s:0.75, K4s-K2s, QJs-Q5s, Q4s-Q2s:0.5, JTs-J7s, J6s:0.5, T9s-T7s, T6s:0.5, 98s-96s, 87s-85s, 76s:0.75, 75s-74s, 65s:0.75, 64s-63s, 54s-53s, 43s, AKo:0.25, AQo-A5o, A4o-A2o:0.5, KQo-K9o, QJo-Q9o, JTo-J9o, T9o, T8o:0.5, 98o, 87o:0.75, 76o:0.5",
    { note: "L'ante et la petite mise à payer rendent la défense très rentable, même avec des mains modestes." }),
  vsOpen("mtt", MTT, "4 fois l'ouverture", 0, 5,
    "JJ+, TT:0.5, AQs+, AJs:0.5, A5s-A4s:0.75, KQs:0.5, K6s-K5s:0.25, QTs:0.25, J8s:0.25, 97s:0.25, 86s:0.25, 75s:0.25, AKo, AQo:0.5, KQo:0.25, A5o:0.25",
    "TT:0.5, 99-22, AJs:0.5, ATs-A6s, A5s-A4s:0.25, A3s-A2s, KQs:0.5, KJs-K7s, K6s-K5s:0.75, K4s-K2s, QJs, QTs:0.75, Q9s-Q3s, Q2s:0.5, JTs-J9s, J8s:0.75, J7s-J6s, J5s:0.5, T9s-T6s, 98s, 97s:0.75, 96s-95s, 87s, 86s:0.75, 85s, 84s:0.5, 76s, 75s:0.75, 74s, 65s-63s, 54s-53s, 52s:0.5, 43s, AQo:0.5, AJo-A6o, A5o:0.75, A4o-A2o, KQo:0.75, KJo-K8o, K7o:0.5, QJo-Q9o, Q8o:0.5, JTo-J8o, T9o-T8o, 98o, 97o:0.5, 87o, 76o, 65o:0.5"),
  vsOpen("mtt", MTT, "4 fois l'ouverture", 0, 3,
    "TT+, 99:0.5, ATs+, A5s-A3s:0.75, KJs+, K7s-K5s:0.25, QTs:0.5, Q8s:0.25, J8s:0.25, T7s:0.25, 96s:0.25, 85s:0.25, 74s:0.25, AQo+, AJo:0.5, A5o-A4o:0.25, KQo:0.5, K9o:0.25, QTo:0.25",
    "99:0.5, 88-22, A9s-A6s, A5s-A3s:0.25, A2s, KTs-K8s, K7s-K5s:0.75, K4s-K2s, QJs, QTs:0.5, Q9s, Q8s:0.75, Q7s-Q2s, JTs-J9s, J8s:0.75, J7s-J4s, J3s:0.5, T9s-T8s, T7s:0.75, T6s-T5s, T4s:0.5, 98s-97s, 96s:0.75, 95s, 87s-86s, 85s:0.75, 84s, 76s-75s, 74s:0.75, 73s:0.5, 65s-63s, 54s-52s, 43s-42s, 32s:0.5, AJo:0.5, ATo-A6o, A5o-A4o:0.75, A3o-A2o, KQo:0.5, KJo-KTo, K9o:0.75, K8o-K5o, K4o-K2o:0.75, QJo, QTo:0.75, Q9o-Q8o, Q7o:0.75, Q6o:0.5, JTo-J7o, T9o-T7o, 98o-97o, 96o:0.5, 87o-86o, 76o, 75o:0.5, 65o, 54o"),
  vsOpen("mtt", MTT, "4 fois l'ouverture", 0, 2,
    "99+, 88:0.5, A9s+, A5s-A2s:0.75, KTs+, K7s-K4s:0.25, QTs+:0.75, Q7s-Q5s:0.25, J9s:0.5, J7s:0.25, T8s:0.5, T6s:0.25, 96s:0.25, 85s:0.25, 75s:0.25, 64s:0.25, AJo+, ATo:0.5, A6o-A4o:0.25, KQo, KJo:0.5, K8o-K7o:0.25, QTo:0.25, J8o:0.25",
    "88:0.5, 77-22, A8s-A6s, A5s-A2s:0.25, K9s-K8s, K7s-K4s:0.75, K3s-K2s, QTs+:0.25, Q9s-Q8s, Q7s-Q5s:0.75, Q4s-Q2s, JTs, J9s:0.5, J8s, J7s:0.75, J6s-J2s, T9s, T8s:0.5, T7s, T6s:0.75, T5s-T3s, T2s:0.5, 98s-97s, 96s:0.75, 95s-94s, 93s:0.5, 87s-86s, 85s:0.75, 84s, 83s:0.5, 76s, 75s:0.75, 74s-73s, 65s, 64s:0.75, 63s-62s, 54s-52s, 43s-42s, 32s, ATo:0.5, A9o-A7o, A6o-A4o:0.75, A3o-A2o, KJo:0.5, KTo-K9o, K8o-K7o:0.75, K6o-K2o, QJo, QTo:0.75, Q9o-Q4o, Q3o-Q2o:0.75, JTo-J9o, J8o:0.75, J7o-J6o, J5o:0.75, J4o:0.5, T9o-T6o, T5o:0.5, 98o-96o, 95o:0.5, 87o-85o, 84o:0.25, 76o-75o, 74o:0.5, 65o-64o, 54o-53o, 43o:0.5",
    { note: "Face à une petite ouverture du bouton, avec l'ante, la grosse blinde ne jette que ses plus mauvaises mains." }),
  vsOpen("mtt", MTT, "3 fois l'ouverture", 0, 1,
    "TT+, 99:0.5, AJs+, ATs:0.5, A5s-A2s:0.5, KQs, KJs:0.5, K7s-K5s:0.25, Q8s-Q6s:0.25, J7s:0.25, T7s:0.25, 96s:0.25, 85s:0.25, AQo+, AJo:0.5, A5o-A2o:0.25, KQo:0.5, K8o-K6o:0.25, Q8o:0.25",
    "99:0.5, 88-22, ATs:0.5, A9s-A6s, A5s-A2s:0.5, KJs:0.5, KTs-K8s, K7s-K5s:0.75, K4s-K2s, QJs-Q9s, Q8s-Q6s:0.75, Q5s-Q2s, JTs-J8s, J7s:0.75, J6s-J4s, T9s-T8s, T7s:0.75, T6s-T5s, 98s-97s, 96s:0.75, 95s, 87s-86s, 85s:0.75, 84s, 76s-74s, 65s-63s, 54s-53s, 43s, AJo:0.5, ATo-A6o, A5o-A2o:0.75, KQo:0.5, KJo-K9o, K8o-K6o:0.75, K5o:0.5, QJo-Q9o, Q8o:0.75, Q7o:0.5, JTo-J8o, J7o:0.5, T9o-T8o, T7o:0.75, 98o-97o, 87o-86o, 76o, 65o",
    { note: "La petite blinde a relancé à 3 bb ; nous avons la position après le flop." }),
];

// ── Expresso / Spin (3 joueurs, 25 bb) et duel ──────────────────────────────────

const SPIN_DEPTH: readonly [number, number] = [12, 60];

const SPIN: ChartSpec[] = [
  {
    id: "spin-open-2",
    game: "spin",
    situation: "ouverture",
    depth: SPIN_DEPTH,
    hero: 2,
    sizing: "2 bb",
    raise:
      "22+, A2s+, K2s+, Q4s+, J6s+, T7s+, 97s+, 86s+, 76s, 65s, A2o+, K7o+, Q9o+, J9o+, T9o, K6o:0.5, Q8o:0.5, T8o:0.5, 98o:0.5",
  },
  {
    id: "spin-open-1",
    game: "spin",
    situation: "ouverture",
    depth: SPIN_DEPTH,
    hero: 1,
    sizing: "2 à 3 bb",
    raise:
      "77+, 66:0.5, A8s+, KTs+, QTs+, J9s:0.5, A4s-A2s:0.5, K4s-K2s:0.5, Q4s-Q2s:0.5, J5s:0.5, ATo+, KJo+, A4o-A2o:0.5, K4o-K2o:0.5",
    limp: "66:0.5, 55-22, A7s-A5s, A4s-A2s:0.5, K9s-K5s, K4s-K2s:0.5, Q9s-Q5s, Q4s-Q2s:0.5, JTs, J9s:0.5, J8s-J6s, J5s:0.5, T9s-T6s, 98s-96s, 87s-85s, 76s-74s, 65s-63s, 54s-53s, 43s-42s, J4s-J2s, T5s-T3s, 95s-94s, 84s, 73s, 52s, A9o-A5o, A4o-A2o:0.5, KTo-K5o, K4o-K2o:0.5, QJo-Q2o, JTo-J4o, T9o-T6o, 98o-96o, 87o-85o, 76o-75o, 65o-64o, 54o",
    note: "Petite blinde contre grosse blinde à trois joueurs : on joue environ trois mains sur quatre, surtout en limpant.",
  },
  vsOpen("spin", SPIN_DEPTH, "5 à 6 bb, ou tapis sous 18 bb", 0, 2,
    "99+, ATs+, KJs+, A5s-A3s:0.5, AJo+, KQo:0.5, QJs:0.5, K5s:0.5, Q7s:0.5, J7s:0.5",
    "88-22, A9s-A6s, A5s-A3s:0.5, A2s, KTs-K6s, K5s:0.5, K4s-K2s, QJs:0.5, QTs-Q8s, Q7s:0.5, Q6s-Q2s, JTs-J8s, J7s:0.5, J6s-J2s, T9s-T3s, 98s-95s, 87s-84s, 76s-74s, 65s-63s, 54s-53s, 43s, ATo-A2o, KQo:0.5, KJo-K2o, QJo-Q6o, JTo-J7o, J6o:0.5, T9o-T7o, 98o-97o, 96o:0.5, 87o-86o, 76o, 75o:0.5, 65o",
    { note: "Face à un min-raise, il suffit d'environ 25 % d'équité pour suivre : la défense est très large." }),
  vsOpen("spin", SPIN_DEPTH, "5 à 6 bb, ou tapis sous 18 bb", 1, 2,
    "99+, ATs+, A5s-A3s:0.5, KJs+, K9s:0.5, QJs:0.5, QTs:0.5, AJo+, ATo:0.5, KQo",
    "88-22, A9s-A6s, A5s-A3s:0.5, A2s, KTs, K9s:0.5, K8s-K7s, QJs:0.5, QTs:0.5, Q9s, JTs-J9s, T9s-T8s, 98s, 87s, 76s:0.5, ATo:0.5, A9o-A8o, KJo-KTo, QJo"),
  {
    id: "spin-hu-open",
    game: "spin",
    situation: "ouverture",
    depth: SPIN_DEPTH,
    hero: 1,
    headsUp: true,
    sizing: "2 bb",
    raise:
      "22+, A2s+, K5s+, Q7s+, J7s+, T7s+, 97s+, 86s+, 76s, 65s, 54s, A2o+, K8o+, Q9o+, J9o+, T9o, K7o-K6o:0.5, Q8o:0.5, J8o:0.5, T8o:0.5, 98o:0.5",
    limp: "K4s-K2s, Q6s-Q2s, J6s-J2s, T6s-T2s, 96s-92s, 85s-83s, 75s-73s, 64s-62s, 53s-52s, 43s-42s, 32s, K7o-K6o:0.5, K5o-K2o, Q8o:0.5, Q7o-Q2o, J8o:0.5, J7o-J2o, T8o:0.5, T7o-T4o, 98o:0.5, 97o-95o, 87o-84o, 76o-74o, 65o-63o, 54o-53o, 43o",
    note: "En duel, le bouton paie la petite blinde, parle en premier avant le flop et en dernier ensuite : il joue presque toutes ses mains.",
  },
  {
    id: "spin-hu-vs-open",
    game: "spin",
    situation: "face-ouverture",
    depth: SPIN_DEPTH,
    hero: 0,
    villain: 1,
    headsUp: true,
    sizing: "5 à 6 bb, ou tapis sous 18 bb",
    raise:
      "88+, A9s+, A5s-A3s:0.5, KTs+, K6s-K5s:0.5, QTs+:0.5, Q6s:0.5, J8s:0.5, T7s:0.5, ATo+, A5o-A4o:0.25, KJo+:0.5",
    call: "77-22, A8s-A6s, A5s-A3s:0.5, A2s, K9s-K7s, K6s-K5s:0.5, K4s-K2s, QTs+:0.5, Q9s-Q7s, Q6s:0.5, Q5s-Q2s, JTs-J9s, J8s:0.5, J7s-J2s, T9s-T8s, T7s:0.5, T6s-T3s, 98s-94s, 87s-84s, 76s-74s, 65s-63s, 54s-53s, 43s, A9o-A6o, A5o-A4o:0.75, A3o-A2o, KJo+:0.5, KTo-K2o, QJo-Q3o, JTo-J5o, T9o-T6o, 98o-96o, 87o-85o, 76o-75o, 65o, 54o",
  },
  {
    id: "spin-hu-vs-limp",
    game: "spin",
    situation: "face-limp",
    depth: SPIN_DEPTH,
    hero: 0,
    villain: 1,
    headsUp: true,
    sizing: "3 bb, ou tapis sous 12 bb",
    raise:
      "55+, A2s+:0.5, A8s+:1, KTs+, K4s-K2s:0.5, QTs+, Q5s-Q3s:0.5, JTs:0.5, J6s-J5s:0.5, T6s:0.5, 85s:0.5, 74s:0.5, A7o+, A5o-A2o:0.5, KTo+, K3o-K2o:0.5, QJo, QTo:0.5, Q4o-Q3o:0.5",
    note: "Toutes les autres mains sont gratuites : on check et on voit le flop.",
  },
];

export const CHARTS: readonly ChartSpec[] = [
  ...OPENINGS,
  ...CASH_VS_OPEN,
  ...CASH_VS_3BET,
  ...MTT_VS_OPEN,
  ...SPIN,
];

export interface ChartStrategy {
  raise: ClassRange | null;
  call: ClassRange | null;
  limp: ClassRange | null;
  allin: ClassRange | null;
}

const cache = new Map<string, ChartStrategy>();

/** Les ranges d'un tableau, action par action (poids = fréquence). */
export function strategyOf(chart: ChartSpec): ChartStrategy {
  let strategy = cache.get(chart.id);
  if (!strategy) {
    const read = (notation?: string) => (notation ? classRange(notation) : null);
    strategy = {
      raise: read(chart.raise),
      call: read(chart.call),
      limp: read(chart.limp),
      allin: read(chart.allin),
    };
    cache.set(chart.id, strategy);
  }
  return strategy;
}

/** Fréquence de chaque action pour une main donnée ; `fold` (ou `check` si c'est gratuit) complète à 1. */
export function frequencies(chart: ChartSpec, handClass: number) {
  const strategy = strategyOf(chart);
  const raise = strategy.raise?.[handClass] ?? 0;
  const call = strategy.call?.[handClass] ?? 0;
  const limp = strategy.limp?.[handClass] ?? 0;
  const allin = strategy.allin?.[handClass] ?? 0;
  return { raise, call, limp, allin, fold: Math.max(0, 1 - raise - call - limp - allin) };
}

/** Toutes les mains jouées, quelle que soit l'action. */
export function playedRange(chart: ChartSpec): ClassRange {
  const strategy = strategyOf(chart);
  const total = new Float32Array(169);
  for (const range of [strategy.raise, strategy.call, strategy.limp, strategy.allin])
    if (range) for (let id = 0; id < 169; id++) total[id] = Math.min(1, total[id] + range[id]);
  return total;
}

export const playedFraction = (chart: ChartSpec): number => rangeFraction(playedRange(chart));
