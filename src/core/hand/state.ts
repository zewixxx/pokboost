/** Rejoue une main : état de la table avant chaque décision, et étapes pour l'affichage. */
import type { Card } from "../cards";
import { BOARD_SIZE, STREETS, round4, type Hand, type HandAction, type Street } from "./types";

export interface TableState {
  street: Street;
  board: Card[];
  stacks: number[];
  /** Mises de la rue en cours. */
  bets: number[];
  /** Total investi depuis le début de la main. */
  invested: number[];
  folded: boolean[];
  allIn: boolean[];
  /** Pot total, mises de la rue comprises. */
  pot: number;
  /** Plus grosse mise de la rue. */
  currentBet: number;
}

export interface Frame {
  kind: "start" | "action" | "deal" | "end";
  /** Indice de l'action jouée (kind = action), -1 sinon. */
  actionIndex: number;
  state: TableState;
}

const clone = (state: TableState): TableState => ({
  ...state,
  board: [...state.board],
  stacks: [...state.stacks],
  bets: [...state.bets],
  invested: [...state.invested],
  folded: [...state.folded],
  allIn: [...state.allIn],
});

/** Table une fois les antes et les blindes posées. */
export function initialState(hand: Hand): TableState {
  const count = hand.players.length;
  const state: TableState = {
    street: "preflop",
    board: [],
    stacks: hand.players.map((player) => player.stack),
    bets: new Array(count).fill(0),
    invested: new Array(count).fill(0),
    folded: new Array(count).fill(false),
    allIn: new Array(count).fill(false),
    pot: 0,
    currentBet: 0,
  };
  for (const post of hand.posts) {
    state.stacks[post.player] = round4(state.stacks[post.player] - post.amount);
    state.invested[post.player] = round4(state.invested[post.player] + post.amount);
    state.pot = round4(state.pot + post.amount);
    // L'ante va directement au pot : elle ne compte pas comme une mise à payer.
    if (post.kind !== "ante") {
      state.bets[post.player] = round4(state.bets[post.player] + post.amount);
      state.currentBet = Math.max(state.currentBet, state.bets[post.player]);
    }
    if (state.stacks[post.player] <= 0.0001) state.allIn[post.player] = true;
  }
  // Une grosse blinde à court de jetons ne réduit pas la mise à payer.
  if (hand.posts.some((post) => post.kind === "bb")) state.currentBet = Math.max(1, state.currentBet);
  return state;
}

export function applyAction(state: TableState, action: HandAction): void {
  const { player } = action;
  if (action.type === "fold") {
    state.folded[player] = true;
    return;
  }
  state.stacks[player] = round4(state.stacks[player] - action.amount);
  state.invested[player] = round4(state.invested[player] + action.amount);
  state.bets[player] = round4(state.bets[player] + action.amount);
  state.pot = round4(state.pot + action.amount);
  state.currentBet = Math.max(state.currentBet, state.bets[player]);
  if (action.allIn || state.stacks[player] <= 0.0001) state.allIn[player] = true;
}

export function openStreet(state: TableState, street: Street, board: readonly Card[]): void {
  state.street = street;
  state.board = board.slice(0, BOARD_SIZE[street]);
  state.bets.fill(0);
  state.currentBet = 0;
}

/** État de la table juste avant l'action d'indice `actionIndex`. */
export function stateBefore(hand: Hand, actionIndex: number): TableState {
  const state = initialState(hand);
  for (let i = 0; i < actionIndex; i++) {
    const action = hand.actions[i];
    if (action.street !== state.street) openStreet(state, action.street, hand.board);
    applyAction(state, action);
  }
  const target = hand.actions[actionIndex];
  if (target && target.street !== state.street) openStreet(state, target.street, hand.board);
  return state;
}

/** Toutes les étapes à afficher : blindes, actions, cartes communes, fin de main. */
export function buildFrames(hand: Hand): Frame[] {
  const state = initialState(hand);
  const frames: Frame[] = [{ kind: "start", actionIndex: -1, state: clone(state) }];
  hand.actions.forEach((action, index) => {
    if (action.street !== state.street) {
      openStreet(state, action.street, hand.board);
      frames.push({ kind: "deal", actionIndex: -1, state: clone(state) });
    }
    applyAction(state, action);
    frames.push({ kind: "action", actionIndex: index, state: clone(state) });
  });
  // Cartes tombées après un tapis payé : il n'y a plus d'action, mais il faut les montrer.
  for (const street of STREETS.slice(STREETS.indexOf(state.street) + 1)) {
    if (hand.board.length < BOARD_SIZE[street]) break;
    openStreet(state, street, hand.board);
    frames.push({ kind: "deal", actionIndex: -1, state: clone(state) });
  }
  const last = clone(state);
  last.bets.fill(0);
  last.currentBet = 0;
  frames.push({ kind: "end", actionIndex: -1, state: last });
  return frames;
}

/** Ce que le joueur doit encore mettre pour suivre, plafonné à son tapis. */
export function toCall(state: TableState, player: number): number {
  return round4(Math.min(state.stacks[player], Math.max(0, state.currentBet - state.bets[player])));
}

/** Tapis effectif entre un joueur et ses adversaires encore en jeu (bb, avant sa décision). */
export function effectiveStack(state: TableState, player: number): number {
  let best = 0;
  for (let i = 0; i < state.stacks.length; i++)
    if (i !== player && !state.folded[i]) best = Math.max(best, state.stacks[i] + state.bets[i]);
  return Math.min(state.stacks[player] + state.bets[player], best);
}

/** Indices des actions d'un joueur. */
export const decisionsOf = (hand: Hand, player: number): number[] =>
  hand.actions.flatMap((action, index) => (action.player === player ? [index] : []));

/** Adversaires du coup : ceux qui ont joué, autrement qu'en se couchant, tant que le héros était encore là. */
export function rivalsOf(hand: Hand): number[] {
  const out = hand.actions.findIndex((action) => action.player === hand.hero && action.type === "fold");
  const seen = out < 0 ? hand.actions : hand.actions.slice(0, out);
  const active = new Set(seen.filter((action) => action.type !== "fold" && action.player !== hand.hero).map((action) => action.player));
  return hand.players.flatMap((_, i) => (active.has(i) ? [i] : []));
}

/** Vrai si la main est allée jusqu'à l'abattage (au moins deux joueurs non couchés). */
export function reachedShowdown(hand: Hand): boolean {
  const folded = new Set(hand.actions.filter((a) => a.type === "fold").map((a) => a.player));
  return hand.players.length - folded.size >= 2;
}
