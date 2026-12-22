/**
 * Solveur d'équilibre en tête-à-tête (turn et river), par minimisation de regrets (CFR pondéré).
 *
 * Chaque main concrète est traitée (pas de regroupement), avec l'effet de retrait des cartes.
 * L'abattage se calcule en une passe sur les mains triées par force. Le joueur 0 parle en premier.
 */
import type { Card } from "../cards";
import { COMBO_COUNT, COMBO_HIGH, COMBO_LOW } from "../combos";
import { evaluateMasks } from "../evaluator";
import { buildTree, type ActionNode, type SolverAction, type Tree, type TreeConfig, type TreeNode } from "./tree";

export interface SolverInput extends TreeConfig {
  board: Card[];
  /** Ranges de 1 326 poids : celui qui parle en premier, puis celui qui a la position. */
  ranges: [ArrayLike<number>, ArrayLike<number>];
  /** Arrêt quand l'exploitabilité passe sous ce pourcentage du pot. */
  target?: number;
  maxIterations?: number;
  /** Turn : n'examine que la moitié des rivers (deux couleurs par rang). Deux fois plus rapide. */
  halfRivers?: boolean;
}

export interface SolveProgress {
  iteration: number;
  /** Gain moyen d'un adversaire parfait, en % du pot. */
  exploitability: number;
}

/** Ce que l'interface affiche pour un point de décision. */
export interface NodeReport {
  player: 0 | 1;
  street: "turn" | "river";
  board: Card[];
  /** Pot au début de la rue. */
  pot: number;
  /** Pot au moment de la décision, mises comprises. */
  currentPot: number;
  toCall: number;
  actions: (SolverAction & { frequency: number })[];
  /** Par combinaison (1 326) : poids restant, fréquences par action, EV par action. */
  weight: Float32Array;
  strategy: Float32Array[];
  ev: Float32Array[];
  equity: Float32Array;
  /** Moyennes du joueur qui parle. */
  playerEv: number;
  playerEquity: number;
  opponentWeight: Float32Array;
}

type Mode = "train" | "average" | "best";

interface River {
  card: Card;
  /** Pour chaque joueur : indices de mains triés par force croissante, et leurs forces. */
  order: [Uint16Array, Uint16Array];
  strength: [Int32Array, Int32Array];
  /** 1 si la main contient la carte de river. */
  blocked: [Uint8Array, Uint8Array];
}

export class Solver {
  readonly tree: Tree;
  readonly board: Card[];
  readonly config: SolverInput;
  iteration = 0;
  exploitability = Number.POSITIVE_INFINITY;

  private readonly hands: [Uint16Array, Uint16Array];
  private readonly cardA: [Uint8Array, Uint8Array];
  private readonly cardB: [Uint8Array, Uint8Array];
  private readonly weights: [Float32Array, Float32Array];
  /** Indice de la même combinaison chez l'adversaire, ou -1. */
  private readonly twin: [Int16Array, Int16Array];
  private readonly rivers: River[];
  /**
   * Probabilité de chaque river, vue d'une main : 1/44 si toutes les cartes sont examinées
   * (48 cartes moins les quatre cartes fermées), un peu plus quand on n'en prend que la moitié.
   */
  private readonly riverChance: [Float32Array, Float32Array];
  private readonly regrets: Float32Array[];
  private readonly averages: Float32Array[];
  private readonly pairWeight: number;
  private readonly pool = new Map<number, Float32Array[]>();
  private readonly cardBuffer = new Float64Array(52);
  private positiveDiscount = 1;
  private strategyWeight = 1;

  constructor(input: SolverInput) {
    this.config = input;
    this.board = [...input.board];
    if (input.board.length !== input.boardSize) throw new Error("Le board ne correspond pas à la rue choisie");
    this.tree = buildTree(input);

    const used = new Uint8Array(52);
    for (const card of input.board) used[card] = 1;
    const collect = (range: ArrayLike<number>): number[] => {
      const list: number[] = [];
      for (let combo = 0; combo < COMBO_COUNT; combo++)
        if (range[combo] > 0.001 && !used[COMBO_HIGH[combo]] && !used[COMBO_LOW[combo]]) list.push(combo);
      return list;
    };
    const lists = input.ranges.map(collect);
    if (!lists[0].length || !lists[1].length) throw new Error("Une des deux ranges est vide sur ce board");
    const both = <T>(make: (player: 0 | 1) => T): [T, T] => [make(0), make(1)];
    const position = lists.map((list) => {
      const index = new Int16Array(COMBO_COUNT).fill(-1);
      list.forEach((combo, i) => (index[combo] = i));
      return index;
    });
    this.hands = both((p) => Uint16Array.from(lists[p]));
    this.cardA = both((p) => Uint8Array.from(lists[p], (combo) => COMBO_HIGH[combo]));
    this.cardB = both((p) => Uint8Array.from(lists[p], (combo) => COMBO_LOW[combo]));
    this.weights = both((p) => Float32Array.from(lists[p], (combo) => input.ranges[p][combo]));
    this.twin = both((p) => Int16Array.from(lists[p], (combo) => position[1 - p][combo]));

    const boardMasks = [0, 0, 0, 0];
    for (const card of input.board) boardMasks[card & 3] |= 1 << (card >> 2);
    const makeRiver = (card: Card): River => {
      const base = [...boardMasks];
      if (card >= 0) base[card & 3] |= 1 << (card >> 2);
      const blocked = both((p) =>
        Uint8Array.from(this.hands[p], (_, i) => (this.cardA[p][i] === card || this.cardB[p][i] === card ? 1 : 0)),
      );
      const scored = both((p) => {
        const rows: [number, number][] = [];
        for (let i = 0; i < this.hands[p].length; i++) {
          if (blocked[p][i]) continue;
          const masks = [...base];
          const a = this.cardA[p][i];
          const b = this.cardB[p][i];
          masks[a & 3] |= 1 << (a >> 2);
          masks[b & 3] |= 1 << (b >> 2);
          rows.push([evaluateMasks(masks[0], masks[1], masks[2], masks[3]), i]);
        }
        return rows.sort((x, y) => x[0] - y[0]);
      });
      return {
        card,
        blocked,
        order: both((p) => Uint16Array.from(scored[p], (row) => row[1])),
        strength: both((p) => Int32Array.from(scored[p], (row) => row[0])),
      };
    };
    this.rivers =
      input.boardSize === 5
        ? [makeRiver(-1)]
        : Array.from({ length: 52 }, (_, card) => card)
            .filter((card) => !used[card])
            .filter((card) => !input.halfRivers || (card & 3) === (card >> 2) % 4 || (card & 3) === ((card >> 2) + 1) % 4)
            .map(makeRiver);
    this.riverChance = both((p) =>
      Float32Array.from(this.hands[p], (_, i) => {
        const open = this.rivers.reduce((count, river) => count + (river.blocked[p][i] ? 0 : 1), 0);
        return 46 / (44 * Math.max(1, open));
      }),
    );

    const size = (node: ActionNode): number =>
      node.actions.length * this.hands[node.player].length * (node.street === "river" ? this.rivers.length : 1);
    this.regrets = this.tree.nodes.map((node) => new Float32Array(size(node)));
    this.averages = this.tree.nodes.map((node) => new Float32Array(size(node)));

    const opponent = this.liveWeight(0, this.weights[1], -1);
    let total = 0;
    for (let i = 0; i < opponent.length; i++) total += this.weights[0][i] * opponent[i];
    this.release(opponent);
    if (total <= 0) throw new Error("Les deux ranges sont incompatibles (mêmes cartes)");
    this.pairWeight = total;
  }

  /** Mémoire occupée par la solution, en mégaoctets. */
  get megabytes(): number {
    return (2 * 4 * this.regrets.reduce((sum, array) => sum + array.length, 0)) / 1e6;
  }

  private take(length: number): Float32Array {
    return this.pool.get(length)?.pop() ?? new Float32Array(length);
  }
  private release(buffer: Float32Array): void {
    const list = this.pool.get(buffer.length);
    if (list) list.push(buffer);
    else this.pool.set(buffer.length, [buffer]);
  }

  /** Pour chaque main de `player`, poids adverse compatible (cartes en commun exclues). */
  private liveWeight(player: 0 | 1, reach: Float32Array, river: number): Float32Array {
    const other = (1 - player) as 0 | 1;
    const out = this.take(this.hands[player].length);
    const perCard = this.cardBuffer.fill(0);
    let total = 0;
    const oa = this.cardA[other];
    const ob = this.cardB[other];
    for (let j = 0; j < reach.length; j++) {
      const r = reach[j];
      if (r === 0) continue;
      total += r;
      perCard[oa[j]] += r;
      perCard[ob[j]] += r;
    }
    const a = this.cardA[player];
    const b = this.cardB[player];
    const twin = this.twin[player];
    const blocked = river >= 0 ? this.rivers[river].blocked[player] : null;
    for (let h = 0; h < out.length; h++) {
      if (blocked !== null && blocked[h] === 1) {
        out[h] = 0;
        continue;
      }
      const t = twin[h];
      out[h] = total - perCard[a[h]] - perCard[b[h]] + (t >= 0 ? reach[t] : 0);
    }
    return out;
  }

  /** Tapis payé à la turn : moyenne des abattages sur toutes les rivers. */
  private allRivers(player: 0 | 1, reach: Float32Array, out: Float32Array, invested: number): void {
    for (const next of this.rivers) this.showdown(player, reach, out, next, invested);
    const chance = this.riverChance[player];
    for (let h = 0; h < out.length; h++) out[h] *= chance[h];
  }

  /** Valeur d'un abattage sur une river donnée, ajoutée à `out`. */
  private showdown(player: 0 | 1, reach: Float32Array, out: Float32Array, river: River, invested: number): void {
    const other = (1 - player) as 0 | 1;
    const mine = river.order[player];
    const theirs = river.order[other];
    const myStrength = river.strength[player];
    const theirStrength = river.strength[other];
    const a = this.cardA[player];
    const b = this.cardB[player];
    const oa = this.cardA[other];
    const ob = this.cardB[other];
    const twin = this.twin[player];
    const tie = this.config.pot / 2;
    const win = this.config.pot + invested - tie;
    const lose = -invested - tie;

    // Total adverse compatible : on part de l'égalité partout, puis on corrige.
    const perCard = this.cardBuffer.fill(0);
    let total = 0;
    for (let j = 0; j < theirs.length; j++) {
      const hand = theirs[j];
      const r = reach[hand];
      if (r === 0) continue;
      total += r;
      perCard[oa[hand]] += r;
      perCard[ob[hand]] += r;
    }
    if (total === 0) return;
    for (let i = 0; i < mine.length; i++) {
      const h = mine[i];
      const t = twin[h];
      out[h] += tie * (total - perCard[a[h]] - perCard[b[h]] + (t >= 0 ? reach[t] : 0));
    }

    // Mains battues : on avance dans les deux listes triées.
    perCard.fill(0);
    let sum = 0;
    let j = 0;
    for (let i = 0; i < mine.length; i++) {
      const strength = myStrength[i];
      while (j < theirs.length && theirStrength[j] < strength) {
        const hand = theirs[j++];
        const r = reach[hand];
        if (r === 0) continue;
        sum += r;
        perCard[oa[hand]] += r;
        perCard[ob[hand]] += r;
      }
      const h = mine[i];
      out[h] += win * (sum - perCard[a[h]] - perCard[b[h]]);
    }
    // Mains qui nous battent : même chose depuis le haut.
    perCard.fill(0);
    sum = 0;
    j = theirs.length - 1;
    for (let i = mine.length - 1; i >= 0; i--) {
      const strength = myStrength[i];
      while (j >= 0 && theirStrength[j] > strength) {
        const hand = theirs[j--];
        const r = reach[hand];
        if (r === 0) continue;
        sum += r;
        perCard[oa[hand]] += r;
        perCard[ob[hand]] += r;
      }
      const h = mine[i];
      out[h] += lose * (sum - perCard[a[h]] - perCard[b[h]]);
    }
  }

  private offset(node: ActionNode, river: number): number {
    return node.street === "river" ? river * node.actions.length * this.hands[node.player].length : 0;
  }

  /** Stratégie courante d'un nœud, déduite des regrets positifs. */
  private currentStrategy(node: ActionNode, river: number, out: Float32Array): void {
    const count = this.hands[node.player].length;
    const actions = node.actions.length;
    const offset = this.offset(node, river);
    const regrets = this.regrets[node.id];
    for (let h = 0; h < count; h++) {
      let sum = 0;
      for (let k = 0; k < actions; k++) {
        const r = regrets[offset + k * count + h];
        if (r > 0) sum += r;
      }
      if (sum > 0)
        for (let k = 0; k < actions; k++) {
          const r = regrets[offset + k * count + h];
          out[k * count + h] = r > 0 ? r / sum : 0;
        }
      else for (let k = 0; k < actions; k++) out[k * count + h] = 1 / actions;
    }
  }

  /** Stratégie moyenne : c'est elle qui converge vers l'équilibre. */
  private averageStrategy(node: ActionNode, river: number, out: Float32Array): void {
    const count = this.hands[node.player].length;
    const actions = node.actions.length;
    const offset = this.offset(node, river);
    const averages = this.averages[node.id];
    for (let h = 0; h < count; h++) {
      let sum = 0;
      for (let k = 0; k < actions; k++) sum += averages[offset + k * count + h];
      for (let k = 0; k < actions; k++)
        out[k * count + h] = sum > 0 ? averages[offset + k * count + h] / sum : 1 / actions;
    }
  }

  /**
   * Parcourt l'arbre pour `player` et écrit dans `out` la valeur de chacune de ses mains.
   * « train » met à jour les regrets, « average » évalue la stratégie moyenne,
   * « best » cherche la meilleure réponse à la stratégie moyenne adverse.
   */
  private visit(node: TreeNode, player: 0 | 1, reach: Float32Array, out: Float32Array, river: number, mode: Mode): void {
    if (node.kind === "fold") {
      const live = this.liveWeight(player, reach, river);
      const payoff = node.winner === player ? this.config.pot + node.invested[1 - player] : -node.invested[player];
      for (let h = 0; h < out.length; h++) out[h] = live[h] * payoff;
      this.release(live);
      return;
    }
    out.fill(0);
    if (node.kind === "showdown") {
      if (node.street === "river") this.showdown(player, reach, out, this.rivers[river], node.invested);
      else this.allRivers(player, reach, out, node.invested);
      return;
    }
    if (node.kind === "chance") {
      const other = (1 - player) as 0 | 1;
      const childReach = this.take(reach.length);
      const childOut = this.take(out.length);
      for (let r = 0; r < this.rivers.length; r++) {
        const blockedOther = this.rivers[r].blocked[other];
        const blockedMine = this.rivers[r].blocked[player];
        let any = 0;
        for (let h = 0; h < reach.length; h++) {
          const value = blockedOther[h] === 1 ? 0 : reach[h];
          childReach[h] = value;
          any += value;
        }
        if (any === 0) continue;
        this.visit(node.child, player, childReach, childOut, r, mode);
        for (let h = 0; h < out.length; h++) if (blockedMine[h] === 0) out[h] += childOut[h];
      }
      const chance = this.riverChance[player];
      for (let h = 0; h < out.length; h++) out[h] *= chance[h];
      this.release(childReach);
      this.release(childOut);
      return;
    }

    const actions = node.actions.length;
    const acting = node.player;
    const count = this.hands[acting].length;

    if (acting !== player) {
      const strategy = this.take(actions * count);
      if (mode === "train") this.currentStrategy(node, river, strategy);
      else this.averageStrategy(node, river, strategy);
      const childReach = this.take(count);
      const childOut = this.take(out.length);
      const offset = this.offset(node, river);
      const averages = this.averages[node.id];
      for (let k = 0; k < actions; k++) {
        let any = 0;
        for (let h = 0; h < count; h++) {
          const r = reach[h] * strategy[k * count + h];
          childReach[h] = r;
          any += r;
        }
        if (any === 0) continue;
        if (mode === "train")
          for (let h = 0; h < count; h++) averages[offset + k * count + h] += this.strategyWeight * childReach[h];
        this.visit(node.children[k], player, childReach, childOut, river, mode);
        for (let h = 0; h < out.length; h++) out[h] += childOut[h];
      }
      this.release(childReach);
      this.release(childOut);
      this.release(strategy);
      return;
    }

    const childOut = this.take(count);
    if (mode === "best") {
      out.fill(Number.NEGATIVE_INFINITY);
      for (let k = 0; k < actions; k++) {
        this.visit(node.children[k], player, reach, childOut, river, mode);
        for (let h = 0; h < count; h++) if (childOut[h] > out[h]) out[h] = childOut[h];
      }
      this.release(childOut);
      return;
    }

    const strategy = this.take(actions * count);
    if (mode === "train") this.currentStrategy(node, river, strategy);
    else this.averageStrategy(node, river, strategy);
    const values = mode === "train" ? this.take(actions * count) : null;
    for (let k = 0; k < actions; k++) {
      this.visit(node.children[k], player, reach, childOut, river, mode);
      values?.set(childOut, k * count);
      for (let h = 0; h < count; h++) out[h] += strategy[k * count + h] * childOut[h];
    }
    if (values) {
      const offset = this.offset(node, river);
      const regrets = this.regrets[node.id];
      const positive = this.positiveDiscount;
      for (let k = 0; k < actions; k++)
        for (let h = 0; h < count; h++) {
          const index = offset + k * count + h;
          const old = regrets[index];
          regrets[index] = (old > 0 ? old * positive : old * 0.5) + values[k * count + h] - out[h];
        }
      this.release(values);
    }
    this.release(childOut);
    this.release(strategy);
  }

  private get rootRiver(): number {
    return this.config.boardSize === 5 ? 0 : -1;
  }

  /** Une itération complète (les deux joueurs à tour de rôle). */
  step(): void {
    this.iteration++;
    const t = this.iteration;
    this.positiveDiscount = t ** 1.5 / (t ** 1.5 + 1);
    this.strategyWeight = t * t;
    for (const player of [0, 1] as const) {
      const out = this.take(this.hands[player].length);
      this.visit(this.tree.root, player, this.weights[1 - player], out, this.rootRiver, "train");
      this.release(out);
    }
  }

  /** EV moyenne d'un joueur, en jetons. */
  private rootValue(player: 0 | 1, mode: "average" | "best"): number {
    const out = this.take(this.hands[player].length);
    this.visit(this.tree.root, player, this.weights[1 - player], out, this.rootRiver, mode);
    let value = 0;
    for (let h = 0; h < out.length; h++) value += out[h] * this.weights[player][h];
    this.release(out);
    return value / this.pairWeight;
  }

  /** EV de chaque joueur avec la stratégie trouvée ; leur somme vaut le pot. */
  values(): [number, number] {
    return [this.rootValue(0, "average"), this.rootValue(1, "average")];
  }

  /** Ce qu'un adversaire parfait gagnerait en plus, en moyenne, en % du pot. */
  measure(): number {
    const best = this.rootValue(0, "best") + this.rootValue(1, "best");
    this.exploitability = ((best - this.config.pot) / 2 / this.config.pot) * 100;
    return this.exploitability;
  }

  /** Résout jusqu'à la précision demandée. `onProgress` peut renvoyer `false` pour arrêter. */
  run(onProgress?: (progress: SolveProgress) => boolean | void): void {
    const target = this.config.target ?? 0.5;
    const limit = this.config.maxIterations ?? 400;
    while (this.iteration < limit) {
      const burst = this.iteration < 15 ? 15 : this.iteration < 60 ? 5 : 20;
      for (let i = 0; i < burst && this.iteration < limit; i++) this.step();
      this.measure();
      if (onProgress?.({ iteration: this.iteration, exploitability: this.exploitability }) === false) break;
      if (this.exploitability <= target) break;
    }
  }

  /**
   * Décrit un point de décision. `path` : indices d'actions successifs ; `riverCard` est requise
   * dès que le chemin passe par la carte de river.
   */
  inspect(path: readonly number[], riverCard?: Card): NodeReport | null {
    let node: TreeNode = this.tree.root;
    let river = this.rootRiver;
    const reach: [Float32Array, Float32Array] = [this.weights[0].slice(), this.weights[1].slice()];

    /** Passe la carte de river si le chemin y arrive. Faux si elle manque ou est impossible. */
    const passRiver = (): boolean => {
      if (node.kind !== "chance") return true;
      river = riverCard === undefined ? -1 : this.rivers.findIndex((entry) => entry.card === riverCard);
      if (river < 0) return false;
      for (const p of [0, 1] as const)
        for (let h = 0; h < reach[p].length; h++) if (this.rivers[river].blocked[p][h]) reach[p][h] = 0;
      node = node.child;
      return true;
    };
    for (const index of path) {
      if (!passRiver() || node.kind !== "action" || !node.children[index]) return null;
      const acting: ActionNode = node;
      const count = this.hands[acting.player].length;
      const strategy = new Float32Array(acting.actions.length * count);
      this.averageStrategy(acting, river, strategy);
      for (let h = 0; h < count; h++) reach[acting.player][h] *= strategy[index * count + h];
      node = acting.children[index];
    }
    if (!passRiver() || node.kind !== "action") return null;

    const current: ActionNode = node;
    const player = current.player;
    const other = (1 - player) as 0 | 1;
    const count = this.hands[player].length;
    const actions = current.actions.length;
    const strategy = new Float32Array(actions * count);
    this.averageStrategy(current, river, strategy);
    const live = this.liveWeight(player, reach[other], river);

    const toCombos = (values: ArrayLike<number>, offset = 0): Float32Array => {
      const out = new Float32Array(COMBO_COUNT);
      for (let h = 0; h < count; h++) out[this.hands[player][h]] = values[offset + h];
      return out;
    };
    // L'EV affichée part du moment de la décision : se coucher vaut 0.
    const sunk = (current.pot - this.config.pot) / 2 + current.committed[player];
    const ev: Float32Array[] = [];
    const childOut = new Float32Array(count);
    const nodeValue = new Float32Array(count);
    for (let k = 0; k < actions; k++) {
      this.visit(current.children[k], player, reach[other], childOut, river, "average");
      const perHand = new Float32Array(count);
      for (let h = 0; h < count; h++) {
        perHand[h] = live[h] > 0 ? childOut[h] / live[h] + sunk : 0;
        nodeValue[h] += strategy[k * count + h] * perHand[h];
      }
      ev.push(toCombos(perHand));
    }

    // Équité brute : valeur d'un abattage immédiat, sans aucune mise.
    const raw = new Float32Array(count);
    if (river >= 0) this.showdown(player, reach[other], raw, this.rivers[river], 0);
    else this.allRivers(player, reach[other], raw, 0);
    const equity = raw.map((value, h) => (live[h] > 0 ? value / live[h] / this.config.pot : 0));

    let total = 0;
    let evSum = 0;
    let equitySum = 0;
    const frequency = new Array<number>(actions).fill(0);
    for (let h = 0; h < count; h++) {
      const weight = reach[player][h] * live[h];
      total += weight;
      evSum += weight * nodeValue[h];
      equitySum += weight * equity[h];
      for (let k = 0; k < actions; k++) frequency[k] += weight * strategy[k * count + h];
    }
    this.release(live);
    const opponentWeight = new Float32Array(COMBO_COUNT);
    for (let h = 0; h < reach[other].length; h++) opponentWeight[this.hands[other][h]] = reach[other][h];

    return {
      player,
      street: current.street,
      board: river >= 0 && this.rivers[river].card >= 0 ? [...this.board, this.rivers[river].card] : [...this.board],
      pot: current.pot,
      currentPot: current.pot + current.committed[0] + current.committed[1],
      toCall: Math.max(0, current.committed[other] - current.committed[player]),
      actions: current.actions.map((action, k) => ({ ...action, frequency: total ? frequency[k] / total : 0 })),
      weight: toCombos(reach[player]),
      strategy: current.actions.map((_, k) => toCombos(strategy, k * count)),
      ev,
      equity: toCombos(equity),
      playerEv: total ? evSum / total : 0,
      playerEquity: total ? equitySum / total : 0,
      opponentWeight,
    };
  }
}
