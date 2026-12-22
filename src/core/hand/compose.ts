/**
 * Écriture courte d'une main, pour les exemples des cours et les tests :
 * « BTN r2.5, BB c | Ks7d2c: BB x, BTN b1.8, BB c | 9h: BB x, BTN x | 3s: BB b4, BTN f ».
 * r = relance à (total), b = mise de (ajout), c = suivre, x = check, f = passer, « ai » = tapis.
 * Avant le flop, les joueurs sautés se couchent d'eux-mêmes. Tous les montants sont en bb.
 */
import { parseCards, type Card } from "../cards";
import { buildHand, type RawAction, type RawPost } from "./build";
import { positionsFor, type Position } from "./positions";
import { settle, uncalledBet } from "./pots";
import { round4, type GameFormat, type Hand, type RoomId, type Street } from "./types";

export interface ComposeInput {
  id: string;
  line: string;
  hero: Position;
  /** Cartes par position ; celles du héros sont obligatoires. */
  cards: Partial<Record<Position, string>>;
  players?: number;
  /** Tapis en bb : le même pour tous, ou par position. */
  stack?: number | (Partial<Record<Position, number>> & { others?: number });
  ante?: number;
  format?: GameFormat;
  room?: RoomId;
  names?: Partial<Record<Position, string>>;
  sessionId?: string;
  sessionName?: string;
  playedAt?: string;
}

const STREET_AT: Street[] = ["preflop", "flop", "turn", "river"];

export function composeHand(input: ComposeInput): Hand {
  const count = input.players ?? 6;
  const positions = positionsFor(count);
  const stackOf = (position: Position): number =>
    typeof input.stack === "object" ? (input.stack[position] ?? input.stack.others ?? 100) : (input.stack ?? 100);
  const nameOf = (position: Position): string => input.names?.[position] ?? (position === input.hero ? "Héros" : position);
  const buttonSeat = count === 2 ? 1 : positions.indexOf("BTN") + 1;

  const ante = input.ante ?? 0;
  const invested = new Map<Position, number>(positions.map((p) => [p, 0]));
  const street = new Map<Position, number>(positions.map((p) => [p, 0]));
  const folded = new Set<Position>();
  const posts: RawPost[] = [];
  const post = (position: Position, kind: RawPost["kind"], amount: number) => {
    const value = Math.min(amount, stackOf(position) - invested.get(position)!);
    posts.push({ name: nameOf(position), kind, amount: value });
    invested.set(position, invested.get(position)! + value);
    if (kind !== "ante") street.set(position, street.get(position)! + value);
  };
  if (ante) for (const position of positions) post(position, "ante", ante);
  post(count === 2 ? "BTN" : "SB", "sb", 0.5);
  post("BB", "bb", 1);

  const board: Card[] = [];
  const actions: RawAction[] = [];
  let current = 1;
  input.line.split("|").forEach((part, streetIndex) => {
    let text = part.trim();
    if (streetIndex > 0) {
      const [cards, rest = ""] = text.split(":");
      board.push(...parseCards(cards.trim()));
      text = rest.trim();
      street.forEach((_, p) => street.set(p, 0));
      current = 0;
    }
    const name = STREET_AT[streetIndex];
    let cursor = 0;
    for (const token of text.split(",").map((t) => t.trim()).filter(Boolean)) {
      const [who, move] = token.split(/\s+/) as [Position, string];
      if (!positions.includes(who)) throw new Error(`Position inconnue : ${token}`);
      if (name === "preflop") {
        // Les joueurs sautés passent.
        for (let guard = 0; guard < count * 2 && positions[cursor % count] !== who; guard++, cursor++) {
          const skipped = positions[cursor % count];
          if (!folded.has(skipped)) {
            folded.add(skipped);
            actions.push({ name: nameOf(skipped), street: name, type: "fold" });
          }
        }
        cursor++;
      }
      const left = stackOf(who) - invested.get(who)!;
      const already = street.get(who)!;
      const pay = (amount: number) => {
        const value = Math.min(left, amount);
        invested.set(who, round4(invested.get(who)! + value));
        street.set(who, round4(already + value));
        return value;
      };
      const actor = nameOf(who);
      const code = move[0];
      const value = move.slice(1);
      if (move === "ai") {
        const added = pay(left);
        const to = already + added;
        if (to <= current + 1e-9) actions.push({ name: actor, street: name, type: "call", value: added });
        else if (current > 0) actions.push({ name: actor, street: name, type: "raise", value: to });
        else actions.push({ name: actor, street: name, type: "bet", value: added });
        current = Math.max(current, to);
      } else if (code === "f") {
        folded.add(who);
        actions.push({ name: actor, street: name, type: "fold" });
      } else if (code === "x") actions.push({ name: actor, street: name, type: "check" });
      else if (code === "c") actions.push({ name: actor, street: name, type: "call", value: pay(current - already) });
      else if (code === "b") {
        const added = pay(Number(value));
        actions.push({ name: actor, street: name, type: "bet", value: added });
        current = added;
      } else if (code === "r") {
        const added = pay(Number(value) - already);
        current = already + added;
        actions.push({ name: actor, street: name, type: "raise", value: current });
      } else throw new Error(`Action inconnue : ${token}`);
    }
    // Avant le flop, ceux qui n'ont jamais parlé derrière la dernière action passent aussi.
    if (name === "preflop")
      for (const position of positions)
        if (!folded.has(position) && street.get(position)! < current - 1e-9 && invested.get(position)! < stackOf(position) - 1e-9) {
          folded.add(position);
          actions.push({ name: nameOf(position), street: name, type: "fold" });
        }
  });

  const amounts = positions.map((p) => invested.get(p)!);
  const uncalled = uncalledBet(amounts);
  const returned: Record<string, number> = {};
  if (uncalled) {
    returned[nameOf(positions[uncalled.player])] = uncalled.amount;
    amounts[uncalled.player] = round4(amounts[uncalled.player] - uncalled.amount);
  }
  const cards = positions.map((p): [Card, Card] | null => {
    const parsed = input.cards[p] ? parseCards(input.cards[p]!) : [];
    return parsed.length === 2 ? [parsed[0], parsed[1]] : null;
  });
  const won = settle(amounts, positions.map((p) => folded.has(p)), cards, board);
  return buildHand({
    id: input.id,
    room: input.room ?? "exemple",
    format: input.format ?? "cash",
    sessionId: input.sessionId ?? "exemple",
    sessionName: input.sessionName ?? "Exemple",
    playedAt: input.playedAt ?? "2026-01-01T12:00:00.000Z",
    tableSize: count,
    currency: "",
    smallBlind: 0.5,
    bigBlind: 1,
    ante,
    buttonSeat,
    hero: nameOf(input.hero),
    players: positions.map((position, i) => ({ name: nameOf(position), seat: i + 1, stack: stackOf(position), cards: cards[i] })),
    posts,
    actions,
    board,
    collected: Object.fromEntries(positions.map((p, i) => [nameOf(p), won[i]])),
    returned,
    rake: 0,
  });
}
