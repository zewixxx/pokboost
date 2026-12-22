/**
 * Sur-relance à tapis (« resteal ») : un adversaire a ouvert, nous faisons tapis ou nous passons.
 * Sa range d'ouverture est connue ; il paie notre tapis avec ses meilleures mains. On cherche
 * l'équilibre entre notre range de tapis et sa range de paiement.
 */
import { CLASS_COMBOS, CLASS_COUNT } from "../combos";
import { equityMatrix, pairCounts } from "../equity/matrix";
import { rangeFraction, type ClassRange } from "../range";

export interface RestealInput {
  /** Range d'ouverture adverse (169 poids). */
  openRange: ArrayLike<number>;
  /** Taille de l'ouverture, en bb. */
  openSize: number;
  /** Tapis effectif en bb, avant blindes et antes. */
  stack: number;
  /** Ce que le héros a déjà posé : 1 en grosse blinde, 0,5 en petite, 0 ailleurs. */
  heroPosted: number;
  /** Argent mort : antes et blindes des autres joueurs, en bb. */
  dead: number;
  iterations?: number;
}

export interface RestealResult {
  shove: ClassRange;
  callRange: ClassRange;
  shoveEv: Float32Array;
  callEv: Float32Array;
  shoveFraction: number;
  /** Part de sa range d'ouverture avec laquelle l'adversaire paie. */
  callShare: number;
}

const N = CLASS_COUNT;

export function solveResteal({
  openRange,
  openSize,
  stack,
  heroPosted,
  dead,
  iterations = 800,
}: RestealInput): RestealResult {
  const eq = equityMatrix();
  const pairs = pairCounts();
  const open = Float64Array.from({ length: N }, (_, id) => openRange[id] || 0);
  const shove = new Float64Array(N).fill(0.2);
  const callRange = open.map((weight) => weight * 0.4);
  const shoveEv = new Float64Array(N);
  const callEv = new Float64Array(N);
  const pot = 2 * stack + dead;

  const updateCall = () => {
    for (let h = 0; h < N; h++) {
      if (!open[h]) {
        callEv[h] = -1;
        continue;
      }
      let count = 0;
      let won = 0;
      for (let b = 0; b < N; b++) {
        if (shove[b] < 1e-6) continue;
        const w = shove[b] * pairs[h * N + b];
        count += w;
        won += w * eq[h * N + b];
      }
      const equity = count ? won / count : 0.5;
      callEv[h] = equity * pot - (stack - openSize);
    }
  };
  const updateShove = () => {
    for (let h = 0; h < N; h++) {
      let opened = 0;
      let called = 0;
      let won = 0;
      for (let b = 0; b < N; b++) {
        if (!open[b]) continue;
        const count = pairs[h * N + b];
        opened += open[b] * count;
        called += callRange[b] * count;
        won += callRange[b] * count * eq[h * N + b];
      }
      if (!opened) {
        shoveEv[h] = 0;
        continue;
      }
      const callProbability = called / opened;
      const equity = called ? won / called : 0.5;
      const whenCalled = equity * pot - (stack - heroPosted);
      const whenFolded = openSize + dead + heroPosted;
      shoveEv[h] = callProbability * whenCalled + (1 - callProbability) * whenFolded;
    }
  };

  for (let t = 1; t <= iterations; t++) {
    const step = 2 / (t + 2);
    updateCall();
    for (let h = 0; h < N; h++) callRange[h] += step * ((callEv[h] > 0 ? open[h] : 0) - callRange[h]);
    updateShove();
    for (let h = 0; h < N; h++) shove[h] += step * ((shoveEv[h] > 0 ? 1 : 0) - shove[h]);
  }
  updateCall();
  updateShove();

  const clean = (range: Float64Array): ClassRange =>
    Float32Array.from(range, (weight) => (weight > 0.97 ? 1 : weight < 0.03 ? 0 : Math.round(weight * 100) / 100));
  const finalShove = clean(shove);
  let opened = 0;
  let called = 0;
  for (let h = 0; h < N; h++) {
    opened += open[h] * CLASS_COMBOS[h];
    called += callRange[h] * CLASS_COMBOS[h];
  }
  return {
    shove: finalShove,
    callRange: clean(callRange),
    shoveEv: Float32Array.from(shoveEv),
    callEv: Float32Array.from(callEv),
    shoveFraction: rangeFraction(finalShove),
    callShare: opened ? called / opened : 0,
  };
}
