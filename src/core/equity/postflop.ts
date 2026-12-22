/**
 * Équité exacte range contre range à partir du flop, en énumérant toutes les fins de coup.
 *
 * Pour chaque board complet, les mains sont triées par force puis balayées une seule fois :
 * des poids cumulés (globaux et par carte) donnent le total de mains battues sans double boucle.
 */
import type { Card } from "../cards";
import { COMBO_COUNT, COMBO_HIGH, COMBO_LOW } from "../combos";
import { categoryOf, evaluateMasks } from "../evaluator";

export interface HeadsUpEquity {
  equityA: number;
  winA: number;
  tie: number;
  /** Équité de chaque combinaison de A (NaN si impossible ou absente de la range). */
  byComboA: Float32Array;
  byComboB: Float32Array;
  /** Équité de A selon la prochaine carte (NaN si la carte est déjà visible). */
  byNextCard: Float32Array;
  /** Répartition des mains finales de A et B par catégorie (hauteur … quinte flush). */
  categoriesA: number[];
  categoriesB: number[];
  boards: number;
}

export function equityPostflop(
  rangeA: ArrayLike<number>,
  rangeB: ArrayLike<number>,
  board: readonly Card[],
  dead: readonly Card[] = [],
  /** Au flop : nombre maximal de fins de coup examinées (réparties uniformément). */
  maxBoards = Infinity,
): HeadsUpEquity {
  const used = new Uint8Array(52);
  for (const card of board) used[card] = 1;
  for (const card of dead) used[card] = 1;

  const combos: number[] = [];
  for (let combo = 0; combo < COMBO_COUNT; combo++) {
    if (used[COMBO_HIGH[combo]] || used[COMBO_LOW[combo]]) continue;
    if (rangeA[combo] > 0 || rangeB[combo] > 0) combos.push(combo);
  }
  const n = combos.length;
  const high = Uint8Array.from(combos, (c) => COMBO_HIGH[c]);
  const low = Uint8Array.from(combos, (c) => COMBO_LOW[c]);
  const weightA = Float64Array.from(combos, (c) => rangeA[c]);
  const weightB = Float64Array.from(combos, (c) => rangeB[c]);

  const wonA = new Float64Array(n);
  const totalA = new Float64Array(n);
  const wonB = new Float64Array(n);
  const totalB = new Float64Array(n);
  const nextWon = new Float64Array(52);
  const nextTotal = new Float64Array(52);
  const categoriesA = new Float64Array(9);
  const categoriesB = new Float64Array(9);
  let win = 0;
  let tie = 0;
  let total = 0;
  let boards = 0;

  const order = new Float64Array(n);
  const belowA = new Float64Array(53);
  const belowB = new Float64Array(53);
  const tieA = new Float64Array(53);
  const tieB = new Float64Array(53);
  const blocked = new Uint8Array(52);
  const masks = new Int32Array(4);

  const runout = (extra: readonly Card[]) => {
    boards++;
    blocked.fill(0);
    masks.fill(0);
    for (const card of board) masks[card & 3] |= 1 << (card >> 2);
    for (const card of extra) {
      masks[card & 3] |= 1 << (card >> 2);
      blocked[card] = 1;
    }

    let live = 0;
    const s0 = masks[0];
    const s1 = masks[1];
    const s2 = masks[2];
    const s3 = masks[3];
    for (let i = 0; i < n; i++) {
      const x = high[i];
      const y = low[i];
      if (blocked[x] || blocked[y]) continue;
      masks[0] = s0;
      masks[1] = s1;
      masks[2] = s2;
      masks[3] = s3;
      masks[x & 3] |= 1 << (x >> 2);
      masks[y & 3] |= 1 << (y >> 2);
      order[live++] = evaluateMasks(masks[0], masks[1], masks[2], masks[3]) * 2048 + i;
    }
    const sorted = order.subarray(0, live).sort();

    // Totaux de chaque camp, globaux (indice 52) et par carte.
    const sumA = new Float64Array(53);
    const sumB = new Float64Array(53);
    for (let k = 0; k < live; k++) {
      const i = sorted[k] % 2048;
      sumA[52] += weightA[i];
      sumA[high[i]] += weightA[i];
      sumA[low[i]] += weightA[i];
      sumB[52] += weightB[i];
      sumB[high[i]] += weightB[i];
      sumB[low[i]] += weightB[i];
      const category = categoryOf(Math.floor(sorted[k] / 2048));
      categoriesA[category] += weightA[i];
      categoriesB[category] += weightB[i];
    }

    belowA.fill(0);
    belowB.fill(0);
    let boardWon = 0;
    let boardTotal = 0;
    let start = 0;
    while (start < live) {
      const score = Math.floor(sorted[start] / 2048);
      let end = start + 1;
      while (end < live && Math.floor(sorted[end] / 2048) === score) end++;
      tieA.fill(0);
      tieB.fill(0);
      for (let k = start; k < end; k++) {
        const i = sorted[k] % 2048;
        tieA[52] += weightA[i];
        tieA[high[i]] += weightA[i];
        tieA[low[i]] += weightA[i];
        tieB[52] += weightB[i];
        tieB[high[i]] += weightB[i];
        tieB[low[i]] += weightB[i];
      }
      for (let k = start; k < end; k++) {
        const i = sorted[k] % 2048;
        const x = high[i];
        const y = low[i];
        if (weightA[i] > 0) {
          const beaten = belowB[52] - belowB[x] - belowB[y];
          const level = tieB[52] - tieB[x] - tieB[y] + weightB[i];
          const all = sumB[52] - sumB[x] - sumB[y] + weightB[i];
          wonA[i] += beaten + level / 2;
          totalA[i] += all;
          win += weightA[i] * beaten;
          tie += weightA[i] * level;
          total += weightA[i] * all;
          boardWon += weightA[i] * (beaten + level / 2);
          boardTotal += weightA[i] * all;
        }
        if (weightB[i] > 0) {
          const beaten = belowA[52] - belowA[x] - belowA[y];
          const level = tieA[52] - tieA[x] - tieA[y] + weightA[i];
          wonB[i] += beaten + level / 2;
          totalB[i] += sumA[52] - sumA[x] - sumA[y] + weightA[i];
        }
      }
      for (let c = 0; c < 53; c++) {
        belowA[c] += tieA[c];
        belowB[c] += tieB[c];
      }
      start = end;
    }
    // Au flop, la même fin de coup compte pour les deux cartes qui peuvent tomber au turn.
    for (const card of extra) {
      nextWon[card] += boardWon;
      nextTotal[card] += boardTotal;
    }
  };

  const deck: Card[] = [];
  for (let card = 0; card < 52; card++) if (!used[card]) deck.push(card);
  if (board.length >= 5) runout([]);
  else if (board.length === 4) for (const card of deck) runout([card]);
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

  const byComboA = new Float32Array(COMBO_COUNT).fill(Number.NaN);
  const byComboB = new Float32Array(COMBO_COUNT).fill(Number.NaN);
  for (let i = 0; i < n; i++) {
    if (totalA[i] > 0) byComboA[combos[i]] = wonA[i] / totalA[i];
    if (totalB[i] > 0) byComboB[combos[i]] = wonB[i] / totalB[i];
  }
  const byNextCard = new Float32Array(52).fill(Number.NaN);
  for (let card = 0; card < 52; card++)
    if (nextTotal[card] > 0) byNextCard[card] = nextWon[card] / nextTotal[card];

  const normalize = (counts: Float64Array): number[] => {
    const sum = counts.reduce((acc, value) => acc + value, 0);
    return Array.from(counts, (value) => (sum ? value / sum : 0));
  };
  return {
    equityA: total ? (win + tie / 2) / total : 0.5,
    winA: total ? win / total : 0,
    tie: total ? tie / total : 0,
    byComboA,
    byComboB,
    byNextCard,
    categoriesA: normalize(categoriesA),
    categoriesB: normalize(categoriesB),
    boards,
  };
}
