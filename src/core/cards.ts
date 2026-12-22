/**
 * Cartes : un entier de 0 à 51, `rang * 4 + couleur`.
 * Rang 0 = 2 … 12 = As. Couleurs dans l'ordre pique, cœur, carreau, trèfle.
 */
export type Card = number;

export const RANKS = "23456789TJQKA";
export const SUITS = "shdc";

export type Rank = number;
export type Suit = number;

export const SUIT_SYMBOL = ["♠", "♥", "♦", "♣"] as const;
export const SUIT_NAME = ["pique", "cœur", "carreau", "trèfle"] as const;
const RANK_NAME = [
  "deux",
  "trois",
  "quatre",
  "cinq",
  "six",
  "sept",
  "huit",
  "neuf",
  "dix",
  "valet",
  "dame",
  "roi",
  "as",
] as const;

export const rankOf = (card: Card): Rank => card >> 2;
export const suitOf = (card: Card): Suit => card & 3;
export const makeCard = (rank: Rank, suit: Suit): Card => rank * 4 + suit;

/** « Ah » → entier. Retourne -1 si la notation est invalide. */
export function parseCard(text: string): Card {
  if (text.length < 2) return -1;
  // « 10h » est toléré en plus de « Th ».
  const normalized = text.startsWith("10") ? `T${text.slice(2)}` : text;
  if (normalized.length !== 2) return -1;
  const rank = RANKS.indexOf(normalized[0].toUpperCase());
  const suit = SUITS.indexOf(normalized[1].toLowerCase());
  return rank < 0 || suit < 0 ? -1 : makeCard(rank, suit);
}

export const cardToString = (card: Card): string => RANKS[rankOf(card)] + SUITS[suitOf(card)];

/** « As de pique », pour les lecteurs d'écran. */
export const cardName = (card: Card): string =>
  `${RANK_NAME[rankOf(card)]} de ${SUIT_NAME[suitOf(card)]}`;

/** Lit une suite de cartes collées ou séparées : « AhKd », « Ah Kd », « Ah,Kd ». */
export function parseCards(text: string): Card[] {
  const cleaned = text.replace(/10(?=[shdc])/gi, "T").replace(/[^0-9a-z]/gi, "");
  const cards: Card[] = [];
  for (let i = 0; i + 1 < cleaned.length; i += 2) {
    const card = parseCard(cleaned.slice(i, i + 2));
    if (card < 0) return [];
    cards.push(card);
  }
  return cards;
}

export const cardsToString = (cards: readonly Card[]): string => cards.map(cardToString).join("");

/** « A♥10♦ », pour les phrases lues à l'écran : le dix s'écrit comme sur la carte. */
export const cardsLabel = (cards: readonly Card[]): string => cards.map((card) => (rankOf(card) === 8 ? "10" : RANKS[rankOf(card)]) + SUIT_SYMBOL[suitOf(card)]).join("");

/** Jeu de 52 cartes, moins celles déjà connues. */
export function deckWithout(dead: Iterable<Card>): Card[] {
  const used = new Uint8Array(52);
  for (const card of dead) if (card >= 0) used[card] = 1;
  const deck: Card[] = [];
  for (let card = 0; card < 52; card++) if (!used[card]) deck.push(card);
  return deck;
}
