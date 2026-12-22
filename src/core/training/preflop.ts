/** Entraînement préflop : tableaux de référence et équilibre tapis ou passe. */
import type { Card } from "../cards";
import { CLASS_COMBOS, CLASS_COUNT, CLASS_NAME, COMBOS_OF_CLASS, COMBO_HIGH, COMBO_LOW } from "../combos";
import { handPercentile } from "../handOrder";
import { positionsFor, type Position } from "../hand/positions";
import { nashFor } from "../analysis/preflop";
import { CHARTS, frequencies, playedFraction, type ChartGame, type ChartSituation, type ChartSpec } from "../preflop/charts";
import { rangeFraction } from "../range";
import { pick, randomInt, type Rng } from "../rng";
import { chooseItem, type TrainingMemory } from "./memory";

export type DrillAction = "fold" | "call" | "raise" | "limp" | "allin" | "check";

export const ACTION_LABEL: Record<DrillAction, string> = {
  fold: "Passer",
  check: "Checker",
  call: "Suivre",
  limp: "Limper",
  raise: "Relancer",
  allin: "Tapis",
};

export type Verdict = "juste" | "accepte" | "faux";

export interface DrillOption {
  action: DrillAction;
  frequency: number;
}

export interface PreflopQuestion {
  kind: "tableau";
  id: string;
  chart: ChartSpec;
  handClass: number;
  cards: [Card, Card];
  options: DrillOption[];
}

export interface ChartFilter {
  games: ChartGame[];
  situations: ChartSituation[];
}

export const chartsFor = (filter: ChartFilter): ChartSpec[] =>
  CHARTS.filter((chart) => filter.games.includes(chart.game) && filter.situations.includes(chart.situation));

/** Combinaison concrète d'une classe de mains, tirée au hasard. */
export function dealClass(rng: Rng, handClass: number): [Card, Card] {
  const combo = pick(rng, COMBOS_OF_CLASS[handClass]);
  return [COMBO_HIGH[combo], COMBO_LOW[combo]];
}

/** Options d'un tableau, dans l'ordre où les boutons s'affichent. */
export function chartOptions(chart: ChartSpec, handClass: number): DrillOption[] {
  const f = frequencies(chart, handClass);
  const options: DrillOption[] = [{ action: chart.situation === "face-limp" ? "check" : "fold", frequency: f.fold }];
  if (chart.limp) options.push({ action: "limp", frequency: f.limp });
  if (chart.call) options.push({ action: "call", frequency: f.call });
  if (chart.raise) options.push({ action: "raise", frequency: f.raise });
  if (chart.allin) options.push({ action: "allin", frequency: f.allin });
  return options;
}

const borderCache = new Map<string, Float32Array>();
/** Poids de chaque main dans le tirage : les mains limites reviennent plus que les évidences. */
function interest(chart: ChartSpec): Float32Array {
  let weights = borderCache.get(chart.id);
  if (weights) return weights;
  const limit = playedFraction(chart);
  weights = Float32Array.from({ length: CLASS_COUNT }, (_, id) => {
    const f = frequencies(chart, id);
    const top = Math.max(f.raise, f.call, f.limp, f.allin, f.fold);
    const mixed = top < 0.95 ? 2 : 0;
    const distance = Math.abs(handPercentile(id) - limit);
    const border = Math.exp(-distance / 0.09) * 3;
    return (0.2 + border + mixed + (top === f.fold ? 0 : 0.5)) * Math.sqrt(CLASS_COMBOS[id]);
  });
  borderCache.set(chart.id, weights);
  return weights;
}

export const questionKey = (chartId: string, handClass: number): string => `${chartId}:${handClass}`;

export function preflopQuestion(
  rng: Rng,
  charts: readonly ChartSpec[],
  memory: TrainingMemory,
  now: number,
  previous?: string,
): PreflopQuestion {
  // Les thèmes les moins réussis reviennent davantage.
  const chart = chooseItem(rng, charts, {
    key: (item) => `tableau:${item.id}`,
    weight: (item) => {
      const score = memory.topics[item.id];
      return score ? 0.4 + 2 * (1 - score.good / score.seen) : 1.2;
    },
    memory,
    now,
  });
  const weights = interest(chart);
  const handClass = chooseItem(rng, Array.from({ length: CLASS_COUNT }, (_, id) => id), {
    key: (id) => questionKey(chart.id, id),
    weight: (id) => weights[id],
    memory,
    now,
    avoid: previous,
  });
  return {
    kind: "tableau",
    id: questionKey(chart.id, handClass),
    chart,
    handClass,
    cards: dealClass(rng, handClass),
    options: chartOptions(chart, handClass),
  };
}

/** Une option jouée au moins une fois sur quatre par la référence est acceptée. */
export function gradeOptions(options: readonly DrillOption[], chosen: DrillAction): { verdict: Verdict; best: DrillOption; played: DrillOption } {
  const best = [...options].sort((a, b) => b.frequency - a.frequency)[0];
  const played = options.find((option) => option.action === chosen) ?? { action: chosen, frequency: 0 };
  const verdict: Verdict = played.frequency >= best.frequency - 0.15 ? "juste" : played.frequency >= 0.25 ? "accepte" : "faux";
  return { verdict, best, played };
}

/** Nom de la position à afficher pour un nombre de joueurs derrière le héros. */
export function seatName(behind: number, headsUp = false): Position {
  if (headsUp) return behind === 0 ? "BB" : "BTN";
  const order = positionsFor(Math.max(6, behind + 1));
  return order[order.length - 1 - behind];
}

/** « UTG (9) » : le premier de parole n'a pas la même range à 6 ou à 9 joueurs, on précise donc la table. */
export const seatLabel = (behind: number, headsUp = false): string => `${seatName(behind, headsUp)}${behind >= 5 ? ` (${behind + 1})` : ""}`;

const SITUATION_TEXT: Record<ChartSituation, (hero: string, villain: string, chart: ChartSpec) => string> = {
  ouverture: (hero, _, chart) => (chart.hero >= 5 ? `Tu parles en premier, à ${chart.hero + 1} joueurs.` : `Tout le monde a passé. Tu es ${hero}.`),
  "face-ouverture": (hero, villain, chart) =>
    (chart.villain ?? 0) >= 5 ? `À ${chart.villain! + 1} joueurs, le premier de parole relance. Tu es ${hero}.` : `${villain} relance. Tu es ${hero}.`,
  "face-3bet": (hero, villain, chart) => `${chart.hero >= 5 ? "Tu as ouvert en premier" : `Tu as ouvert ${hero}`}. ${villain} sur-relance.`,
  "face-limp": (hero, villain) => `${villain} limpe. Tu es ${hero}.`,
};

const IN_SEAT: Record<Position, string> = {
  UTG: "UTG", "UTG+1": "UTG+1", "UTG+2": "UTG+2", MP: "MP", LJ: "au lojack", HJ: "au hijack", CO: "au cutoff",
  BTN: "au bouton", SB: "en petite blinde", BB: "en grosse blinde",
};
const SEAT_SUBJECT: Record<Position, string> = {
  UTG: "UTG", "UTG+1": "UTG+1", "UTG+2": "UTG+2", MP: "MP", LJ: "Le lojack", HJ: "Le hijack", CO: "Le cutoff",
  BTN: "Le bouton", SB: "La petite blinde", BB: "La grosse blinde",
};

export function describeChart(chart: ChartSpec): string {
  const hero = IN_SEAT[seatName(chart.hero, chart.headsUp)];
  const villain =
    chart.situation === "face-3bet"
      ? chart.villainInPosition
        ? "Un joueur en position"
        : "Une blinde"
      : SEAT_SUBJECT[seatName(chart.villain ?? 1, chart.headsUp)];
  return SITUATION_TEXT[chart.situation](hero, villain, chart);
}

// ── Tapis ou passe ──────────────────────────────────────────────────────────────

export interface PushQuestion {
  kind: "tapis";
  id: string;
  /** « ouvrir » : personne n'est entré ; « payer » : la petite blinde ou un joueur a fait tapis. */
  mode: "ouvrir" | "payer";
  players: number;
  hero: Position;
  villain?: Position;
  depth: number;
  ante: number;
  handClass: number;
  cards: [Card, Card];
  /** EV du tapis (ou du paiement) par rapport à passer, en bb. */
  ev: number;
  /** Part des mains avec lesquelles l'équilibre y va. */
  fraction: number;
  /** Range d'équilibre, pour la correction. */
  range: Float32Array;
}

export function pushQuestion(rng: Rng, options: { depths: readonly number[]; ante: number; modes: ("ouvrir" | "payer")[] }): PushQuestion {
  const depth = pick(rng, options.depths);
  const mode = pick(rng, options.modes);
  const behind = mode === "ouvrir" ? 1 + randomInt(rng, 7) : 1 + randomInt(rng, 5);
  const players = Math.max(2, behind + 1);
  const result = nashFor(behind, depth, options.ante * Math.max(players, 6));
  const villainIndex = 0;
  const heroIndex = mode === "ouvrir" ? 0 : 1 + randomInt(rng, players - 1);
  const ev = mode === "ouvrir" ? result.pushEv[0] : result.callEv[villainIndex][heroIndex]!;
  const range = mode === "ouvrir" ? result.push[0] : result.call[villainIndex][heroIndex]!;
  const order = positionsFor(Math.max(players, 6));
  const name = (index: number): Position => (players === 2 ? (index === 0 ? "SB" : "BB") : order[order.length - players + index]);
  // Mains proches de l'équilibre : ni trop évidentes, ni toujours les mêmes.
  const weights = Array.from({ length: CLASS_COUNT }, (_, id) => Math.exp(-Math.abs(ev[id]) / 0.5) * Math.sqrt(CLASS_COMBOS[id]) + 0.03);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let target = rng() * total;
  let handClass = 0;
  for (; handClass < CLASS_COUNT - 1; handClass++) {
    target -= weights[handClass];
    if (target < 0) break;
  }
  return {
    kind: "tapis",
    id: `${mode}:${players}:${heroIndex}:${depth}:${handClass}`,
    mode,
    players,
    hero: name(heroIndex),
    ...(mode === "payer" ? { villain: name(villainIndex) } : {}),
    depth,
    ante: options.ante,
    handClass,
    cards: dealClass(rng, handClass),
    ev: ev[handClass],
    fraction: rangeFraction(range),
    range,
  };
}

/** Une main à moins de 0,05 bb de l'équilibre est jugée indifférente : les deux réponses passent. */
export function gradePush(question: PushQuestion, go: boolean): Verdict {
  if (Math.abs(question.ev) < 0.05) return "accepte";
  return go === question.ev > 0 ? "juste" : "faux";
}

export const className = (handClass: number): string => CLASS_NAME[handClass];
