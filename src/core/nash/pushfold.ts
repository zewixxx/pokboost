/**
 * Équilibre « tapis ou passe » (Nash) pour 2 à 10 joueurs, en jetons ou en ICM.
 *
 * Modèle : le premier joueur qui entre fait tapis, un seul adversaire au plus le paie (les
 * sur-paiements, rares, sont ignorés). Résolution par jeu fictif : chaque camp répond au mieux à la
 * stratégie moyenne de l'autre jusqu'à ce que plus personne n'ait intérêt à changer.
 */
import { CLASS_COMBOS, CLASS_COUNT } from "../combos";
import { equityMatrix, pairCounts } from "../equity/matrix";
import { icm } from "../icm/icm";
import { rangeFraction, type ClassRange } from "../range";

export interface PushFoldInput {
  /**
   * Tapis en bb avant de poser blindes et antes, dans l'ordre de parole préflop.
   * Les deux derniers sont la petite et la grosse blinde ; à deux joueurs, la petite blinde est au bouton.
   */
  stacks: number[];
  /** Ante par joueur, en bb. */
  ante?: number;
  /** Ante unique payée par la grosse blinde, en bb. */
  bigBlindAnte?: number;
  smallBlind?: number;
  /** Argent mort en plus : antes des joueurs déjà couchés, en bb. */
  dead?: number;
  /** Prix restants : active l'ICM. */
  payouts?: number[];
  /** Tapis des autres joueurs encore en course (autres tables), pour l'ICM. */
  otherStacks?: number[];
  iterations?: number;
}

export interface PushFoldResult {
  /** Range de tapis de chaque joueur quand tout le monde a passé avant lui (la grosse blinde n'en a pas). */
  push: ClassRange[];
  /** `call[i][j]` : range avec laquelle j paie le tapis de i (j > i). */
  call: (ClassRange | null)[][];
  /** Gain du tapis par rapport à passer, par classe (bb, ou devise avec l'ICM). */
  pushEv: Float32Array[];
  callEv: (Float32Array | null)[][];
  pushFraction: number[];
  callFraction: number[][];
  /** Plus gros gain restant d'une déviation, en bb ou en devise : mesure de convergence. */
  exploitability: number;
  unit: "bb" | "argent";
}

const N = CLASS_COUNT;

export function solvePushFold(input: PushFoldInput): PushFoldResult {
  const stacks = input.stacks;
  const n = stacks.length;
  const ante = input.ante ?? 0;
  const smallBlind = input.smallBlind ?? 0.5;
  const iterations = input.iterations ?? 600;
  const useIcm = Boolean(input.payouts?.length);
  const eq = equityMatrix();
  const pairs = pairCounts();
  const last = n - 1;

  const antes = stacks.map((stack, i) =>
    Math.min(stack, ante + (i === last ? (input.bigBlindAnte ?? 0) : 0)),
  );
  const afterAnte = stacks.map((stack, i) => stack - antes[i]);
  const blinds = afterAnte.map((stack, i) => Math.min(stack, i === last ? 1 : i === last - 1 ? smallBlind : 0));
  const deadAntes = antes.reduce((sum, value) => sum + value, 0) + (input.dead ?? 0);

  /** Utilité de chacun pour une répartition de jetons donnée. */
  const utility = (chips: number[]): number[] =>
    useIcm ? icm([...chips, ...(input.otherStacks ?? [])], input.payouts!).slice(0, n) : chips;

  const basePosted = afterAnte.map((stack, i) => stack - blinds[i]);
  /** Tout le monde passe devant `i`, qui ramasse les blindes et les antes. */
  const steal = stacks.map((_, i) => {
    const chips = [...basePosted];
    chips[i] = afterAnte[i] + deadAntes + blinds.reduce((sum, value, k) => (k === i ? sum : sum + value), 0);
    return utility(chips);
  });
  const showdown = stacks.map((_, i) =>
    stacks.map((__, j) => {
      if (j <= i) return null;
      const effective = Math.min(afterAnte[i], afterAnte[j]);
      const dead = deadAntes + blinds.reduce((sum, value, k) => (k === i || k === j ? sum : sum + value), 0);
      const outcome = (winner: number, loser: number) => {
        const chips = [...basePosted];
        chips[winner] = afterAnte[winner] + effective + dead;
        chips[loser] = afterAnte[loser] - effective;
        return utility(chips);
      };
      return { pusherWins: outcome(i, j), callerWins: outcome(j, i) };
    }),
  );

  const push = Array.from({ length: last }, () => new Float64Array(N).fill(0.4));
  const call = Array.from({ length: last }, (_, i) =>
    Array.from({ length: n }, (__, j) => (j > i ? new Float64Array(N).fill(0.25) : null)),
  );
  const pushEv = Array.from({ length: last }, () => new Float64Array(N));
  const callEv = Array.from({ length: last }, (_, i) =>
    Array.from({ length: n }, (__, j) => (j > i ? new Float64Array(N) : null)),
  );

  const frequency = (range: Float64Array): number => {
    let total = 0;
    for (let id = 0; id < N; id++) total += range[id] * CLASS_COMBOS[id];
    return total / 1326;
  };
  /** Équité moyenne de la range `a` contre la range `b`. */
  const meanEquity = (a: Float64Array, b: Float64Array): number => {
    let won = 0;
    let total = 0;
    for (let x = 0; x < N; x++) {
      if (a[x] < 1e-6) continue;
      for (let y = 0; y < N; y++) {
        if (b[y] < 1e-6) continue;
        const weight = a[x] * b[y] * pairs[x * N + y];
        won += weight * eq[x * N + y];
        total += weight;
      }
    }
    return total ? won / total : 0.5;
  };

  /**
   * Utilité de `player` quand la parole arrive à `from` sans que personne soit entré.
   * En jetons, passer vaut simplement son tapis après blindes ; en ICM, les collisions entre
   * adversaires rapportent, il faut donc jouer la suite du coup.
   */
  const valueIfFoldedTo = (player: number, from: number): number => {
    if (!useIcm) return basePosted[player];
    let reach = 1;
    let value = 0;
    for (let i = from; i < last; i++) {
      const pushFrequency = frequency(push[i]);
      value += reach * pushFrequency * valueOfPush(player, i, i + 1);
      reach *= 1 - pushFrequency;
    }
    return value + reach * steal[last][player];
  };
  /** Utilité de `player` après un tapis de `pusher`, les joueurs à partir de `from` devant encore parler. */
  const valueOfPush = (player: number, pusher: number, from: number): number => {
    let reach = 1;
    let value = 0;
    for (let j = from; j < n; j++) {
      const range = call[pusher][j]!;
      const callFrequency = frequency(range);
      if (callFrequency > 1e-6) {
        const equity = meanEquity(push[pusher], range);
        const outcome = showdown[pusher][j]!;
        value += reach * callFrequency * (equity * outcome.pusherWins[player] + (1 - equity) * outcome.callerWins[player]);
        reach *= 1 - callFrequency;
      }
    }
    return value + reach * steal[pusher][player];
  };

  const updatePushEv = (i: number) => {
    const foldValue = valueIfFoldedTo(i, i + 1);
    const out = pushEv[i];
    for (let h = 0; h < N; h++) {
      let reach = 1;
      let value = 0;
      const live = CLASS_COMBOS[h] * 1225;
      for (let j = i + 1; j < n; j++) {
        const range = call[i][j]!;
        let count = 0;
        let won = 0;
        const row = h * N;
        for (let b = 0; b < N; b++) {
          const weight = range[b];
          if (weight < 1e-6) continue;
          const w = weight * pairs[row + b];
          count += w;
          won += w * eq[row + b];
        }
        if (!count) continue;
        const callProbability = count / live;
        const equity = won / count;
        const outcome = showdown[i][j]!;
        value += reach * callProbability * (equity * outcome.pusherWins[i] + (1 - equity) * outcome.callerWins[i]);
        reach *= 1 - callProbability;
      }
      out[h] = value + reach * steal[i][i] - foldValue;
    }
  };

  const updateCallEv = (i: number, j: number) => {
    const outcome = showdown[i][j]!;
    const foldValue = useIcm ? valueOfPush(j, i, j + 1) : basePosted[j];
    const range = push[i];
    const out = callEv[i][j]!;
    for (let h = 0; h < N; h++) {
      let count = 0;
      let won = 0;
      const row = h * N;
      for (let b = 0; b < N; b++) {
        const weight = range[b];
        if (weight < 1e-6) continue;
        const w = weight * pairs[row + b];
        count += w;
        won += w * eq[row + b];
      }
      const equity = count ? won / count : eq[row];
      out[h] = equity * outcome.callerWins[j] + (1 - equity) * outcome.pusherWins[j] - foldValue;
    }
  };

  for (let t = 1; t <= iterations; t++) {
    // Moyenne pondérée vers les itérations récentes : converge plus vite que la moyenne simple.
    const step = 2 / (t + 2);
    for (let i = 0; i < last; i++) {
      for (let j = i + 1; j < n; j++) {
        updateCallEv(i, j);
        const range = call[i][j]!;
        const ev = callEv[i][j]!;
        for (let h = 0; h < N; h++) range[h] += step * ((ev[h] > 0 ? 1 : 0) - range[h]);
      }
      updatePushEv(i);
      const range = push[i];
      const ev = pushEv[i];
      for (let h = 0; h < N; h++) range[h] += step * ((ev[h] > 0 ? 1 : 0) - range[h]);
    }
  }

  // Dernier passage : gains exacts contre les stratégies obtenues, et reste à gagner en déviant.
  let exploitability = 0;
  for (let i = 0; i < last; i++) {
    updatePushEv(i);
    let gap = 0;
    for (let h = 0; h < N; h++)
      gap += (Math.max(0, pushEv[i][h]) - push[i][h] * pushEv[i][h]) * (CLASS_COMBOS[h] / 1326);
    exploitability = Math.max(exploitability, gap);
    for (let j = i + 1; j < n; j++) {
      updateCallEv(i, j);
      gap = 0;
      const ev = callEv[i][j]!;
      const range = call[i][j]!;
      for (let h = 0; h < N; h++) gap += (Math.max(0, ev[h]) - range[h] * ev[h]) * (CLASS_COMBOS[h] / 1326);
      exploitability = Math.max(exploitability, gap);
    }
  }

  // Une main clairement gagnante ou perdante est arrondie ; seules les mains limites restent mixtes.
  const clean = (range: Float64Array): ClassRange =>
    Float32Array.from(range, (weight) => (weight > 0.97 ? 1 : weight < 0.03 ? 0 : Math.round(weight * 100) / 100));
  const finalPush = push.map(clean);
  const finalCall = call.map((row) => row.map((range) => (range ? clean(range) : null)));
  return {
    push: finalPush,
    call: finalCall,
    pushEv: pushEv.map((ev) => Float32Array.from(ev)),
    callEv: callEv.map((row) => row.map((ev) => (ev ? Float32Array.from(ev) : null))),
    pushFraction: finalPush.map(rangeFraction),
    callFraction: finalCall.map((row) => row.map((range) => (range ? rangeFraction(range) : 0))),
    exploitability,
    unit: useIcm ? "argent" : "bb",
  };
}
