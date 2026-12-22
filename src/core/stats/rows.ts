/** Résumé compact d'une main, vue du héros : suffit aux listes, aux filtres et aux statistiques. */
import { cardsToString } from "../cards";
import { classOf } from "../combos";
import type { Position } from "../hand/positions";
import { reachedShowdown, rivalsOf } from "../hand/state";
import { round4, type GameFormat, type Hand, type RoomId, type Street } from "../hand/types";
import { allInEv } from "./allInEv";
import { COUNTERS, countersFor, type Counter, type Counters } from "./facts";

export interface HandRow {
  id: string;
  sessionId: string;
  sessionName: string;
  room: RoomId;
  format: GameFormat;
  playedAt: string;
  players: number;
  position: Position;
  /** Tapis du héros en début de main (bb). */
  stack: number;
  /** « AhKd », ou vide si inconnu. */
  cards: string;
  handClass: number;
  board: string;
  /** Résultat réel, et résultat corrigé de la chance des tapis (bb). */
  net: number;
  ev: number;
  pot: number;
  lastStreet: Street;
  allIn: boolean;
  showdown: boolean;
  /** Valeur de la grosse blinde en devise (cash game). */
  bigBlind: number;
  currency: string;
  /** Pseudos des adversaires qui ont disputé le coup. */
  rivals: string[];
  counters: Uint8Array;
}

export const packCounters = (counters: Counters): Uint8Array => Uint8Array.from(COUNTERS, (key) => counters[key]);

const INDEX = Object.fromEntries(COUNTERS.map((key, index) => [key, index])) as Record<Counter, number>;
export const counterOf = (row: HandRow, key: Counter): number => row.counters[INDEX[key]];

export function sumCounters(list: Iterable<ArrayLike<number>>): Counters {
  // Additionner dans un tableau, puis nommer : bien plus rapide sur des dizaines de milliers de mains.
  const sums = new Float64Array(COUNTERS.length);
  for (const counters of list) for (let i = 0; i < sums.length; i++) sums[i] += counters[i];
  return Object.fromEntries(COUNTERS.map((key, i) => [key, sums[i]])) as Counters;
}

export function rowOf(hand: Hand): HandRow | null {
  const hero = hand.hero;
  if (hero < 0) return null;
  const player = hand.players[hero];
  const counters = countersFor(hand, hero);
  const heroActions = hand.actions.filter((action) => action.player === hero);
  const last = heroActions[heroActions.length - 1];
  const folded = last?.type === "fold";
  const lastStreet: Street =
    folded || hand.board.length < 3 ? (last?.street ?? "preflop") : hand.board.length === 3 ? "flop" : hand.board.length === 4 ? "turn" : "river";
  const net = hand.net[hero];
  return {
    id: hand.id,
    sessionId: hand.sessionId,
    sessionName: hand.sessionName,
    room: hand.room,
    format: hand.format,
    playedAt: hand.playedAt,
    players: hand.players.length,
    position: player.position,
    stack: player.stack,
    cards: player.cards ? cardsToString(player.cards) : "",
    handClass: player.cards ? classOf(...player.cards) : -1,
    board: cardsToString(hand.board),
    net,
    ev: allInEv(hand, hero) ?? net,
    pot: round4(hand.collected.reduce((sum, value) => sum + value, 0) + hand.rake),
    lastStreet,
    allIn: counters.allIn > 0,
    showdown: !folded && reachedShowdown(hand),
    bigBlind: hand.format === "cash" ? hand.bigBlind : 0,
    currency: hand.currency,
    rivals: rivalsOf(hand).map((i) => hand.players[i].name),
    counters: packCounters(counters),
  };
}
