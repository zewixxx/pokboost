/** Retrouve le tableau préflop de référence qui correspond à une situation. */
import { playersBehind, postflopOrder, type Position } from "../hand/positions";
import type { GameFormat } from "../hand/types";
import { CHARTS, type ChartGame, type ChartSituation, type ChartSpec } from "./charts";

export const gameOfFormat = (format: GameFormat): ChartGame =>
  format === "cash" ? "cash" : format === "spin" ? "spin" : "mtt";

export interface ChartQuery {
  game: ChartGame;
  /** Tapis effectif en bb. */
  depth: number;
  situation: ChartSituation;
  players: number;
  hero: Position;
  villain?: Position;
}

export interface ChartMatch {
  chart: ChartSpec;
  /** Vrai si la situation réelle n'a pas son propre tableau : on prend le plus proche. */
  approximate: boolean;
}

/** Écart entre la profondeur demandée et celle du tableau (0 si elle est couverte). */
const depthGap = (chart: ChartSpec, depth: number): number =>
  depth < chart.depth[0] ? chart.depth[0] - depth : depth > chart.depth[1] ? depth - chart.depth[1] : 0;

export function findChart(query: ChartQuery): ChartMatch | null {
  const { depth, situation, players } = query;
  if (depth < 8) return null;
  const headsUp = players === 2;
  const hero = headsUp ? (query.hero === "BB" ? 0 : 1) : playersBehind(query.hero, players);
  const villain =
    query.villain === undefined
      ? undefined
      : headsUp
        ? query.villain === "BB"
          ? 0
          : 1
        : playersBehind(query.villain, players);

  // Duel et Expresso ont leurs propres tableaux ; à trois joueurs en tournoi, ils conviennent aussi.
  let game: ChartGame = query.game;
  let approximate = false;
  if (headsUp) {
    if (game !== "spin") approximate = true;
    game = "spin";
  } else if (game === "spin" && players > 3) {
    game = "mtt";
  } else if (game === "spin" && situation === "face-3bet") {
    game = "cash";
    approximate = true;
  }
  if (game === "cash" && depth < 25 && situation !== "face-3bet") {
    game = "mtt";
    approximate = true;
  }
  if (game === "mtt" && situation === "face-3bet") {
    game = "cash";
    approximate = true;
  }

  const candidates = CHARTS.filter(
    (chart) => chart.game === game && chart.situation === situation && Boolean(chart.headsUp) === headsUp,
  );
  if (!candidates.length) return null;

  if (situation === "face-3bet") {
    if (query.villain === undefined) return null;
    const inPosition = postflopOrder(query.villain, players) > postflopOrder(query.hero, players);
    const pool = candidates.filter((chart) => Boolean(chart.villainInPosition) === inPosition);
    const target = Math.min(5, hero);
    const best = [...pool].sort((a, b) => Math.abs(a.hero - target) - Math.abs(b.hero - target))[0];
    if (!best || Math.abs(best.hero - target) > 1) return null;
    return { chart: best, approximate: approximate || best.hero !== hero || depthGap(best, depth) > 0 };
  }

  const score = (chart: ChartSpec): number => {
    let cost = Math.min(40, depthGap(chart, depth)) * 0.3;
    // Les blindes et le bouton ne se remplacent par aucune autre position.
    if (chart.hero !== hero) {
      if (chart.hero <= 2 || hero <= 2) return Infinity;
      cost += Math.abs(chart.hero - hero) * 2;
    }
    if (chart.villain !== undefined && villain !== undefined && chart.villain !== villain) {
      if (Math.min(chart.villain, villain) <= 2) return Infinity;
      cost += Math.abs(chart.villain - villain);
    }
    return cost;
  };
  const ranked = candidates.map((chart) => ({ chart, cost: score(chart) })).sort((a, b) => a.cost - b.cost);
  if (!ranked.length || ranked[0].cost === Infinity) return null;
  // Un écart d'un siège face à une ouverture précoce ne change presque rien à la stratégie.
  return { chart: ranked[0].chart, approximate: approximate || ranked[0].cost >= 1.5 };
}
