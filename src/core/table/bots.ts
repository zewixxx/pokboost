/**
 * Adversaires d'entraînement. Ils suivent les mêmes tableaux et le même modèle que l'analyse,
 * déformés par un style : trop serré, trop large, trop agressif… Ils ne voient jamais nos cartes.
 */
import type { Card } from "../cards";
import { classOf, COMBO_COUNT, COMBO_HIGH, COMBO_LOW } from "../combos";
import { classVsRange } from "../equity/matrix";
import { handPercentile } from "../handOrder";
import { hasPosition, playersBehind } from "../hand/positions";
import { round4, type ActionType, type Hand, type HandAction } from "../hand/types";
import { strategyOf } from "../preflop/charts";
import { findChart, gameOfFormat } from "../preflop/lookup";
import { classToCombo, fullClassRange, topFraction, type ClassRange } from "../range";
import { pickWeighted, type Rng } from "../rng";
import { narrow, scaleRange, VILLAIN_PROFILES, type PostflopMove, type ProfileTuning, type VillainProfile } from "../analysis/model";
import { estimateOptions } from "../analysis/postflop";
import { nashFor, preflopSituations, PUSH_FOLD_DEPTH, rangeAfter } from "../analysis/preflop";
import type { LiveHand } from "./live";

export interface BotStyle {
  id: VillainProfile;
  label: string;
  description: string;
  /** Prime accordée aux paiements et aux mises, en part du pot. */
  callBias: number;
  betBias: number;
  /** Part de limps à la place d'une relance d'ouverture. */
  limps: number;
  /** Hésitation : plus c'est grand, plus il s'écarte du meilleur coup. */
  noise: number;
}

export const BOT_STYLES: Record<VillainProfile, BotStyle> = {
  standard: { id: "standard", label: "Régulier", description: "Solide et équilibré.", callBias: 0, betBias: 0.01, limps: 0, noise: 0.035 },
  serre: { id: "serre", label: "Très serré", description: "Attend les bonnes mains et se couche facilement.", callBias: -0.07, betBias: -0.02, limps: 0.02, noise: 0.04 },
  large: { id: "large", label: "Payeur", description: "Entre dans beaucoup de coups, paie trop, relance peu.", callBias: 0.09, betBias: -0.07, limps: 0.45, noise: 0.06 },
  agressif: { id: "agressif", label: "Agressif", description: "Met la pression, bluffe souvent.", callBias: 0, betBias: 0.09, limps: 0, noise: 0.06 },
  passif: { id: "passif", label: "Passif", description: "Suit sans relancer, ses mises sont honnêtes.", callBias: 0.03, betBias: -0.12, limps: 0.25, noise: 0.045 },
};

/** Relancer une mise est rare à une vraie table (une fois sur huit au flop) : sans ce frein, ils le feraient deux fois trop. */
const RAISE_RESTRAINT = 0.14;

export interface BotDecision {
  type: ActionType;
  to: number;
}

/** Mémoire publique de la table : ce que chacun peut avoir d'après ses actions. */
export class TableMemory {
  readonly tunings: ProfileTuning[];
  classRanges: ClassRange[];
  comboRanges: Float32Array[] | null = null;
  private seen = 0;
  private boardSize = 0;

  constructor(
    private readonly hand: Hand,
    styles: readonly VillainProfile[],
  ) {
    this.tunings = styles.map((style) => VILLAIN_PROFILES[style]);
    this.classRanges = hand.players.map(() => fullClassRange());
  }

  /** Prend en compte les actions jouées depuis le dernier appel. */
  sync(live: LiveHand): void {
    const { hand } = this;
    while (this.seen < hand.actions.length) {
      const action = hand.actions[this.seen];
      if (action.street === "preflop") {
        const situation = preflopSituations({ ...hand, actions: hand.actions.slice(0, this.seen + 1) })[this.seen];
        this.classRanges[action.player] = rangeAfter(
          hand,
          situation,
          action,
          this.classRanges[action.player],
          this.classRanges,
          this.tunings[action.player],
        );
      } else this.observe(action);
      this.seen++;
    }
    if (live.state.street !== "preflop") this.openStreet(live.state.board);
  }

  private openStreet(board: readonly Card[]): void {
    if (board.length === this.boardSize) return;
    this.boardSize = board.length;
    const source = this.comboRanges ?? this.classRanges.map((range) => classToCombo(range));
    this.comboRanges = source.map((range) => {
      const out = range.slice();
      for (let combo = 0; combo < COMBO_COUNT; combo++)
        if (out[combo] > 0 && (board.includes(COMBO_HIGH[combo]) || board.includes(COMBO_LOW[combo]))) out[combo] = 0;
      return out;
    });
  }

  /** Resserre la range d'un joueur après une action postflop. */
  private observe(action: HandAction): void {
    const { hand } = this;
    const size = { preflop: 0, flop: 3, turn: 4, river: 5 }[action.street];
    const board = hand.board.slice(0, size);
    this.openStreet(board);
    const ranges = this.comboRanges!;
    if (action.type === "fold") {
      ranges[action.player] = new Float32Array(COMBO_COUNT);
      return;
    }
    const before = hand.actions.slice(0, hand.actions.indexOf(action));
    const folded = new Set(before.filter((a) => a.type === "fold").map((a) => a.player));
    const rivals = hand.players.flatMap((_, i) => (i !== action.player && !folded.has(i) ? [i] : []));
    if (!rivals.length) return;
    const reference = rivals.reduce((best, i) => (sum(ranges[i]) < sum(ranges[best]) ? i : best), rivals[0]);
    const invested = [...hand.posts, ...before].reduce((total, entry) => total + entry.amount, 0);
    const bets = hand.players.map((_, i) =>
      before.filter((a) => a.player === i && a.street === action.street).reduce((total, a) => total + a.amount, 0),
    );
    const highest = Math.max(...bets);
    const price = highest - bets[action.player];
    const faced = price / Math.max(0.5, invested - price);
    const wager = (action.to - highest) / Math.max(0.5, invested + price);
    ranges[action.player] = narrow(
      ranges[action.player],
      ranges[reference],
      board,
      action.type as PostflopMove,
      action.type === "bet" ? wager : faced,
      this.tunings[action.player],
      hasPosition(hand.players[action.player].position, hand.players[reference].position, hand.players.length),
    );
  }
}

const sum = (range: ArrayLike<number>): number => {
  let total = 0;
  for (let i = 0; i < range.length; i++) total += range[i];
  return total;
};

/** Taille d'ouverture usuelle, en bb. */
const openSize = (hand: Hand, limpers: number, position: string): number =>
  (hand.format === "cash" ? (position === "SB" ? 3 : 2.5) : hand.format === "spin" ? 2 : 2.2) + limpers;

export function decide(live: LiveHand, memory: TableMemory, style: BotStyle, rng: Rng): BotDecision {
  memory.sync(live);
  return live.state.street === "preflop" ? decidePreflop(live, memory, style, rng) : decidePostflop(live, memory, style, rng);
}

function decidePreflop(live: LiveHand, memory: TableMemory, style: BotStyle, rng: Rng): BotDecision {
  const { hand, state } = live;
  const player = live.toAct;
  const legal = live.legal();
  const tuning = VILLAIN_PROFILES[style.id];
  const handClass = classOf(...live.holes[player]);
  const position = hand.players[player].position;
  const probe: HandAction = { player, street: "preflop", type: "fold", amount: 0, to: 0, allIn: false };
  const situation = preflopSituations({ ...hand, actions: [...hand.actions, probe] }).at(-1)!;
  const giveUp: BotDecision = { type: legal.canCheck ? "check" : "fold", to: 0 };
  const raiseTo = (to: number): BotDecision => {
    // Relance qui engage plus de 40 % du tapis : autant tout mettre.
    const target = to >= legal.maxTo * 0.4 ? legal.maxTo : to;
    return legal.canRaise ? { type: "raise", to: round4(target) } : { type: "call", to: 0 };
  };

  if (situation.facingAllIn && situation.raiser >= 0) {
    const equity = classVsRange(handClass, memory.classRanges[situation.raiser]);
    const needed = legal.toCall / (state.pot + legal.toCall);
    const margin = 0.02 * rng() + (situation.callers > 0 ? 0.05 : 0) - style.callBias * 0.35;
    return equity > needed + margin ? { type: "call", to: 0 } : giveUp;
  }

  const behind = playersBehind(position, hand.players.length);
  if (situation.kind === "ouverture" && hand.format !== "cash" && situation.depth <= PUSH_FOLD_DEPTH && behind > 0) {
    const push = scaleRange(nashFor(behind, situation.depth, situation.antes).push[0], Math.sqrt(tuning.width));
    if (rng() < push[handClass]) return { type: "raise", to: legal.maxTo };
    return giveUp;
  }

  const query = { game: gameOfFormat(hand.format), depth: situation.depth, players: hand.players.length, hero: position };
  const match =
    situation.kind === "ouverture"
      ? findChart({ ...query, situation: "ouverture" })
      : situation.kind === "option" && hand.players.length === 2
        ? findChart({ ...query, situation: "face-limp" })
        : situation.kind === "face-ouverture"
          ? findChart({ ...query, situation: "face-ouverture", villain: hand.players[situation.raiser].position })
          : situation.kind === "face-3bet" && situation.opener === player
            ? findChart({ ...query, situation: "face-3bet", villain: hand.players[situation.raiser].position })
            : null;

  const reraise = () => {
    const last = state.currentBet;
    const inPosition = situation.raiser >= 0 && hasPosition(position, hand.players[situation.raiser].position, hand.players.length);
    const factor = situation.raises >= 2 ? 2.3 : inPosition ? 3 : 3.8;
    return raiseTo(last * factor + situation.callers * last);
  };

  if (match) {
    const strategy = strategyOf(match.chart);
    const aggressive = (strategy.raise ? scaleRange(strategy.raise, tuning.width * (situation.raises ? Math.max(0.5, Math.min(1.5, tuning.bluff)) : 1))[handClass] : 0) + (strategy.allin?.[handClass] ?? 0);
    const passiveSource = strategy.call ?? strategy.limp;
    const passive = passiveSource ? scaleRange(passiveSource, tuning.width * (situation.raises ? tuning.looseness : 1))[handClass] : 0;
    let raise = Math.min(1, aggressive);
    let call = Math.min(1 - raise, passive);
    if (situation.kind === "ouverture" && style.limps > 0 && handPercentile(handClass) > 0.05) {
      call += raise * style.limps;
      raise *= 1 - style.limps;
    }
    const choice = pickWeighted(rng, [raise, call, Math.max(0, 1 - raise - call)]);
    if (choice === 0) return situation.raises === 0 ? raiseTo(openSize(hand, situation.limpers, position)) : reraise();
    if (choice === 1 && !legal.canCheck) return { type: "call", to: 0 };
    return giveUp;
  }

  const rank = handPercentile(handClass);
  if (situation.raises === 0) {
    if (rank < 0.15 * tuning.width) return raiseTo(openSize(hand, situation.limpers, position) + 0.5);
    if (!legal.canCheck && rank < 0.45 * tuning.width * (1 + style.limps)) return { type: "call", to: 0 };
    return giveUp;
  }
  const villain = memory.classRanges[situation.raiser] ?? topFraction(0.05);
  const equity = classVsRange(handClass, villain);
  const needed = legal.toCall / (state.pot + legal.toCall);
  if (rank < 0.025) return rng() < 0.65 ? reraise() : { type: "call", to: 0 };
  if (equity > needed + 0.07 - style.callBias * 0.5 && rank < 0.14 * tuning.looseness) return { type: "call", to: 0 };
  return giveUp;
}

function decidePostflop(live: LiveHand, memory: TableMemory, style: BotStyle, rng: Rng): BotDecision {
  const { hand, state } = live;
  const player = live.toAct;
  const legal = live.legal();
  const ranges = memory.comboRanges!;
  const opponents = hand.players.flatMap((_, i) => (i !== player && !state.folded[i] ? [i] : []));
  const bettor = opponents.filter((i) => state.currentBet > 0 && state.bets[i] >= state.currentBet - 0.0001);
  const villain = bettor[0] ?? opponents.reduce((best, i) => (sum(ranges[i]) < sum(ranges[best]) ? i : best), opponents[0]);
  // Le bot connaît ses cartes : on les lui montre, à lui seul, pour évaluer ses options.
  const own = live.holes[player];
  const view: Hand = { ...hand, players: hand.players.map((p, i) => (i === player ? { ...p, cards: own } : p)) };
  const visible = ranges.map((range, i) => {
    if (i === player) return range;
    const out = range.slice();
    for (let combo = 0; combo < COMBO_COUNT; combo++)
      if (out[combo] > 0 && (own.includes(COMBO_HIGH[combo]) || own.includes(COMBO_LOW[combo]))) out[combo] = 0;
    return out;
  });
  const { options } = estimateOptions(
    { hand: view, actionIndex: hand.actions.length, state, hero: player, villain, opponents, ranges: visible, profiles: memory.tunings },
    { player, street: state.street, type: "check", amount: 0, to: 0, allIn: false },
  );
  const usable = options.filter((option) => legal.canRaise || (option.type !== "bet" && option.type !== "raise"));
  const scored = usable.map((option) => {
    const wager = style.betBias + 0.02 * (rng() - 0.5);
    const bias = { fold: 0, check: 0, call: style.callBias, bet: wager, raise: wager - RAISE_RESTRAINT }[option.type];
    return { option, value: option.ev + bias * state.pot };
  });
  const best = Math.max(...scored.map((entry) => entry.value));
  const scale = Math.max(0.05, style.noise * state.pot);
  const weights = scored.map((entry) => Math.exp(Math.max(-40, (entry.value - best) / scale)));
  const chosen = scored[pickWeighted(rng, weights)].option;
  if (chosen.type === "bet" || chosen.type === "raise") {
    // Tailles humaines : arrondies au quart de blinde.
    const to = chosen.allIn ? legal.maxTo : Math.max(legal.minTo, Math.round((chosen.to ?? 0) * 4) / 4);
    return { type: chosen.type, to: to >= legal.maxTo * 0.85 ? legal.maxTo : to };
  }
  return { type: chosen.type, to: 0 };
}
