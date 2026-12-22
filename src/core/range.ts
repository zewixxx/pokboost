/**
 * Ranges : ensembles de mains pondérés, et leur notation (« 22+, A2s+, KTo+, AhKh, AKo:0.5 »).
 *
 * - `ClassRange` : 169 poids (une case de la grille = une classe) — tableaux de référence, éditeur.
 * - `ComboRange` : 1 326 poids (une combinaison = deux cartes) — équité, solveur.
 */
import { RANKS, parseCard } from "./cards";
import {
  CLASS_COMBOS,
  CLASS_COUNT,
  CLASS_NAME,
  COMBO_CLASS,
  COMBO_COUNT,
  COMBO_HIGH,
  COMBO_LOW,
  COMBOS_OF_CLASS,
  classIndex,
  comboIndex,
} from "./combos";
import { handOrder } from "./handOrder";

export type ClassRange = Float32Array;
export type ComboRange = Float32Array;

export const emptyClassRange = (): ClassRange => new Float32Array(CLASS_COUNT);
export const fullClassRange = (): ClassRange => new Float32Array(CLASS_COUNT).fill(1);

export function classToCombo(range: ArrayLike<number>): ComboRange {
  const out = new Float32Array(COMBO_COUNT);
  for (let combo = 0; combo < COMBO_COUNT; combo++) out[combo] = range[COMBO_CLASS[combo]];
  return out;
}

/** Poids moyen de chaque classe. */
export function comboToClass(range: ArrayLike<number>): ClassRange {
  const out = new Float32Array(CLASS_COUNT);
  for (let combo = 0; combo < COMBO_COUNT; combo++) out[COMBO_CLASS[combo]] += range[combo];
  for (let id = 0; id < CLASS_COUNT; id++) out[id] /= CLASS_COMBOS[id];
  return out;
}

/** Part des 1 326 combinaisons couverte par la range, de 0 à 1. */
export function rangeFraction(range: ArrayLike<number>): number {
  let total = 0;
  if (range.length === CLASS_COUNT)
    for (let id = 0; id < CLASS_COUNT; id++) total += range[id] * CLASS_COMBOS[id];
  else for (let combo = 0; combo < COMBO_COUNT; combo++) total += range[combo];
  return total / COMBO_COUNT;
}

export const comboCount = (range: ArrayLike<number>): number => rangeFraction(range) * COMBO_COUNT;

/** Les X % meilleures mains (0 à 1), la dernière classe étant prise en partie pour tomber juste. */
export function topFraction(fraction: number): ClassRange {
  const range = emptyClassRange();
  let remaining = Math.max(0, Math.min(1, fraction)) * COMBO_COUNT;
  for (const id of handOrder()) {
    if (remaining <= 0) break;
    const share = Math.min(1, remaining / CLASS_COMBOS[id]);
    range[id] = share;
    remaining -= CLASS_COMBOS[id] * share;
  }
  return range;
}

export interface ParsedRange {
  range: ComboRange;
  /** Morceaux non compris, dans l'ordre du texte. */
  errors: string[];
}

const rankIndex = (char: string): number => RANKS.indexOf(char.toUpperCase());
/** Nom de classe à partir de deux rangs (0 = 2 … 12 = As) et d'un type. */
const nameOf = (high: number, low: number, kind: "s" | "o" | ""): string =>
  RANKS[Math.max(high, low)] + RANKS[Math.min(high, low)] + (high === low ? "" : kind);

function classesOfToken(token: string): number[] | null {
  const single = /^([2-9TJQKA])([2-9TJQKA])([so]?)(\+?)$/i.exec(token);
  if (single) {
    const a = rankIndex(single[1]);
    const b = rankIndex(single[2]);
    const high = Math.max(a, b);
    const low = Math.min(a, b);
    const kinds: ("s" | "o" | "")[] =
      high === low ? [""] : single[3] ? [single[3].toLowerCase() as "s" | "o"] : ["s", "o"];
    if (high === low && single[3]) return null;
    const names: string[] = [];
    for (const kind of kinds) {
      if (high === low) for (let r = high; r <= (single[4] ? 12 : high); r++) names.push(nameOf(r, r, ""));
      else for (let r = low; r <= (single[4] ? high - 1 : low); r++) names.push(nameOf(high, r, kind));
    }
    return names.map(classIndex);
  }

  const span = /^([2-9TJQKA])([2-9TJQKA])([so]?)-([2-9TJQKA])([2-9TJQKA])([so]?)$/i.exec(token);
  if (span) {
    const [a1, b1, a2, b2] = [span[1], span[2], span[4], span[5]].map(rankIndex);
    const kindA = span[3].toLowerCase();
    const kindB = span[6].toLowerCase();
    if (kindA !== kindB) return null;
    const first = { high: Math.max(a1, b1), low: Math.min(a1, b1) };
    const second = { high: Math.max(a2, b2), low: Math.min(a2, b2) };
    const names: string[] = [];
    const kinds: ("s" | "o" | "")[] =
      first.high === first.low ? [""] : kindA ? [kindA as "s" | "o"] : ["s", "o"];
    if (first.high === first.low && second.high === second.low) {
      // Paires : TT-77
      for (let r = Math.min(first.high, second.high); r <= Math.max(first.high, second.high); r++)
        names.push(nameOf(r, r, ""));
    } else if (first.high === second.high && first.low !== first.high) {
      // Même carte haute : A5s-A2s
      for (const kind of kinds)
        for (let r = Math.min(first.low, second.low); r <= Math.max(first.low, second.low); r++)
          names.push(nameOf(first.high, r, kind));
    } else if (first.high - first.low === second.high - second.low) {
      // Même écart : T9s-54s
      const gap = first.high - first.low;
      for (const kind of kinds)
        for (let r = Math.min(first.low, second.low); r <= Math.max(first.low, second.low); r++)
          names.push(nameOf(r + gap, r, kind));
    } else return null;
    return names.map(classIndex);
  }
  return null;
}

/**
 * Lit une range écrite à la main. Séparateurs : virgule, point-virgule, espace, retour à la ligne.
 * Poids : « AKo:0.5 », « AKo:50% » ou « AKo@50 ». « 15% » = les 15 % meilleures mains.
 */
export function parseRange(text: string): ParsedRange {
  const range = new Float32Array(COMBO_COUNT);
  const errors: string[] = [];
  for (const raw of text.split(/[\s,;]+/)) {
    if (!raw) continue;
    const [body, weightText] = raw.split(/[:@]/);
    let weight = 1;
    if (weightText !== undefined) {
      const value = Number.parseFloat(weightText.replace(",", "."));
      if (!Number.isFinite(value) || value < 0) {
        errors.push(raw);
        continue;
      }
      weight = weightText.endsWith("%") || value > 1 ? value / 100 : value;
      weight = Math.min(1, weight);
    }

    if (/^(\*|random|any2?|tout)$/i.test(body)) {
      range.fill(weight);
      continue;
    }
    const percent = /^(\d+(?:\.\d+)?)%$/.exec(body);
    if (percent) {
      const top = topFraction(Number.parseFloat(percent[1]) / 100);
      for (let combo = 0; combo < COMBO_COUNT; combo++)
        range[combo] = Math.max(range[combo], top[COMBO_CLASS[combo]] * weight);
      continue;
    }
    if (/^[2-9TJQKA][shdc][2-9TJQKA][shdc]$/i.test(body)) {
      const first = parseCard(body.slice(0, 2));
      const second = parseCard(body.slice(2));
      if (first === second) errors.push(raw);
      else range[comboIndex(first, second)] = weight;
      continue;
    }
    const classes = classesOfToken(body);
    if (!classes || classes.some((id) => id < 0)) {
      errors.push(raw);
      continue;
    }
    for (const id of classes) for (const combo of COMBOS_OF_CLASS[id]) range[combo] = weight;
  }
  return { range, errors };
}

/** Range de classes à partir d'une notation connue d'avance (tableaux de référence) : lève si invalide. */
export function classRange(notation: string): ClassRange {
  const { range, errors } = parseRange(notation);
  if (errors.length) throw new Error(`Range invalide : ${errors.join(", ")}`);
  return comboToClass(range);
}

const weightSuffix = (weight: number): string =>
  weight >= 0.995 ? "" : `:${Number(weight.toFixed(2))}`;

/** Notation compacte d'une range de classes : « 77+, A5s-A2s, KTs+, AQo+ ». */
export function formatClassRange(range: ArrayLike<number>): string {
  const parts: string[] = [];
  const weightOf = (name: string): number => {
    const weight = range[classIndex(name)];
    return weight < 0.005 ? 0 : Math.round(weight * 100) / 100;
  };

  /** Regroupe une suite de noms (du plus fort au plus faible) par paliers de même poids. */
  const emit = (names: string[], openEnded: boolean) => {
    let i = 0;
    while (i < names.length) {
      const weight = weightOf(names[i]);
      let j = i;
      while (j + 1 < names.length && weightOf(names[j + 1]) === weight) j++;
      if (weight > 0) {
        const suffix = weightSuffix(weight);
        if (i === j) parts.push(names[i] + suffix);
        else if (i === 0 && openEnded) parts.push(`${names[j]}+${suffix}`);
        else parts.push(`${names[i]}-${names[j]}${suffix}`);
      }
      i = j + 1;
    }
  };

  emit(
    Array.from({ length: 13 }, (_, i) => RANKS[12 - i].repeat(2)),
    true,
  );
  for (const kind of ["s", "o"] as const) {
    for (let high = 12; high >= 1; high--) {
      const names: string[] = [];
      for (let low = high - 1; low >= 0; low--) names.push(RANKS[high] + RANKS[low] + kind);
      emit(names, true);
    }
  }
  return parts.join(", ");
}

/** Notation d'une range de combinaisons ; les classes incomplètes sont détaillées main par main. */
export function formatComboRange(range: ArrayLike<number>): string {
  const whole = new Float32Array(CLASS_COUNT);
  const loose: string[] = [];
  for (let id = 0; id < CLASS_COUNT; id++) {
    const combos = COMBOS_OF_CLASS[id];
    const first = range[combos[0]];
    if (combos.every((combo) => Math.abs(range[combo] - first) < 0.005)) whole[id] = first;
    else
      for (const combo of combos)
        if (range[combo] >= 0.005)
          loose.push(
            `${RANKS[COMBO_HIGH[combo] >> 2]}${"shdc"[COMBO_HIGH[combo] & 3]}${RANKS[COMBO_LOW[combo] >> 2]}${"shdc"[COMBO_LOW[combo] & 3]}${weightSuffix(range[combo])}`,
          );
  }
  return [formatClassRange(whole), loose.join(", ")].filter(Boolean).join(", ");
}

/** Nom lisible d'une classe : « AKs » reste « AKs » (notation universelle au poker). */
export const className = (id: number): string => CLASS_NAME[id];
