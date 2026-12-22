/** Les réponses qui tiennent en une formule ou une lecture de tableau. Les calculs longs passent par les tâches de fond. */
import { positionsFor, type Position } from "../hand/positions";
import { frequencies, type ChartGame, type ChartSpec } from "../preflop/charts";
import { findChart } from "../preflop/lookup";
import type { Question } from "./understand";

/** Prix d'une mise. Toutes les parts vont de 0 à 1. */
export const priceOf = (pot: number, bet: number) => ({
  /** Équité minimale pour payer. */
  needed: bet / (pot + 2 * bet),
  /** « 3 contre 1 ». */
  ratio: (pot + bet) / bet,
  /** Part de la range à continuer de jouer pour qu'un bluff ne rapporte rien. */
  defence: pot / (pot + bet),
  /** Fréquence à laquelle un bluff de cette taille doit faire passer. */
  bluff: bet / (pot + bet),
});

/** Chances de toucher : à la prochaine carte depuis le flop, d'ici la river, et à la river depuis la turn. */
export const chancesOf = (outs: number) => ({
  next: outs / 47,
  byRiver: 1 - ((47 - outs) / 47) * ((46 - outs) / 46),
  last: outs / 46,
});

const DEPTH: Record<ChartGame, number> = { cash: 100, mtt: 40, spin: 20 };

export interface SeatAdvice {
  position: Position;
  chart: ChartSpec;
  /** Le tableau exact n'existe pas : celui-ci est le plus proche. */
  approximate: boolean;
}

/** Tableaux qui répondent à la question : celui de la position demandée, ou toutes les ouvertures. */
export function chartsForQuestion(question: Extract<Question, { kind: "preflop" }>, usual: ChartGame): SeatAdvice[] {
  const game = question.game ?? usual;
  const players = game === "spin" ? 3 : 6;
  const depth = question.stack ?? DEPTH[game];
  const seats = question.hero ? [question.hero] : positionsFor(players).filter((position) => position !== "BB");
  const situation = question.threeBet ? "face-3bet" : question.villain ? "face-ouverture" : "ouverture";
  const villain = question.villain ?? (question.threeBet ? (question.hero === "BTN" ? "BB" : "BTN") : undefined);
  return seats.flatMap((position) => {
    const match = findChart({ game, depth, situation, players: Math.max(players, position === "UTG+1" || position === "MP" || position === "LJ" ? 9 : players), hero: position, villain });
    return match ? [{ position, chart: match.chart, approximate: match.approximate }] : [];
  });
}

/** Action principale d'une main dans un tableau, et sa fréquence. */
export function mainAction(chart: ChartSpec, handClass: number): { action: keyof ReturnType<typeof frequencies>; frequency: number } {
  const all = Object.entries(frequencies(chart, handClass)) as [keyof ReturnType<typeof frequencies>, number][];
  const [action, frequency] = all.reduce((best, entry) => (entry[1] > best[1] ? entry : best));
  return { action, frequency };
}
