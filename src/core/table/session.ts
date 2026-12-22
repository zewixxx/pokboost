/** Une partie d'entraînement : format, niveaux de blindes, éliminations, recaves. */
import type { VillainProfile } from "../analysis/model";
import type { GameFormat } from "../hand/types";
import { round4 } from "../hand/types";
import { createRng, pick, randomInt, shuffle, type Rng } from "../rng";
import { BOT_STYLES } from "./bots";
import { LiveHand } from "./live";

export type GameMode = "cash6" | "duel" | "spin" | "sng6" | "finale";

export interface ModeSpec {
  id: GameMode;
  label: string;
  short: string;
  description: string;
  format: GameFormat;
  players: number;
  /** Tapis de départ en jetons et première grosse blinde. */
  stack: number;
  levels: { bigBlind: number; ante: number }[];
  handsPerLevel: number;
  /** Parts du prix total par place (vide en cash game). */
  payouts: number[];
}

const levels = (blinds: number[], ante = 0) => blinds.map((bigBlind, i) => ({ bigBlind, ante: i >= 3 ? Math.round(bigBlind * ante) : 0 }));

export const MODES: Record<GameMode, ModeSpec> = {
  cash6: {
    id: "cash6",
    label: "Cash game 6-max",
    short: "Cash 6-max",
    description: "100 blindes, recave automatique. Le format idéal pour travailler ses bases.",
    format: "cash",
    players: 6,
    stack: 10_000,
    levels: [{ bigBlind: 100, ante: 0 }],
    handsPerLevel: Infinity,
    payouts: [],
  },
  duel: {
    id: "duel",
    label: "Duel",
    short: "Duel",
    description: "Un seul adversaire, 100 blindes : on joue presque toutes les mains.",
    format: "cash",
    players: 2,
    stack: 10_000,
    levels: [{ bigBlind: 100, ante: 0 }],
    handsPerLevel: Infinity,
    payouts: [],
  },
  spin: {
    id: "spin",
    label: "Expresso / Spin",
    short: "Expresso",
    description: "Trois joueurs, 25 blindes, niveaux rapides : le gagnant prend tout.",
    format: "spin",
    players: 3,
    stack: 500,
    levels: levels([20, 30, 40, 60, 80, 100, 140, 200, 300, 400]),
    handsPerLevel: 8,
    payouts: [1],
  },
  sng6: {
    id: "sng6",
    label: "Sit & Go 6 joueurs",
    short: "Sit & Go",
    description: "75 blindes au départ, deux places payées : de quoi travailler la bulle.",
    format: "sng",
    players: 6,
    stack: 1500,
    levels: levels([20, 30, 40, 60, 80, 120, 160, 240, 320, 480, 640], 0.12),
    handsPerLevel: 10,
    payouts: [0.65, 0.35],
  },
  finale: {
    id: "finale",
    label: "Table finale",
    short: "Table finale",
    description: "Neuf joueurs, tapis inégaux, gros écarts de prix : l'école de l'ICM.",
    format: "mtt",
    players: 9,
    stack: 30_000,
    levels: [1000, 1200, 1600, 2000, 2500, 3000, 4000, 5000, 6000, 8000].map((bigBlind) => ({ bigBlind, ante: Math.round(bigBlind * 0.12) })),
    handsPerLevel: 12,
    payouts: [0.28, 0.19, 0.14, 0.105, 0.08, 0.063, 0.052, 0.046, 0.044],
  },
};

export interface SeatState {
  name: string;
  /** Jetons. */
  stack: number;
  style: VillainProfile | null;
  /** Place finale, une fois éliminé. */
  place?: number;
}

export interface SessionState {
  id: string;
  mode: GameMode;
  startedAt: string;
  seats: SeatState[];
  hero: number;
  /** Siège du bouton pour la prochaine main. */
  button: number;
  handNumber: number;
  /** Résultat cumulé du héros en cash game, en bb. */
  heroNet: number;
  finished: boolean;
}

const NAMES = [
  "Margot", "Théo", "Inès", "Bastien", "Lucie", "Karim", "Élodie", "Nico", "Salomé", "Hugo", "Fanny", "Yanis",
  "Clara", "Mehdi", "Jade", "Tristan", "Noémie", "Samir", "Alix", "Victor", "Léonie", "Gaspard", "Maya", "Ruben",
];

export type OpponentMix = "varie" | VillainProfile;

/** Répartition réaliste des profils quand on demande une table variée. */
const MIX: VillainProfile[] = ["standard", "large", "serre", "agressif", "passif", "standard", "large", "standard"];

/** `cast` impose les adversaires et leur style, au lieu de les tirer au sort. */
export function createSession(
  mode: GameMode,
  heroName: string,
  mix: OpponentMix,
  seed: number,
  startedAt: string,
  cast: readonly { name: string; style: VillainProfile }[] = [],
): SessionState {
  const spec = MODES[mode];
  const rng = createRng(seed);
  const names = shuffle(rng, NAMES.filter((name) => name !== heroName));
  const styles = shuffle(rng, MIX.slice(0, Math.max(spec.players - 1, 5)));
  const hero = 0;
  const seats = Array.from({ length: spec.players }, (_, i): SeatState => ({
    name: i === hero ? heroName : (cast[i - 1]?.name ?? names[i]),
    stack: mode === "finale" ? Math.round((spec.stack * (0.45 + 1.3 * rng())) / 100) * 100 : spec.stack,
    style: i === hero ? null : (cast[i - 1]?.style ?? (mix === "varie" ? styles[(i - 1) % styles.length] : mix)),
  }));
  return {
    id: `${mode}-${seed.toString(36)}`,
    mode,
    startedAt,
    seats,
    hero,
    button: randomInt(rng, spec.players),
    handNumber: 0,
    heroNet: 0,
    finished: false,
  };
}

export const levelOf = (session: SessionState): { index: number; bigBlind: number; ante: number } => {
  const spec = MODES[session.mode];
  const index = Math.min(spec.levels.length - 1, Math.floor(session.handNumber / spec.handsPerLevel));
  return { index, ...spec.levels[index] };
};

export interface DealtHand {
  live: LiveHand;
  /** Siège de la partie pour chaque joueur de la main. */
  seats: number[];
}

export function dealHand(session: SessionState, seed: number, playedAt: string): DealtHand {
  const spec = MODES[session.mode];
  const level = levelOf(session);
  const rng = createRng(seed);
  const seats = session.seats.flatMap((seat, i) => (seat.stack > 0 ? [i] : []));
  const live = new LiveHand({
    id: `${session.id}-${session.handNumber + 1}`,
    format: spec.format,
    sessionId: session.id,
    sessionName: spec.label,
    playedAt,
    players: seats.map((i) => ({ name: session.seats[i].name, stack: round4(session.seats[i].stack / level.bigBlind) })),
    button: seats.indexOf(session.button),
    hero: seats.indexOf(session.hero),
    ante: round4(level.ante / level.bigBlind),
    bigBlind: level.bigBlind,
    ...(spec.payouts.length ? { level: String(level.index + 1) } : {}),
    rng,
  });
  return { live, seats };
}

/** Reporte le résultat d'une main sur la partie : tapis, éliminations, bouton, recaves. */
export function settleHand(session: SessionState, { live, seats }: DealtHand): SessionState {
  const spec = MODES[session.mode];
  const { bigBlind } = levelOf(session);
  const next: SessionState = { ...session, seats: session.seats.map((seat) => ({ ...seat })), handNumber: session.handNumber + 1 };
  const before = session.seats.reduce((sum, seat) => sum + seat.stack, 0);
  seats.forEach((seat, i) => {
    const stack = (live.hand.players[i].stack + live.hand.net[i]) * bigBlind;
    next.seats[seat].stack = Math.max(0, Math.round(stack));
  });
  // Les arrondis ne doivent ni créer ni détruire de jetons.
  const drift = before - next.seats.reduce((sum, seat) => sum + seat.stack, 0);
  if (drift) {
    const richest = next.seats.reduce((best, seat, i) => (seat.stack > next.seats[best].stack ? i : best), 0);
    next.seats[richest].stack += drift;
  }

  if (spec.payouts.length === 0) {
    next.heroNet = round4(session.heroNet + live.hand.net[seats.indexOf(session.hero)]);
    // Chacun repart avec un tapis complet : on travaille toujours à la même profondeur.
    for (const seat of next.seats) if (seat.stack < spec.stack * 0.6 || seat.stack > spec.stack * 2.5) seat.stack = spec.stack;
  } else {
    const out = seats.filter((seat) => next.seats[seat].stack <= 0);
    const remaining = next.seats.filter((seat) => seat.stack > 0).length;
    // Éliminés sur la même main : celui qui avait le plus de jetons finit devant.
    out.sort((a, b) => session.seats[b].stack - session.seats[a].stack).forEach((seat, i) => {
      next.seats[seat].place = remaining + 1 + i;
    });
    if (remaining === 1) next.seats.find((seat) => seat.stack > 0)!.place = 1;
    next.finished = remaining === 1 || next.seats[next.hero].stack <= 0;
  }

  // Le bouton passe au prochain joueur encore assis.
  const count = next.seats.length;
  let button = session.button;
  for (let i = 1; i <= count; i++)
    if (next.seats[(session.button + i) % count].stack > 0) {
      button = (session.button + i) % count;
      break;
    }
  next.button = button;
  return next;
}

/** Quand le héros est éliminé avant la fin, sa place est connue tout de suite. */
export const heroPlace = (session: SessionState): number | null => session.seats[session.hero].place ?? null;

export const styleLabel = (style: VillainProfile | null): string => (style ? BOT_STYLES[style].label : "");

export const randomStyle = (rng: Rng): VillainProfile => pick(rng, MIX);
