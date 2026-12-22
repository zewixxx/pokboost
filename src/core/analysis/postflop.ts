/**
 * Verdict sur les décisions après le flop.
 *
 * Deux méthodes : le solveur (turn et river, en tête-à-tête) et une estimation de l'EV de chaque
 * option (flop, pots à plusieurs, ou adversaire au profil particulier). Les deux partent de ranges
 * ESTIMÉES : le verdict vaut ce que valent ces ranges, et l'interface le dit.
 */
import { cardsLabel, type Card } from "../cards";
import { COMBO_COUNT, comboIndex } from "../combos";
import { describeDraws, drawsOf } from "../draws";
import { handVsCombos, weightedMean } from "../equity/hand";
import { describeScore, evaluate } from "../evaluator";
import { hasPosition, postflopOrder } from "../hand/positions";
import { toCall, type TableState } from "../hand/state";
import { round4, type Hand, type HandAction, type Street } from "../hand/types";
import { comboToClass } from "../range";
import { Solver, type NodeReport } from "../solver/solver";
import type { ActionNode, SolverAction, StreetSizes } from "../solver/tree";
import { betProbability, equityByCombo, responder, type ProfileTuning, type StreetIndex } from "./model";
import { round } from "./preflop";
import { qualityOf, type DecisionReview, type MistakeKind, type ReviewOption } from "./types";

export type AnalysisPower = "rapide" | "normale" | "approfondie";

export interface PostflopSpot {
  hand: Hand;
  actionIndex: number;
  state: TableState;
  hero: number;
  /** Adversaire principal : celui qui a misé, sinon celui dont la range est la plus forte. */
  villain: number;
  opponents: number[];
  /** Ranges en 1 326 combinaisons au moment de la décision. */
  ranges: readonly Float32Array[];
  profiles: readonly ProfileTuning[];
}

const percent = (value: number): string => `${Math.round(value * 100)} %`;
const bb = (value: number): string => `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} bb`;

const streetNumber = (board: readonly Card[]): StreetIndex => (board.length - 2) as StreetIndex;

const maxWeight = (range: ArrayLike<number>): number => {
  let max = 0;
  for (let i = 0; i < range.length; i++) if (range[i] > max) max = range[i];
  return max;
};

const total = (range: ArrayLike<number>): number => {
  let sum = 0;
  for (let i = 0; i < range.length; i++) sum += range[i];
  return sum;
};

/**
 * Ce qu'une main rapporte en plus ou en moins de son équité quand le coup continue, en part du pot, pour une équité de
 * 5 %, 15 %… 95 %. Hors de position, puis en position. Mesuré avec le solveur sur 475 fins de flop et de turn
 * (65 000 mains) : les bonnes mains seront encore payées, les moyennes devront souvent abandonner.
 */
const PLAYABILITY: Record<1 | 2, readonly [outOfPosition: readonly number[], inPosition: readonly number[]]> = {
  1: [
    [-0.02, -0.04, -0.07, -0.17, -0.22, -0.19, -0.12, 0.05, 0.39, 0.85],
    [0.08, 0.05, -0.03, -0.13, -0.16, -0.13, -0.03, 0.11, 0.41, 1.04],
  ],
  2: [
    [0, -0.02, -0.05, -0.13, -0.12, -0.11, -0.08, 0.01, 0.11, 0.37],
    [0.04, -0.04, -0.07, -0.11, -0.1, -0.08, -0.03, 0.07, 0.14, 0.49],
  ],
};
/** Un tirage vaut bien plus qu'une petite paire de même équité : on sait quand il est rentré. Même mesure. */
const DRAW_VALUE = { 1: 0.23, 2: 0.08 } as const;

/** Force du tirage : 1 pour une couleur ou une quinte par les deux bouts, 0,3 pour une quinte par le ventre. */
function drawStrength(cards: readonly [Card, Card], board: readonly Card[]): number {
  const draws = drawsOf(cards, board);
  return draws.flushDraw || draws.openEnded ? 1 : draws.gutshot ? 0.3 : 0;
}

/** Valeur d'une main en bb quand le coup continue. `behind` : tapis restant. `draw` : force du tirage, de 0 à 1. */
export function handValue(equity: number, pot: number, behind: number, inPosition: boolean, street: StreetIndex, draw = 0): number {
  if (street === 3 || behind <= 0.0001) return equity * pot;
  const table = PLAYABILITY[street][inPosition ? 1 : 0];
  const at = Math.min(9, Math.max(0, equity * 10 - 0.5));
  const low = Math.min(8, Math.floor(at));
  const gap = table[low] + (at - low) * (table[low + 1] - table[low]);
  // Le tirage compte surtout à équité moyenne : plus bas il est trop mince, plus haut la main gagne déjà sans lui.
  const bonus = draw * DRAW_VALUE[street] * Math.max(0, Math.min(1, (equity - 0.22) * 10, (0.75 - equity) * 10));
  const depth = behind / Math.max(1, pot);
  return pot * Math.max(0, equity + ((gap + bonus) * depth) / (depth + 0.3));
}

interface Rival {
  index: number;
  range: Float32Array;
  /** Équité de notre main contre chacune de ses combinaisons. */
  heroEquity: Float32Array;
  /** Équité de chacune de ses combinaisons contre notre range vue par lui. */
  ownEquity: Float32Array;
  profile: ProfileTuning;
}

interface Situation {
  street: StreetIndex;
  /** Pot total, mises en cours comprises. */
  pot: number;
  /** Ce que nous avons déjà misé sur la rue, et ce que l'adversaire principal a misé. */
  mine: number;
  theirs: number;
  /** Total maximal que nous pouvons engager utilement sur la rue. */
  cap: number;
  inPosition: boolean;
  /** Force de notre tirage (voir `drawStrength`). */
  draw: number;
  main: Rival;
  others: Rival[];
}

const orElse = (value: number, fallback: number): number => (Number.isNaN(value) ? fallback : value);
const equityAgainst = (rival: Rival, weights: ArrayLike<number> = rival.range): number =>
  weightedMean(weights, rival.heroEquity);

/** EV de suivre une mise. */
function callEv(s: Situation): number {
  const cost = Math.min(s.cap, s.theirs) - s.mine;
  const equity = [s.main, ...s.others].reduce((product, rival) => product * orElse(equityAgainst(rival), 0.5), 1);
  return handValue(equity, s.pot + cost, s.cap - s.mine - cost, s.inPosition, s.street, s.draw) - cost;
}

/** EV d'une mise ou d'une relance au total `to`, et chances que tout le monde se couche. */
function wagerEv(s: Situation, to: number): { ev: number; foldShare: number } {
  const cost = to - s.mine;
  const split = (rival: Rival, already: number) => {
    const add = Math.max(0, to - already);
    const price = add / (s.pot + cost + add);
    const size = price / Math.max(0.05, 1 - 2 * price);
    const respond = responder(rival.range, rival.ownEquity, size, s.street, !s.inPosition, rival.profile);
    const canRaise = to < s.cap - 0.0001;
    const calling = new Float32Array(COMBO_COUNT);
    const raising = new Float32Array(COMBO_COUNT);
    let sum = 0;
    let folded = 0;
    for (let i = 0; i < COMBO_COUNT; i++) {
      const weight = rival.range[i];
      const e = rival.ownEquity[i];
      if (!(weight > 0) || Number.isNaN(e) || Number.isNaN(rival.heroEquity[i])) continue;
      const response = respond(e);
      sum += weight;
      folded += weight * response.fold;
      calling[i] = weight * (response.call + (canRaise ? 0 : response.raise));
      raising[i] = canRaise ? weight * response.raise : 0;
    }
    const everything = equityAgainst(rival);
    return {
      add,
      fold: sum ? folded / sum : 1,
      raise: sum ? total(raising) / sum : 0,
      callEquity: orElse(equityAgainst(rival, calling), orElse(everything, 0.5)),
      raiseEquity: equityAgainst(rival, raising),
    };
  };
  const main = split(s.main, s.theirs);
  const others = s.others.map((rival) => split(rival, 0));
  const foldShare = others.reduce((product, row) => product * row.fold, main.fold);
  /** Nos chances face aux autres adversaires, qu'ils se couchent ou non. */
  const survive = others.reduce((product, row) => product * (row.fold + (1 - row.fold) * row.callEquity), 1);

  const finalPot = s.pot + cost + main.add;
  const behind = s.cap - to;
  const whenCalled = handValue(main.callEquity * survive, finalPot, behind, s.inPosition, s.street, s.draw) - cost;
  // Relancé : on abandonne, ou on paie si le prix est bon.
  const raiseTo = Math.min(s.cap, to + Math.max(to - s.theirs, 0.6 * finalPot));
  const extra = raiseTo - to;
  const whenRaised = Number.isNaN(main.raiseEquity)
    ? whenCalled
    : Math.max(-cost, handValue(main.raiseEquity * survive, finalPot + 2 * extra, s.cap - raiseTo, s.inPosition, s.street, s.draw) - cost - extra);
  const raiseShare = main.raise / Math.max(1e-9, 1 - main.fold);
  return {
    ev: foldShare * s.pot + (1 - foldShare) * ((1 - raiseShare) * whenCalled + raiseShare * whenRaised),
    foldShare,
  };
}

/** EV d'un check : le coup continue, ou l'adversaire en position mise et nous répondons au mieux. */
function checkEv(s: Situation): number {
  const everyone = [s.main, ...s.others].reduce((product, rival) => product * orElse(equityAgainst(rival), 0.5), 1);
  if (s.inPosition) return handValue(everyone, s.pot, s.cap - s.mine, true, s.street, s.draw);
  const size = 0.6;
  const bet = Math.min(size * s.pot, s.cap - s.mine);
  const betting = new Float32Array(COMBO_COUNT);
  const checking = new Float32Array(COMBO_COUNT);
  for (let i = 0; i < COMBO_COUNT; i++) {
    const weight = s.main.range[i];
    const e = s.main.ownEquity[i];
    if (!(weight > 0) || Number.isNaN(e) || Number.isNaN(s.main.heroEquity[i])) continue;
    const p = bet > 0 ? betProbability(e, size, s.main.profile, s.street) : 0;
    betting[i] = weight * p;
    checking[i] = weight * (1 - p);
  }
  const others = s.others.reduce((product, rival) => product * orElse(equityAgainst(rival), 0.5), 1);
  const betShare = total(betting) / Math.max(1e-9, total(betting) + total(checking));
  const checkedEquity = orElse(equityAgainst(s.main, checking), 0.5) * others;
  let facing = 0;
  if (betShare > 0.001) {
    const next: Situation = { ...s, pot: s.pot + bet, theirs: s.mine + bet, main: { ...s.main, range: betting } };
    facing = Math.max(0, callEv(next));
    const raiseTo = Math.min(s.cap, s.mine + bet * 3.2);
    if (raiseTo > s.mine + bet * 1.5) facing = Math.max(facing, wagerEv(next, raiseTo).ev);
  }
  return betShare * facing + (1 - betShare) * handValue(checkedEquity, s.pot, s.cap - s.mine, false, s.street, s.draw);
}

interface EstimatedOption extends ReviewOption {
  ev: number;
}

export interface Estimate {
  options: EstimatedOption[];
  equity: number;
  foldShare?: number;
}

/** EV de chaque option, d'après le modèle de comportement de l'adversaire. */
export function estimateOptions(spot: PostflopSpot, played: HandAction): Estimate {
  const { hand, state, hero, villain, opponents, ranges, profiles } = spot;
  const street = streetNumber(state.board);
  const cards = hand.players[hero].cards!;
  const players = hand.players.length;
  const makeRival = (index: number): Rival => ({
    index,
    range: ranges[index],
    heroEquity: handVsCombos(cards, state.board, ranges[index], street === 1 ? 140 : Infinity),
    ownEquity: equityByCombo(ranges[index], ranges[hero], state.board),
    profile: profiles[index],
  });
  const call = toCall(state, hero);
  const mine = state.bets[hero];
  const situation: Situation = {
    street,
    pot: state.pot,
    mine,
    theirs: state.bets[villain],
    cap: round4(Math.min(state.stacks[hero] + mine, Math.max(...opponents.map((i) => state.stacks[i] + state.bets[i])))),
    inPosition: opponents.every((i) => hasPosition(hand.players[hero].position, hand.players[i].position, players)),
    draw: drawStrength(cards, state.board),
    main: makeRival(villain),
    others: opponents.filter((i) => i !== villain).map(makeRival),
  };
  const { cap, pot } = situation;

  const options: EstimatedOption[] = [];
  if (call <= 0.0001) options.push({ type: "check", ev: checkEv(situation), played: played.type === "check" });
  else {
    options.push({ type: "fold", ev: 0, played: played.type === "fold" });
    options.push({
      type: "call",
      to: round4(mine + call),
      ev: callEv(situation),
      played: played.type === "call",
      allIn: call >= state.stacks[hero] - 0.0001,
    });
  }

  // Mises ou relances : tailles usuelles, plus celle qui a été jouée.
  const wagers = new Map<number, boolean>();
  const addWager = (to: number, isPlayed: boolean) => {
    const value = round4(Math.min(cap, to));
    if (value <= state.currentBet + 0.0001) return;
    const close = [...wagers.keys()].find((existing) => Math.abs(existing - value) / value < 0.14);
    if (close !== undefined && !isPlayed) return;
    if (close !== undefined) wagers.delete(close);
    wagers.set(value, isPlayed);
  };
  if (cap > state.currentBet + 0.0001) {
    if (played.type === "bet" || played.type === "raise") addWager(played.to, true);
    if (call > 0) {
      const potAfterCall = pot + call;
      const minimum = state.currentBet * 2;
      for (const share of [0.55, 1]) addWager(Math.max(minimum, state.currentBet + share * potAfterCall), false);
      if (cap <= state.currentBet + 1.6 * potAfterCall) addWager(cap, false);
    } else {
      for (const share of [0.33, 0.66, 1]) addWager(Math.max(1, share * pot), false);
      if (cap <= 1.5 * pot) addWager(cap, false);
    }
  }
  let foldShare: number | undefined;
  for (const [to, isPlayed] of [...wagers].sort((a, b) => a[0] - b[0])) {
    const result = wagerEv(situation, to);
    if (isPlayed) foldShare = result.foldShare;
    options.push({
      type: call > 0 ? "raise" : "bet",
      to,
      ev: result.ev,
      played: isPlayed,
      allIn: to >= cap - 0.0001 && cap >= state.stacks[hero] + mine - 0.0001,
    });
  }
  const equity = [situation.main, ...situation.others].reduce((product, rival) => product * orElse(equityAgainst(rival), 0.5), 1);
  return {
    options: options.map((option) => ({ ...option, ev: round4(option.ev) })),
    equity,
    ...(foldShare !== undefined ? { foldShare } : {}),
  };
}

// ── Solveur : une résolution par rue, réutilisée pour toutes les décisions de la rue ─────────

export interface StreetSolution {
  solver: Solver;
  /** Chemin dans l'arbre avant chaque action de la rue (clé : indice de l'action). */
  paths: Map<number, number[]>;
  players: [number, number];
}

const isWager = (action: SolverAction | HandAction): boolean =>
  action.type === "bet" || action.type === "raise" || (action as SolverAction).type === "allin";

const distinct = (values: number[], limit: number): number[] => {
  const out: number[] = [];
  for (const value of values) if (out.length < limit && !out.some((v) => Math.abs(v - value) < 0.08 * Math.max(v, value))) out.push(value);
  return out.sort((a, b) => a - b);
};

/**
 * Résout la rue en cours avec les tailles réellement jouées parmi les options.
 * `start` : état au début de la rue, `ranges` : ranges à ce moment-là.
 */
export function solveStreet(
  hand: Hand,
  start: TableState,
  alive: readonly number[],
  hero: number,
  ranges: readonly Float32Array[],
  power: AnalysisPower,
): StreetSolution | null {
  if (alive.length !== 2 || start.board.length < 4) return null;
  const order = (i: number) => postflopOrder(hand.players[i].position, hand.players.length);
  const players = (order(alive[0]) < order(alive[1]) ? [alive[0], alive[1]] : [alive[1], alive[0]]) as [number, number];
  const stack = Math.min(start.stacks[players[0]], start.stacks[players[1]]);
  if (stack < 0.5 || start.pot <= 0) return null;

  const actions = hand.actions
    .map((action, index) => ({ action, index }))
    .filter(({ action }) => action.street === start.street);
  const bets: number[] = [];
  const raises: number[] = [];
  let current = 0;
  for (const { action } of actions) {
    if (action.type === "bet") {
      bets.push(Math.min(action.to, stack) / start.pot);
      current = action.to;
    } else if (action.type === "raise") {
      raises.push((Math.min(action.to, stack) - current) / (start.pot + 2 * current));
      current = action.to;
    }
  }
  const isTurn = start.board.length === 4;
  const deep = power === "approfondie";
  const sizes: StreetSizes = {
    bets: distinct([...bets, 0.66, ...(deep || !isTurn ? [0.33] : [])], deep ? 3 : 2 + (bets.length > 1 ? 1 : 0)),
    raises: distinct([...raises.filter((r) => r > 0.05), 0.6], 2),
    allIn: stack <= start.pot * 1.6,
  };

  const prepare = (index: number): Float32Array => {
    const source = ranges[index];
    const max = maxWeight(source) || 1;
    const floor = deep ? 0.015 : 0.045;
    const out = new Float32Array(COMBO_COUNT);
    for (let i = 0; i < COMBO_COUNT; i++) {
      const weight = source[i] / max;
      out[i] = weight >= floor ? weight : 0;
    }
    if (index === hero) {
      const [a, b] = hand.players[hero].cards!;
      out[comboIndex(a, b)] = Math.max(out[comboIndex(a, b)], 0.1);
    }
    return out;
  };

  let solver: Solver;
  try {
    solver = new Solver({
      board: start.board,
      boardSize: isTurn ? 4 : 5,
      ranges: [prepare(players[0]), prepare(players[1])],
      pot: start.pot,
      stack,
      turn: sizes,
      river: isTurn ? { bets: [0.7], raises: [], allIn: stack <= start.pot * 3 } : sizes,
      maxRaises: Math.max(1, Math.min(3, raises.length)),
      target: deep ? 0.4 : isTurn ? 1.8 : 0.6,
      maxIterations: deep ? 500 : isTurn ? 60 : 260,
      halfRivers: !deep,
    });
    solver.run();
  } catch {
    // Ranges incompatibles avec le board : l'estimation prendra le relais.
    return null;
  }

  // Suit la ligne jouée dans l'arbre.
  const paths = new Map<number, number[]>();
  const path: number[] = [];
  let node = solver.tree.root;
  for (const { action, index } of actions) {
    if (node.kind !== "action" || players[node.player] !== action.player) break;
    paths.set(index, [...path]);
    const choice = matchAction(node, action, stack);
    if (choice < 0) break;
    path.push(choice);
    node = node.children[choice];
  }
  return { solver, paths, players };
}

/** Indice de l'action de l'arbre la plus proche de l'action jouée. */
function matchAction(node: ActionNode, action: HandAction, stack: number): number {
  if (!isWager(action)) return node.actions.findIndex((candidate) => candidate.type === action.type);
  const to = Math.min(action.to, stack);
  let best = -1;
  let gap = Infinity;
  node.actions.forEach((candidate, index) => {
    if (!isWager(candidate)) return;
    const distance = Math.abs(candidate.to - to);
    if (distance < gap) {
      gap = distance;
      best = index;
    }
  });
  return best;
}

/** Lecture d'une décision dans la solution ; `null` si l'adversaire ne joue presque jamais ainsi. */
function readSolution(solution: StreetSolution, spot: PostflopSpot, action: HandAction): { report: NodeReport; options: ReviewOption[]; equity: number } | null {
  const path = solution.paths.get(spot.actionIndex);
  if (!path) return null;
  const report = solution.solver.inspect(path);
  if (!report || solution.players[report.player] !== spot.hero) return null;
  const start = solution.solver.inspect([]);
  const initial = start ? total(start.player === report.player ? start.opponentWeight : start.weight) : 0;
  if (total(report.opponentWeight) < initial * 0.02) return null;
  const [a, b] = spot.hand.players[spot.hero].cards!;
  const combo = comboIndex(a, b);
  const stack = solution.solver.config.stack;
  const node = { actions: report.actions, children: [] } as unknown as ActionNode;
  const chosen = matchAction(node, action, stack);
  if (chosen < 0) return null;
  const options = report.actions.map((candidate, index): ReviewOption => ({
    type:
      candidate.type === "allin" ? (report.toCall > 0 ? "raise" : "bet") : candidate.type,
    ...(candidate.type === "fold" || candidate.type === "check" ? {} : { to: round4(candidate.to) }),
    ev: round4(report.ev[index][combo]),
    frequency: round4(report.strategy[index][combo]),
    played: index === chosen,
    ...(candidate.type === "allin" ? { allIn: true } : {}),
  }));
  return { report, options, equity: report.equity[combo] };
}

// ── Verdict ─────────────────────────────────────────────────────────────────────

const VERB: Record<HandAction["type"], string> = {
  fold: "passer",
  check: "checker",
  call: "suivre",
  bet: "miser",
  raise: "relancer",
};

export function optionLabel(option: ReviewOption, pot?: number): string {
  if (option.type === "fold" || option.type === "check" || option.type === "call") return VERB[option.type];
  if (option.allIn) return "faire tapis";
  if (option.type === "bet" && pot && option.to) return `miser ${Math.round((option.to / pot) * 100)} % du pot`;
  // Les tableaux préflop conseillent de relancer sans dire combien.
  return option.to ? `${VERB[option.type]} à ${bb(option.to)}` : VERB[option.type];
}

function mistakeOf(played: ReviewOption, best: ReviewOption, equity: number): MistakeKind {
  const aggressive = (option: ReviewOption) => option.type === "bet" || option.type === "raise";
  if (played.type === "fold") return "fold-trop-serre";
  if (played.type === "call") return best.type === "fold" ? "call-trop-large" : "trop-passif";
  if (played.type === "check") return "mise-manquee";
  if (aggressive(best)) return "taille";
  return best.type === "fold" || equity < 0.5 ? "bluff-de-trop" : "ordre";
}

const GOOD_HEADLINE: Record<HandAction["type"], string> = {
  fold: "Bon abandon",
  check: "Bon check",
  call: "Bon paiement",
  bet: "Bonne mise",
  raise: "Bonne relance",
};

const BAD_HEADLINE: Record<MistakeKind, string> = {
  "fold-trop-serre": "Abandon trop rapide",
  "entree-trop-large": "Main trop faible",
  "call-trop-large": "Paiement trop large",
  "trop-passif": "Il fallait relancer",
  "mise-manquee": "Mise oubliée",
  "bluff-de-trop": "Mise de trop",
  taille: "Autre taille préférable",
  ordre: "Check préférable",
};

/** Vrai si le joueur qui a misé ou relancé en dernier sur la rue d'avant doit encore parler. */
function checksToAggressor({ hand, state, hero, opponents, actionIndex }: PostflopSpot): boolean {
  if (state.currentBet > 0) return false;
  const before = hand.actions.slice(0, actionIndex).filter((action) => action.street !== state.street);
  const last = [...before].reverse().find((action) => action.type === "bet" || action.type === "raise");
  if (!last || !opponents.includes(last.player)) return false;
  const players = hand.players.length;
  return hasPosition(hand.players[last.player].position, hand.players[hero].position, players);
}

/**
 * Écart que l'estimation ne sait pas distinguer, en part du pot. Réglé sur 318 décisions de turn jugées aussi par le
 * solveur : avec des marges plus fines, la plupart des alertes étaient fausses.
 */
function marginOf(street: Street, opponents: number, wagering: boolean): number {
  if (street === "river") return opponents > 1 ? 0.07 : 0.05;
  return opponents > 1 || wagering ? 0.1 : 0.08;
}

const isBet = (option?: ReviewOption): boolean => option?.type === "bet" || option?.type === "raise";

/**
 * Compare une option à la meilleure : l'écart d'EV, moins ce que la méthode ne sait pas départager.
 * Sert au verdict d'une main et à la note des réponses dans « Rejouer mes erreurs », qui disent ainsi toujours la même chose.
 */
export function compareOptions(
  option: ReviewOption | undefined,
  best: ReviewOption | undefined,
  { street, pot, toCall: price, opponents, equity, solved }: { street: Street; pot: number; toCall: number; opponents: number; equity: number; solved: boolean },
): { raw: number; loss: number; simpleCall: boolean; samePace: boolean } {
  const raw = option && best ? Math.max(0, (best.ev ?? 0) - (option.ev ?? 0)) : 0;
  // À deux à la river, payer ou passer est un simple calcul d'équité.
  const simpleCall = price > 0 && street === "river" && opponents === 1 && (option?.type === "fold" || option?.type === "call") && (best?.type === "fold" || best?.type === "call");
  if (solved) return { raw, loss: round4(raw), simpleCall, samePace: false };
  const margin = (simpleCall ? 0.015 : marginOf(street, opponents, isBet(option) || isBet(best))) * pot;
  // Sans solveur, deux tailles de mise ne se départagent pas : on ne compte que l'écart le plus net.
  const sizingOnly = isBet(option) && isBet(best);
  // Au flop, jouer une bonne main vite ou lentement se vaut à peu près : le modèle ne sait pas trancher.
  const slowPlay = street === "flop" && (option?.type === "check" || option?.type === "call") && isBet(best);
  const fastPlay = street === "flop" && isBet(option) && (best?.type === "check" || best?.type === "call") && equity >= 0.5;
  const loss = Math.max(0, raw - margin);
  // Entre deux options que le modèle ne départage pas, l'écart retenu ne dépasse jamais celui d'un coup « correct ».
  return { raw, loss: round4(sizingOnly || slowPlay || fastPlay ? Math.min(0.25 * loss, 0.04 * pot) : loss), simpleCall, samePace: slowPlay || fastPlay };
}

/** Verdict complet pour une décision du héros après le flop. */
export function reviewPostflop(spot: PostflopSpot, solution: StreetSolution | null): DecisionReview {
  const { hand, state, hero, villain, opponents, ranges } = spot;
  const action = hand.actions[spot.actionIndex];
  const cards = hand.players[hero].cards!;
  const solved = solution ? readSolution(solution, spot, action) : null;
  const estimate = solved ? null : estimateOptions(spot, action);
  const options: ReviewOption[] = solved ? solved.options : estimate!.options;
  const equity = solved ? solved.equity : estimate!.equity;
  const call = toCall(state, hero);
  const potOdds = call > 0 ? call / (state.pot + call) : undefined;

  const played = options.find((option) => option.played);
  const best = [...options].sort((a, b) => (b.ev ?? -Infinity) - (a.ev ?? -Infinity))[0];
  const { raw, loss, simpleCall, samePace } = compareOptions(played, best, { street: state.street, pot: state.pot, toCall: call, opponents: opponents.length, equity, solved: solved !== null });
  const toAggressor = !solved && action.type === "check" && checksToAggressor(spot);
  const evLoss = toAggressor ? 0 : loss;
  const quality = played ? qualityOf(evLoss, state.pot) : "non-evalue";
  const good = quality === "bon" || quality === "correct";
  const kind = good || !played || !best ? null : mistakeOf(played, best, equity);

  const method = solved ? "solveur" : simpleCall ? "calcul" : "estimation";
  const confidence = solved || simpleCall ? "moyenne" : "faible";
  const name = hand.players[villain].name;
  const made = describeScore(evaluate([...cards, ...state.board]));
  const against = opponents.length > 1 ? `contre les ${opponents.length} ranges estimées` : `contre la range estimée de ${name}`;
  const draws = describeDraws(drawsOf(cards, state.board));
  const holding = `${made.charAt(0).toLowerCase()}${made.slice(1)}${draws ? ` avec ${draws}` : ""}`;
  const parts = [`${cardsLabel([...cards].sort((a, b) => b - a))} : ${holding}, environ ${percent(equity)} d'équité ${against}.`];
  if (potOdds !== undefined) parts.push(`Il en faut ${percent(potOdds)} pour payer.`);
  if (solved) {
    const mix = options
      .filter((option) => (option.frequency ?? 0) >= 0.08)
      .sort((a, b) => (b.frequency ?? 0) - (a.frequency ?? 0))
      .map((option) => `${optionLabel(option, state.pot)} ${percent(option.frequency ?? 0)}`);
    parts.push(`À l'équilibre : ${mix.join(", ")}.`);
  } else if (estimate?.foldShare !== undefined) {
    const last = action.to - state.bets[hero];
    const needed = last / (last + state.pot);
    parts.push(`Ta mise fait coucher ${percent(estimate.foldShare)} du temps ; un bluff pur a besoin de ${percent(needed)}.`);
  }
  if (toAggressor) parts.push("Checker et laisser parler celui qui a pris l'initiative est la ligne normale.");
  else if (samePace && raw > 0.03 * state.pot)
    parts.push("Au flop, l'estimation ne départage pas ces deux façons de jouer la main : l'écart affiché est dans sa marge d'erreur.");
  if (!good && best && played) parts.push(`${optionLabel(best, state.pot).replace(/^./, (c) => c.toUpperCase())} rapporte ${solved ? "environ" : "au moins"} ${bb(evLoss)} de plus.`);

  return {
    actionIndex: spot.actionIndex,
    street: state.street,
    quality,
    method,
    confidence,
    kind,
    evLoss: quality === "bon" ? 0 : evLoss,
    headline: !kind ? GOOD_HEADLINE[action.type] : kind === "bluff-de-trop" && action.type === "raise" ? "Relance de trop" : BAD_HEADLINE[kind],
    detail: parts.join(" "),
    options,
    pot: state.pot,
    toCall: call,
    stack: round4(Math.min(state.stacks[hero] + state.bets[hero], Math.max(...opponents.map((i) => state.stacks[i] + state.bets[i])))),
    equity: round4(equity),
    ...(potOdds !== undefined ? { potOdds: round4(potOdds) } : {}),
    villain,
    villainRange: round(normalised(comboToClass(ranges[villain]))),
    heroRange: round(normalised(comboToClass(ranges[hero]))),
    opponents: opponents.length,
  };
}

const normalised = (range: Float32Array): Float32Array => {
  const max = maxWeight(range) || 1;
  return range.map((weight) => weight / max);
};
