/** Avant le flop : situation exacte de chaque décision, ranges de chacun, et verdict sur le jeu du héros. */
import { CLASS_COUNT, CLASS_NAME, classOf } from "../combos";
import { classVsRange } from "../equity/matrix";
import { handPercentile } from "../handOrder";
import { playersBehind } from "../hand/positions";
import { applyAction, initialState, toCall, type TableState } from "../hand/state";
import { round4, type Hand, type HandAction } from "../hand/types";
import { solvePushFold, type PushFoldResult } from "../nash/pushfold";
import { solveResteal, type RestealResult } from "../nash/resteal";
import { frequencies, playedRange, strategyOf } from "../preflop/charts";
import { findChart, gameOfFormat, type ChartMatch } from "../preflop/lookup";
import { classRange, rangeFraction, topFraction, type ClassRange } from "../range";
import { blur, multiply, profitableCalls, scaleRange, type ProfileTuning } from "./model";
import { judgeSize } from "./sizing";
import { qualityOf, type DecisionReview, type MistakeKind, type ReviewOption } from "./types";

export type PreflopKind =
  | "ouverture"
  | "face-limp"
  | "option"
  | "face-ouverture"
  | "face-3bet"
  | "face-4bet";

export interface PreflopSituation {
  kind: PreflopKind;
  raises: number;
  /** Dernier relanceur et premier relanceur (-1 si personne). */
  raiser: number;
  opener: number;
  limpers: number;
  /** Suiveurs depuis la dernière relance. */
  callers: number;
  state: TableState;
  toCall: number;
  /** Tapis effectif en début de main, en bb (antes déduites). */
  depth: number;
  /** Total des antes posées. */
  antes: number;
  facingAllIn: boolean;
}

/** Sous ce tapis, la seule relance raisonnable quand personne n'est entré est le tapis. */
export const PUSH_FOLD_DEPTH = 12;

const nashCache = new Map<string, PushFoldResult>();

/** Équilibre tapis ou passe pour un premier entrant, à tapis égaux. Mis en cache par profondeur arrondie. */
export function nashFor(behind: number, depth: number, antes: number): PushFoldResult {
  const players = Math.max(2, Math.min(9, behind + 1));
  const stack = depth < 8 ? Math.max(1, Math.round(depth * 2) / 2) : Math.round(depth);
  const dead = Math.round(antes * 4) / 4;
  const key = `${players}|${stack}|${dead}`;
  let result = nashCache.get(key);
  if (!result) {
    result = solvePushFold({ stacks: new Array(players).fill(stack), dead, iterations: 160 });
    nashCache.set(key, result);
  }
  return result;
}

const restealCache = new Map<string, RestealResult>();
function restealFor(openId: string, openRange: ClassRange, openSize: number, depth: number, posted: number, dead: number): RestealResult {
  const stack = Math.round(depth);
  const key = `${openId}|${openSize.toFixed(1)}|${stack}|${posted}|${dead.toFixed(1)}`;
  let result = restealCache.get(key);
  if (!result) {
    result = solveResteal({ openRange, openSize, stack, heroPosted: posted, dead, iterations: 240 });
    restealCache.set(key, result);
  }
  return result;
}

const antesOf = (hand: Hand): number =>
  hand.posts.filter((post) => post.kind === "ante").reduce((sum, post) => sum + post.amount, 0);

/** Parcourt le préflop et décrit la situation juste avant chaque action. */
export function preflopSituations(hand: Hand): PreflopSituation[] {
  const state = initialState(hand);
  const antes = antesOf(hand);
  const start = hand.players.map((player, i) =>
    player.stack - hand.posts.filter((post) => post.player === i && post.kind === "ante").reduce((sum, post) => sum + post.amount, 0),
  );
  const list: PreflopSituation[] = [];
  let raises = 0;
  let raiser = -1;
  let opener = -1;
  let limpers = 0;
  let callers = 0;
  for (const action of hand.actions) {
    if (action.street !== "preflop") break;
    const me = action.player;
    const alive = hand.players.flatMap((_, i) => (i !== me && !state.folded[i] ? [i] : []));
    const reference = raiser >= 0 && raiser !== me ? [raiser] : alive;
    const depth = round4(Math.min(start[me], Math.max(0, ...reference.map((i) => start[i]))));
    const price = toCall(state, me);
    const kind: PreflopKind =
      raises === 0
        ? price <= 0.0001
          ? "option"
          : limpers > 0
            ? "face-limp"
            : "ouverture"
        : raises === 1
          ? "face-ouverture"
          : raises === 2
            ? "face-3bet"
            : "face-4bet";
    list.push({
      kind,
      raises,
      raiser,
      opener,
      limpers,
      callers,
      state: { ...state, stacks: [...state.stacks], bets: [...state.bets], invested: [...state.invested], folded: [...state.folded], allIn: [...state.allIn], board: [] },
      toCall: price,
      depth,
      antes,
      facingAllIn: raiser >= 0 && (state.allIn[raiser] || price >= state.stacks[me] - 0.0001),
    });
    applyAction(state, action);
    if (action.type === "raise" || action.type === "bet") {
      raises++;
      raiser = me;
      if (opener < 0) opener = me;
      callers = 0;
    } else if (action.type === "call") {
      if (raises === 0) limpers++;
      else callers++;
    }
  }
  return list;
}

function chartFor(hand: Hand, player: number, s: PreflopSituation): ChartMatch | null {
  const players = hand.players.length;
  const base = { game: gameOfFormat(hand.format), depth: s.depth, players, hero: hand.players[player].position };
  if (s.kind === "ouverture") return findChart({ ...base, situation: "ouverture" });
  if (s.kind === "option" && s.limpers > 0) return players === 2 ? findChart({ ...base, situation: "face-limp" }) : null;
  if (s.kind === "face-ouverture")
    return findChart({ ...base, situation: "face-ouverture", villain: hand.players[s.raiser].position });
  if (s.kind === "face-3bet" && s.opener === player)
    return findChart({ ...base, situation: "face-3bet", villain: hand.players[s.raiser].position });
  return null;
}

const FULL = new Float32Array(CLASS_COUNT).fill(1);
let limpRange: ClassRange | null = null;
const typicalLimp = (): ClassRange =>
  (limpRange ??= (() => {
    const wide = topFraction(0.48);
    const strong = topFraction(0.07);
    return wide.map((weight, id) => weight * (1 - 0.75 * strong[id]));
  })());

/**
 * Range d'un joueur après son action. `previous` est sa range avant d'agir, `ranges` celles des autres.
 */
export function rangeAfter(
  hand: Hand,
  s: PreflopSituation,
  action: HandAction,
  previous: ClassRange,
  ranges: readonly ClassRange[],
  profile: ProfileTuning,
): ClassRange {
  const player = action.player;
  if (action.type === "fold") return previous;
  const match = chartFor(hand, player, s);
  const strategy = match ? strategyOf(match.chart) : null;
  const behind = playersBehind(hand.players[player].position, hand.players.length);
  let range: ClassRange;

  if (action.type === "check") {
    const raising = strategy?.raise ?? topFraction(0.12);
    range = FULL.map((weight, id) => weight - 0.85 * raising[id]);
  } else if (s.kind === "ouverture") {
    if (action.type === "raise")
      range =
        (action.allIn && s.depth <= 22) || !strategy?.raise
          ? nashFor(behind, Math.min(s.depth, 22), s.antes).push[0]
          : strategy.raise;
    else range = strategy?.limp ?? typicalLimp();
  } else if (s.kind === "face-limp" || s.kind === "option") {
    const open = findChart({
      game: gameOfFormat(hand.format),
      depth: s.depth,
      players: hand.players.length,
      hero: hand.players[player].position === "BB" ? "CO" : hand.players[player].position,
      situation: "ouverture",
    });
    range =
      action.type === "raise"
        ? (strategy?.raise ?? scaleRange(open ? strategyOf(open.chart).raise! : topFraction(0.2), 0.75))
        : typicalLimp();
  } else if (s.kind === "face-ouverture") {
    const villain = ranges[s.raiser];
    if (action.type === "raise") {
      if (action.allIn && s.depth <= 30) {
        const posted = s.state.bets[player];
        const dead = round4(s.state.pot - s.state.bets[s.raiser] - posted);
        range = restealFor(`${s.raiser}-${rangeFraction(villain).toFixed(2)}`, villain, s.state.bets[s.raiser], s.depth, posted, dead).shove;
      } else range = strategy?.raise ?? topFraction(0.055);
      if (s.callers > 0) range = scaleRange(range, 0.85);
    } else if (s.facingAllIn) range = profitableCalls(villain, s.toCall, s.state.pot, -0.01);
    else {
      range = strategy?.call ?? multiply(topFraction(0.24), topFraction(0.03).map((weight) => 1 - 0.8 * weight));
      if (s.callers > 0) range = scaleRange(range, 1.1);
    }
  } else {
    const villain = ranges[s.raiser];
    if (s.facingAllIn && action.type === "call") range = multiply(blur(previous, 0.1), profitableCalls(villain, s.toCall, s.state.pot, -0.01));
    else if (s.kind === "face-3bet" && strategy) range = (action.type === "raise" ? strategy.raise : strategy.call) ?? topFraction(0.05);
    else {
      const strong = action.type === "raise" ? topFraction(0.032) : topFraction(0.07);
      range = multiply(previous, strong);
      if (rangeFraction(range) < 0.005) range = strong;
    }
  }
  const scaled = scaleRange(range, profile.width);
  return blur(scaled, action.allIn || s.raises >= 2 ? 0.03 : 0.06);
}

const percent = (value: number): string => `${Math.round(value * 100)} %`;
const bb = (value: number): string => `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} bb`;

const ACTION_VERB: Record<HandAction["type"], string> = {
  fold: "passer",
  check: "checker",
  call: "suivre",
  bet: "miser",
  raise: "relancer",
};

/** Verdict sur une décision préflop du héros. */
export function reviewPreflop(
  hand: Hand,
  actionIndex: number,
  s: PreflopSituation,
  ranges: readonly ClassRange[],
  heroRange: ClassRange,
): DecisionReview {
  const action = hand.actions[actionIndex];
  const hero = action.player;
  const cards = hand.players[hero].cards!;
  const handClass = classOf(cards[0], cards[1]);
  const name = CLASS_NAME[handClass];
  const position = hand.players[hero].position;
  const opponents = hand.players.length - 1 - s.state.folded.filter(Boolean).length;
  const villain = s.raiser >= 0 && s.raiser !== hero ? s.raiser : undefined;
  const base = {
    actionIndex,
    street: "preflop" as const,
    pot: s.state.pot,
    toCall: s.toCall,
    stack: s.depth,
    opponents,
    ...(villain !== undefined ? { villain, villainRange: round(ranges[villain]) } : {}),
    heroRange: round(heroRange),
  };
  const played = (type: HandAction["type"]) => action.type === type;
  const potOdds = s.toCall > 0 ? s.toCall / (s.state.pot + s.toCall) : undefined;
  const chipNote = hand.format === "cash" ? "" : " Calcul en jetons, sans la pression des paliers.";
  const bountyNote = hand.knockout ? " La prime de l'adversaire rend le paiement un peu meilleur si tu le couvres." : "";

  // 1. Face à un tapis : le calcul est direct.
  if (s.facingAllIn && villain !== undefined) {
    const range = ranges[villain];
    const equity = classVsRange(handClass, range);
    const price = s.toCall;
    const ev = equity * (s.state.pot + price) - price;
    const options: ReviewOption[] = [
      { type: "fold", ev: 0, played: played("fold") },
      { type: "call", to: s.state.bets[hero] + price, ev: round4(ev), played: !played("fold"), allIn: true },
    ];
    const evLoss = played("fold") ? Math.max(0, ev) : Math.max(0, -ev);
    const quality = qualityOf(evLoss, s.state.pot);
    const good = quality === "bon" || quality === "correct";
    const numbers = `${name} a environ ${percent(equity)} d'équité contre la range estimée de ${hand.players[villain].name} (${percent(rangeFraction(range))} des mains), pour ${percent(potOdds!)} nécessaires.`;
    return {
      ...base,
      quality,
      method: "calcul",
      confidence: s.callers > 0 || opponents > 2 ? "moyenne" : "haute",
      kind: good ? null : played("fold") ? "fold-trop-serre" : "call-trop-large",
      evLoss: round4(evLoss),
      equity,
      potOdds,
      options,
      headline: played("fold")
        ? good ? "Bon abandon face au tapis" : "Il fallait payer ce tapis"
        : good ? "Bon paiement" : "Tapis payé trop large",
      detail: numbers + chipNote + bountyNote,
    };
  }

  const behind = playersBehind(position, hand.players.length);

  // 2. Tapis court, personne n'est entré : équilibre tapis ou passe.
  if (s.kind === "ouverture" && hand.format !== "cash" && s.depth <= PUSH_FOLD_DEPTH && behind > 0) {
    const nash = nashFor(behind, s.depth, s.antes);
    const ev = nash.pushEv[0][handClass];
    const frequency = nash.push[0][handClass];
    const share = rangeFraction(nash.push[0]);
    const entered = !played("fold");
    // Très court avec du monde derrière, plusieurs joueurs paient souvent : le modèle à un seul payeur est trop optimiste.
    const rough = s.depth < 5 && behind > 2;
    const evLoss = entered ? Math.max(0, -ev) : Math.max(0, ev - (rough ? 0.4 : 0));
    const quality = qualityOf(evLoss, s.state.pot);
    const good = quality === "bon" || quality === "correct";
    const limped = played("call");
    return {
      ...base,
      quality: limped && good ? "correct" : quality,
      method: "nash",
      confidence: limped || rough ? "faible" : "haute",
      kind: good ? null : entered ? "entree-trop-large" : "fold-trop-serre",
      evLoss: round4(evLoss),
      options: [
        { type: "fold", ev: 0, frequency: 1 - frequency, played: !entered },
        { type: "raise", to: s.depth, ev: round4(ev), frequency, played: entered, allIn: true },
      ],
      rangeTag: frequency >= 0.75 ? "dans" : frequency > 0.1 ? "mixte" : "hors",
      headline: entered
        ? good ? (action.allIn ? "Bon tapis" : "Main à jouer, plutôt à tapis") : "Tapis trop large"
        : good ? "Bon abandon" : "Tapis oublié",
      detail: `Avec ${bb(s.depth)} en ${position}, l'équilibre met à tapis ${percent(share)} des mains. ${name} y ${ev >= 0 ? "rapporte" : "perd"} environ ${bb(Math.abs(ev))}.${chipNote}`,
    };
  }

  // 3. Tableaux de référence.
  const match = chartFor(hand, hero, s);
  if (match) {
    const f = frequencies(match.chart, handClass);
    const options = chartOptions(s, action, f, match);
    const chosen = options.find((option) => option.played)!;
    const best = [...options].sort((a, b) => (b.frequency ?? 0) - (a.frequency ?? 0))[0];
    const frequency = chosen.frequency ?? 0;
    const playFraction = rangeFraction(playedRange(match.chart));
    const rank = handPercentile(handClass);
    const entered = !played("fold") && !played("check");
    const playing = 1 - f.fold;
    let evLoss = 0;
    let kind: MistakeKind | null = null;
    if (frequency < 0.2) {
      if (!entered) {
        // Main jouable abandonnée : plus elle est loin au-dessus de la limite, plus c'est cher.
        kind = "fold-trop-serre";
        evLoss = playing * (0.12 + 1.1 * Math.max(0, (playFraction - rank) / playFraction) + 3.5 * Math.max(0, 0.03 - rank) * 33);
      } else if (best.type === "fold" || (best.type === "check" && s.toCall === 0)) {
        kind = "entree-trop-large";
        const invested = Math.max(1, action.amount) / 2.5;
        evLoss = (0.1 + 1.1 * Math.max(0, (rank - playFraction) / Math.max(0.2, 1 - playFraction))) * Math.min(2, Math.max(0.7, invested));
      } else if (played("call")) {
        kind = "trop-passif";
        // Suivre avec une bonne main coûte peu ; avec les toutes meilleures, beaucoup plus.
        evLoss = 0.13 + 45 * Math.max(0, 0.022 - rank);
      } else {
        kind = "ordre";
        evLoss = 0.2;
      }
    }
    const quality = evLoss ? qualityOf(Math.max(evLoss, 0.13), s.state.pot) : "bon";
    const tag = playing >= 0.75 ? "dans" : playing > 0.1 ? "mixte" : "hors";
    const situation =
      s.kind === "ouverture"
        ? `En ${position}, la référence ouvre ${percent(playFraction)} des mains`
        : s.kind === "face-3bet"
          ? `Face à ce 3-bet, la référence continue avec ${percent(playFraction)} des mains`
          : s.kind === "option"
            ? `Après un limp, la référence relance ${percent(playFraction)} des mains`
            : `En ${position} face à une ouverture de ${hand.players[s.raiser].position}, la référence joue ${percent(playFraction)} des mains`;
    const advice =
      (best.frequency ?? 0) >= 0.85
        ? `${name} : ${ACTION_VERB[best.type]}.`
        : `${name} est une main mixte : ${options
            .filter((option) => (option.frequency ?? 0) >= 0.1)
            .map((option) => `${ACTION_VERB[option.type]} ${percent(option.frequency ?? 0)}`)
            .join(", ")}.`;
    const isGood = quality === "bon" || quality === "correct";
    const review: DecisionReview = {
      ...base,
      quality,
      method: "tableau",
      confidence: match.approximate ? "faible" : "moyenne",
      kind: isGood && evLoss === 0 ? null : kind,
      evLoss: round4(evLoss),
      options,
      rangeTag: tag,
      chartId: match.chart.id,
      headline: preflopHeadline(action.type, kind, frequency),
      detail: `${situation}. ${advice}${match.approximate ? " Situation proche d'un tableau, sans correspondre exactement." : ""}`,
      ...(potOdds !== undefined && villain !== undefined ? { potOdds, equity: classVsRange(handClass, ranges[villain]) } : {}),
    };
    return judgeSize(review, hand, s, action, handClass, ranges);
  }

  // 4. Pot déjà relancé plusieurs fois, ou limpeurs : repères simples.
  return judgeSize(reviewWithoutChart(s, action, handClass, ranges, base, potOdds), hand, s, action, handClass, ranges);
}

function chartOptions(
  s: PreflopSituation,
  action: HandAction,
  f: ReturnType<typeof frequencies>,
  match: ChartMatch,
): ReviewOption[] {
  const passive = s.kind === "option" ? "check" : "fold";
  const options: ReviewOption[] = [{ type: passive, frequency: f.fold, played: action.type === passive }];
  const callFrequency = f.call + f.limp;
  if (s.toCall > 0 && (callFrequency > 0 || action.type === "call" || match.chart.call || match.chart.limp))
    options.push({ type: "call", frequency: callFrequency, played: action.type === "call" });
  options.push({
    type: "raise",
    frequency: f.raise + f.allin,
    played: action.type === "raise",
    ...(action.type === "raise" ? { to: action.to, allIn: action.allIn } : {}),
  });
  return options;
}

function preflopHeadline(type: HandAction["type"], kind: MistakeKind | null, frequency: number): string {
  if (!kind) {
    const mixed = frequency < 0.75 ? " (main limite)" : "";
    if (type === "fold") return `Bon abandon${mixed}`;
    if (type === "check") return "Bon check";
    if (type === "call") return `Bon call${mixed}`;
    return `Bonne relance${mixed}`;
  }
  if (kind === "fold-trop-serre") return type === "check" ? "Relance oubliée" : "Main jouable abandonnée";
  if (kind === "entree-trop-large") return type === "call" ? "Call trop large" : "Relance trop large";
  if (kind === "trop-passif") return "Il fallait relancer";
  return "Suivre était préférable";
}

function reviewWithoutChart(
  s: PreflopSituation,
  action: HandAction,
  handClass: number,
  ranges: readonly ClassRange[],
  base: Pick<DecisionReview, "actionIndex" | "street" | "pot" | "toCall" | "stack" | "opponents" | "villain" | "villainRange" | "heroRange">,
  potOdds: number | undefined,
): DecisionReview {
  const name = CLASS_NAME[handClass];
  const rank = handPercentile(handClass);
  const strong = rank <= 0.03;
  const result = (
    evLoss: number,
    kind: MistakeKind | null,
    headline: string,
    detail: string,
    options: ReviewOption[],
  ): DecisionReview => ({
    ...base,
    quality: evLoss ? qualityOf(evLoss, s.state.pot) : "bon",
    method: "estimation",
    confidence: "faible",
    kind,
    evLoss: round4(evLoss),
    options,
    headline,
    detail,
    ...(potOdds !== undefined ? { potOdds } : {}),
  });

  if (s.kind === "option" || s.kind === "face-limp") {
    const isolate = rank <= 0.16;
    const passive = s.kind === "option" ? "check" : "fold";
    const options: ReviewOption[] = [
      { type: passive, frequency: isolate ? 0 : 1, played: action.type === passive },
      ...(s.toCall > 0 ? [{ type: "call" as const, frequency: !isolate && rank <= 0.4 ? 0.5 : 0, played: action.type === "call" }] : []),
      { type: "raise", frequency: isolate ? 1 : 0, played: action.type === "raise" },
    ];
    const players = s.limpers === 1 ? "le limpeur" : "les limpeurs";
    if (isolate && action.type !== "raise")
      return result(0.2 + 6 * Math.max(0, 0.08 - rank), "mise-manquee", `Isole ${players}`, `${name} fait partie des 16 % meilleures mains : relance à 3 bb, plus 1 bb par limpeur.`, options);
    if (action.type === "raise" && rank > 0.4)
      return result(0.4, "bluff-de-trop", "Relance trop large", `${name} est trop faible pour relancer face à ${players} : tu seras souvent payé.`, options);
    if (action.type === "call" && rank > 0.5)
      return result(0.25, "entree-trop-large", "Main trop faible", `${name} rapporte peu dans un pot à plusieurs : passe.`, options);
    return result(0, null, action.type === "raise" ? "Bonne isolation" : "Décision raisonnable", `${name} face à ${players}.`, options);
  }

  // Pot sur-relancé : peu de mains continuent.
  const villain = s.raiser;
  const equity = villain >= 0 ? classVsRange(handClass, ranges[villain]) : 0.5;
  const committed = potOdds !== undefined && equity > potOdds + 0.04;
  const options: ReviewOption[] = [
    { type: "fold", frequency: strong || committed ? 0 : 1, played: action.type === "fold" },
    { type: "call", frequency: strong ? 0.4 : committed ? 1 : 0, played: action.type === "call" },
    { type: "raise", frequency: strong ? 0.6 : 0, played: action.type === "raise" },
  ];
  const detail = `Dans un pot relancé ${s.raises} fois, seules les meilleures mains continuent. ${name} a environ ${percent(equity)} d'équité contre la range estimée.`;
  if (action.type === "fold" && strong)
    return { ...result(1 + 40 * Math.max(0, 0.03 - rank), "fold-trop-serre", "Main trop forte pour passer", detail, options), equity };
  if (action.type !== "fold" && !strong && !committed)
    return { ...result(0.8 + 2 * Math.min(1, rank), action.type === "call" ? "call-trop-large" : "bluff-de-trop", "Pot trop cher pour cette main", detail, options), equity };
  return { ...result(0, null, action.type === "fold" ? "Bon abandon" : "Bonne décision", detail, options), equity };
}

/** Poids arrondis pour le stockage : deux décimales suffisent à l'affichage. */
export const round = (range: ArrayLike<number>): number[] =>
  Array.from({ length: CLASS_COUNT }, (_, id) => Math.round(range[id] * 100) / 100);

/** Range de référence utilisée quand aucune information n'existe (tests et écran Solveur). */
export const defaultRange = (): ClassRange => classRange("22+, A2s+, K7s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 75s+, 65s, ATo+, KTo+, QJo");
