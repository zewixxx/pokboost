/** Tirages d'une main : couleur, quinte, et cartes qui améliorent (« outs »). */
import { rankOf, suitOf, type Card } from "./cards";
import { HAND_CATEGORY, categoryOf, evaluate } from "./evaluator";

export interface Draws {
  flushDraw: boolean;
  /** Tirage couleur avec trois cartes au flop : il en faut encore deux. */
  backdoorFlush: boolean;
  openEnded: boolean;
  gutshot: boolean;
  /** Cartes plus hautes que tout le board, quand on n'a pas de paire. */
  overcards: number;
}

/** Rangs (0 à 12) qui complètent une quinte avec la main, hors quinte déjà faite. */
function straightOuts(ranks: ReadonlySet<number>): number[] {
  const has = (rank: number) => ranks.has(rank === -1 ? 12 : rank);
  const isStraight = (extra: number) => {
    for (let low = -1; low <= 8; low++) {
      let count = 0;
      for (let i = 0; i < 5; i++) if (has(low + i) || low + i === extra || (low + i === -1 && extra === 12)) count++;
      if (count === 5) return true;
    }
    return false;
  };
  if (isStraight(-9)) return [];
  const outs: number[] = [];
  for (let rank = 0; rank < 13; rank++) if (!ranks.has(rank) && isStraight(rank)) outs.push(rank);
  return outs;
}

export function drawsOf(cards: readonly [Card, Card], board: readonly Card[]): Draws {
  const none: Draws = { flushDraw: false, backdoorFlush: false, openEnded: false, gutshot: false, overcards: 0 };
  if (board.length < 3 || board.length > 4) return none;
  const all = [...cards, ...board];
  const category = categoryOf(evaluate(all));
  let flushDraw = false;
  let backdoorFlush = false;
  if (category < HAND_CATEGORY.flush)
    for (let suit = 0; suit < 4; suit++) {
      const mine = cards.filter((card) => suitOf(card) === suit).length;
      const count = all.filter((card) => suitOf(card) === suit).length;
      if (mine > 0 && count === 4) flushDraw = true;
      if (mine === 2 && count === 3 && board.length === 3) backdoorFlush = true;
    }
  let openEnded = false;
  let gutshot = false;
  if (category < HAND_CATEGORY.straight) {
    const outs = straightOuts(new Set(all.map(rankOf)));
    // Un tirage déjà présent sur le board ne nous appartient pas.
    const shared = new Set(straightOuts(new Set(board.map(rankOf))));
    const mine = outs.filter((rank) => !shared.has(rank));
    openEnded = mine.length >= 2;
    gutshot = mine.length === 1;
  }
  const top = Math.max(...board.map(rankOf));
  const overcards =
    category === HAND_CATEGORY.highCard ? cards.filter((card) => rankOf(card) > top).length : 0;
  return { flushDraw, backdoorFlush, openEnded, gutshot, overcards };
}

/** Cartes du paquet qui font passer la main dans une catégorie supérieure grâce à nos cartes. */
export function outsOf(cards: readonly [Card, Card], board: readonly Card[]): Card[] {
  const used = new Set([...cards, ...board]);
  const now = categoryOf(evaluate([...cards, ...board]));
  const outs: Card[] = [];
  for (let card = 0; card < 52; card++) {
    if (used.has(card)) continue;
    const next = [...board, card];
    const improved = categoryOf(evaluate([...cards, ...next]));
    if (improved <= now) continue;
    // Le board seul ne doit pas progresser autant : sinon tout le monde en profite.
    const boardOnly = next.length === 5 ? categoryOf(evaluate(next)) : boardCategory(next);
    const boardBefore = boardCategory(board);
    if (boardOnly > boardBefore && improved - now <= boardOnly - boardBefore) continue;
    outs.push(card);
  }
  return outs;
}

/** Catégorie que forment les seules cartes communes (paire, double paire, brelan…). */
function boardCategory(board: readonly Card[]): number {
  const counts = new Map<number, number>();
  for (const card of board) counts.set(rankOf(card), (counts.get(rankOf(card)) ?? 0) + 1);
  const sorted = [...counts.values()].sort((a, b) => b - a);
  if (sorted[0] === 4) return HAND_CATEGORY.quads;
  if (sorted[0] === 3) return HAND_CATEGORY.trips;
  if (sorted[0] === 2) return sorted[1] === 2 ? HAND_CATEGORY.twoPair : HAND_CATEGORY.pair;
  return HAND_CATEGORY.highCard;
}

/** Description courte : « tirage couleur et ventral », ou chaîne vide. */
export function describeDraws(draws: Draws): string {
  const parts: string[] = [];
  if (draws.flushDraw) parts.push("tirage couleur");
  if (draws.openEnded) parts.push("tirage quinte à 8 outs");
  else if (draws.gutshot) parts.push("tirage ventral");
  if (!parts.length && draws.overcards === 2) parts.push("deux cartes au-dessus du board");
  return parts.join(" et ");
}
