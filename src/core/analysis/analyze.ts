/** Analyse complète d'une main : chaque décision du héros reçoit un verdict motivé. */
import { COMBO_HIGH, COMBO_LOW, COMBO_COUNT } from "../combos";
import { hasPosition } from "../hand/positions";
import { applyAction, initialState, openStreet, toCall, type TableState } from "../hand/state";
import { BOARD_SIZE, round4, type Hand, type Street } from "../hand/types";
import { classToCombo, fullClassRange } from "../range";
import { narrow, VILLAIN_PROFILES, type PostflopMove, type VillainProfile } from "./model";
import { reviewPostflop, solveStreet, type AnalysisPower, type StreetSolution } from "./postflop";
import { preflopSituations, rangeAfter, reviewPreflop } from "./preflop";
import { ANALYSIS_VERSION, worstQuality, type DecisionReview, type HandAnalysis } from "./types";

export interface AnalyzeOptions {
  /** Profil supposé des adversaires. */
  profile?: VillainProfile;
  /** Profil particulier d'un joueur (par indice), prioritaire sur `profile`. */
  profiles?: readonly (VillainProfile | undefined)[];
  power?: AnalysisPower;
}


/** Retire d'une range les combinaisons qui utilisent une carte visible. */
function removeCards(range: Float32Array, cards: readonly number[]): Float32Array {
  const out = range.slice();
  for (let combo = 0; combo < COMBO_COUNT; combo++)
    if (out[combo] > 0 && (cards.includes(COMBO_HIGH[combo]) || cards.includes(COMBO_LOW[combo]))) out[combo] = 0;
  return out;
}

const snapshot = (state: TableState): TableState => ({
  ...state,
  board: [...state.board],
  stacks: [...state.stacks],
  bets: [...state.bets],
  invested: [...state.invested],
  folded: [...state.folded],
  allIn: [...state.allIn],
});


/**
 * Analyse une main. Renvoie `null` si les cartes du héros sont inconnues.
 * Le calcul est déterministe : mêmes entrées, même verdict.
 */
export function analyzeHand(hand: Hand, options: AnalyzeOptions = {}): HandAnalysis | null {
  const hero = hand.hero;
  if (hero < 0 || !hand.players[hero]?.cards) return null;
  const profile = options.profile ?? "standard";
  const power = options.power ?? "normale";
  const tunings = hand.players.map((_, i) => VILLAIN_PROFILES[options.profiles?.[i] ?? (i === hero ? "standard" : profile)]);
  const standard = hand.players.map((_, i) => i === hero || (options.profiles?.[i] ?? profile) === "standard");
  const decisions: DecisionReview[] = [];

  // ── Préflop : ranges par classes de mains.
  const ranges = hand.players.map(() => fullClassRange());
  const situations = preflopSituations(hand);
  situations.forEach((situation, index) => {
    const action = hand.actions[index];
    if (action.player === hero) decisions.push(reviewPreflop(hand, index, situation, ranges, ranges[hero]));
    ranges[action.player] = rangeAfter(hand, situation, action, ranges[action.player], ranges, tunings[action.player]);
  });

  // ── Postflop : combinaisons précises, mises à jour à chaque action.
  const state = initialState(hand);
  for (let i = 0; i < situations.length; i++) applyAction(state, hand.actions[i]);
  const heroFolded = state.folded[hero];
  if (!heroFolded && hand.actions.length > situations.length) {
    const heroCards = hand.players[hero].cards!;
    let combos = ranges.map((range) => classToCombo(range));
    let solution: StreetSolution | null = null;
    let current: Street = "preflop";
    for (let index = situations.length; index < hand.actions.length; index++) {
      const action = hand.actions[index];
      if (state.folded[hero]) break;
      if (action.street !== current) {
        current = action.street;
        openStreet(state, current, hand.board);
        const board = hand.board.slice(0, BOARD_SIZE[current]);
        combos = combos.map((range, i) => removeCards(range, i === hero ? board : [...board, ...heroCards]));
        const alive = hand.players.flatMap((_, i) => (state.folded[i] ? [] : [i]));
        const heroActs = hand.actions.some((a, i) => i >= index && a.street === current && a.player === hero);
        const anyAllIn = alive.some((i) => state.allIn[i]);
        const allowed = power !== "rapide" || current === "river";
        solution =
          heroActs && !anyAllIn && allowed && alive.length === 2 && alive.every((i) => standard[i])
            ? solveStreet(hand, snapshot(state), alive, hero, combos, power)
            : null;
      }
      const alive = hand.players.flatMap((_, i) => (state.folded[i] ? [] : [i]));
      const opponents = alive.filter((i) => i !== hero);
      if (!opponents.length) break;

      if (action.player === hero) {
        const bettor = opponents.filter((i) => state.bets[i] >= state.currentBet - 0.0001 && state.currentBet > 0);
        const villain = bettor[0] ?? tightest(combos, opponents);
        decisions.push(
          reviewPostflop(
            { hand, actionIndex: index, state: snapshot(state), hero, villain, opponents, ranges: combos, profiles: tunings },
            solution,
          ),
        );
      }

      // Met à jour la range de celui qui vient de parler.
      const actor = action.player;
      if (action.type !== "fold") {
        const rivals = alive.filter((i) => i !== actor);
        const reference = actor === hero ? tightest(combos, rivals) : rivals.includes(hero) ? hero : rivals[0];
        const price = toCall(state, actor);
        const size =
          action.type === "call"
            ? price / Math.max(0.5, state.pot - price)
            : action.type === "check"
              ? 0
              : (action.to - state.currentBet) / Math.max(0.5, state.pot + price);
        const against = action.type === "raise" ? price / Math.max(0.5, state.pot - price) : size;
        combos[actor] = narrow(
          combos[actor],
          combos[reference],
          state.board,
          action.type as PostflopMove,
          action.type === "raise" ? against : size,
          tunings[actor],
          hasPosition(hand.players[actor].position, hand.players[reference].position, hand.players.length),
        );
      }
      applyAction(state, action);
    }
  }

  return {
    handId: hand.id,
    version: ANALYSIS_VERSION,
    profile,
    decisions,
    evLoss: round4(decisions.reduce((sum, decision) => sum + decision.evLoss, 0)),
    worst: worstQuality(decisions),
  };
}

/** Adversaire dont la range est la plus resserrée : c'est lui qui menace le plus. */
function tightest(ranges: readonly Float32Array[], candidates: readonly number[]): number {
  let best = candidates[0];
  let smallest = Infinity;
  for (const index of candidates) {
    let sum = 0;
    for (let i = 0; i < COMBO_COUNT; i++) sum += ranges[index][i];
    if (sum < smallest) {
      smallest = sum;
      best = index;
    }
  }
  return best;
}
