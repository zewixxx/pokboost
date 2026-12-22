/** Variance : ce que la chance peut faire d'un bon joueur, et le capital pour y résister. */
import { createRng, type Rng } from "../rng";
import { payoutShares } from "./payouts";

export interface VarianceResult {
  /** Gain moyen attendu à la fin, dans l'unité du calcul. */
  expected: number;
  /** Résultats finaux : 2,5 %, 15 %, 50 %, 85 % et 97,5 % des joueurs finissent en dessous. */
  percentiles: { p2: number; p15: number; p50: number; p85: number; p97: number };
  lossProbability: number;
  /** Pire descente (du sommet au creux) : médiane, et seuil dépassé par 1 joueur sur 20. */
  downswing: { median: number; worst5: number };
  /** Enveloppes par étape, pour le graphique. */
  steps: number[];
  bands: { p2: number[]; p15: number[]; p50: number[]; p85: number[]; p97: number[] };
  /** Quelques parcours tirés au hasard. */
  paths: number[][];
}

const quantile = (sorted: Float64Array, q: number): number =>
  sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))];

/** Simule `runs` joueurs identiques. `draw` renvoie le résultat d'un pas (session, tournoi…). */
function simulate(stepsCount: number, runs: number, unitsPerStep: number, draw: (rng: Rng) => number, seed: number): Omit<VarianceResult, "expected"> {
  const rng = createRng(seed);
  const points = Math.min(60, stepsCount);
  const marks = Array.from({ length: points + 1 }, (_, i) => Math.round((i * stepsCount) / points));
  const grid = marks.map(() => new Float64Array(runs));
  const finals = new Float64Array(runs);
  const drops = new Float64Array(runs);
  const paths: number[][] = [];
  for (let run = 0; run < runs; run++) {
    let total = 0;
    let peak = 0;
    let drop = 0;
    let mark = 1;
    const path = run < 12 ? [0] : null;
    for (let step = 1; step <= stepsCount; step++) {
      total += draw(rng);
      if (total > peak) peak = total;
      else if (peak - total > drop) drop = peak - total;
      if (step === marks[mark]) {
        grid[mark][run] = total;
        path?.push(total);
        mark++;
      }
    }
    finals[run] = total;
    drops[run] = drop;
    if (path) paths.push(path);
  }
  const sorted = grid.map((column) => column.sort());
  const last = finals.slice().sort();
  const dropSorted = drops.sort();
  const band = (q: number) => sorted.map((column) => quantile(column, q));
  return {
    percentiles: {
      p2: quantile(last, 0.025),
      p15: quantile(last, 0.15),
      p50: quantile(last, 0.5),
      p85: quantile(last, 0.85),
      p97: quantile(last, 0.975),
    },
    lossProbability: finals.reduce((count, value) => count + (value < 0 ? 1 : 0), 0) / runs,
    downswing: { median: quantile(dropSorted, 0.5), worst5: quantile(dropSorted, 0.95) },
    steps: marks.map((mark) => mark * unitsPerStep),
    bands: { p2: band(0.025), p15: band(0.15), p50: band(0.5), p85: band(0.85), p97: band(0.975) },
    paths,
  };
}

/** Loi normale centrée réduite (Box-Muller). */
const gaussian = (rng: Rng): number =>
  Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

export interface CashVarianceInput {
  /** Gain moyen en bb pour 100 mains. */
  winRate: number;
  /** Écart type en bb pour 100 mains (autour de 90 en 6-max). */
  deviation: number;
  hands: number;
  runs?: number;
  seed?: number;
}

/** Cash game : résultats en bb. */
export function cashVariance({ winRate, deviation, hands, runs = 1500, seed = 7 }: CashVarianceInput): VarianceResult {
  const blocks = Math.max(1, Math.round(hands / 100));
  // Regroupe les blocs de 100 mains pour que le calcul reste instantané sur un million de mains.
  const steps = Math.min(400, blocks);
  const size = blocks / steps;
  return {
    expected: winRate * blocks,
    ...simulate(steps, runs, size * 100, (rng) => winRate * size + deviation * Math.sqrt(size) * gaussian(rng), seed),
  };
}

export interface Outcome {
  probability: number;
  /** Prix reçu, en droits d'entrée (0 = pas payé). */
  prize: number;
}

/**
 * Résultats possibles d'un tournoi pour un joueur dont le retour sur investissement est `roi`
 * (0,15 = +15 %). `rake` : part du droit d'entrée gardée par la room.
 */
export function tournamentOutcomes(entrants: number, roi: number, rake = 0.1, paidShare = 0.15): Outcome[] {
  const players = Math.max(2, Math.round(entrants));
  const shares = payoutShares(players, paidShare);
  // Un joueur moyen finit à chaque place avec la même probabilité ; un bon joueur y est payé plus souvent.
  const edge = Math.min((1 + roi) / (1 - rake), (players / shares.length) * 0.75);
  const prizes = shares.map((share): Outcome => ({ probability: edge / players, prize: share * players * (1 - rake) }));
  const paid = prizes.reduce((sum, outcome) => sum + outcome.probability, 0);
  return [{ probability: Math.max(0, 1 - paid), prize: 0 }, ...prizes];
}

/** Répartition type des multiplicateurs d'un tournoi Expresso / Spin (à ajuster selon la room et la limite). */
export const SPIN_MULTIPLIERS: readonly { multiplier: number; probability: number }[] = [
  { multiplier: 2, probability: 0.5 },
  { multiplier: 3, probability: 0.375 },
  { multiplier: 5, probability: 0.1189 },
  { multiplier: 10, probability: 0.005 },
  { multiplier: 25, probability: 0.001 },
  { multiplier: 100, probability: 0.0001 },
];

export function spinOutcomes(winProbability: number, table = SPIN_MULTIPLIERS): Outcome[] {
  const total = table.reduce((sum, row) => sum + row.probability, 0);
  return [
    { probability: 1 - winProbability, prize: 0 },
    ...table.map((row) => ({ probability: (winProbability * row.probability) / total, prize: row.multiplier })),
  ];
}

export const outcomeRoi = (outcomes: readonly Outcome[]): number =>
  outcomes.reduce((sum, outcome) => sum + outcome.probability * outcome.prize, 0) - 1;

export interface TournamentVarianceInput {
  outcomes: readonly Outcome[];
  /** Nombre de tournois joués. */
  count: number;
  runs?: number;
  seed?: number;
}

/** Tournois : résultats en droits d'entrée. */
export function tournamentVariance({ outcomes, count, runs = 1200, seed = 7 }: TournamentVarianceInput): VarianceResult {
  const cumulative = new Float64Array(outcomes.length);
  let sum = 0;
  outcomes.forEach((outcome, i) => {
    sum += outcome.probability;
    cumulative[i] = sum;
  });
  const draw = (rng: Rng): number => {
    const x = rng() * sum;
    // La première case (non payé) concentre l'essentiel des tirages.
    if (x < cumulative[0]) return outcomes[0].prize - 1;
    let low = 1;
    let high = outcomes.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (cumulative[middle] > x) high = middle;
      else low = middle + 1;
    }
    return outcomes[low].prize - 1;
  };
  const limitedRuns = Math.max(200, Math.min(runs, Math.floor(6_000_000 / Math.max(1, count))));
  return { expected: outcomeRoi(outcomes) * count, ...simulate(count, limitedRuns, 1, draw, seed) };
}

/**
 * Risque de ruine en cash game : probabilité de perdre tout son capital en jouant indéfiniment
 * à la même limite, sans jamais redescendre.
 */
export function riskOfRuin(winRate: number, deviation: number, bankroll: number): number {
  if (winRate <= 0) return 1;
  return Math.min(1, Math.exp((-2 * winRate * bankroll) / (deviation * deviation)));
}

/** Capital nécessaire (bb) pour ne pas dépasser un risque de ruine donné. */
export function bankrollFor(winRate: number, deviation: number, risk: number): number {
  if (winRate <= 0) return Infinity;
  return (-Math.log(risk) * deviation * deviation) / (2 * winRate);
}

/**
 * Risque de ruine en tournois : même formule, avec la moyenne et la variance par tournoi.
 * `bankroll` en droits d'entrée. Approximation prudente : les gros prix la rendent un peu pessimiste.
 */
export function tournamentRuin(outcomes: readonly Outcome[], bankroll: number): number {
  const mean = outcomeRoi(outcomes);
  if (mean <= 0) return 1;
  const square = outcomes.reduce((sum, outcome) => sum + outcome.probability * (outcome.prize - 1) ** 2, 0);
  return Math.min(1, Math.exp((-2 * mean * bankroll) / (square - mean * mean)));
}

/** Intervalle de confiance d'un taux de gain observé (bb pour 100 mains). */
export function winRateInterval(winRate: number, deviation: number, hands: number): [number, number] {
  const margin = (1.96 * deviation) / Math.sqrt(Math.max(1, hands / 100));
  return [winRate - margin, winRate + margin];
}
