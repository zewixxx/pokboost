/**
 * Classement des 169 mains de départ, de la plus forte à la plus faible.
 *
 * L'équité brute contre une main au hasard surestime les mains comme A2o ou K5o et sous-estime
 * les connecteurs assortis. On mélange donc trois signaux : l'équité contre une main quelconque,
 * l'équité contre une range serrée, et la jouabilité (assortie, connectée).
 */
import { CLASS_COMBOS, CLASS_COUNT, isPair, isSuited } from "./combos";
import { classVsRange } from "./equity/matrix";

function playability(id: number): number {
  if (isPair(id)) return 0.035;
  const row = Math.floor(id / 13);
  const col = id % 13;
  const high = Math.min(row, col);
  const low = Math.max(row, col);
  const gap = low - high - 1;
  // Assortie mais sans quinte possible et sans carte haute (T3s, J2s…) : bonus réduit.
  let bonus = !isSuited(id) ? 0 : high <= 2 || gap <= 3 ? 0.045 : 0.022;
  // Deux cartes proches font des quintes ; l'As bas en fait aussi (la roue).
  bonus += gap === 0 ? 0.022 : gap === 1 ? 0.013 : gap === 2 ? 0.006 : 0;
  if (high === 0 && low >= 8) bonus += 0.006;
  return bonus;
}

let cached: number[] | null = null;

/** Indices de classes, du meilleur au moins bon. Calculé une seule fois. */
export function handOrder(): readonly number[] {
  if (cached) return cached;
  const everything = new Float32Array(CLASS_COUNT).fill(1);
  const versusAll = Float64Array.from({ length: CLASS_COUNT }, (_, id) => classVsRange(id, everything));
  const byRaw = Array.from({ length: CLASS_COUNT }, (_, id) => id).sort((a, b) => versusAll[b] - versusAll[a]);

  // Range serrée : les 18 % meilleures mains selon l'équité brute.
  const tight = new Float32Array(CLASS_COUNT);
  let remaining = 0.18 * 1326;
  for (const id of byRaw) {
    if (remaining <= 0) break;
    tight[id] = Math.min(1, remaining / CLASS_COMBOS[id]);
    remaining -= CLASS_COMBOS[id];
  }

  const strength = versusAll.map(
    (raw, id) => 0.45 * raw + 0.55 * classVsRange(id, tight) + playability(id),
  );
  cached = Array.from({ length: CLASS_COUNT }, (_, id) => id).sort((a, b) => strength[b] - strength[a]);
  return cached;
}

let percentile: Float32Array | null = null;
/** Part des mains au moins aussi fortes que chaque classe (0,01 = top 1 %). */
export function handPercentile(id: number): number {
  if (!percentile) {
    percentile = new Float32Array(CLASS_COUNT);
    let seen = 0;
    for (const entry of handOrder()) {
      seen += CLASS_COMBOS[entry];
      percentile[entry] = seen / 1326;
    }
  }
  return percentile[id];
}
