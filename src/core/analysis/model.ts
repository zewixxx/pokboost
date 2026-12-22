/**
 * Modèle de comportement adverse : à partir de ce qu'un joueur a fait, quelles mains peut-il avoir ?
 *
 * Avant le flop, on part des tableaux de référence. Après, chaque action multiplie le poids de
 * chaque main par la probabilité qu'elle soit jouée ainsi. C'est une estimation raisonnée,
 * pas une lecture dans les cartes : l'interface le rappelle partout où ce modèle intervient.
 */
import type { Card } from "../cards";
import { CLASS_COMBOS, CLASS_COUNT, COMBO_COUNT } from "../combos";
import { classVsRange } from "../equity/matrix";
import { equityPostflop } from "../equity/postflop";
import { handOrder } from "../handOrder";
import { rangeFraction, topFraction, type ClassRange } from "../range";

export type VillainProfile = "standard" | "serre" | "large" | "agressif" | "passif";

export interface ProfileTuning {
  label: string;
  description: string;
  /** Multiplie la largeur des ranges préflop. */
  width: number;
  /** Multiplie la fréquence de bluff. */
  bluff: number;
  /** Multiplie la part de mains qui continuent face à une mise. */
  looseness: number;
}

export const VILLAIN_PROFILES: Record<VillainProfile, ProfileTuning> = {
  standard: { label: "Standard", description: "Un bon joueur, proche des tableaux de référence.", width: 1, bluff: 1, looseness: 1 },
  serre: { label: "Serré", description: "Joue peu de mains, bluffe rarement, se couche facilement.", width: 0.68, bluff: 0.45, looseness: 0.78 },
  large: { label: "Large payeur", description: "Entre dans beaucoup de coups et n'aime pas se coucher.", width: 1.55, bluff: 0.7, looseness: 1.45 },
  agressif: { label: "Agressif", description: "Mise et bluffe bien plus que la moyenne.", width: 1.3, bluff: 1.9, looseness: 1.06 },
  passif: { label: "Passif", description: "Paie mais mise rarement : ses mises sont honnêtes.", width: 1.1, bluff: 0.3, looseness: 1.15 },
};

/** Élargit ou resserre une range en suivant le classement des mains. */
export function scaleRange(range: ArrayLike<number>, factor: number): ClassRange {
  const out = Float32Array.from({ length: CLASS_COUNT }, (_, id) => range[id]);
  if (Math.abs(factor - 1) < 0.01) return out;
  const current = rangeFraction(out) * COMBO_COUNT;
  let delta = current * (factor - 1);
  const order = handOrder();
  if (delta > 0) {
    // On ajoute les meilleures mains encore absentes.
    for (const id of order) {
      if (delta <= 0) break;
      const room = (1 - out[id]) * CLASS_COMBOS[id];
      if (room <= 0) continue;
      const added = Math.min(room, delta);
      out[id] += added / CLASS_COMBOS[id];
      delta -= added;
    }
  } else {
    for (let i = order.length - 1; i >= 0 && delta < 0; i--) {
      const id = order[i];
      const present = out[id] * CLASS_COMBOS[id];
      const removed = Math.min(present, -delta);
      out[id] -= removed / CLASS_COMBOS[id];
      delta += removed;
    }
  }
  return out;
}

/** Garde une part d'incertitude : même un bon joueur s'écarte parfois du tableau. */
export function blur(range: ArrayLike<number>, share = 0.06): ClassRange {
  const fraction = rangeFraction(range);
  const halo = topFraction(Math.min(1, fraction * 1.8 + 0.05));
  return Float32Array.from({ length: CLASS_COUNT }, (_, id) => Math.max(range[id], share * halo[id]));
}

const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));
const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export const multiply = (a: ArrayLike<number>, b: ArrayLike<number>): ClassRange => Float32Array.from({ length: CLASS_COUNT }, (_, id) => a[id] * b[id]);

/** Mains qui paient un tapis avec profit contre une range donnée (avec une petite tolérance). */
export function profitableCalls(against: ArrayLike<number>, price: number, pot: number, tolerance: number): ClassRange {
  const needed = price / (pot + price);
  return Float32Array.from({ length: CLASS_COUNT }, (_, id) => {
    const edge = classVsRange(id, against) - needed + tolerance;
    return edge > 0.02 ? 1 : edge < -0.02 ? 0 : (edge + 0.02) / 0.04;
  });
}

export type StreetIndex = 1 | 2 | 3;

/** Probabilité de miser `size` pot avec une main d'équité `e`. */
export function betProbability(e: number, size: number, profile: ProfileTuning, street: StreetIndex): number {
  const valueThreshold = 0.56 + 0.07 * Math.min(1.5, size);
  const value = 0.82 * sigmoid((e - valueThreshold) / 0.045);
  // Plus la mise est grosse, plus elle peut contenir de bluffs ; avant la river, les tirages misent aussi.
  const price = size / (1 + 2 * size);
  const bluff = Math.min(0.75, (street === 3 ? 0.26 : 0.3) * (price / 0.28) * profile.bluff) * sigmoid((0.42 - e) / 0.05);
  const middle = street === 3 ? 0.06 : 0.16;
  return Math.min(0.95, Math.max(value, bluff, middle));
}

/**
 * Part d'une range qui continue face à une mise de `size` pot. Point de départ : la fréquence
 * minimale de défense, un peu réduite hors de position et tôt dans le coup, où l'équité se réalise mal.
 */
export function continueShare(
  size: number,
  street: StreetIndex,
  inPosition: boolean,
  profile: ProfileTuning,
  meanEquity: number,
): number {
  const mdf = 1 / (1 + size);
  const context = street === 1 ? (inPosition ? 0.93 : 0.82) : street === 2 ? (inPosition ? 0.97 : 0.92) : 0.97;
  const strength = clamp(Math.sqrt(Math.max(0.05, meanEquity) / 0.46), 0.78, 1.22);
  return clamp(mdf * context * strength * profile.looseness, 0.04, 0.97);
}

export interface Response {
  fold: number;
  call: number;
  raise: number;
}

/** Réaction d'une range à une mise : les mains les plus fortes continuent, les meilleures relancent. */
export function responder(
  range: ArrayLike<number>,
  equity: ArrayLike<number>,
  size: number,
  street: StreetIndex,
  inPosition: boolean,
  profile: ProfileTuning,
): (e: number) => Response {
  // Histogramme d'équité : assez fin pour placer les seuils, sans trier.
  const bins = new Float64Array(201);
  let total = 0;
  let mean = 0;
  for (let combo = 0; combo < COMBO_COUNT; combo++) {
    const weight = range[combo];
    const e = equity[combo];
    if (!(weight > 0) || Number.isNaN(e)) continue;
    bins[Math.round(e * 200)] += weight;
    total += weight;
    mean += weight * e;
  }
  const thresholdFor = (share: number): number => {
    let sum = 0;
    for (let bin = 200; bin >= 0; bin--) {
      sum += bins[bin];
      if (sum >= share * total) return bin / 200;
    }
    return 0;
  };
  const share = continueShare(size, street, inPosition, profile, total ? mean / total : 0.5);
  const continueFrom = thresholdFor(share);
  const raiseFrom = Math.max(0.62, thresholdFor(Math.min(0.12, share * 0.2)));
  const softness = street === 3 ? 0.02 : 0.03;
  return (e) => {
    const continues = sigmoid((e - continueFrom) / softness);
    const value = 0.5 * sigmoid((e - raiseFrom) / 0.02);
    const semiBluff = street === 3 ? 0.015 : e > 0.3 && e < 0.47 ? 0.06 : 0;
    const raise = Math.min(0.6, value + semiBluff * profile.bluff);
    const call = Math.max(0, continues - raise);
    return { fold: Math.max(0, 1 - raise - call), call, raise };
  };
}

export type PostflopMove = "check" | "bet" | "call" | "raise";

/** Équité de chaque main d'une range contre une autre, au board donné (rapide : fins de coup échantillonnées). */
export function equityByCombo(range: ArrayLike<number>, against: ArrayLike<number>, board: readonly Card[]): Float32Array {
  return equityPostflop(range, against, board, [], board.length === 3 ? 90 : Infinity).byComboA;
}

/**
 * Met à jour une range après une action postflop.
 * `size` : taille de la mise faite (bet) ou affrontée (call, raise), en part du pot.
 */
export function narrow(
  range: Float32Array,
  against: ArrayLike<number>,
  board: readonly Card[],
  move: PostflopMove,
  size: number,
  profile: ProfileTuning,
  inPosition: boolean,
): Float32Array {
  const street = (board.length - 2) as StreetIndex;
  const equity = equityByCombo(range, against, board);
  const respond = move === "call" || move === "raise" ? responder(range, equity, size, street, inPosition, profile) : null;
  const out = new Float32Array(COMBO_COUNT);
  let max = 0;
  for (let combo = 0; combo < COMBO_COUNT; combo++) {
    const weight = range[combo];
    const e = equity[combo];
    if (!(weight > 0) || Number.isNaN(e)) continue;
    let likelihood: number;
    if (respond) likelihood = move === "call" ? respond(e).call : respond(e).raise;
    else if (move === "bet") likelihood = betProbability(e, size, profile, street);
    else likelihood = 1 - betProbability(e, 0.6, profile, street) * 0.9;
    const value = weight * Math.max(0.004, likelihood);
    out[combo] = value;
    if (value > max) max = value;
  }
  // Échelle comparable d'une rue à l'autre : la main la plus probable pèse 1.
  if (max > 0) for (let combo = 0; combo < COMBO_COUNT; combo++) out[combo] /= max;
  return max > 0 ? out : range;
}
