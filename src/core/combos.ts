/**
 * Les 1 326 combinaisons de deux cartes et les 169 classes de mains de départ.
 *
 * Une classe est une case de la grille 13 × 13 : ligne et colonne vont de l'As (0) au 2 (12),
 * les mains assorties sont au-dessus de la diagonale, les dépareillées en dessous.
 */
import { RANKS, cardToString, rankOf, suitOf, type Card } from "./cards";

export const COMBO_COUNT = 1326;
export const CLASS_COUNT = 169;

export const COMBO_HIGH = new Uint8Array(COMBO_COUNT);
export const COMBO_LOW = new Uint8Array(COMBO_COUNT);
export const COMBO_CLASS = new Uint8Array(COMBO_COUNT);
/** Nombre de combinaisons par classe : 6 (paire), 4 (assortie), 12 (dépareillée). */
export const CLASS_COMBOS = new Uint8Array(CLASS_COUNT);
export const CLASS_NAME: string[] = new Array(CLASS_COUNT);

/** Indice d'une combinaison, quel que soit l'ordre des deux cartes. */
export function comboIndex(a: Card, b: Card): number {
  return a > b ? (a * (a - 1)) / 2 + b : (b * (b - 1)) / 2 + a;
}

/** Classe (0 à 168) de deux cartes. */
export function classOf(a: Card, b: Card): number {
  const rowA = 12 - rankOf(a);
  const rowB = 12 - rankOf(b);
  const high = Math.min(rowA, rowB);
  const low = Math.max(rowA, rowB);
  return suitOf(a) === suitOf(b) ? high * 13 + low : low * 13 + high;
}

for (let high = 1; high < 52; high++) {
  for (let low = 0; low < high; low++) {
    const index = comboIndex(high, low);
    COMBO_HIGH[index] = high;
    COMBO_LOW[index] = low;
    COMBO_CLASS[index] = classOf(high, low);
  }
}

for (let row = 0; row < 13; row++) {
  for (let col = 0; col < 13; col++) {
    const index = row * 13 + col;
    const high = RANKS[12 - Math.min(row, col)];
    const low = RANKS[12 - Math.max(row, col)];
    CLASS_NAME[index] = row === col ? high + low : high + low + (row < col ? "s" : "o");
    CLASS_COMBOS[index] = row === col ? 6 : row < col ? 4 : 12;
  }
}

const CLASS_BY_NAME = new Map(CLASS_NAME.map((name, index) => [name, index]));

/** Indice d'une classe à partir de son nom (« AKs »), -1 si inconnue. */
export const classIndex = (name: string): number => CLASS_BY_NAME.get(name) ?? -1;

/** Les combinaisons concrètes de chaque classe. */
export const COMBOS_OF_CLASS: readonly (readonly number[])[] = (() => {
  const lists: number[][] = Array.from({ length: CLASS_COUNT }, () => []);
  for (let combo = 0; combo < COMBO_COUNT; combo++) lists[COMBO_CLASS[combo]].push(combo);
  return lists;
})();

export const comboToString = (combo: number): string =>
  cardToString(COMBO_HIGH[combo]) + cardToString(COMBO_LOW[combo]);

export const isPair = (classId: number): boolean => classId % 14 === 0;
export const isSuited = (classId: number): boolean => Math.floor(classId / 13) < classId % 13;
