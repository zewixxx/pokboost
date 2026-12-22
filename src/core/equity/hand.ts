/** Équité d'une main précise contre chaque combinaison d'une range, à partir du flop. */
import type { Card } from "../cards";
import { COMBO_COUNT, COMBO_HIGH, COMBO_LOW } from "../combos";
import { evaluateMasks } from "../evaluator";

/**
 * Renvoie, pour chaque combinaison adverse présente dans `range`, l'équité de notre main
 * (NaN si la combinaison est impossible). Une fois calculé, on peut repondérer la range
 * librement : mains qui paient, mains qui relancent, etc.
 */
export function handVsCombos(
  cards: readonly [Card, Card],
  board: readonly Card[],
  range: ArrayLike<number>,
  maxBoards = Infinity,
): Float32Array {
  const out = new Float32Array(COMBO_COUNT).fill(Number.NaN);
  const used = new Uint8Array(52);
  for (const card of board) used[card] = 1;
  used[cards[0]] = 1;
  used[cards[1]] = 1;
  const combos: number[] = [];
  for (let combo = 0; combo < COMBO_COUNT; combo++)
    if (range[combo] > 0 && !used[COMBO_HIGH[combo]] && !used[COMBO_LOW[combo]]) combos.push(combo);
  if (!combos.length) return out;
  const won = new Float64Array(combos.length);
  const count = new Float64Array(combos.length);

  const masks = [0, 0, 0, 0];
  for (const card of board) masks[card & 3] |= 1 << (card >> 2);
  const runout = (extra: readonly Card[]) => {
    const m = [masks[0], masks[1], masks[2], masks[3]];
    for (const card of extra) m[card & 3] |= 1 << (card >> 2);
    const mine = [m[0], m[1], m[2], m[3]];
    for (const card of cards) mine[card & 3] |= 1 << (card >> 2);
    const score = evaluateMasks(mine[0], mine[1], mine[2], mine[3]);
    for (let i = 0; i < combos.length; i++) {
      const a = COMBO_HIGH[combos[i]];
      const b = COMBO_LOW[combos[i]];
      if (extra.includes(a) || extra.includes(b)) continue;
      const x0 = m[0] | ((a & 3) === 0 ? 1 << (a >> 2) : 0) | ((b & 3) === 0 ? 1 << (b >> 2) : 0);
      const x1 = m[1] | ((a & 3) === 1 ? 1 << (a >> 2) : 0) | ((b & 3) === 1 ? 1 << (b >> 2) : 0);
      const x2 = m[2] | ((a & 3) === 2 ? 1 << (a >> 2) : 0) | ((b & 3) === 2 ? 1 << (b >> 2) : 0);
      const x3 = m[3] | ((a & 3) === 3 ? 1 << (a >> 2) : 0) | ((b & 3) === 3 ? 1 << (b >> 2) : 0);
      const theirs = evaluateMasks(x0, x1, x2, x3);
      count[i]++;
      if (score > theirs) won[i]++;
      else if (score === theirs) won[i] += 0.5;
    }
  };

  const deck: Card[] = [];
  for (let card = 0; card < 52; card++) if (!used[card]) deck.push(card);
  const missing = 5 - board.length;
  if (missing === 0) runout([]);
  else if (missing === 1) for (const card of deck) runout([card]);
  else {
    const total = (deck.length * (deck.length - 1)) / 2;
    const stride = Math.max(1, total / maxBoards);
    let index = 0;
    let next = 0;
    for (let i = 0; i < deck.length; i++)
      for (let j = i + 1; j < deck.length; j++) {
        if (index++ < next) continue;
        next += stride;
        runout([deck[i], deck[j]]);
      }
  }
  combos.forEach((combo, i) => {
    if (count[i]) out[combo] = won[i] / count[i];
  });
  return out;
}

/** Moyenne pondérée, en ignorant les combinaisons impossibles. */
export function weightedMean(weights: ArrayLike<number>, values: ArrayLike<number>): number {
  let sum = 0;
  let total = 0;
  for (let i = 0; i < values.length; i++) {
    const weight = weights[i];
    const value = values[i];
    if (!(weight > 0) || Number.isNaN(value)) continue;
    sum += weight * value;
    total += weight;
  }
  return total ? sum / total : Number.NaN;
}
