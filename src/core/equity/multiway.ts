/** Équité à plusieurs joueurs : énumération exacte main contre main, tirage au sort sinon. */
import type { Card } from "../cards";
import { COMBO_COUNT, COMBO_HIGH, COMBO_LOW } from "../combos";
import { categoryOf, evaluateMasks } from "../evaluator";
import { createRng, type Rng } from "../rng";

export interface MultiwayEquity {
  equity: number[];
  win: number[];
  tie: number[];
  /** Répartition des mains finales, par joueur puis par catégorie. */
  categories: number[][];
  samples: number;
  /** Erreur type de l'équité (0 pour un calcul exact). */
  stderr: number[];
  exact: boolean;
}

/** Équité exacte entre mains connues : toutes les fins de coup sont énumérées. */
export function equityHands(
  hands: readonly (readonly [Card, Card])[],
  board: readonly Card[],
  dead: readonly Card[] = [],
): MultiwayEquity {
  const players = hands.length;
  const used = new Uint8Array(52);
  for (const card of [...board, ...dead, ...hands.flat()]) used[card] = 1;
  const deck: Card[] = [];
  for (let card = 0; card < 52; card++) if (!used[card]) deck.push(card);

  const base = [0, 0, 0, 0];
  for (const card of board) base[card & 3] |= 1 << (card >> 2);
  const hole = hands.map(([a, b]) => {
    const mask = [0, 0, 0, 0];
    mask[a & 3] |= 1 << (a >> 2);
    mask[b & 3] |= 1 << (b >> 2);
    return mask;
  });

  const win = new Float64Array(players);
  const tie = new Float64Array(players);
  const share = new Float64Array(players);
  const categories = hands.map(() => new Float64Array(9));
  const scores = new Int32Array(players);
  let samples = 0;

  const showdown = (s: number, h: number, d: number, c: number) => {
    let best = -1;
    let winners = 0;
    for (let p = 0; p < players; p++) {
      const mask = hole[p];
      const score = evaluateMasks(s | mask[0], h | mask[1], d | mask[2], c | mask[3]);
      scores[p] = score;
      categories[p][categoryOf(score)]++;
      if (score > best) {
        best = score;
        winners = 1;
      } else if (score === best) winners++;
    }
    samples++;
    for (let p = 0; p < players; p++)
      if (scores[p] === best) {
        share[p] += 1 / winners;
        if (winners === 1) win[p]++;
        else tie[p]++;
      }
  };

  const complete = (start: number, missing: number, s: number, h: number, d: number, c: number) => {
    if (missing === 0) {
      showdown(s, h, d, c);
      return;
    }
    for (let i = start; i <= deck.length - missing; i++) {
      const card = deck[i];
      const bit = 1 << (card >> 2);
      const suit = card & 3;
      complete(
        i + 1,
        missing - 1,
        suit === 0 ? s | bit : s,
        suit === 1 ? h | bit : h,
        suit === 2 ? d | bit : d,
        suit === 3 ? c | bit : c,
      );
    }
  };
  complete(0, 5 - board.length, base[0], base[1], base[2], base[3]);

  return {
    equity: Array.from(share, (value) => value / samples),
    win: Array.from(win, (value) => value / samples),
    tie: Array.from(tie, (value) => value / samples),
    categories: categories.map((counts) => Array.from(counts, (value) => value / samples)),
    samples,
    stderr: hands.map(() => 0),
    exact: true,
  };
}

/** Tirage rapide d'une combinaison selon les poids d'une range (recherche dans les cumuls). */
function comboSampler(range: ArrayLike<number>, used: Uint8Array): ((rng: Rng) => number) | null {
  const combos: number[] = [];
  const cumulative: number[] = [];
  let total = 0;
  for (let combo = 0; combo < COMBO_COUNT; combo++) {
    if (!(range[combo] > 0) || used[COMBO_HIGH[combo]] || used[COMBO_LOW[combo]]) continue;
    total += range[combo];
    combos.push(combo);
    cumulative.push(total);
  }
  if (!combos.length) return null;
  return (rng) => {
    const target = rng() * total;
    let lo = 0;
    let hi = combos.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumulative[mid] <= target) lo = mid + 1;
      else hi = mid;
    }
    return combos[lo];
  };
}

export interface MonteCarloOptions {
  samples?: number;
  seed?: number;
  dead?: readonly Card[];
  onProgress?: (fraction: number) => void;
}

/**
 * Équité de plusieurs ranges par tirage au sort. Un tirage où deux joueurs partagent une carte
 * est rejeté en entier, ce qui respecte l'effet de retrait des cartes.
 */
export function equityMonteCarlo(
  ranges: readonly ArrayLike<number>[],
  board: readonly Card[],
  { samples = 200_000, seed = 1, dead = [], onProgress }: MonteCarloOptions = {},
): MultiwayEquity | null {
  const players = ranges.length;
  const used = new Uint8Array(52);
  for (const card of board) used[card] = 1;
  for (const card of dead) used[card] = 1;
  const samplers = ranges.map((range) => comboSampler(range, used));
  if (samplers.some((sampler) => !sampler)) return null;

  const rng = createRng(seed);
  const base = [0, 0, 0, 0];
  for (const card of board) base[card & 3] |= 1 << (card >> 2);
  const missing = 5 - board.length;

  const win = new Float64Array(players);
  const tie = new Float64Array(players);
  const share = new Float64Array(players);
  const square = new Float64Array(players);
  const categories = ranges.map(() => new Float64Array(9));
  const scores = new Int32Array(players);
  const taken = new Uint8Array(52);
  const combos = new Int32Array(players);

  let done = 0;
  let attempts = 0;
  const limit = samples * 200;
  while (done < samples && attempts < limit) {
    attempts++;
    taken.set(used);
    let valid = true;
    for (let p = 0; p < players; p++) {
      const combo = samplers[p]!(rng);
      const a = COMBO_HIGH[combo];
      const b = COMBO_LOW[combo];
      if (taken[a] || taken[b]) {
        valid = false;
        break;
      }
      taken[a] = 1;
      taken[b] = 1;
      combos[p] = combo;
    }
    if (!valid) continue;

    let s = base[0];
    let h = base[1];
    let d = base[2];
    let c = base[3];
    for (let k = 0; k < missing; k++) {
      let card = (rng() * 52) | 0;
      while (taken[card]) card = (rng() * 52) | 0;
      taken[card] = 1;
      const bit = 1 << (card >> 2);
      const suit = card & 3;
      if (suit === 0) s |= bit;
      else if (suit === 1) h |= bit;
      else if (suit === 2) d |= bit;
      else c |= bit;
    }

    let best = -1;
    let winners = 0;
    for (let p = 0; p < players; p++) {
      const a = COMBO_HIGH[combos[p]];
      const b = COMBO_LOW[combos[p]];
      let ms = s;
      let mh = h;
      let md = d;
      let mc = c;
      for (const card of [a, b]) {
        const bit = 1 << (card >> 2);
        const suit = card & 3;
        if (suit === 0) ms |= bit;
        else if (suit === 1) mh |= bit;
        else if (suit === 2) md |= bit;
        else mc |= bit;
      }
      const score = evaluateMasks(ms, mh, md, mc);
      scores[p] = score;
      categories[p][categoryOf(score)]++;
      if (score > best) {
        best = score;
        winners = 1;
      } else if (score === best) winners++;
    }
    for (let p = 0; p < players; p++)
      if (scores[p] === best) {
        const part = 1 / winners;
        share[p] += part;
        square[p] += part * part;
        if (winners === 1) win[p]++;
        else tie[p]++;
      }
    done++;
    if (onProgress && done % 20_000 === 0) onProgress(done / samples);
  }
  if (!done) return null;

  const equity = Array.from(share, (value) => value / done);
  return {
    equity,
    win: Array.from(win, (value) => value / done),
    tie: Array.from(tie, (value) => value / done),
    categories: categories.map((counts) => Array.from(counts, (value) => value / done)),
    samples: done,
    stderr: equity.map((mean, p) => Math.sqrt(Math.max(0, square[p] / done - mean * mean) / done)),
    exact: false,
  };
}
