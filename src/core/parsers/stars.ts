/**
 * Historiques PokerStars (en anglais) et GGPoker, dont la grammaire est presque identique :
 * « Joueur: action », « Seat n: Joueur (1500 in chips) ».
 */
import { parseCards } from "../cards";
import { HandError, type RawHand } from "../hand/build";
import type { GameFormat, Hand, RoomId, Street } from "../hand/types";
import {
  currencyOf,
  dayKey,
  emptyOutput,
  finishHand,
  holeCards,
  normalize,
  onlyHoldem,
  parseAmount,
  parseDate,
  readHands,
  stakeName,
  type ParseOutput,
} from "./common";

export const isPokerStars = (text: string): boolean =>
  /^﻿?\s*(?:\*+ # \d+ \*+\s*)?PokerStars (?:Zoom )?(?:Hand|Game|Home Game Hand) #/m.test(text.slice(0, 4000));
export const isPokerStarsFrench = (text: string): boolean => /^﻿?\s*Main PokerStars/m.test(text.slice(0, 4000));
export const isGGPoker = (text: string): boolean => /^﻿?\s*Poker Hand #/m.test(text.slice(0, 4000));

const MONEY = "([€$£]?\\d[\\d.,]*)(?: ?[€$£])?";
const ALL_IN = "(?: and is all-in)?";
const RE = {
  seat: /^Seat (\d+): (.+) \(([€$£]?[\d.,]+)(?: ?[€$£])? in chips(?:, ([^)]+?) bounty)?\)/,
  post: new RegExp(`^(.+?): posts (the ante|small blind|big blind|small & big blinds|straddle|missed blind) ${MONEY}`),
  dealt: /^Dealt to (.+?) \[([^\]]+)\]/,
  fold: /^(.+?): folds\b/,
  check: /^(.+?): checks\b/,
  call: new RegExp(`^(.+?): calls ${MONEY}${ALL_IN}`),
  bet: new RegExp(`^(.+?): bets ${MONEY}${ALL_IN}`),
  raise: new RegExp(`^(.+?): raises ${MONEY} to ${MONEY}${ALL_IN}`),
  shows: /^(.+?): shows \[([^\]]+)\]/,
  returned: new RegExp(`^Uncalled bet \\(${MONEY}\\) returned to (.+?)\\s*$`),
  collected: new RegExp(`^(.+?):? collected ${MONEY} from (?:main |side )?pot`),
  summaryCards: /^Seat \d+: (.+?) (?:\([^)]*\) )*(?:showed|mucked) \[([^\]]+)\]/,
};

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
const romanToNumber = (text: string): string => {
  if (/^\d+$/.test(text)) return text;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    const value = ROMAN[text[i]] ?? 0;
    total += value < (ROMAN[text[i + 1]] ?? 0) ? -value : value;
  }
  return total ? String(total) : text;
};

function parseHeader(header: string, room: RoomId) {
  const handId = /(?:Hand|Game) #([A-Z0-9]+)/.exec(header)?.[1];
  if (!handId) throw new HandError("format", "Numéro de main introuvable", "Réexporte ce fichier depuis la room.");
  if (!/Hold'?em No Limit/i.test(header)) {
    const game = /(Omaha[^(-]*|Hold'?em (?:Pot )?Limit|Short ?Deck[^(-]*|Razz|7 Card Stud|5 Card[^(-]*|Badugi|2-7[^(-]*)/i.exec(header)?.[1];
    throw onlyHoldem(game?.trim() ?? "inconnue");
  }
  const tournament = /Tournament #(\d+), (.*?)\s*Hold'?em No Limit - (?:Match \w+, )?Level ?([IVXLC]+|\d+) ?\(([^)]*(?:\([^)]*\))?[^)]*)\)/i.exec(header);
  const cash = /Hold'?em No Limit \(([^)]+)\)/i.exec(header);
  if (!tournament && !cash)
    throw new HandError("format", "Blindes introuvables dans l'en-tête", "Réexporte ce fichier depuis la room.");
  const blindText = tournament ? tournament[4] : cash![1];
  // GGPoker : « 100/200(30) », l'ante entre parenthèses.
  const ante = /\(([\d.,]+)\)/.exec(blindText)?.[1];
  const [small, big] = blindText.replace(/\(.*$/, "").split("/").map(parseAmount);
  return {
    handId,
    playedAt: parseDate(header) ?? new Date(0).toISOString(),
    tournamentId: tournament?.[1] ?? null,
    title: tournament?.[2].replace(/,\s*$/, "").trim() ?? "",
    level: tournament ? romanToNumber(tournament[3]) : undefined,
    small,
    big,
    ante: ante ? parseAmount(ante) : 0,
    currency: tournament ? "" : currencyOf(cash![1]),
    fast: /Zoom|Rush/i.test(header),
    room,
  };
}

/** « €4.50+€0.50 EUR » → 5 (droit d'entrée, prime comprise). */
const buyInOf = (title: string): number | undefined => {
  const amounts = [...title.matchAll(/[€$£](\d+(?:[.,]\d+)?)/g)].map((match) => parseAmount(match[1]));
  return amounts.length ? Math.round(amounts.reduce((sum, value) => sum + value, 0) * 100) / 100 : undefined;
};

export function parseStarsHand(text: string, room: RoomId): Hand {
  const lines = text.split("\n").map((line) => line.trimEnd());
  const info = parseHeader(lines[0], room);
  const tableLine = lines.find((line) => line.startsWith("Table ")) ?? "";
  const table = /^Table '(.*?)' (\d+)-max/.exec(tableLine);
  if (!table) throw new HandError("incomplete", "Ligne de table absente", "La main est coupée : réexporte le fichier complet.");
  const tableSize = Number(table[2]);
  const isTournament = info.tournamentId !== null;

  // PokerStars met le droit d'entrée dans le titre, GGPoker le nom du tournoi.
  const isPriceTitle = /^(?:[€$£]?[\d.,]+\+?)+\s*(?:[A-Z]{3})?$|^Freeroll/i.test(info.title);
  const format: GameFormat = !isTournament
    ? "cash"
    : /spin|expresso/i.test(info.title) || (tableSize === 3 && room !== "partypoker")
      ? "spin"
      : "mtt";
  const buyIn = isTournament ? buyInOf(info.title) : undefined;
  const sessionName = isTournament
    ? isPriceTitle || !info.title
      ? `${format === "spin" ? "Spin" : "Tournoi"}${buyIn ? ` ${buyIn.toLocaleString("fr-FR")} ${currencyOf(info.title) || "€"}` : ""}`
      : info.title
    : `Cash ${stakeName(info.big)}`;

  const raw: RawHand = {
    id: `${room}-${info.handId}`,
    room,
    format,
    sessionId: isTournament ? `${room}-t-${info.tournamentId}` : `${room}-c-${info.big}-${dayKey(info.playedAt)}`,
    sessionName,
    playedAt: info.playedAt,
    tableSize,
    level: info.level,
    currency: info.currency,
    smallBlind: info.small,
    bigBlind: info.big,
    ante: info.ante,
    buyIn,
    prizeCurrency: isTournament ? currencyOf(info.title) : undefined,
    buttonSeat: Number(/Seat #(\d+) is the button/.exec(tableLine)?.[1] ?? 0),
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
  let summary = false;
  const cardsOf = (player: string, cardsText: string) => {
    const target = raw.players.find((entry) => entry.name === player);
    const cards = holeCards(cardsText);
    if (target && cards) target.cards = cards;
  };

  for (const line of lines.slice(1)) {
    let match: RegExpExecArray | null;
    if (line.startsWith("*** ")) {
      const title = /^\*\*\* (?:FIRST )?(FLOP|TURN|RIVER|SUMMARY)/.exec(line)?.[1];
      if (title === "SUMMARY") summary = true;
      else if (title) {
        street = title.toLowerCase() as Street;
        raw.board = parseCards(line.replace(/^\*\*\* .+? \*\*\*/, ""));
      }
      continue;
    }
    if (summary) {
      if ((match = /^Total pot .*\| Rake [€$£]?([\d.,]+)(.*)$/.exec(line))) {
        raw.rake = parseAmount(match[1]);
        // GGPoker prélève aussi une part « Jackpot », « Bingo », « Fortune » ou « Tax ».
        for (const extra of match[2].matchAll(/(?:Jackpot|Bingo|Fortune|Tax) [€$£]?([\d.,]+)/g))
          raw.rake += parseAmount(extra[1]);
      } else if ((match = /^Board \[([^\]]+)\]/.exec(line))) {
        const board = parseCards(match[1]);
        if (board.length > raw.board.length) raw.board = board;
      } else if ((match = RE.summaryCards.exec(line))) cardsOf(match[1], match[2]);
      continue;
    }
    if ((match = RE.seat.exec(line))) {
      // Un joueur « out of hand » occupe un siège sans participer à la main.
      if (/out of hand/.test(line)) continue;
      raw.players.push({
        seat: Number(match[1]),
        name: match[2],
        stack: parseAmount(match[3]),
        bounty: match[4] ? parseAmount(match[4]) : undefined,
      });
      if (match[4]) raw.knockout = true;
    } else if ((match = RE.post.exec(line))) {
      const amount = parseAmount(match[3]);
      const label = match[2];
      if (label === "the ante") {
        raw.posts.push({ name: match[1], kind: "ante", amount });
        raw.ante = Math.max(raw.ante, amount);
      } else if (label === "small & big blinds") {
        // La petite blinde en retard est morte, la grosse reste une mise.
        raw.posts.push({ name: match[1], kind: "ante", amount: Math.max(0, amount - info.big) });
        raw.posts.push({ name: match[1], kind: "extra", amount: Math.min(amount, info.big) });
      } else {
        const kind = label === "small blind" ? "sb" : label === "big blind" ? "bb" : "extra";
        const duplicate = raw.posts.some((post) => post.kind === kind);
        raw.posts.push({ name: match[1], kind: duplicate ? "extra" : kind, amount });
      }
    } else if ((match = RE.dealt.exec(line))) {
      const cards = holeCards(match[2]);
      if (cards) {
        raw.hero = match[1];
        cardsOf(match[1], match[2]);
      }
    } else if ((match = RE.raise.exec(line)))
      raw.actions.push({ name: match[1], street, type: "raise", value: parseAmount(match[3]) });
    else if ((match = RE.call.exec(line)))
      raw.actions.push({ name: match[1], street, type: "call", value: parseAmount(match[2]) });
    else if ((match = RE.bet.exec(line)))
      raw.actions.push({ name: match[1], street, type: "bet", value: parseAmount(match[2]) });
    else if ((match = RE.fold.exec(line))) raw.actions.push({ name: match[1], street, type: "fold" });
    else if ((match = RE.check.exec(line))) raw.actions.push({ name: match[1], street, type: "check" });
    else if ((match = RE.returned.exec(line)))
      raw.returned[match[2]] = (raw.returned[match[2]] ?? 0) + parseAmount(match[1]);
    else if ((match = RE.collected.exec(line)))
      raw.collected[match[1]] = (raw.collected[match[1]] ?? 0) + parseAmount(match[2]);
    else if ((match = RE.shows.exec(line))) cardsOf(match[1], match[2]);
  }

  return finishHand(raw);
}

export function parseStars(text: string, room: "pokerstars" | "ggpoker"): ParseOutput {
  const output = emptyOutput(room);
  const start = room === "ggpoker" ? "Poker Hand #" : "PokerStars ";
  const parts = normalize(text)
    .split(room === "ggpoker" ? /\n(?=Poker Hand #)/ : /\n(?=PokerStars (?:Zoom |Home Game )?(?:Hand|Game) #)/)
    .map((part) => part.trim().replace(/^\*+ # \d+ \*+\s*/, ""));
  readHands(output, parts.filter((part) => part.startsWith(start)), (part) => parseStarsHand(part, room), /(?:Hand|Game) #(\w+)/);
  return output;
}
