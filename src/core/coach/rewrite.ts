/**
 * Reformulation d'un verdict par un modèle de langage installé sur l'ordinateur.
 * Le modèle ne calcule rien : le moteur fournit les faits, et toute réponse qui invente un chiffre
 * ou une carte est refusée.
 */
import { optionLabel } from "../analysis/postflop";
import type { DecisionReview } from "../analysis/types";
import { cardsLabel } from "../cards";
import { POSITION_LABEL } from "../hand/positions";
import { BOARD_SIZE, STREET_LABEL, type Hand } from "../hand/types";

const number = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 1, useGrouping: false });
const percent = (value: number) => `${Math.round(value * 100)} %`;

/** Les faits, et rien d'autre : c'est tout ce que le modèle reçoit. Les pseudos n'y figurent pas. */
export function factsOf(hand: Hand, review: DecisionReview): string {
  const hero = hand.players[hand.hero];
  const board = hand.board.slice(0, BOARD_SIZE[review.street]);
  const played = review.options.find((option) => option.played);
  const evs = review.options.filter((option) => option.ev !== undefined);
  const best = evs.length ? evs.reduce((top, option) => (option.ev! > top.ev! ? option : top)) : undefined;
  return [
    `Cartes du joueur : ${cardsLabel(hero.cards ?? [])}. Place : ${POSITION_LABEL[hero.position]}.`,
    `Moment : ${STREET_LABEL[review.street]}${board.length ? `, cartes communes ${cardsLabel(board)}` : ""}.`,
    `Pot : ${number(review.pot)} bb. À payer : ${number(review.toCall)} bb. Tapis : ${number(review.stack)} bb.`,
    played && `Choix du joueur : ${optionLabel(played, review.pot)}.`,
    best && !best.played && `Meilleure option : ${optionLabel(best, review.pot)}.`,
    review.equity !== undefined && `Équité du joueur : ${percent(review.equity)}.`,
    review.potOdds && `Équité nécessaire pour payer : ${percent(review.potOdds)}.`,
    review.evLoss > 0.05 && `Perte : ${number(review.evLoss)} bb.`,
    `Verdict : ${review.headline}. ${review.detail}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export const promptFor = (facts: string): string =>
  `Voici les faits d'une décision au poker, calculés par un logiciel.\n\n${facts}\n\nExplique ce verdict au joueur en trois phrases simples, en le tutoyant. Reprends les chiffres tels quels, sans en ajouter.`;

const numbersOf = (text: string): Set<string> => new Set((text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((found) => String(Number(found.replace(",", ".")))));
const cardsOf = (text: string): Set<string> => new Set(text.match(/(?:10|[2-9TJQKAVDR])\s?[♠♥♦♣]/g) ?? []);

/** Garde-fou : longueur raisonnable, en français, sans chiffre ni carte absents des faits. */
export function isFaithful(answer: string, facts: string): boolean {
  const text = answer.trim();
  if (text.length < 30 || text.length > 900) return false;
  const [numbers, cards] = [numbersOf(facts), cardsOf(facts)];
  if ([...numbersOf(text)].some((value) => !numbers.has(value))) return false;
  if ([...cardsOf(text)].some((card) => !cards.has(card))) return false;
  return (text.match(/\b(tu|ta|ton|tes|te|est|une?|le|la|les|de|du|des|pour|pas|avec|sur)\b/gi) ?? []).length >= 4;
}
