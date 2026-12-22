/** Modèle d'une main jouée, commun aux historiques importés, aux parties d'entraînement et au rejeu. */
import type { Card } from "../cards";
import type { Position } from "./positions";

export type Street = "preflop" | "flop" | "turn" | "river";
export const STREETS: readonly Street[] = ["preflop", "flop", "turn", "river"];
export const STREET_LABEL: Record<Street, string> = {
  preflop: "Préflop",
  flop: "Flop",
  turn: "Turn",
  river: "River",
};
/** Nombre de cartes communes visibles sur chaque rue. */
export const BOARD_SIZE: Record<Street, number> = { preflop: 0, flop: 3, turn: 4, river: 5 };

export type RoomId = "winamax" | "pokerstars" | "ipoker" | "betclic" | "unibet" | "ggpoker" | "partypoker" | "entrainement" | "exemple";
export const ROOM_LABEL: Record<RoomId, string> = {
  winamax: "Winamax",
  pokerstars: "PokerStars",
  ipoker: "Réseau iPoker",
  betclic: "Betclic",
  unibet: "Unibet",
  ggpoker: "GGPoker",
  partypoker: "PartyPoker",
  entrainement: "Parties d'entraînement",
  exemple: "Mains d'exemple",
};

/** Rooms lues, sous le nom que les joueurs leur donnent : PMU, PartyPoker.fr et Bwin partagent le réseau iPoker. */
export const ROOM_NAMES = "Winamax, PokerStars, PMU, PartyPoker, Bwin, Betclic, Unibet, GGPoker";

export type GameFormat = "cash" | "mtt" | "sng" | "spin";
export const FORMAT_LABEL: Record<GameFormat, string> = {
  cash: "Cash game",
  mtt: "Tournoi",
  sng: "Sit & Go",
  spin: "Expresso / Spin",
};

export type ActionType = "fold" | "check" | "call" | "bet" | "raise";

export interface HandPlayer {
  name: string;
  seat: number;
  position: Position;
  /** Tapis au début de la main, en grosses blindes. */
  stack: number;
  cards: [Card, Card] | null;
  /** Prime (bounty) affichée sur sa tête, dans la devise du droit d'entrée. */
  bounty?: number;
}

export interface HandAction {
  /** Indice du joueur dans `players`. */
  player: number;
  street: Street;
  type: ActionType;
  /** Jetons ajoutés par cette action (bb). */
  amount: number;
  /** Total engagé sur la rue après l'action (bb). */
  to: number;
  allIn: boolean;
}

export interface HandPost {
  player: number;
  kind: "ante" | "sb" | "bb" | "extra";
  amount: number;
}

export interface Hand {
  id: string;
  room: RoomId;
  format: GameFormat;
  /** Tournoi, ou journée de cash game à une même limite. */
  sessionId: string;
  sessionName: string;
  playedAt: string;
  /** Nombre de sièges de la table (6-max, 9-max…). */
  tableSize: number;
  level?: string;
  /** « € », « $ » ou vide pour des jetons de tournoi. */
  currency: string;
  /** Grosse blinde dans l'unité d'origine ; tous les autres montants sont en bb. */
  bigBlind: number;
  smallBlind: number;
  ante: number;
  /** Droit d'entrée du tournoi, en devise. */
  buyIn?: number;
  knockout?: boolean;
  /** Devise du droit d'entrée et des primes, si ce n'est pas l'euro. */
  prizeCurrency?: string;
  /** Indice du donneur dans `players`. */
  button: number;
  /** Indice du héros, -1 s'il n'a pas reçu de cartes. */
  hero: number;
  /** Triés par numéro de siège. */
  players: HandPlayer[];
  posts: HandPost[];
  actions: HandAction[];
  board: Card[];
  collected: number[];
  /** Mises non suivies rendues à leur auteur. */
  returned: number[];
  rake: number;
  /** Gain net de chaque joueur (bb). */
  net: number[];
}

/** Résultat d'un tournoi, lu dans un fichier résumé ou saisi à la main. */
export interface TournamentResult {
  sessionId: string;
  room: RoomId;
  name: string;
  format: GameFormat;
  buyIn: number;
  /** Nombre d'inscrits (0 si inconnu). */
  entrants: number;
  place: number;
  prize: number;
  bounties: number;
  currency: string;
  startedAt?: string;
}

export const round4 = (value: number): number => Math.round(value * 10000) / 10000;
