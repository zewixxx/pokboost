/** Reposer une vraie décision : les options proposées, et la note d'une réponse avec les mêmes règles que l'analyse. */
import { compareOptions, optionLabel } from "../analysis/postflop";
import { isMistake, qualityOf, type DecisionReview, type ReviewOption } from "../analysis/types";
import type { Verdict } from "./preflop";

export const playedOption = (review: DecisionReview): ReviewOption | undefined => review.options.find((option) => option.played);

/** Meilleure option : la plus rentable, ou la plus fréquente quand seul un tableau est connu. */
export function bestOption({ options }: DecisionReview): ReviewOption {
  const value = (option: ReviewOption) => option.ev ?? option.frequency ?? -Infinity;
  const known = options.filter((option) => option.ev !== undefined);
  return [...(known.length ? known : options)].sort((a, b) => value(b) - value(a))[0];
}

/**
 * Nom d'une option dans la question. Avant le flop, la taille de la relance n'apparaît que s'il faut choisir
 * entre deux tailles : sinon elle trahirait ce qui a été joué, seule action dont on connaît le montant.
 */
export function questionLabel(review: DecisionReview, option: ReviewOption): string {
  const onlyRaise = review.street === "preflop" && option.type === "raise" && !option.allIn && review.options.filter(({ type }) => type === "raise").length === 1;
  return onlyRaise ? "relancer" : optionLabel(option, review.pot);
}

/** Options proposées, dans un ordre qui ne trahit rien : passer, checker, suivre, puis miser du moins au plus. */
export function questionOptions(review: DecisionReview): ReviewOption[] {
  const kept = new Map<string, ReviewOption>();
  // Deux tailles qui s'affichent pareil ne font qu'une réponse.
  for (const option of review.options) {
    const label = questionLabel(review, option);
    if (!kept.has(label) || option.played) kept.set(label, option);
  }
  const rank = ({ type, to = 0, allIn }: ReviewOption) => (type === "fold" ? -3 : type === "check" ? -2 : type === "call" ? -1 : allIn ? Infinity : to);
  return [...kept.values()].sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)));
}

export function gradeAnswer(review: DecisionReview, option: ReviewOption): { verdict: Verdict; best: ReviewOption } {
  const best = bestOption(review);
  // Refaire l'erreur relevée par l'analyse est toujours faux, même quand l'écart est mince.
  if (option.played && isMistake(review.quality)) return { verdict: "faux", best };
  if (best.ev === undefined) {
    const frequency = option.frequency ?? 0;
    return { verdict: frequency >= (best.frequency ?? 0) - 0.15 ? "juste" : frequency >= 0.2 ? "accepte" : "faux", best };
  }
  const { street, pot, toCall, opponents, equity = 0, method } = review;
  // Avant le flop, l'EV est un calcul direct ; ensuite, une estimation garde sa marge d'erreur.
  const { loss } = compareOptions(option, best, { street, pot, toCall, opponents, equity, solved: street === "preflop" || method === "solveur" });
  const quality = qualityOf(loss, pot);
  return { verdict: isMistake(quality) ? "faux" : quality === "bon" ? "juste" : "accepte", best };
}

/** Une erreur se rejoue si la bonne réponse se distingue de ce qui a été joué. */
export function replayable(review: DecisionReview): boolean {
  const played = playedOption(review);
  return played !== undefined && isMistake(review.quality) && questionLabel(review, bestOption(review)) !== questionLabel(review, played);
}

const commits = ({ type }: ReviewOption): boolean => type !== "fold" && type !== "check";

/**
 * Un bon coup mérite d'être glissé dans une série s'il est net : le choix contraire (s'engager, ou non) aurait été
 * une erreur. Quand toutes les réponses se valent, la question n'apprend rien.
 */
export function clearCut(review: DecisionReview): boolean {
  const played = playedOption(review);
  if (!played || review.quality !== "bon" || gradeAnswer(review, played).verdict !== "juste") return false;
  const contrary = review.options.filter((option) => commits(option) !== commits(played));
  return contrary.length > 0 && contrary.every((option) => gradeAnswer(review, option).verdict === "faux");
}
