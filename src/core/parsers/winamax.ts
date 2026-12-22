/** Historiques Winamax : tournois, Expresso, cash game (y compris Go Fast) et résumés de tournoi. */
import { parseCards } from "../cards";
import { buildHand, HandError, type RawHand } from "../hand/build";
import type { GameFormat, Hand, Street, TournamentResult } from "../hand/types";
import {
  currencyOf,
  dayKey,
  emptyOutput,
  holeCards,
  normalize,
  onlyHoldem,
  parseAmount,
  parseDate,
  readHands,
  stakeName,
  type ParseOutput,
} from "./common";

export const isWinamax = (text: string): boolean => /^﻿?\s*Winamax Poker - /m.test(text.slice(0, 4000));

const AMOUNT = "(\\d[\\d.,\\s]*)\\s*[€$]?";
const ALL_IN = "(?: and is all-in)?";
const RE = {
  seat: /^Seat (\d+): (.+) \(([^()]+)\)\s*$/,
  post: new RegExp(`^(.+?) posts (ante|small blind|big blind) ${AMOUNT}(.*)$`),
  dealt: /^Dealt to (.+) \[([^\]]+)\]/,
  fold: /^(.+) folds\s*$/,
  check: /^(.+) checks\s*$/,
  call: new RegExp(`^(.+) calls ${AMOUNT}${ALL_IN}\\s*$`),
  bet: new RegExp(`^(.+) bets ${AMOUNT}${ALL_IN}\\s*$`),
  raise: new RegExp(`^(.+) raises ${AMOUNT} to ${AMOUNT}${ALL_IN}\\s*$`),
  shows: /^(.+) shows \[([^\]]+)\]/,
  collected: new RegExp(`^(.+) collected ${AMOUNT} from (?:main |side )?pot`),
  summaryShow: /^Seat \d+: (.+?) (?:\([^)]*\) )*showed \[([^\]]+)\]/,
};

const formatOf = (name: string, tableSize: number): GameFormat =>
  /expresso/i.test(name) ? "spin" : /sit\s*&?\s*go|double or nothing|\bsng\b/i.test(name) ? "sng" : tableSize === 3 && /spin/i.test(name) ? "spin" : "mtt";

const sumMoney = (text: string): number =>
  Math.round(
    [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:€|�|EUR|\$)/g)].reduce((sum, match) => sum + parseAmount(match[1]), 0) * 100,
  ) / 100;

export function parseWinamaxHand(text: string): Hand {
  const lines = text.split("\n").map((line) => line.trimEnd());
  const header = lines[0];
  const handId = /HandId:\s*#?([\w-]+)/.exec(header)?.[1];
  if (!handId)
    throw new HandError("format", "Numéro de main introuvable", "Réexporte ce fichier depuis Winamax.");

  const game = /HandId:\s*#?[\w-]+ - (.+?) \(([^)]+)\)/.exec(header);
  if (!game) throw new HandError("format", "En-tête illisible", "Réexporte ce fichier depuis Winamax.");
  if (!/hold.?em no limit/i.test(game[1]))
    throw onlyHoldem(game[1]);
  const blinds = game[2].split("/").map(parseAmount);
  const bigBlind = blinds[blinds.length - 1];
  const smallBlind = blinds[blinds.length - 2] ?? bigBlind / 2;
  const headerAnte = blinds.length >= 3 ? blinds[0] : 0;

  const tableLine = lines.find((line) => line.startsWith("Table:")) ?? "";
  const table = /Table:\s*'(.+)' (\d+)-max/.exec(tableLine);
  if (!table) throw new HandError("incomplete", "Ligne de table absente", "La main est coupée : réexporte le fichier complet.");
  const tableSize = Number(table[2]);
  const buttonSeat = Number(/Seat #(\d+) is the button/.exec(tableLine)?.[1] ?? 0);
  const playedAt = parseDate(header) ?? new Date(0).toISOString();
  const isTournament = /^﻿?\s*Winamax Poker - Tournament/.test(header);

  const tournament = /^(.*)\((\d+)\)#\d+$/.exec(table[1]);
  const name = isTournament ? (tournament?.[1] ?? table[1]).trim() : table[1];
  const currency = isTournament ? "" : currencyOf(game[2]) || "€";
  const buyIn = isTournament ? sumMoney(/buyIn:\s*(.*?)\s*level:/.exec(header)?.[1] ?? "") : undefined;

  const raw: RawHand = {
    id: `winamax-${handId}`,
    room: "winamax",
    format: isTournament ? formatOf(name, tableSize) : "cash",
    sessionId: isTournament
      ? `winamax-t-${tournament?.[2] ?? name}`
      : `winamax-c-${bigBlind}-${dayKey(playedAt)}`,
    sessionName: isTournament ? name : `Cash ${stakeName(bigBlind)}`,
    playedAt,
    tableSize,
    level: isTournament ? /level:\s*(\d+)/.exec(header)?.[1] : undefined,
    currency,
    smallBlind,
    bigBlind,
    ante: headerAnte,
    buyIn,
    buttonSeat,
    hero: null,
    players: [],
    posts: [],
    actions: [],
    board: [],
    collected: {},
    returned: {},
    rake: 0,
  };

  let street: Street = "preflop";
  let section: "seats" | "play" | "showdown" | "summary" = "seats";
  const cardsOf = (player: string, cardsText: string) => {
    const target = raw.players.find((entry) => entry.name === player);
    const cards = holeCards(cardsText);
    if (target && cards) target.cards = cards;
  };

  for (const line of lines.slice(1)) {
    if (line.startsWith("*** ")) {
      if (line.startsWith("*** SHOW")) section = "showdown";
      else if (line.startsWith("*** SUMMARY")) section = "summary";
      else {
        section = "play";
        const title = /^\*\*\* (FLOP|TURN|RIVER) \*\*\*/.exec(line)?.[1];
        if (title) {
          street = title.toLowerCase() as Street;
          raw.board = parseCards(line.replace(/^\*\*\* \w+ \*\*\*/, ""));
        }
      }
      continue;
    }
    let match: RegExpExecArray | null;
    if (section === "seats") {
      if ((match = RE.seat.exec(line))) {
        const [stackText, bountyText] = match[3].split(/,\s+(?=[\d.,]+\s*\S*\s*bounty)/);
        const bounty = bountyText ? parseAmount(bountyText) : undefined;
        raw.players.push({ seat: Number(match[1]), name: match[2], stack: parseAmount(stackText), bounty });
        if (bounty !== undefined) raw.knockout = true;
      }
      continue;
    }
    if (section === "summary") {
      if ((match = /^Total pot .*\| Rake ([\d.,]+)/.exec(line))) raw.rake = parseAmount(match[1]);
      else if ((match = /^Board: (.+)$/.exec(line))) {
        const board = parseCards(match[1]);
        if (board.length > raw.board.length) raw.board = board;
      } else if ((match = RE.summaryShow.exec(line))) cardsOf(match[1], match[2]);
      continue;
    }
    if ((match = RE.post.exec(line))) {
      const amount = parseAmount(match[3]);
      const kind = match[2] === "ante" ? "ante" : match[2] === "small blind" ? "sb" : "bb";
      const extra = /out of position/.test(match[4]);
      raw.posts.push({ name: match[1], kind: extra ? "extra" : kind, amount });
      if (kind === "ante") raw.ante = Math.max(raw.ante, amount);
    } else if ((match = RE.dealt.exec(line))) {
      raw.hero = match[1];
      cardsOf(match[1], match[2]);
    } else if ((match = RE.raise.exec(line)))
      raw.actions.push({ name: match[1], street, type: "raise", value: parseAmount(match[3]) });
    else if ((match = RE.call.exec(line)))
      raw.actions.push({ name: match[1], street, type: "call", value: parseAmount(match[2]) });
    else if ((match = RE.bet.exec(line)))
      raw.actions.push({ name: match[1], street, type: "bet", value: parseAmount(match[2]) });
    else if ((match = RE.fold.exec(line))) raw.actions.push({ name: match[1], street, type: "fold" });
    else if ((match = RE.check.exec(line))) raw.actions.push({ name: match[1], street, type: "check" });
    else if ((match = RE.collected.exec(line)))
      raw.collected[match[1]] = (raw.collected[match[1]] ?? 0) + parseAmount(match[2]);
    else if ((match = RE.shows.exec(line))) cardsOf(match[1], match[2]);
  }

  if (!raw.actions.length || (section !== "summary" && !Object.keys(raw.collected).length))
    throw new HandError("incomplete", "Main coupée avant la fin", "Réexporte le fichier complet depuis Winamax.");
  return buildHand(raw);
}

/** Fichier « summary » : classement et gain d'un tournoi. */
export function parseWinamaxSummary(text: string): TournamentResult | null {
  const head = /Tournament summary\s*:\s*(.+?)\((\d+)\)/.exec(text);
  if (!head) return null;
  const field = (label: string) => new RegExp(`^${label}\\s*:\\s*(.+)$`, "im").exec(text)?.[1] ?? "";
  const won = /^You won\s+(.+)$/im.exec(text)?.[1] ?? "";
  const [prizeText, bountyText] = won.split(/\+?\s*Bount(?:y|ies)\s*:?/i);
  const name = head[1].trim();
  return {
    sessionId: `winamax-t-${head[2]}`,
    room: "winamax",
    name,
    format: formatOf(name, 0),
    buyIn: sumMoney(field("Buy-?In")),
    entrants: parseInt(field("Registered players").replace(/\D/g, ""), 10) || 0,
    place: Number(/finished in\s+(\d+)/i.exec(text)?.[1] ?? 0),
    prize: sumMoney(prizeText ?? ""),
    bounties: sumMoney(bountyText ?? ""),
    currency: "€",
    startedAt: parseDate(/Tournament started\s+(.+)/i.exec(text)?.[1] ?? "") ?? undefined,
  };
}

export function parseWinamax(text: string): ParseOutput {
  const output = emptyOutput("winamax");
  const parts = normalize(text).split(/\n(?=Winamax Poker - )/).map((part) => part.trim()).filter((part) => part.startsWith("Winamax Poker - "));
  const isSummary = (part: string) => /^Winamax Poker - Tournament summary/.test(part);
  for (const part of parts.filter(isSummary)) {
    const result = parseWinamaxSummary(part);
    if (result) output.results.push(result);
  }
  readHands(output, parts.filter((part) => !isSummary(part)), parseWinamaxHand, /HandId:\s*#?([\w-]+)/);
  return output;
}
