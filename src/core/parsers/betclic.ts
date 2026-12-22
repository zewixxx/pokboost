/**
 * Betclic, depuis son nouveau logiciel (fin 2024) : des lignes « Clé: valeur », les sièges, puis une ligne par action
 * précédée de l'heure. Les mains plus anciennes, jouées sur le réseau iPoker, sont lues par ipoker.ts.
 */
import { parseCards } from "../cards";
import { HandError, type RawHand } from "../hand/build";
import type { GameFormat, Hand, Street, TournamentResult } from "../hand/types";
import {
  currencyOf,
  dayKey,
  emptyOutput,
  finishHand,
  holeCards,
  likelyTableSize,
  normalize,
  onlyHoldem,
  parseAmount,
  parseDate,
  readHands,
  stakeName,
  sumAmounts,
  withBounties,
  type ParseOutput,
} from "./common";

export const isBetclic = (text: string): boolean => /\*\*\* HEADER \*\*\*\s*\n\s*Site:\s*Betclic/i.test(text.slice(0, 4000));

const MONEY = "([€$£]?\\d[\\d.,]*)(?: ?[€$£])?";
const TIME = "^(?:\\d{1,2}:\\d{2}:\\d{2} - )?";
const RE = {
  seat: /^Seat (\d+): (.+) \(([€$£]?[\d.,]*\d)(?: ?[€$£])?(?:, ([€$£]?[\d.,]*\d)(?: ?[€$£])? bounty)?\)(?:\s*\[([^\]]*)\])?/,
  action: /^\d{1,2}:\d{2}:\d{2} - (.+): (Posts|Folds|Checks|Calls|Bets|Raises to)\b ?(.*)$/,
  cards: /^(.+): \[([^\]]+)\]$/,
  shows: new RegExp(`${TIME}(.+?) shows \\[([^\\]]+)\\]`),
  wins: new RegExp(`${TIME}(.+?) wins (?:the )?(?:main|side|\\d+(?:st|nd|rd|th) side) pot of ${MONEY}`),
  bounty: new RegExp(`${TIME}(.+?) wins ${MONEY} for eliminating `),
  finished: new RegExp(`${TIME}(.+?) finished (\\d+)(?:st|nd|rd|th)(?: and wins ${MONEY})?`),
};

function readHeader(part: string) {
  const head = part.split("*** PLAYERS ***")[0];
  const field = (name: string) => new RegExp(`^${name}:[ \\t]*(.+?)\\s*$`, "im").exec(head)?.[1] ?? "";
  const mode = field("Game Mode");
  const name = field("Game Name");
  const format: GameFormat = /cash/i.test(mode)
    ? "cash"
    : /spin/i.test(mode)
      ? "spin"
      : /\bsng\b|sit\s*(?:&|n|and)?\s*go/i.test(`${mode} ${field("Tournament Type")} ${name}`)
        ? "sng"
        : "mtt";
  return {
    field,
    format,
    playedAt: parseDate(field("Date & Time")) ?? new Date(0).toISOString(),
    /** Vide en cash game, où les mains sont regroupées par jour et par limite. */
    tournamentId: format === "cash" ? "" : `betclic-t-${field("Game ID") || field("Table ID")}`,
    name: name || "Tournoi",
    buyIn: format === "cash" ? undefined : sumAmounts(field("Buy In")),
  };
}

const heroOf = (part: string): string | null => /^Seat \d+: (.+) \([^()]+\)\s*\[[^\]]*\bHero\b[^\]]*\]/m.exec(part)?.[1] ?? null;

function readHand(part: string): Hand {
  const { field, format, tournamentId, name, buyIn, playedAt } = readHeader(part);
  const id = field("Hand ID");
  if (!id) throw new HandError("format", "Numéro de main introuvable", "Redemande l'export de tes mains à Betclic.");
  const game = field("Game Type");
  if (!/^NL\b.*hold'?em/i.test(game)) throw onlyHoldem(game || "inconnue");
  const [small, big] = field("Blinds").split("/").map(parseAmount);

  const raw: RawHand = {
    id: `betclic-${id}`,
    room: "betclic",
    format,
    sessionId: tournamentId || `betclic-c-${big}-${dayKey(playedAt)}`,
    sessionName: tournamentId ? name : `Cash ${stakeName(big)}`,
    playedAt,
    tableSize: 0,
    currency: tournamentId ? "" : currencyOf(field("Blinds")) || "€",
    smallBlind: small,
    bigBlind: big,
    ante: parseAmount(field("Ante")) || 0,
    buyIn,
    prizeCurrency: currencyOf(field("Buy In")),
    buttonSeat: 0,
    hero: heroOf(part),
    players: [],
    posts: [],
    actions: [],
    board: [],
    collected: {},
    returned: {},
    rake: parseAmount(field("Rake")) || 0,
  };
  let smallBlindSeat = 0;
  const cardsOf = (player: string, text: string) => {
    const target = raw.players.find((entry) => entry.name === player);
    const cards = holeCards(text);
    if (target && cards) target.cards = cards;
  };

  let street: Street = "preflop";
  for (const line of part.split("\n").map((text) => text.trim())) {
    let match: RegExpExecArray | null;
    if ((match = /^\*\*\* (FLOP|TURN|RIVER) \*\*\*(.*)$/i.exec(line))) {
      street = match[1].toLowerCase() as Street;
      raw.board = parseCards(match[2]);
    } else if ((match = RE.seat.exec(line))) {
      const [, seat, player, stack, bounty, tags = ""] = match;
      raw.players.push({ seat: Number(seat), name: player, stack: parseAmount(stack), bounty: bounty ? parseAmount(bounty) : undefined });
      if (bounty) raw.knockout = true;
      if (/\bBTN\b/.test(tags)) raw.buttonSeat = Number(seat);
      if (/\bSB\b/.test(tags)) smallBlindSeat = Number(seat);
    } else if ((match = RE.action.exec(line))) {
      const [, player, verb, rest] = match;
      const value = parseAmount(new RegExp(MONEY).exec(rest)?.[1] ?? "") || 0;
      if (verb === "Posts") {
        const kind = /ante/i.test(rest) ? "ante" : /\bBB\b/i.test(rest) ? "bb" : "sb";
        const late = kind !== "ante" && raw.posts.some((post) => post.kind === kind);
        // Blindes en retard d'un arrivant : la grosse reste une mise, la petite est morte.
        raw.posts.push({ name: player, kind: late ? (kind === "bb" ? "extra" : "ante") : kind, amount: value });
      } else if (verb === "Folds") raw.actions.push({ name: player, street, type: "fold" });
      else if (verb === "Checks") raw.actions.push({ name: player, street, type: "check" });
      else raw.actions.push({ name: player, street, type: verb === "Calls" ? "call" : verb === "Bets" ? "bet" : "raise", value });
    } else if ((match = RE.cards.exec(line) ?? RE.shows.exec(line))) cardsOf(match[1], match[2]);
    else if ((match = RE.wins.exec(line))) raw.collected[match[1]] = (raw.collected[match[1]] ?? 0) + parseAmount(match[2]);
  }

  // En duel, le bouton est aussi la petite blinde, et n'est pas toujours signalé.
  raw.buttonSeat ||= smallBlindSeat;
  raw.tableSize =
    Number(/(\d+)\s*-?\s*max/i.exec(name)?.[1]) || (format === "spin" ? 3 : likelyTableSize(Math.max(0, ...raw.players.map((player) => player.seat))));
  return finishHand(raw);
}

/** Classement et primes du héros, écrits au fil des mains de chaque tournoi. */
function readResults(parts: readonly string[]): TournamentResult[] {
  const bounties: [string, number][] = [];
  const results: TournamentResult[] = [];
  for (const part of parts) {
    const { field, tournamentId, format, name, buyIn } = readHeader(part);
    const hero = heroOf(part);
    if (!tournamentId || !hero) continue;
    for (const line of part.split("\n")) {
      const won = RE.bounty.exec(line);
      if (won?.[1] === hero) bounties.push([tournamentId, parseAmount(won[2])]);
      const end = RE.finished.exec(line);
      if (end?.[1] === hero)
        results.push({
          sessionId: tournamentId,
          room: "betclic",
          name,
          format,
          buyIn: buyIn ?? 0,
          entrants: 0,
          place: Number(end[2]),
          prize: end[3] ? parseAmount(end[3]) : 0,
          bounties: 0,
          currency: currencyOf(field("Buy In")) || "€",
        });
    }
  }
  return withBounties(results, bounties);
}

export function parseBetclic(text: string): ParseOutput {
  const output = emptyOutput("betclic");
  // Le trait de séparation entre deux mains manque parfois : seul l'en-tête fait foi.
  const parts = normalize(text)
    .split(/^(?=\s*\*\*\* HEADER \*\*\*)/m)
    .map((part) => part.trim())
    .filter((part) => part.startsWith("*** HEADER ***"));
  output.results.push(...readResults(parts));
  readHands(output, parts, readHand, /^Hand ID:\s*(\w+)/m);
  return output;
}
