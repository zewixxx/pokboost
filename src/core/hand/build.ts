/**
 * Fabrique une `Hand` complète à partir de montants bruts : positions, conversion en bb,
 * tapis, mises non suivies et gains nets. Partagé par tous les lecteurs d'historiques et
 * par le moteur de partie.
 */
import type { Card } from "../cards";
import { positionsFor } from "./positions";
import {
  round4,
  type ActionType,
  type GameFormat,
  type Hand,
  type HandAction,
  type HandPost,
  type RoomId,
  type Street,
} from "./types";

export interface RawPlayer {
  name: string;
  seat: number;
  stack: number;
  cards?: [Card, Card] | null;
  bounty?: number;
}

export interface RawAction {
  name: string;
  street: Street;
  type: ActionType;
  /** call, bet : montant ajouté. raise : total atteint sur la rue. */
  value?: number;
}

export interface RawPost {
  name: string;
  kind: HandPost["kind"];
  amount: number;
}

export interface RawHand {
  id: string;
  room: RoomId;
  format: GameFormat;
  sessionId: string;
  sessionName: string;
  playedAt: string;
  tableSize: number;
  level?: string;
  currency: string;
  smallBlind: number;
  bigBlind: number;
  ante: number;
  buyIn?: number;
  knockout?: boolean;
  prizeCurrency?: string;
  buttonSeat: number;
  hero: string | null;
  players: RawPlayer[];
  posts: RawPost[];
  actions: RawAction[];
  board: Card[];
  collected: Record<string, number>;
  returned: Record<string, number>;
  rake: number;
}

export class HandError extends Error {
  constructor(
    readonly code: "variante" | "incomplete" | "joueurs" | "montants" | "format" | "langue",
    message: string,
    readonly hint: string,
  ) {
    super(message);
  }
}

export function buildHand(raw: RawHand): Hand {
  if (!(raw.bigBlind > 0))
    throw new HandError("format", "Montant de la grosse blinde introuvable", "Réexporte ce fichier depuis la room.");
  const seated = [...raw.players].sort((a, b) => a.seat - b.seat);
  if (seated.length < 2)
    throw new HandError("joueurs", "Moins de deux joueurs lus", "La main est sans doute coupée : réexporte le fichier complet.");
  const indexOf = new Map(seated.map((player, index) => [player.name, index]));
  const find = (name: string): number => {
    const index = indexOf.get(name);
    if (index === undefined)
      throw new HandError(
        "joueurs",
        `Action d'un joueur absent de la table : « ${name} »`,
        "Le fichier a peut-être été modifié à la main : réexporte-le depuis la room.",
      );
    return index;
  };
  const count = seated.length;
  const bb = (value: number): number => round4(value / raw.bigBlind);

  // Le donneur : le siège annoncé, ou à défaut le dernier siège occupé avant lui (bouton mort).
  let button = seated.findIndex((player) => player.seat === raw.buttonSeat);
  const smallBlindPost = raw.posts.find((post) => post.kind === "sb");
  const bigBlindPost = raw.posts.find((post) => post.kind === "bb");
  if (button < 0) {
    const before = seated.filter((player) => player.seat < raw.buttonSeat);
    button = before.length ? seated.indexOf(before[before.length - 1]) : count - 1;
  }

  // Ordre de parole préflop : après la grosse blinde, en tournant par siège.
  const bigBlindIndex = bigBlindPost
    ? find(bigBlindPost.name)
    : (button + (count === 2 ? 1 : 2)) % count;
  const order = Array.from({ length: count }, (_, i) => (bigBlindIndex + 1 + i) % count);
  // Petite blinde absente (bouton mort) : la place existe toujours, simplement vide.
  const names =
    count > 2 && !smallBlindPost
      ? positionsFor(count + 1).filter((position) => position !== "SB")
      : positionsFor(count);
  const positions = new Array(count);
  order.forEach((playerIndex, i) => {
    positions[playerIndex] = names[Math.min(i, names.length - 1)];
  });

  const invested = new Array<number>(count).fill(0);
  const posts: HandPost[] = [];
  const streetTotal = new Array<number>(count).fill(0);
  for (const post of raw.posts) {
    const player = find(post.name);
    const amount = Math.min(post.amount, seated[player].stack - invested[player]);
    invested[player] += amount;
    if (post.kind !== "ante") streetTotal[player] += amount;
    posts.push({ player, kind: post.kind, amount: bb(amount) });
  }

  const actions: HandAction[] = [];
  const folded = new Set<number>();
  const hasChips = (player: number): boolean => seated[player].stack - invested[player] > raw.bigBlind * 0.0005;
  /** Part d'un tapis que plus personne ne pouvait suivre : elle n'est jamais vraiment entrée au pot. */
  const unmatched = new Array<number>(count).fill(0);
  let street: Street = "preflop";
  for (const action of raw.actions) {
    if (action.street !== street) {
      street = action.street;
      streetTotal.fill(0);
    }
    const player = find(action.name);
    let added = 0;
    if (action.type === "raise") added = (action.value ?? 0) - streetTotal[player];
    else if (action.type === "call" || action.type === "bet") added = action.value ?? 0;
    const remaining = seated[player].stack - invested[player];
    if (added < -raw.bigBlind * 0.01)
      throw new HandError("montants", `Relance incohérente de « ${action.name} »`, "Réexporte ce fichier depuis la room.");
    added = Math.max(0, Math.min(added, remaining));
    let type = action.type;
    if (type === "fold") folded.add(player);
    else if (type === "raise" && !seated.some((_, i) => i !== player && !folded.has(i) && hasChips(i))) {
      // Tous les autres sont à tapis : relancer revient à suivre.
      const toMatch = Math.max(...streetTotal) - streetTotal[player];
      if (toMatch > 0 && added > toMatch) {
        unmatched[player] += added - toMatch;
        added = toMatch;
      }
      type = "call";
    }
    invested[player] += added;
    streetTotal[player] += added;
    actions.push({
      player,
      street,
      type,
      amount: bb(added),
      to: bb(streetTotal[player]),
      allIn: type !== "fold" && added > 0 && !hasChips(player),
    });
  }

  const collected = seated.map((player) => raw.collected[player.name] ?? 0);
  const returned = seated.map((player) => raw.returned[player.name] ?? 0);
  // Certaines rooms ne signalent pas la mise non suivie : on la rend à son auteur si les comptes
  // montrent qu'elle manque au pot distribué.
  const totalIn = invested.reduce((sum, value) => sum + value, 0);
  const totalOut =
    collected.reduce((sum, value) => sum + value, 0) +
    returned.reduce((sum, value) => sum + value, 0) +
    raw.rake;
  // Selon la room, cet excédent figure dans la mise rendue ou dans le gain : on le retire de là où il est compté.
  let surplus = totalOut - totalIn;
  unmatched.forEach((value, player) => {
    for (const side of [returned, collected]) {
      const back = Math.max(0, Math.min(side[player], value, surplus));
      side[player] -= back;
      value -= back;
      surplus -= back;
    }
  });
  const missing = totalIn - totalOut;
  if (missing > raw.bigBlind * 0.02 && !returned.some((value) => value > 0)) {
    const ranked = invested.map((value, index) => ({ value, index })).sort((a, b) => b.value - a.value);
    const excess = ranked[0].value - ranked[1].value;
    if (Math.abs(excess - missing) <= raw.bigBlind * 0.02) returned[ranked[0].index] = excess;
  }

  return {
    id: raw.id,
    room: raw.room,
    format: raw.format,
    sessionId: raw.sessionId,
    sessionName: raw.sessionName,
    playedAt: raw.playedAt,
    tableSize: raw.tableSize,
    ...(raw.level ? { level: raw.level } : {}),
    currency: raw.currency,
    bigBlind: raw.bigBlind,
    smallBlind: bb(raw.smallBlind),
    ante: bb(raw.ante),
    ...(raw.buyIn !== undefined ? { buyIn: raw.buyIn } : {}),
    ...(raw.knockout ? { knockout: true } : {}),
    ...(raw.prizeCurrency && raw.prizeCurrency !== "€" ? { prizeCurrency: raw.prizeCurrency } : {}),
    button,
    hero: raw.hero !== null && indexOf.has(raw.hero) ? indexOf.get(raw.hero)! : -1,
    players: seated.map((player, index) => ({
      name: player.name,
      seat: player.seat,
      position: positions[index],
      stack: bb(player.stack),
      cards: player.cards ?? null,
      ...(player.bounty !== undefined ? { bounty: player.bounty } : {}),
    })),
    posts,
    actions,
    board: raw.board,
    collected: collected.map(bb),
    returned: returned.map(bb),
    rake: bb(raw.rake),
    net: invested.map((value, index) => bb(collected[index] + returned[index] - value)),
  };
}

/** Écart entre ce qui est entré au pot et ce qui en est sorti (bb). Proche de zéro si tout est cohérent. */
export function balanceGap(hand: Hand): number {
  return round4(hand.net.reduce((sum, value) => sum + value, 0) + hand.rake);
}
