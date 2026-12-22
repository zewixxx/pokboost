/**
 * Rejouer ses erreurs : quelles décisions reposer, et quand.
 * D'abord celles dont l'heure est venue, puis les plus coûteuses jamais rejouées, jusqu'à ce qu'elles soient acquises.
 * Quelques bons coups se glissent dans la série, sinon « le contraire de d'habitude » suffirait toujours.
 */
import { leakIdOf, zoneOf, type DecisionSummary } from "../analysis/leaks";
import type { DecisionRecord } from "../analysis/record";
import { ANALYSIS_VERSION, isMistake } from "../analysis/types";
import { shuffle, type Rng } from "../rng";
import { MISTAKE_PREFIX, type MemoryItem, type TrainingMemory } from "./memory";

/** Une vraie décision du joueur. */
export interface Spot {
  handId: string;
  /** Rang de la décision dans la main. */
  index: number;
  decision: DecisionSummary;
}

export interface Mistake extends Spot {
  key: string;
  leakId: string | null;
  item?: MemoryItem;
}

export const mistakeKey = (handId: string, index: number): string => `${MISTAKE_PREFIX}${handId}@${index}`;

/** Erreurs des mains analysées avec le moteur actuel ; `leakId` : seulement celles de cette fuite. */
export function mistakesIn(records: Iterable<DecisionRecord>, memory: TrainingMemory, leakId?: string | null): Mistake[] {
  const out: Mistake[] = [];
  for (const { handId, version, decisions } of records) {
    if (version !== ANALYSIS_VERSION) continue;
    decisions.forEach((decision, index) => {
      if (!isMistake(decision.quality)) return;
      const leak = leakIdOf(decision);
      if (leakId && leak !== leakId) return;
      const key = mistakeKey(handId, index);
      out.push({ key, handId, index, decision, leakId: leak, item: memory.items[key] });
    });
  }
  return out;
}

/* ── Répétition espacée ─────────────────────────────────────────── */

const LEARNED = 5;
const isDue = ({ item }: Mistake, now: number): boolean => item !== undefined && item.box < LEARNED && item.due <= now;

export interface MistakeCount {
  /** À revoir maintenant. */
  due: number;
  /** Jamais rejouées. */
  fresh: number;
  learned: number;
  total: number;
}

export function countMistakes(mistakes: readonly Mistake[], now: number): MistakeCount {
  const count = { due: 0, fresh: 0, learned: 0, total: mistakes.length };
  for (const mistake of mistakes) {
    if (!mistake.item) count.fresh++;
    else if (mistake.item.box >= LEARNED) count.learned++;
    else if (isDue(mistake, now)) count.due++;
  }
  return count;
}

/** Moment de la prochaine révision, quand il n'y a rien à faire tout de suite. */
export function nextDue(mistakes: readonly Mistake[]): number | null {
  const dates = mistakes.flatMap(({ item }) => (item && item.box < LEARNED ? [item.due] : []));
  return dates.length ? dates.reduce((first, date) => Math.min(first, date)) : null;
}

/* ── Composition d'une série ────────────────────────────────────── */

export const SERIES = 10;
/** Erreurs retenues au plus : des remplaçantes suivent celles de la série, au cas où un verdict aurait changé. */
const RESERVE = 40;
/** Erreurs d'une même fuite avant de passer aux autres, pour varier. */
const PER_LEAK = 3;
const DAY = 86_400_000;

/** Une erreur récente dit plus sur le jeu d'aujourd'hui ; une estimation est un peu moins sûre qu'un calcul. */
function weight({ decision: { evLoss, solid, playedAt } }: Mistake, now: number): number {
  const age = Math.max(0, now - Date.parse(playedAt)) / DAY;
  return evLoss * (solid ? 1 : 0.7) * (age < 30 ? 1 : age < 90 ? 0.8 : 0.6);
}

/** Révisions dues, les plus anciennes d'abord, puis erreurs jamais rejouées, les plus coûteuses d'abord. Une par main. */
export function mistakeQueue(mistakes: readonly Mistake[], now: number): Mistake[] {
  const due = mistakes.filter((mistake) => isDue(mistake, now)).sort((a, b) => a.item!.due - b.item!.due);
  const fresh = mistakes.filter((mistake) => !mistake.item).sort((a, b) => weight(b, now) - weight(a, now));
  const queue: Mistake[] = [];
  const later: Mistake[] = [];
  const hands = new Set<string>();
  const leaks = new Map<string | null, number>();
  for (const mistake of [...due, ...fresh]) {
    if (hands.has(mistake.handId)) continue;
    hands.add(mistake.handId);
    const seen = leaks.get(mistake.leakId) ?? 0;
    leaks.set(mistake.leakId, seen + 1);
    (seen < PER_LEAK ? queue : later).push(mistake);
  }
  return [...queue, ...later].slice(0, RESERVE);
}

/** Ce qui rapproche deux décisions, du plus ressemblant au moins ressemblant. */
const likeness = ({ street, facingBet, action, position }: DecisionSummary): string[] => [
  `${street} ${facingBet} ${action} ${zoneOf(position)}`,
  `${street} ${facingBet} ${action}`,
  action,
];

/**
 * Bons coups qui ressemblent aux erreurs, dans le même ordre : même action, mais bien jouée, dans la même situation si
 * possible. Avant le flop, on garde les mains les plus serrées : relancer une petite main jouable apprend plus que
 * relancer les as.
 */
export function goodSpots(records: Iterable<DecisionRecord>, mistakes: readonly Mistake[], count: number, rng: Rng, strength: (handId: string) => number | undefined): Spot[] {
  if (count <= 0) return [];
  const pools = new Map<string, Spot[]>(mistakes.flatMap(({ decision }) => likeness(decision).map((key): [string, Spot[]] => [key, []])));
  const used = new Set(mistakes.map(({ handId }) => handId));
  for (const { handId, version, decisions } of records) {
    if (version !== ANALYSIS_VERSION || used.has(handId)) continue;
    decisions.forEach((decision, index) => {
      if (decision.quality === "bon") for (const key of likeness(decision)) pools.get(key)?.push({ handId, index, decision });
    });
  }
  // Une main relancée est d'autant plus serrée qu'elle est faible, une main passée d'autant plus qu'elle est forte.
  const close = ({ handId, decision }: Spot) => (strength(handId) ?? 0.5) * (decision.action === "fold" ? -1 : 1);
  for (const [key, pool] of pools) {
    const preflop = pool.filter(({ decision }) => decision.street === "preflop").sort((a, b) => close(b) - close(a));
    const after = pool.filter(({ decision }) => decision.street !== "preflop");
    pools.set(key, shuffle(rng, [...after, ...preflop.slice(0, Math.max(count, Math.ceil(preflop.length / 3)))]));
  }
  const out: Spot[] = [];
  const take = (key: string): boolean => {
    for (let spot = pools.get(key)?.pop(); spot; spot = pools.get(key)?.pop()) {
      if (used.has(spot.handId)) continue;
      used.add(spot.handId);
      out.push(spot);
      return true;
    }
    return false;
  };
  // Un bon coup par erreur, à tour de rôle.
  for (let found = true; found; ) {
    found = false;
    for (const { decision } of mistakes) {
      if (out.length >= count) return out;
      if (likeness(decision).some(take)) found = true;
    }
  }
  return out;
}

export interface SeriesPlan {
  mistakes: Mistake[];
  good: Spot[];
  /** Vrai pour un bon coup. La première question est toujours une erreur. */
  order: boolean[];
}

/** Bons coups à examiner pour en garder un : beaucoup ne sont pas assez nets. */
const TRIES = 8;

/** Dix questions au plus : sept erreurs et trois bons coups, ou à peu près la même part quand il y a moins d'erreurs. */
export function planSeries(
  records: readonly DecisionRecord[],
  mistakes: readonly Mistake[],
  { now, rng, strength }: { now: number; rng: Rng; strength: (handId: string) => number | undefined },
): SeriesPlan {
  const queue = mistakeQueue(mistakes, now);
  if (!queue.length) return { mistakes: [], good: [], order: [] };
  const wanted = Math.round(Math.min(queue.length, SERIES - 3) * 0.4);
  const good = goodSpots(records, queue.slice(0, SERIES - wanted), wanted * TRIES, rng, strength);
  const traps = Math.min(good.length, wanted);
  const others = Math.min(queue.length, SERIES - traps) - 1;
  return { mistakes: queue, good, order: [false, ...shuffle(rng, [...new Array<boolean>(others).fill(false), ...new Array<boolean>(traps).fill(true)])] };
}
