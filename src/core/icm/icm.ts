/**
 * ICM (modèle de Malmuth-Harville) : valeur en argent d'un tapis de tournoi.
 *
 * La chance de finir premier est proportionnelle au tapis, puis on recommence avec les joueurs
 * restants. Calcul exact par sous-ensembles jusqu'à 12 joueurs ; au-delà, on intègre la
 * formulation équivalente en « course d'exponentielles », précise à mieux que 0,01 %.
 */

export function icm(stacks: readonly number[], payouts: readonly number[]): number[] {
  const alive = stacks.map((stack, index) => ({ stack: Math.max(0, stack), index })).filter((p) => p.stack > 0);
  const result = new Array<number>(stacks.length).fill(0);
  const prizes = payouts.slice(0, stacks.length).map((prize) => prize || 0);
  if (!alive.length) return result;

  const values = alive.length <= 12 ? exact(alive.map((p) => p.stack), prizes) : integrate(alive.map((p) => p.stack), prizes);
  alive.forEach((player, i) => {
    result[player.index] = values[i];
  });

  // Les joueurs sans jetons viennent de sortir : ils se partagent les places restantes.
  const broke = stacks.flatMap((stack, index) => (stack > 0 ? [] : [index]));
  if (broke.length) {
    const left = prizes.slice(alive.length).reduce((sum, prize) => sum + prize, 0);
    for (const index of broke) result[index] = left / broke.length;
  }
  return result;
}

function exact(stacks: number[], prizes: number[]): number[] {
  const n = stacks.length;
  const total = stacks.reduce((sum, stack) => sum + stack, 0);
  const places = Math.min(n, prizes.length);
  const equity = new Array<number>(n).fill(0);
  const size = 1 << n;
  const probability = new Float64Array(size);
  const used = new Float64Array(size);
  probability[0] = 1;
  for (let mask = 0; mask < size; mask++) {
    const p = probability[mask];
    if (!p) continue;
    let placed = 0;
    for (let bits = mask; bits; bits &= bits - 1) placed++;
    if (placed >= places) continue;
    const remaining = total - used[mask];
    for (let i = 0; i < n; i++) {
      const bit = 1 << i;
      if (mask & bit) continue;
      const share = (p * stacks[i]) / remaining;
      equity[i] += share * prizes[placed];
      probability[mask | bit] += share;
      used[mask | bit] = used[mask] + stacks[i];
    }
  }
  return equity;
}

/** Nœuds et poids de Gauss-Legendre sur [-1, 1]. */
function gaussLegendre(count: number): { x: number[]; w: number[] } {
  const x: number[] = [];
  const w: number[] = [];
  for (let i = 0; i < count; i++) {
    let root = Math.cos((Math.PI * (i + 0.75)) / (count + 0.5));
    let derivative = 0;
    for (let step = 0; step < 100; step++) {
      let p0 = 1;
      let p1 = 0;
      for (let j = 0; j < count; j++) {
        const p2 = p1;
        p1 = p0;
        p0 = ((2 * j + 1) * root * p1 - j * p2) / (j + 1);
      }
      derivative = (count * (root * p0 - p1)) / (root * root - 1);
      const delta = p0 / derivative;
      root -= delta;
      if (Math.abs(delta) < 1e-14) break;
    }
    x.push(root);
    w.push(2 / ((1 - root * root) * derivative * derivative));
  }
  return { x, w };
}

function integrate(stacks: number[], prizes: number[]): number[] {
  const n = stacks.length;
  const places = Math.min(n, prizes.length);
  const equity = new Array<number>(n).fill(0);
  if (!places) return equity;
  const mean = stacks.reduce((sum, stack) => sum + stack, 0) / n;
  const rate = stacks.map((stack) => stack / mean);
  const { x, w } = gaussLegendre(64);

  // Chaque joueur « arrive » à un instant exponentiel de taux proportionnel à son tapis :
  // l'ordre d'arrivée est exactement le classement du modèle. Changement de variable t = u/(1-u).
  const segments = 4;
  for (let segment = 0; segment < segments; segment++) {
    for (let node = 0; node < x.length; node++) {
      const u = (segment + (x[node] + 1) / 2) / segments;
      const t = u / (1 - u);
      const jacobian = w[node] / (2 * segments) / ((1 - u) * (1 - u));
      const gone = rate.map((r) => -Math.expm1(-r * t));

      /** `before[k]` = probabilité que k des autres joueurs soient arrivés avant l'instant t. */
      const visit = (lo: number, hi: number, before: Float64Array) => {
        if (lo === hi) {
          let value = 0;
          for (let k = 0; k < places; k++) value += before[k] * prizes[k];
          equity[lo] += value * rate[lo] * (1 - gone[lo]) * jacobian;
          return;
        }
        const mid = (lo + hi) >> 1;
        const without = (from: number, to: number): Float64Array => {
          const next = Float64Array.from(before);
          for (let j = from; j <= to; j++) {
            const p = gone[j];
            for (let k = places - 1; k > 0; k--) next[k] = next[k] * (1 - p) + next[k - 1] * p;
            next[0] *= 1 - p;
          }
          return next;
        };
        visit(lo, mid, without(mid + 1, hi));
        visit(mid + 1, hi, without(lo, mid));
      };
      const start = new Float64Array(places);
      start[0] = 1;
      visit(0, n - 1, start);
    }
  }
  return equity;
}

/** Partage au prorata des jetons : chacun reçoit le dernier prix garanti, le reste suit les tapis. */
export function chipChop(stacks: readonly number[], payouts: readonly number[]): number[] {
  const total = stacks.reduce((sum, stack) => sum + stack, 0);
  const prizes = payouts.slice(0, stacks.length);
  const pool = prizes.reduce((sum, prize) => sum + prize, 0);
  const floor = prizes.length < stacks.length ? 0 : prizes[prizes.length - 1];
  return stacks.map((stack) => floor + ((pool - floor * stacks.length) * stack) / total);
}

/** Deal ICM en gardant une somme à jouer pour le vainqueur. */
export function icmDeal(stacks: readonly number[], payouts: readonly number[], reserved = 0): number[] {
  const prizes = payouts.slice(0, stacks.length);
  const pool = prizes.reduce((sum, prize) => sum + prize, 0);
  const kept = Math.min(Math.max(0, reserved), pool);
  if (!kept) return icm(stacks, prizes);
  const scale = pool ? (pool - kept) / pool : 0;
  return icm(stacks, prizes).map((value) => value * scale);
}

export interface BubbleCell {
  /** Combien de fois un jeton perdu coûte plus cher qu'un jeton gagné. */
  factor: number;
  /** Équité nécessaire pour un tapis à jetons égaux (0,5 sans pression ICM). */
  requiredEquity: number;
  /** Équité supplémentaire exigée par l'ICM. */
  riskPremium: number;
}

/** Pression ICM pour `hero` s'il joue son tapis effectif contre `villain`. */
export function bubbleFactor(
  stacks: readonly number[],
  payouts: readonly number[],
  hero: number,
  villain: number,
): BubbleCell {
  const risk = Math.min(stacks[hero], stacks[villain]);
  const value = (delta: number): number => {
    const after = [...stacks];
    after[hero] += delta;
    after[villain] -= delta;
    return icm(after, payouts)[hero];
  };
  const now = icm(stacks, payouts)[hero];
  const gain = value(risk) - now;
  const loss = now - value(-risk);
  const factor = gain > 0 ? loss / gain : Infinity;
  const requiredEquity = factor === Infinity ? 1 : factor / (1 + factor);
  return { factor, requiredEquity, riskPremium: requiredEquity - 0.5 };
}
