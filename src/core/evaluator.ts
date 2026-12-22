/**
 * Évaluateur de mains (5 à 7 cartes) par masques de rangs.
 *
 * Chaque couleur est un masque de 13 bits. Le score est un entier : plus il est grand,
 * meilleure est la main. Format : catégorie sur les bits 20+, puis 5 rangs de 4 bits.
 */
import type { Card } from "./cards";

export const HAND_CATEGORY = {
  highCard: 0,
  pair: 1,
  twoPair: 2,
  trips: 3,
  straight: 4,
  flush: 5,
  fullHouse: 6,
  quads: 7,
  straightFlush: 8,
} as const;

const POPCOUNT = new Uint8Array(8192);
/** Rang de la carte haute de la suite contenue dans le masque (3 = suite au 5), 0 sinon. */
const STRAIGHT = new Uint8Array(8192);
/** Les cinq rangs les plus hauts, tassés par paquets de 4 bits. */
const TOP5 = new Uint32Array(8192);
const TOP1 = new Uint8Array(8192);

for (let mask = 1; mask < 8192; mask++) {
  POPCOUNT[mask] = POPCOUNT[mask >> 1] + (mask & 1);
  TOP1[mask] = 31 - Math.clz32(mask);

  let packed = 0;
  let found = 0;
  for (let rank = 12; rank >= 0 && found < 5; rank--) {
    if (mask & (1 << rank)) {
      packed |= rank << (16 - 4 * found);
      found++;
    }
  }
  TOP5[mask] = packed;

  for (let high = 12; high >= 4; high--) {
    const need = 0b11111 << (high - 4);
    if ((mask & need) === need) {
      STRAIGHT[mask] = high;
      break;
    }
  }
  // La roue : A-2-3-4-5.
  if (!STRAIGHT[mask] && (mask & 0b1000000001111) === 0b1000000001111) STRAIGHT[mask] = 3;
}

/** Score d'une main décrite par ses quatre masques de couleur. */
export function evaluateMasks(s: number, h: number, d: number, c: number): number {
  const suited =
    POPCOUNT[s] >= 5 ? s : POPCOUNT[h] >= 5 ? h : POPCOUNT[d] >= 5 ? d : POPCOUNT[c] >= 5 ? c : 0;
  if (suited) {
    const straightFlush = STRAIGHT[suited];
    // Avec 7 cartes, une couleur exclut le carré et le full : rien d'autre à vérifier.
    return straightFlush ? (8 << 20) | (straightFlush << 16) : (5 << 20) | TOP5[suited];
  }

  const any = s | h | d | c;
  const twoPlus = (s & h) | (s & d) | (s & c) | (h & d) | (h & c) | (d & c);
  const straight = STRAIGHT[any];
  if (!twoPlus) return straight ? (4 << 20) | (straight << 16) : TOP5[any];

  const threePlus = (s & h & d) | (s & h & c) | (s & d & c) | (h & d & c);
  if (threePlus) {
    const four = s & h & d & c;
    if (four) {
      const quad = TOP1[four];
      return (7 << 20) | (quad << 16) | (TOP1[any & ~(1 << quad)] << 12);
    }
    const trips = TOP1[threePlus];
    const pairs = twoPlus & ~(1 << trips);
    if (pairs) return (6 << 20) | (trips << 16) | (TOP1[pairs] << 12);
    if (straight) return (4 << 20) | (straight << 16);
    return (3 << 20) | (trips << 16) | ((TOP5[any & ~(1 << trips)] >> 12) << 8);
  }

  if (straight) return (4 << 20) | (straight << 16);

  const high = TOP1[twoPlus];
  const otherPairs = twoPlus & ~(1 << high);
  if (otherPairs) {
    const low = TOP1[otherPairs];
    const kicker = TOP1[any & ~(1 << high) & ~(1 << low)];
    return (2 << 20) | (high << 16) | (low << 12) | (kicker << 8);
  }
  return (1 << 20) | (high << 16) | ((TOP5[any & ~(1 << high)] >> 8) << 4);
}

const masks = new Int32Array(4);

/** Score d'une main de 5 à 7 cartes. */
export function evaluate(cards: ArrayLike<Card>): number {
  masks[0] = masks[1] = masks[2] = masks[3] = 0;
  for (let i = 0; i < cards.length; i++) masks[cards[i] & 3] |= 1 << (cards[i] >> 2);
  return evaluateMasks(masks[0], masks[1], masks[2], masks[3]);
}

export const categoryOf = (score: number): number => score >> 20;
export const rankAt = (score: number, position: 0 | 1 | 2 | 3 | 4): number =>
  (score >> (16 - 4 * position)) & 15;

export const CATEGORY_LABEL = [
  "Hauteur",
  "Paire",
  "Double paire",
  "Brelan",
  "Quinte",
  "Couleur",
  "Full",
  "Carré",
  "Quinte flush",
] as const;

const SINGULAR = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "Valet", "Dame", "Roi", "As"];
const PLURAL = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "Valets", "Dames", "Rois", "As"];

const au = (rank: number): string =>
  rank === 12 ? "à l'As" : rank === 10 ? "à la Dame" : `au ${SINGULAR[rank]}`;
const de = (rank: number): string => (rank === 12 ? "d'As" : `de ${PLURAL[rank]}`);

/** « Full aux Rois par les 8 », « Paire d'As »… */
export function describeScore(score: number): string {
  const first = rankAt(score, 0);
  const second = rankAt(score, 1);
  switch (categoryOf(score)) {
    case 8:
      return first === 12 ? "Quinte flush royale" : `Quinte flush ${au(first)}`;
    case 7:
      return `Carré ${de(first)}`;
    case 6:
      return `Full aux ${PLURAL[first]} par les ${PLURAL[second]}`;
    case 5:
      return `Couleur ${au(first)}`;
    case 4:
      return `Quinte ${au(first)}`;
    case 3:
      return `Brelan ${de(first)}`;
    case 2:
      return `Double paire ${PLURAL[first]} et ${PLURAL[second]}`;
    case 1:
      return `Paire ${de(first)}`;
    default:
      return first === 12 ? "Hauteur As" : `Hauteur ${SINGULAR[first]}`;
  }
}
