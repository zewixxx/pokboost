/**
 * Taille des relances avant le flop.
 *
 * Les tableaux de référence disent quelles mains relancer, pas combien. Ici, on compare la taille
 * choisie à la taille usuelle, et on calcule ce que rapporte vraiment un tapis démesuré.
 */
import { CLASS_COMBOS, CLASS_COUNT } from "../combos";
import { classVsRange } from "../equity/matrix";
import { hasPosition } from "../hand/positions";
import type { Hand, HandAction } from "../hand/types";
import { fullClassRange, topFraction, type ClassRange } from "../range";
import { multiply, profitableCalls } from "./model";
import type { PreflopSituation } from "./preflop";
import { qualityOf, type DecisionReview } from "./types";

const bb = (value: number): string => `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} bb`;

/** Total usuel d'une relance dans cette situation, en bb. */
export function usualRaise(hand: Hand, s: PreflopSituation, player: number): number {
  const { players, format } = hand;
  const me = players[player].position;
  if (s.raises === 0) {
    if (s.limpers > 0) return 3 + s.limpers;
    if (players.length > 2 && me === "SB") return format === "cash" ? 3 : 2.8;
    return format === "cash" ? 2.5 : players.length === 2 || format === "spin" ? 2 : 2.2;
  }
  const bet = s.state.bets[s.raiser];
  const inPosition = hasPosition(me, players[s.raiser].position, players.length);
  if (s.raises === 1) return bet * (inPosition ? 3 : 4) + s.callers * bet;
  return bet * (inPosition ? 2.2 : 2.4) + s.callers * bet;
}

/**
 * Ce que rapporte un tapis immédiat, en bb : on gagne le pot si tout le monde passe, sinon on joue
 * son équité contre les mains qui paient. Les paiements à plusieurs, rares, sont ignorés.
 */
export function shoveEv(s: PreflopSituation, player: number, handClass: number, ranges: readonly ClassRange[]): number {
  const { pot, bets, stacks, folded, allIn } = s.state;
  const to = bets[player] + stacks[player];
  // Plus le tapis est profond, plus il annonce une main forte, et moins on le paie.
  const perceived = topFraction(Math.min(0.35, Math.max(0.06, 5 / s.depth)));
  const any = fullClassRange();
  let nobody = 1;
  let ev = 0;
  for (let i = 1; i < stacks.length; i++) {
    const other = (player + i) % stacks.length;
    if (folded[other] || allIn[other]) continue;
    const matched = Math.min(to, bets[other] + stacks[other]);
    const price = matched - bets[other];
    const risk = matched - bets[player];
    const prior = other === s.raiser ? ranges[other] : any;
    const calling = multiply(prior, profitableCalls(perceived, price, pot + risk, -0.01));
    let held = 0;
    let called = 0;
    for (let id = 0; id < CLASS_COUNT; id++) {
      held += prior[id] * CLASS_COMBOS[id];
      called += calling[id] * CLASS_COMBOS[id];
    }
    const pays = held > 0 ? called / held : 0;
    if (pays > 0) ev += nobody * pays * (classVsRange(handClass, calling) * (pot + risk + price) - risk);
    nobody *= 1 - pays;
  }
  return ev + nobody * pot;
}

/** Un tapis est un coup habituel ici : petit tapis, sur-relance à tapis moyen, ou pot déjà sur-relancé. */
const usualShove = (s: PreflopSituation): boolean => s.depth <= 25 || (s.raises === 1 && s.depth <= 40) || s.raises >= 2;

/** Reprend un verdict de relance quand la taille change la donne : tapis démesuré, relance trop grosse ou trop petite. */
export function judgeSize(review: DecisionReview, hand: Hand, s: PreflopSituation, action: HandAction, handClass: number, ranges: readonly ClassRange[]): DecisionReview {
  if (action.type !== "raise") return review;
  const usual = Math.round(usualRaise(hand, s, action.player) * 10) / 10;
  const ratio = action.to / usual;
  const goodHand = review.kind === null;
  let loss: number;
  let headline: string;
  let reason: string;

  if (action.allIn) {
    // Le tapis à peine plus gros qu'une relance normale n'est pas un choix de taille.
    if (ratio <= 1.6) return review;
    const ev = shoveEv(s, action.player, handClass, ranges);
    if (usualShove(s) && ev >= 0) return goodHand ? review : { ...review, evLoss: Math.min(review.evLoss, 0.13), quality: "correct" };
    loss = Math.max(goodHand ? 0.3 : review.evLoss, -ev);
    headline = goodHand ? "Bonne main, tapis démesuré" : "Tapis trop large";
    reason =
      ev < 0
        ? `Un tapis de ${bb(action.to)} n'est payé que par des mains qui te dominent : il perd environ ${bb(-ev)} en moyenne.`
        : `Un tapis de ${bb(action.to)} fait passer presque toutes les mains moins bonnes que la tienne.`;
    if (goodHand) reason += ` Relancer à ${bb(usual)} suffit.`;
  } else if (ratio > 1.6) {
    loss = Math.min(2.5, (s.raises ? 0.04 : 0.06) * (action.to - usual)) + (goodHand ? 0 : review.evLoss);
    headline = goodHand ? "Bonne main, relance trop grosse" : review.headline;
    reason = `La taille usuelle est d'environ ${bb(usual)} : à ${bb(action.to)}, tu risques bien plus pour gagner le même pot.`;
  } else if (ratio < 0.68) {
    loss = 0.15 + (goodHand ? 0 : review.evLoss);
    headline = goodHand ? "Bonne main, relance trop petite" : review.headline;
    reason = `La taille usuelle est d'environ ${bb(usual)} : à ${bb(action.to)}, tu laisses un très bon prix pour te suivre.`;
  } else return review;

  const [played, rest] = [review.options.find((option) => option.played), review.options.filter((option) => !option.played)];
  return {
    ...review,
    evLoss: Math.round(loss * 10_000) / 10_000,
    quality: qualityOf(Math.max(loss, 0.13), s.state.pot),
    kind: review.kind ?? "taille",
    // Le tapis est chiffré contre des ranges de paiement estimées : ce n'est plus un simple tableau.
    ...(action.allIn ? { method: "estimation" as const } : {}),
    headline,
    detail: `${review.detail} ${reason}`,
    options: [
      ...rest,
      ...(goodHand ? [{ type: "raise" as const, to: usual, frequency: played?.frequency, played: false }] : []),
      { ...played, type: "raise" as const, to: action.to, allIn: action.allIn, frequency: 0, played: true },
    ],
  };
}
