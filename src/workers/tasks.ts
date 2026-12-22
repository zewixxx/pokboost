/** Calculs lourds, exécutés hors du fil d'affichage. Chaque tâche est une fonction pure (sauf le solveur, qui garde sa solution). */
import { analyzeHand, type AnalyzeOptions } from "../core/analysis/analyze";
import type { HandAnalysis } from "../core/analysis/types";
import type { Card } from "../core/cards";
import { computeEquity, type EquityRequest, type EquityResult } from "../core/equity";
import { balanceGap } from "../core/hand/build";
import type { Hand, TournamentResult } from "../core/hand/types";
import { solvePushFold, type PushFoldInput, type PushFoldResult } from "../core/nash/pushfold";
import { solveResteal, type RestealInput, type RestealResult } from "../core/nash/resteal";
import { decodeText, parseHistory, type ImportIssue } from "../core/parsers";
import { createRng } from "../core/rng";
import { Solver, type NodeReport, type SolveProgress, type SolverInput } from "../core/solver/solver";
import { countersFor } from "../core/stats/facts";
import { packCounters, rowOf, type HandRow } from "../core/stats/rows";
import { RIVER_SPOTS, riverQuestion, type RiverQuestion } from "../core/training/river";
import {
  cashVariance,
  tournamentVariance,
  type CashVarianceInput,
  type TournamentVarianceInput,
  type VarianceResult,
} from "../core/variance/variance";

export interface ParsedEntry {
  hand: Hand;
  row: HandRow;
  /** Écart de comptes du pot, en bb. */
  gap: number;
  opponents: { name: string; counters: Uint8Array }[];
}

export interface ParsedFile {
  entries: ParsedEntry[];
  results: TournamentResult[];
  issues: ImportIssue[];
}

export function describeHand(hand: Hand): ParsedEntry | null {
  const row = rowOf(hand);
  if (!row) return null;
  return {
    hand,
    row,
    gap: balanceGap(hand),
    opponents: hand.players.flatMap((player, i) =>
      i === hand.hero ? [] : [{ name: player.name, counters: packCounters(countersFor(hand, i)) }],
    ),
  };
}

export interface SolveSummary {
  iterations: number;
  exploitability: number;
  values: [number, number];
  megabytes: number;
  milliseconds: number;
}

type Progress<P> = (progress: P) => void;

let solver: Solver | null = null;

export const tasks = {
  parse({ bytes }: { bytes: Uint8Array }): ParsedFile {
    const { hands, results, issues } = parseHistory(decodeText(bytes));
    const entries: ParsedEntry[] = [];
    for (const hand of hands) {
      const entry = describeHand(hand);
      if (entry) entries.push(entry);
      else
        issues.push({
          code: "sans-heros",
          message: "Main sans tes cartes",
          hint: "Cette main a été observée, pas jouée : elle n'entre pas dans tes statistiques.",
          handId: hand.id,
          excerpt: "",
        });
    }
    return { entries, results, issues };
  },

  describe({ hands }: { hands: Hand[] }): ParsedEntry[] {
    return hands.flatMap((hand) => describeHand(hand) ?? []);
  },

  analyze({ hand, options }: { hand: Hand; options?: AnalyzeOptions }): HandAnalysis | null {
    return analyzeHand(hand, options);
  },

  equity(request: EquityRequest, progress?: Progress<number>): EquityResult | null {
    return computeEquity(request, progress);
  },

  solve(input: SolverInput, progress?: Progress<SolveProgress>): SolveSummary {
    const start = Date.now();
    solver = null;
    const next = new Solver(input);
    next.run((state) => progress?.(state));
    solver = next;
    return {
      iterations: next.iteration,
      exploitability: next.exploitability,
      values: next.values(),
      megabytes: next.megabytes,
      milliseconds: Date.now() - start,
    };
  },

  inspect({ path, river }: { path: number[]; river?: Card }): NodeReport | null {
    return solver?.inspect(path, river) ?? null;
  },

  pushfold: (input: PushFoldInput): PushFoldResult => solvePushFold(input),
  resteal: (input: RestealInput): RestealResult => solveResteal(input),
  cashVariance: (input: CashVarianceInput): VarianceResult => cashVariance(input),
  tournamentVariance: (input: TournamentVarianceInput): VarianceResult => tournamentVariance(input),

  /** Cherche une situation de river intéressante ; `spots` limite les lignes proposées. */
  river({ seed, spots }: { seed: number; spots?: string[] }): RiverQuestion {
    const rng = createRng(seed);
    const pool = spots?.length ? RIVER_SPOTS.filter((spot) => spots.includes(spot.id)) : RIVER_SPOTS;
    for (let i = 0; i < 60; i++) {
      const question = riverQuestion(rng, pool);
      // Les fonctions ne traversent pas la frontière du worker : on ne renvoie que les données.
      if (question) return { ...question, spot: { ...question.spot, ranges: undefined as never } };
    }
    throw new Error("Aucune situation trouvée");
  },
};

export type Tasks = typeof tasks;
export type TaskName = keyof Tasks;
export type TaskInput<K extends TaskName> = Parameters<Tasks[K]>[0];
export type TaskOutput<K extends TaskName> = ReturnType<Tasks[K]>;
export type TaskProgress<K extends TaskName> = Parameters<Tasks[K]> extends [unknown, (infer F)?]
  ? F extends (value: infer P) => void
    ? P
    : never
  : never;
