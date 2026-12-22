/**
 * « EV des tapis » : ce qu'une main aurait dû rapporter en moyenne une fois les jetons engagés.
 * Retire la chance des tapis payés avant la river, quand les cartes des joueurs sont connues.
 */
import type { Card } from "../cards";
import { classOf } from "../combos";
import { classEquity } from "../equity/matrix";
import { equityHands, equityMonteCarlo } from "../equity/multiway";
import { comboIndex } from "../combos";
import { buildFrames } from "../hand/state";
import { BOARD_SIZE, round4, type Hand } from "../hand/types";
import { seedFrom } from "../rng";

function equities(hands: [Card, Card][], board: Card[], seed: number): number[] {
  if (board.length >= 3) return equityHands(hands, board).equity;
  if (hands.length === 2) {
    // Préflop à deux : la matrice exacte par classe suffit (écart de couleur négligeable).
    const equity = classEquity(classOf(...hands[0]), classOf(...hands[1]));
    return [equity, 1 - equity];
  }
  const ranges = hands.map(([a, b]) => {
    const range = new Float32Array(1326);
    range[comboIndex(a, b)] = 1;
    return range;
  });
  return equityMonteCarlo(ranges, board, { samples: 20_000, seed })?.equity ?? hands.map(() => 1 / hands.length);
}

/**
 * Gain attendu du joueur (bb), ou `null` si la main ne s'est pas jouée à tapis avant la river
 * ou si des cartes manquent.
 */
export function allInEv(hand: Hand, player: number): number | null {
  if (hand.board.length < 5) return null;
  const frames = buildFrames(hand);
  const end = frames[frames.length - 1].state;
  if (end.folded[player]) return null;
  const alive = hand.players.flatMap((_, i) => (end.folded[i] ? [] : [i]));
  if (alive.length < 2 || alive.some((i) => !hand.players[i].cards)) return null;

  // Rue de la dernière action : si toutes les cartes étaient déjà là, il n'y a pas de chance à retirer.
  const last = hand.actions[hand.actions.length - 1];
  if (!last || last.street === "river") return null;
  // Au plus un joueur encore capable de miser : sinon la main s'est simplement terminée en checks.
  if (alive.filter((i) => !end.allIn[i]).length > 1) return null;
  const board = hand.board.slice(0, BOARD_SIZE[last.street]);

  // Pots successifs : chaque palier d'investissement crée un pot auquel seuls certains participent.
  const invested = end.invested.map((value, i) => round4(value - hand.returned[i]));
  const levels = [...new Set(alive.map((i) => invested[i]))].sort((a, b) => a - b);
  let previous = 0;
  let expected = 0;
  const totalPot = invested.reduce((sum, value) => sum + value, 0);
  const cache = new Map<string, number[]>();
  for (const level of levels) {
    const pot = invested.reduce((sum, value) => sum + Math.max(0, Math.min(value, level) - previous), 0);
    const eligible = alive.filter((i) => invested[i] >= level - 1e-6);
    previous = level;
    if (!eligible.includes(player)) continue;
    if (eligible.length === 1) {
      expected += pot;
      continue;
    }
    const key = eligible.join();
    let values = cache.get(key);
    if (!values) {
      values = equities(eligible.map((i) => hand.players[i].cards!), board, seedFrom(hand.id));
      cache.set(key, values);
    }
    expected += pot * values[eligible.indexOf(player)];
  }
  // Le rake se répartit au prorata de ce que l'on s'attend à gagner.
  const rakeShare = totalPot > 0 ? (hand.rake * expected) / totalPot : 0;
  return round4(expected - rakeShare - invested[player]);
}
