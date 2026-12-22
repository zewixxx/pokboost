/** Équités exactes à tapis préflop, classe contre classe (voir scripts/gen-equity-matrix.ts). */
import { CLASS_COMBOS, CLASS_COUNT, isPair, isSuited } from "../combos";
import { EQUITY_MATRIX_BASE64 } from "./matrix169.generated";

function decode(): Float32Array {
  const binary = atob(EQUITY_MATRIX_BASE64);
  const matrix = new Float32Array(CLASS_COUNT * CLASS_COUNT);
  let cursor = 0;
  for (let a = 0; a < CLASS_COUNT; a++) {
    for (let b = a; b < CLASS_COUNT; b++) {
      const value = (binary.charCodeAt(cursor) | (binary.charCodeAt(cursor + 1) << 8)) / 65535;
      cursor += 2;
      matrix[a * CLASS_COUNT + b] = value;
      matrix[b * CLASS_COUNT + a] = 1 - value;
    }
  }
  return matrix;
}

let matrix: Float32Array | null = null;
/** Matrice 169 × 169 : `m[a * 169 + b]` = équité de la classe a contre la classe b. */
export const equityMatrix = (): Float32Array => (matrix ??= decode());

export const classEquity = (a: number, b: number): number => equityMatrix()[a * CLASS_COUNT + b];

/** Rangs (0 = As) d'une classe. */
const ranksOfClass = (id: number): [number, number] => {
  const row = Math.floor(id / 13);
  const col = id % 13;
  return row < col ? [row, col] : [col, row];
};

/** Nombre de façons de distribuer les classes a et b en même temps (cartes en commun exclues). */
function countPairs(a: number, b: number): number {
  const [highA, lowA] = ranksOfClass(a);
  const [highB, lowB] = ranksOfClass(b);
  const shared = [highA, lowA].filter((rank) => rank === highB || rank === lowB);
  if (!shared.length) return CLASS_COMBOS[a] * CLASS_COMBOS[b];
  // Peu de cas et un tableau calculé une seule fois : l'énumération directe reste la plus sûre.
  const combosOf = (id: number): [number, number][] => {
    const [high, low] = ranksOfClass(id);
    const list: [number, number][] = [];
    for (let s1 = 0; s1 < 4; s1++)
      for (let s2 = 0; s2 < 4; s2++) {
        if (isPair(id) ? s1 >= s2 : isSuited(id) ? s1 !== s2 : s1 === s2) continue;
        list.push([high * 4 + s1, low * 4 + s2]);
      }
    return list;
  };
  let count = 0;
  const others = combosOf(b);
  for (const [a1, a2] of combosOf(a))
    for (const [b1, b2] of others) if (a1 !== b1 && a1 !== b2 && a2 !== b1 && a2 !== b2) count++;
  return count;
}

let pairs: Float32Array | null = null;
/** `p[a * 169 + b]` = nombre de confrontations possibles entre les deux classes. */
export function pairCounts(): Float32Array {
  if (!pairs) {
    pairs = new Float32Array(CLASS_COUNT * CLASS_COUNT);
    for (let a = 0; a < CLASS_COUNT; a++)
      for (let b = a; b < CLASS_COUNT; b++) {
        const count = countPairs(a, b);
        pairs[a * CLASS_COUNT + b] = count;
        pairs[b * CLASS_COUNT + a] = count;
      }
  }
  return pairs;
}

/** Équité exacte d'une classe contre une range de classes (retrait des cartes compris). */
export function classVsRange(a: number, range: ArrayLike<number>): number {
  const eq = equityMatrix();
  const count = pairCounts();
  let won = 0;
  let total = 0;
  for (let b = 0; b < CLASS_COUNT; b++) {
    if (!range[b]) continue;
    const weight = range[b] * count[a * CLASS_COUNT + b];
    won += weight * eq[a * CLASS_COUNT + b];
    total += weight;
  }
  return total ? won / total : 0.5;
}

/** Équité exacte range contre range, à tapis préflop. */
export function rangeVsRange(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const eq = equityMatrix();
  const count = pairCounts();
  let won = 0;
  let total = 0;
  for (let i = 0; i < CLASS_COUNT; i++) {
    if (!a[i]) continue;
    for (let j = 0; j < CLASS_COUNT; j++) {
      if (!b[j]) continue;
      const weight = a[i] * b[j] * count[i * CLASS_COUNT + j];
      won += weight * eq[i * CLASS_COUNT + j];
      total += weight;
    }
  }
  return total ? won / total : 0.5;
}
