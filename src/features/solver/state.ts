/** Situation étudiée au solveur, solution en mémoire et position dans l'arbre. */
import type { Card } from "../../core/cards";
import { parseCards } from "../../core/cards";
import { COMBO_HIGH, COMBO_LOW } from "../../core/combos";
import { parseRange } from "../../core/range";
import type { SolveProgress, SolverInput } from "../../core/solver/solver";
import { buildTree, type Tree, type TreeNode } from "../../core/solver/tree";
import { persisted } from "../../data/persisted";
import { reportIncident } from "../../data/incidents";
import { createStore } from "../../data/store";
import { Cancelled, solverChannel } from "../../workers/engine";
import type { SolveSummary } from "../../workers/tasks";

export type Precision = "rapide" | "normale" | "fine";

export interface SolverSpot {
  board: Card[];
  /** D'abord celui qui parle en premier. */
  names: [string, string];
  ranges: [string, string];
  pot: number;
  stack: number;
  /** Tailles en pourcentage du pot. */
  bets: number[];
  raises: number[];
  allIn: boolean;
  maxRaises: number;
  precision: Precision;
}

export const DEFAULT_NAMES: [string, string] = ["Grosse blinde", "Bouton"];

const START: SolverSpot = {
  board: parseCards("Ks7d2h9c4s"),
  names: DEFAULT_NAMES,
  ranges: ["JJ-22, AJs-A2s, KTs+, QTs+, J9s+, T8s+, 97s+, 86s+, 75s+, 65s, 54s, AJo-ATo, KTo+, QTo+, JTo", "22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 76s, 65s, 54s, A7o+, K9o+, Q9o+, J9o+, T9o"],
  pot: 10,
  stack: 60,
  bets: [50, 100],
  raises: [60],
  allIn: true,
  maxRaises: 2,
  precision: "normale",
};

export const spot = persisted<SolverSpot>("solveur", START, (saved) => ({ ...START, ...saved }));

const PRECISION: Record<Precision, { target: number; maxIterations: number; halfRivers: boolean }> = {
  rapide: { target: 1.5, maxIterations: 200, halfRivers: true },
  normale: { target: 0.8, maxIterations: 400, halfRivers: true },
  fine: { target: 0.4, maxIterations: 1200, halfRivers: false },
};

/** Ce qui empêche de lancer le calcul, en clair ; `null` si tout est prêt. */
export function problemWith(value: SolverSpot): string | null {
  if (value.board.length < 4) return "Choisis quatre cartes (turn) ou cinq (river). Le flop n'est pas pris en charge : l'arbre serait trop grand pour un navigateur.";
  for (const i of [0, 1] as const) {
    const { range, errors } = parseRange(value.ranges[i]);
    if (errors.length) return `La range de « ${value.names[i]} » contient un morceau incompris : ${errors[0]}.`;
    if (!range.some((weight, combo) => weight > 0 && !value.board.includes(COMBO_HIGH[combo]) && !value.board.includes(COMBO_LOW[combo]))) return `La range de « ${value.names[i]} » est vide sur ce board.`;
  }
  if (!(value.pot > 0)) return "Indique la taille du pot.";
  if (!(value.stack > 0)) return "Indique le tapis restant.";
  if (value.bets.length === 0 && !value.allIn) return "Garde au moins une taille de mise.";
  return null;
}

export function inputOf(value: SolverSpot): SolverInput {
  const sizes = { bets: value.bets.map((size) => size / 100), raises: value.raises.map((size) => size / 100), allIn: value.allIn };
  return {
    board: value.board,
    boardSize: value.board.length as 4 | 5,
    ranges: [parseRange(value.ranges[0]).range, parseRange(value.ranges[1]).range],
    pot: value.pot,
    stack: value.stack,
    turn: sizes,
    river: sizes,
    maxRaises: value.maxRaises,
    ...PRECISION[value.precision],
  };
}

export interface Solution {
  spot: SolverSpot;
  tree: Tree;
  summary: SolveSummary;
}

export interface SolverState {
  solving: boolean;
  progress: SolveProgress | null;
  solution: Solution | null;
  failed: boolean;
}

export const solverState = createStore<SolverState>({ solving: false, progress: null, solution: null, failed: false });

export async function solve(value: SolverSpot): Promise<void> {
  solverChannel.stop();
  const input = inputOf(value);
  solverState.set({ solving: true, progress: null, solution: null, failed: false });
  try {
    const summary = await solverChannel.run("solve", input, (progress) => solverState.set((state) => ({ ...state, progress })));
    solverState.set({ solving: false, progress: null, solution: { spot: value, tree: buildTree(input), summary }, failed: false });
  } catch (error) {
    if (error instanceof Cancelled) return;
    reportIncident("calcul", "Le solveur s'est arrêté", error);
    solverState.set({ solving: false, progress: null, solution: null, failed: true });
  }
}

export function cancelSolve(): void {
  solverChannel.stop();
  solverState.set({ solving: false, progress: null, solution: null, failed: false });
}

export interface Place {
  node: TreeNode;
  /** Vrai s'il faut choisir la carte de river avant d'aller plus loin. */
  needsRiver: boolean;
}

/** Nœud atteint par une suite d'actions. La carte de river est un passage obligé entre les deux rues. */
export function placeAt(tree: Tree, path: readonly number[], river: Card | null): Place {
  let node = tree.root;
  const cross = () => {
    if (node.kind === "chance" && river !== null) node = node.child;
  };
  cross();
  for (const index of path) {
    if (node.kind !== "action") break;
    node = node.children[index];
    cross();
  }
  return { node, needsRiver: node.kind === "chance" };
}
