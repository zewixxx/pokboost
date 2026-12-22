/**
 * Ce qu'une main nous apprend sur un joueur : occasions et actions, sous forme de compteurs
 * additionnables. Toutes les statistiques de l'application (héros et adversaires) en découlent.
 */
import { reachedShowdown } from "../hand/state";
import type { Hand, HandAction, Street } from "../hand/types";

export const COUNTERS = [
  "hands",
  "vpip",
  "pfr",
  "limp",
  /** Première occasion d'ouvrir (personne n'est entré). */
  "openOpp",
  "open",
  "threeBetOpp",
  "threeBet",
  "callOpen",
  "foldTo3BetOpp",
  "foldTo3Bet",
  "fourBetOpp",
  "fourBet",
  "stealOpp",
  "steal",
  "foldToStealOpp",
  "foldToSteal",
  "squeezeOpp",
  "squeeze",
  "sawFlop",
  "cbetOpp",
  "cbet",
  "foldToCbetOpp",
  "foldToCbet",
  "turnCbetOpp",
  "turnCbet",
  "checkRaiseOpp",
  "checkRaise",
  /** Mises et relances, suivis, abandons après le flop. */
  "aggressive",
  "passive",
  "postflopFold",
  "riverCallOpp",
  "riverCall",
  "showdown",
  "wonShowdown",
  "wonWhenSawFlop",
  "allIn",
] as const;
export type Counter = (typeof COUNTERS)[number];
export type Counters = Record<Counter, number>;

export const emptyCounters = (): Counters =>
  Object.fromEntries(COUNTERS.map((key) => [key, 0])) as Counters;

export function addCounters(target: Counters, source: Counters): Counters {
  for (const key of COUNTERS) target[key] += source[key];
  return target;
}

const isRaise = (action: HandAction): boolean => action.type === "raise" || action.type === "bet";

/** Compteurs d'un joueur pour une main. */
export function countersFor(hand: Hand, player: number): Counters {
  const c = emptyCounters();
  c.hands = 1;
  const position = hand.players[player].position;
  const preflop = hand.actions.filter((action) => action.street === "preflop");

  let raises = 0;
  let callers = 0;
  let limpers = 0;
  let lastRaiser = -1;
  let opener = -1;
  let acted = false;
  let folded = false;
  /** Positions d'où une ouverture ressemble à un vol de blindes. */
  const stealSeats = new Set(["CO", "BTN", "SB"]);

  for (const action of preflop) {
    if (action.player === player) {
      const first = !acted;
      if (raises === 0) {
        if (first && limpers === 0 && position !== "BB") {
          c.openOpp = 1;
          if (action.type === "raise") c.open = 1;
          if (stealSeats.has(position)) {
            c.stealOpp = 1;
            if (action.type === "raise") c.steal = 1;
          }
        }
        if (first && action.type === "call") c.limp = 1;
      } else if (raises === 1 && lastRaiser !== player) {
        c.threeBetOpp = 1;
        if (action.type === "raise") c.threeBet = 1;
        if (action.type === "call") c.callOpen = 1;
        if (callers > 0) {
          c.squeezeOpp = 1;
          if (action.type === "raise") c.squeeze = 1;
        }
        if (
          (position === "BB" || position === "SB") &&
          callers === 0 &&
          opener >= 0 &&
          stealSeats.has(hand.players[opener].position)
        ) {
          c.foldToStealOpp = 1;
          if (action.type === "fold") c.foldToSteal = 1;
        }
      } else if (raises === 2 && opener === player) {
        c.foldTo3BetOpp = 1;
        c.fourBetOpp = 1;
        if (action.type === "fold") c.foldTo3Bet = 1;
        if (action.type === "raise") c.fourBet = 1;
      }
      if (action.type === "call" || action.type === "raise") c.vpip = 1;
      if (action.type === "raise") c.pfr = 1;
      if (action.type === "fold") folded = true;
      if (action.allIn) c.allIn = 1;
      acted = true;
    }
    if (action.type === "raise") {
      raises++;
      callers = 0;
      if (opener < 0) opener = action.player;
      lastRaiser = action.player;
    } else if (action.type === "call") {
      if (raises === 0) limpers++;
      else callers++;
    }
  }

  const postflop = hand.actions.filter((action) => action.street !== "preflop");
  if (!folded && hand.board.length >= 3) c.sawFlop = 1;

  /** Agresseur de la rue précédente, qui « peut » continuer de miser. */
  let aggressor = lastRaiser;
  let heroCbetFlop = false;
  for (const street of ["flop", "turn", "river"] as Street[]) {
    const actions = postflop.filter((action) => action.street === street);
    if (!actions.length) continue;
    let bets = 0;
    let streetAggressor = -1;
    let checkedFirst = false;
    let cbetByAggressor = false;
    for (const action of actions) {
      const mine = action.player === player;
      if (mine) {
        if (bets === 0 && player === aggressor && !checkedFirst) {
          if (street === "flop") {
            c.cbetOpp = 1;
            if (action.type === "bet") {
              c.cbet = 1;
              heroCbetFlop = true;
            }
          } else if (street === "turn" && heroCbetFlop) {
            c.turnCbetOpp = 1;
            if (action.type === "bet") c.turnCbet = 1;
          }
        }
        if (bets === 1 && cbetByAggressor && street === "flop" && player !== aggressor) {
          c.foldToCbetOpp = 1;
          if (action.type === "fold") c.foldToCbet = 1;
        }
        if (bets >= 1 && checkedFirst) {
          c.checkRaiseOpp++;
          if (action.type === "raise") c.checkRaise++;
        }
        if (bets >= 1 && street === "river") {
          c.riverCallOpp++;
          if (action.type === "call" || action.type === "raise") c.riverCall++;
        }
        if (isRaise(action)) c.aggressive++;
        else if (action.type === "call") c.passive++;
        else if (action.type === "fold") {
          c.postflopFold++;
          folded = true;
        }
        if (action.type === "check") checkedFirst = true;
        if (action.allIn) c.allIn = 1;
      }
      if (isRaise(action)) {
        if (bets === 0 && action.player === aggressor) cbetByAggressor = true;
        else cbetByAggressor = false;
        bets++;
        streetAggressor = action.player;
      }
    }
    if (streetAggressor >= 0) aggressor = streetAggressor;
  }

  if (!folded && reachedShowdown(hand) && c.sawFlop) {
    c.showdown = 1;
    if (hand.collected[player] > 0) c.wonShowdown = 1;
  }
  if (c.sawFlop && hand.collected[player] > 0) c.wonWhenSawFlop = 1;
  return c;
}

export interface StatDefinition {
  id: StatId;
  label: string;
  /** Une phrase qui explique ce que mesure la statistique. */
  help: string;
  /** Fourchette saine [min, max] en cash 6-max puis en tournoi. */
  healthy: { cash: [number, number]; mtt: [number, number] };
  kind: "percent" | "ratio";
  read: (c: Counters) => { value: number; sample: number };
}

export type StatId =
  | "vpip"
  | "pfr"
  | "threeBet"
  | "foldTo3Bet"
  | "fourBet"
  | "steal"
  | "foldToSteal"
  | "limp"
  | "squeeze"
  | "cbet"
  | "foldToCbet"
  | "turnCbet"
  | "checkRaise"
  | "af"
  | "wtsd"
  | "wsd"
  | "wwsf"
  | "riverCall";

const share =
  (part: Counter, whole: Counter) =>
  (c: Counters): { value: number; sample: number } => ({
    value: c[whole] ? (c[part] / c[whole]) * 100 : Number.NaN,
    sample: c[whole],
  });

export const STATS: readonly StatDefinition[] = [
  { id: "vpip", label: "VPIP", help: "Part des mains où l'on met volontairement de l'argent avant le flop.", healthy: { cash: [21, 28], mtt: [19, 27] }, kind: "percent", read: share("vpip", "hands") },
  { id: "pfr", label: "PFR", help: "Part des mains relancées avant le flop.", healthy: { cash: [17, 23], mtt: [15, 21] }, kind: "percent", read: share("pfr", "hands") },
  { id: "threeBet", label: "3-bet", help: "Part des sur-relances quand un adversaire a ouvert.", healthy: { cash: [7, 11], mtt: [6, 10] }, kind: "percent", read: share("threeBet", "threeBetOpp") },
  { id: "foldTo3Bet", label: "Fold au 3-bet", help: "Part des abandons quand notre ouverture est sur-relancée.", healthy: { cash: [42, 57], mtt: [45, 60] }, kind: "percent", read: share("foldTo3Bet", "foldTo3BetOpp") },
  { id: "fourBet", label: "4-bet", help: "Part des sur-sur-relances face à un 3-bet.", healthy: { cash: [8, 16], mtt: [8, 18] }, kind: "percent", read: share("fourBet", "fourBetOpp") },
  { id: "steal", label: "Vol de blindes", help: "Part des ouvertures au cutoff, au bouton et en petite blinde quand personne n'est entré.", healthy: { cash: [36, 48], mtt: [35, 50] }, kind: "percent", read: share("steal", "stealOpp") },
  { id: "foldToSteal", label: "Fold face au vol", help: "Part des abandons en blindes face à une ouverture tardive.", healthy: { cash: [52, 68], mtt: [40, 60] }, kind: "percent", read: share("foldToSteal", "foldToStealOpp") },
  { id: "limp", label: "Limp", help: "Part des mains où l'on se contente de payer la grosse blinde.", healthy: { cash: [0, 4], mtt: [0, 8] }, kind: "percent", read: share("limp", "hands") },
  { id: "squeeze", label: "Squeeze", help: "Part des sur-relances quand il y a déjà une ouverture et un suiveur.", healthy: { cash: [6, 12], mtt: [5, 11] }, kind: "percent", read: share("squeeze", "squeezeOpp") },
  { id: "cbet", label: "C-bet flop", help: "Part des mises au flop quand on a pris l'initiative avant le flop.", healthy: { cash: [50, 68], mtt: [52, 72] }, kind: "percent", read: share("cbet", "cbetOpp") },
  { id: "foldToCbet", label: "Fold au c-bet", help: "Part des abandons au flop face à la mise du relanceur.", healthy: { cash: [38, 50], mtt: [38, 52] }, kind: "percent", read: share("foldToCbet", "foldToCbetOpp") },
  { id: "turnCbet", label: "C-bet turn", help: "Part des deuxièmes mises après un c-bet payé au flop.", healthy: { cash: [42, 58], mtt: [40, 56] }, kind: "percent", read: share("turnCbet", "turnCbetOpp") },
  { id: "checkRaise", label: "Check-raise", help: "Part des relances après avoir checké, face à une mise.", healthy: { cash: [8, 15], mtt: [7, 14] }, kind: "percent", read: share("checkRaise", "checkRaiseOpp") },
  { id: "af", label: "Agressivité (AF)", help: "Mises et relances divisées par les suivis, après le flop.", healthy: { cash: [2, 3.5], mtt: [2, 3.5] }, kind: "ratio", read: (c) => ({ value: c.passive ? c.aggressive / c.passive : c.aggressive ? Infinity : Number.NaN, sample: c.aggressive + c.passive }) },
  { id: "wtsd", label: "WTSD", help: "Part des flops vus qui vont jusqu'à l'abattage.", healthy: { cash: [25, 31], mtt: [26, 33] }, kind: "percent", read: share("showdown", "sawFlop") },
  { id: "wsd", label: "W$SD", help: "Part des abattages gagnés.", healthy: { cash: [49, 56], mtt: [48, 56] }, kind: "percent", read: share("wonShowdown", "showdown") },
  { id: "wwsf", label: "WWSF", help: "Part des coups gagnés quand on voit le flop.", healthy: { cash: [44, 52], mtt: [44, 53] }, kind: "percent", read: share("wonWhenSawFlop", "sawFlop") },
  { id: "riverCall", label: "Call river", help: "Part des paiements ou relances face à une mise à la river.", healthy: { cash: [35, 52], mtt: [35, 52] }, kind: "percent", read: share("riverCall", "riverCallOpp") },
];

export const statById = (id: StatId): StatDefinition => STATS.find((stat) => stat.id === id)!;

/**
 * Demi-largeur de l'intervalle de confiance à 95 % d'un pourcentage (méthode de Wilson).
 * Sert à dire honnêtement quand un échantillon est trop petit.
 */
export function marginOfError(percent: number, sample: number): number {
  if (!sample || !Number.isFinite(percent)) return 100;
  const z = 1.96;
  const p = percent / 100;
  return ((z * Math.sqrt((p * (1 - p)) / sample + (z * z) / (4 * sample * sample))) / (1 + (z * z) / sample)) * 100;
}

export type Reliability = "insuffisant" | "indicatif" | "fiable";

/** Fiabilité d'une statistique : elle dépend du nombre d'occasions, pas du nombre de mains. */
export function reliability(stat: StatDefinition, sample: number): Reliability {
  const base = stat.id === "vpip" || stat.id === "pfr" || stat.id === "limp" ? [40, 200] : [12, 60];
  return sample < base[0] ? "insuffisant" : sample < base[1] ? "indicatif" : "fiable";
}
