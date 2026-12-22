/**
 * Décisions de river corrigées par le solveur : une situation classique est tirée, les ranges
 * sont construites à partir des tableaux préflop puis de la ligne jouée, et le solveur donne
 * l'EV de chaque option pour la main reçue.
 */
import { narrow, VILLAIN_PROFILES, type PostflopMove } from "../analysis/model";
import type { Card } from "../cards";
import { COMBO_COUNT, COMBO_HIGH, COMBO_LOW } from "../combos";
import { CHARTS, strategyOf } from "../preflop/charts";
import { classToCombo, type ClassRange } from "../range";
import { pick, pickWeighted, shuffle, type Rng } from "../rng";
import { Solver, type NodeReport } from "../solver/solver";
import type { SolverAction } from "../solver/tree";

export interface RiverSpot {
  id: string;
  title: string;
  /** Joueur 0 parle en premier. */
  names: [string, string];
  ranges: [() => ClassRange, () => ClassRange];
  pot: number;
  stack: number;
  /** Actions au flop et à la turn : qui, quoi, quelle taille (en part du pot). */
  line: { board: 3 | 4; player: 0 | 1; move: PostflopMove; size: number }[];
  summary: string;
}

const chart = (id: string) => {
  const found = CHARTS.find((entry) => entry.id === id);
  if (!found) throw new Error(`Tableau inconnu : ${id}`);
  return strategyOf(found);
};

const continuation = (board: 3 | 4, size: number): RiverSpot["line"] => [
  { board, player: 0, move: "check", size: 0 },
  { board, player: 1, move: "bet", size },
  { board, player: 0, move: "call", size },
];
const checked = (board: 3 | 4): RiverSpot["line"] => [
  { board, player: 0, move: "check", size: 0 },
  { board, player: 1, move: "check", size: 0 },
];

export const RIVER_SPOTS: RiverSpot[] = [
  {
    id: "btn-bb-simple",
    title: "Bouton contre grosse blinde",
    names: ["Grosse blinde", "Bouton"],
    ranges: [() => chart("cash-0-vs-2").call!, () => chart("cash-open-2").raise!],
    pot: 9.1,
    stack: 95.7,
    line: [...continuation(3, 0.33), ...checked(4)],
    summary: "Le bouton a ouvert, la grosse blinde a payé. Mise d'un tiers payée au flop, check-check à la turn.",
  },
  {
    id: "btn-bb-double",
    title: "Bouton contre grosse blinde, deux mises",
    names: ["Grosse blinde", "Bouton"],
    ranges: [() => chart("cash-0-vs-2").call!, () => chart("cash-open-2").raise!],
    pot: 21.1,
    stack: 89.7,
    line: [...continuation(3, 0.33), ...continuation(4, 0.66)],
    summary: "Le bouton a ouvert, la grosse blinde a payé. Mises payées au flop (un tiers) et à la turn (deux tiers).",
  },
  {
    id: "co-bb-double",
    title: "Cutoff contre grosse blinde, deux mises",
    names: ["Grosse blinde", "Cutoff"],
    ranges: [() => chart("cash-0-vs-3").call!, () => chart("cash-open-3").raise!],
    pot: 29.5,
    stack: 85.5,
    line: [...continuation(3, 0.66), ...continuation(4, 0.66)],
    summary: "Le cutoff a ouvert, la grosse blinde a payé. Deux mises de deux tiers du pot payées.",
  },
  {
    id: "btn-bb-3bet",
    title: "Pot sur-relancé, grosse blinde contre bouton",
    names: ["Grosse blinde", "Bouton"],
    ranges: [() => chart("cash-0-vs-2").raise!, () => chart("cash-2-vs-3bet-oop").call!],
    pot: 37,
    stack: 81,
    line: [
      { board: 3, player: 0, move: "bet", size: 0.33 },
      { board: 3, player: 1, move: "call", size: 0.33 },
      ...checked(4),
    ],
    summary: "La grosse blinde a sur-relancé, le bouton a payé. Mise d'un tiers payée au flop, check-check à la turn.",
  },
];

export interface RiverQuestion {
  kind: "river";
  spot: RiverSpot;
  board: Card[];
  hero: 0 | 1;
  hand: [Card, Card];
  combo: number;
  pot: number;
  toCall: number;
  /** Actions déjà jouées à la river, en clair. */
  history: { player: 0 | 1; action: SolverAction }[];
  options: { action: SolverAction; frequency: number; ev: number }[];
  equity: number;
  report: NodeReport;
}

const standard = VILLAIN_PROFILES.standard;

/** Prépare une situation : renvoie `null` si le tirage n'offre aucune décision intéressante. */
export function riverQuestion(rng: Rng, spots: readonly RiverSpot[] = RIVER_SPOTS): RiverQuestion | null {
  const spot = pick(rng, spots);
  const board = shuffle(rng, Array.from({ length: 52 }, (_, card) => card)).slice(0, 5);
  const clean = (range: Float32Array, cards: readonly Card[]) => {
    const out = range.slice();
    for (let combo = 0; combo < COMBO_COUNT; combo++)
      if (cards.includes(COMBO_HIGH[combo]) || cards.includes(COMBO_LOW[combo])) out[combo] = 0;
    return out;
  };
  const ranges = [classToCombo(spot.ranges[0]()), classToCombo(spot.ranges[1]())] as [Float32Array, Float32Array];
  let size = 0;
  for (const step of spot.line) {
    const visible = board.slice(0, step.board);
    if (step.board !== size) {
      size = step.board;
      ranges[0] = clean(ranges[0], visible);
      ranges[1] = clean(ranges[1], visible);
    }
    ranges[step.player] = narrow(ranges[step.player], ranges[1 - step.player], visible, step.move, step.size, standard, step.player === 1);
  }
  ranges[0] = clean(ranges[0], board);
  ranges[1] = clean(ranges[1], board);
  const trim = (range: Float32Array) => range.map((weight) => (weight < 0.05 ? 0 : weight));

  let solver: Solver;
  try {
    solver = new Solver({
      board,
      boardSize: 5,
      ranges: [trim(ranges[0]), trim(ranges[1])],
      pot: spot.pot,
      stack: spot.stack,
      turn: { bets: [], raises: [], allIn: false },
      river: { bets: [0.4, 0.8], raises: [0.7], allIn: spot.stack <= spot.pot * 2.2 },
      maxRaises: 1,
      target: 0.35,
      maxIterations: 300,
    });
    solver.run();
  } catch {
    return null;
  }

  // Descend dans l'arbre en suivant l'équilibre, et s'arrête à un point de décision.
  const history: RiverQuestion["history"] = [];
  const path: number[] = [];
  const stopAfter = Math.floor(rng() * 3);
  let report = solver.inspect(path)!;
  for (let depth = 0; depth < stopAfter; depth++) {
    const choice = pickWeighted(rng, report.actions.map((action) => (action.type === "fold" ? 0 : action.frequency)));
    if (choice < 0) break;
    const next = solver.inspect([...path, choice]);
    if (!next) break;
    history.push({ player: report.player, action: report.actions[choice] });
    path.push(choice);
    report = next;
  }

  // Une main présente dans la range, dont les options n'ont pas toutes la même valeur.
  const candidates = new Float64Array(COMBO_COUNT);
  for (let combo = 0; combo < COMBO_COUNT; combo++) {
    if (report.weight[combo] < 0.08) continue;
    const values = report.actions.map((_, k) => report.ev[k][combo]).sort((a, b) => b - a);
    const gap = (values[0] - values[1]) / report.pot;
    if (gap < 0.03) continue;
    // Ni indifférente, ni évidente.
    candidates[combo] = report.weight[combo] * (gap > 0.45 ? 0.15 : 1);
  }
  const combo = pickWeighted(rng, candidates);
  if (combo < 0) return null;
  return {
    kind: "river",
    spot,
    board,
    hero: report.player,
    hand: [COMBO_HIGH[combo], COMBO_LOW[combo]],
    combo,
    pot: report.currentPot,
    toCall: report.toCall,
    history,
    options: report.actions.map((action, k) => ({ action, frequency: report.strategy[k][combo], ev: report.ev[k][combo] })),
    equity: report.equity[combo],
    report,
  };
}

export type RiverVerdict = "juste" | "accepte" | "faux";

/** Perte de la réponse, en bb et en part du pot. */
export function gradeRiver(question: RiverQuestion, index: number): { verdict: RiverVerdict; loss: number; best: number } {
  const best = question.options.reduce((top, option, i) => (option.ev > question.options[top].ev ? i : top), 0);
  const loss = Math.max(0, question.options[best].ev - question.options[index].ev);
  const share = loss / question.report.pot;
  return { verdict: share < 0.01 ? "juste" : share < 0.04 ? "accepte" : "faux", loss, best };
}

/** Comparaison d'une range repeinte avec la référence : part des combinaisons bien classées. */
export function rangeAccuracy(answer: ArrayLike<number>, reference: ArrayLike<number>, combos: ArrayLike<number>): number {
  let right = 0;
  let total = 0;
  for (let id = 0; id < 169; id++) {
    // Les mains évidentes (passées des deux côtés) ne gonflent pas la note.
    const matters = answer[id] > 0 || reference[id] > 0;
    if (!matters) continue;
    total += combos[id];
    right += combos[id] * (1 - Math.abs(answer[id] - reference[id]));
  }
  return total ? right / total : 1;
}
