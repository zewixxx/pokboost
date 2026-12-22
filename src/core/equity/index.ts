/** Point d'entrée unique du calcul d'équité : choisit la méthode exacte dès que c'est possible. */
import type { Card } from "../cards";
import { COMBO_CLASS, COMBO_COUNT, COMBO_HIGH, COMBO_LOW, CLASS_COUNT } from "../combos";
import { comboToClass } from "../range";
import { classVsRange, rangeVsRange } from "./matrix";
import { equityHands, equityMonteCarlo, type MonteCarloOptions } from "./multiway";
import { equityPostflop } from "./postflop";

export interface EquityRequest {
  /** Une range de 1 326 poids par joueur. */
  ranges: Float32Array[];
  board: Card[];
  dead?: Card[];
  samples?: number;
  seed?: number;
}

export interface EquityResult {
  equity: number[];
  win: number[] | null;
  tie: number[] | null;
  categories: number[][] | null;
  method: "exact" | "simulation";
  samples: number;
  stderr: number[];
  /** Équité par combinaison de chaque joueur, NaN hors de sa range (tête-à-tête entre ranges uniquement). */
  byCombo: [Float32Array, Float32Array] | null;
  /** Équité du joueur 1 selon la prochaine carte (tête-à-tête, flop ou turn). */
  byNextCard: Float32Array | null;
}

const liveCombos = (range: ArrayLike<number>, used: Uint8Array): number[] => {
  const list: number[] = [];
  for (let combo = 0; combo < COMBO_COUNT; combo++)
    if (range[combo] > 0 && !used[COMBO_HIGH[combo]] && !used[COMBO_LOW[combo]]) list.push(combo);
  return list;
};

/** Vrai si toutes les combinaisons d'une même classe ont le même poids. */
function isClassUniform(range: ArrayLike<number>): boolean {
  const first = new Float32Array(CLASS_COUNT).fill(-1);
  for (let combo = 0; combo < COMBO_COUNT; combo++) {
    const id = COMBO_CLASS[combo];
    if (first[id] < 0) first[id] = range[combo];
    else if (Math.abs(first[id] - range[combo]) > 1e-4) return false;
  }
  return true;
}

export function computeEquity(
  { ranges, board, dead = [], samples, seed }: EquityRequest,
  onProgress?: MonteCarloOptions["onProgress"],
): EquityResult | null {
  const used = new Uint8Array(52);
  for (const card of [...board, ...dead]) used[card] = 1;
  const live = ranges.map((range) => liveCombos(range, used));
  if (live.some((list) => !list.length)) return null;

  // 1. Mains connues de part et d'autre : énumération complète.
  if (live.every((list) => list.length === 1)) {
    const hands = live.map(([combo]): [Card, Card] => [COMBO_HIGH[combo], COMBO_LOW[combo]]);
    if (new Set(hands.flat()).size !== hands.length * 2) return null;
    const result = equityHands(hands, board, dead);
    let byNextCard: Float32Array | null = null;
    if (ranges.length === 2 && board.length >= 3 && board.length < 5)
      byNextCard = equityPostflop(ranges[0], ranges[1], board, dead).byNextCard;
    return {
      equity: result.equity,
      win: result.win,
      tie: result.tie,
      categories: result.categories,
      method: "exact",
      samples: result.samples,
      stderr: result.stderr,
      byCombo: null,
      byNextCard,
    };
  }

  // 2. Tête-à-tête à partir du flop : exact, range contre range.
  if (ranges.length === 2 && board.length >= 3) {
    const result = equityPostflop(ranges[0], ranges[1], board, dead);
    const lose = 1 - result.winA - result.tie;
    return {
      equity: [result.equityA, 1 - result.equityA],
      win: [result.winA, lose],
      tie: [result.tie, result.tie],
      categories: [result.categoriesA, result.categoriesB],
      method: "exact",
      samples: result.boards,
      stderr: [0, 0],
      byCombo: [result.byComboA, result.byComboB],
      byNextCard: board.length < 5 ? result.byNextCard : null,
    };
  }

  // 3. Tête-à-tête préflop entre ranges entières : matrice exacte 169 × 169.
  if (ranges.length === 2 && !board.length && !dead.length && ranges.every(isClassUniform)) {
    const [a, b] = ranges.map(comboToClass);
    const equity = rangeVsRange(a, b);
    const detail = (combos: number[], against: Float32Array) => {
      const out = new Float32Array(COMBO_COUNT).fill(Number.NaN);
      const perClass = new Map<number, number>();
      for (const combo of combos) {
        const id = COMBO_CLASS[combo];
        if (!perClass.has(id)) perClass.set(id, classVsRange(id, against));
        out[combo] = perClass.get(id)!;
      }
      return out;
    };
    return {
      equity: [equity, 1 - equity],
      win: null,
      tie: null,
      categories: null,
      method: "exact",
      samples: 1_712_304,
      stderr: [0, 0],
      byCombo: [detail(live[0], b), detail(live[1], a)],
      byNextCard: null,
    };
  }

  // 4. Le reste : tirage au sort, avec la marge d'erreur.
  const result = equityMonteCarlo(ranges, board, { samples, seed, dead, onProgress });
  if (!result) return null;
  return {
    equity: result.equity,
    win: result.win,
    tie: result.tie,
    categories: result.categories,
    method: "simulation",
    samples: result.samples,
    stderr: result.stderr,
    byCombo: null,
    byNextCard: null,
  };
}

export { classVsRange, rangeVsRange } from "./matrix";
export { equityHands, equityMonteCarlo } from "./multiway";
export { equityPostflop } from "./postflop";
