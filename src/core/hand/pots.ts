/** Pot principal et pots annexes, puis partage entre les gagnants. */
import type { Card } from "../cards";
import { evaluate } from "../evaluator";
import { round4 } from "./types";

export interface Pot {
  amount: number;
  /** Joueurs qui peuvent le gagner. */
  eligible: number[];
}

/** Découpe les mises en pots. La part non suivie doit avoir été rendue avant. */
export function buildPots(invested: readonly number[], folded: readonly boolean[]): Pot[] {
  const alive = invested.flatMap((_, i) => (folded[i] ? [] : [i]));
  const levels = [...new Set(alive.map((i) => invested[i]))].sort((a, b) => a - b);
  const pots: Pot[] = [];
  let previous = 0;
  for (const level of levels) {
    const amount = round4(invested.reduce((sum, value) => sum + Math.max(0, Math.min(value, level) - previous), 0));
    const eligible = alive.filter((i) => invested[i] >= level - 1e-6);
    if (amount > 0) pots.push({ amount, eligible });
    previous = level;
  }
  // Un joueur couché peut avoir investi plus que tous les survivants.
  const rest = round4(invested.reduce((sum, value) => sum + Math.max(0, value - previous), 0));
  if (rest > 0 && pots.length) pots[pots.length - 1].amount = round4(pots[pots.length - 1].amount + rest);
  return pots;
}

/** Mise non suivie : ce que le plus gros investisseur a mis de plus que tous les autres. */
export function uncalledBet(invested: readonly number[]): { player: number; amount: number } | null {
  const ranked = invested.map((amount, player) => ({ amount, player })).sort((a, b) => b.amount - a.amount);
  const amount = round4(ranked[0].amount - (ranked[1]?.amount ?? 0));
  return amount > 0.0001 ? { player: ranked[0].player, amount } : null;
}

/**
 * Montant ramassé par chaque joueur. Le rake (déjà calculé) est prélevé au prorata des pots.
 * `cards` doit être connu pour tous les joueurs encore en jeu si l'abattage a lieu.
 */
export function settle(
  invested: readonly number[],
  folded: readonly boolean[],
  cards: readonly (readonly [Card, Card] | null)[],
  board: readonly Card[],
  rake = 0,
): number[] {
  const collected = new Array<number>(invested.length).fill(0);
  const pots = buildPots(invested, folded);
  const total = pots.reduce((sum, pot) => sum + pot.amount, 0);
  if (!total) return collected;
  const alive = folded.flatMap((out, i) => (out ? [] : [i]));
  const scores = new Map<number, number>();
  if (alive.length > 1 && board.length === 5)
    for (const i of alive) if (cards[i]) scores.set(i, evaluate([...cards[i]!, ...board]));
  for (const pot of pots) {
    const amount = pot.amount * (1 - rake / total);
    const best = Math.max(...pot.eligible.map((i) => scores.get(i) ?? -1));
    const winners = pot.eligible.filter((i) => (scores.get(i) ?? -1) === best);
    for (const i of winners) collected[i] = round4(collected[i] + amount / winners.length);
  }
  return collected;
}
