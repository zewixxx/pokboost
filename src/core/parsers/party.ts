/**
 * Historiques texte de PartyPoker (lecture bêta), aussi écrits par l'ancien logiciel PMU : montants entre
 * parenthèses ou crochets, cartes séparées par des virgules, gains donnés à l'abattage ou dans le résumé.
 */
import { parseCards } from "../cards";
import { HandError, type RawHand } from "../hand/build";
import type { Hand, Street } from "../hand/types";
import {
  currencyOf,
  dayKey,
  emptyOutput,
  finishHand,
  holeCards,
  MONTHS,
  normalize,
  onlyHoldem,
  parseAmount,
  readHands,
  stakeName,
  type ParseOutput,
} from "./common";

export const isPartyPoker = (text: string): boolean =>
  /\*{5} Hand History for Game \S+ \*{5}/i.test(text.slice(0, 4000));

/** « Sun Apr 25 17:30:03 EDT 2021 » ou « Friday, March 19, 07:51:54 ET 2021 ». */
function partyDate(text: string): string | null {
  const match = /([A-Za-z]{3,9}),? (\d{1,2}),? (\d{1,2}):(\d{2}):(\d{2}) (\w+) (\d{4})/.exec(text);
  if (!match) return null;
  const month = MONTHS.indexOf(match[1].slice(0, 3).toLowerCase());
  if (month < 0) return null;
  const offsets: Record<string, number> = { EDT: -4, EST: -5, ET: -5, CEST: 2, CET: 1, BST: 1, GMT: 0, UTC: 0 };
  const hours = offsets[match[6].toUpperCase()] ?? 0;
  return new Date(Date.UTC(+match[7], month, +match[2], +match[3] - hours, +match[4], +match[5])).toISOString();
}

const AMOUNT = "[[(]\\s*([€$£]?[\\d.,]+)[^\\])]*[\\])]";
const RE = {
  seat: /^Seat (\d+): (.+?) \(\s*([€$£]?[\d.,]+)[^)]*\)/,
  post: new RegExp(`^(.+?) posts (ante|small blind|big blind|big blind \\+ dead|dead) ${AMOUNT}`),
  dealt: /^Dealt to (.+?) \[\s*([^\]]+?)\s*\]/,
  raiseTo: /^(.+?) raises ([€$£]?[\d.,]+) to ([€$£]?[\d.,]+)/,
  raise: new RegExp(`^(.+?) raises ${AMOUNT}`),
  bet: new RegExp(`^(.+?) bets ${AMOUNT}`),
  call: new RegExp(`^(.+?) calls ${AMOUNT}`),
  allIn: new RegExp(`^(.+?) is all-In\\s*${AMOUNT}`, "i"),
  fold: /^(.+?) folds\b/,
  check: /^(.+?) checks\b/,
  shows: /^(.+?) (?:shows|doesn't show) \[\s*([^\]]+?)\s*\]/,
  wins: /^(.+?) wins ([€$£]?[\d.,]+)/,
  summaryLine: /^(.+?) balance [€$£]?[\d.,]+,(.*)$/,
};

export function parsePartyHand(text: string): Hand {
  const lines = text.split("\n").map((line) => line.trim());
  const handId = /for Game (\S+)/i.exec(lines[0])?.[1];
  if (!handId) throw new HandError("format", "Numéro de main introuvable", "Réexporte ce fichier depuis la room.");
  const header = lines.slice(1, 4).join(" ");
  if (!/Hold'?em/i.test(header) || /Omaha/i.test(header) || !/\bNL\b/.test(header))
    throw onlyHoldem("");
  const tournamentId = /(?:Tournament #|Trny:)(\d+)/.exec(header)?.[1] ?? null;
  const playedAt = partyDate(header) ?? new Date(0).toISOString();
  const seatMax = Number(/Total number of players : \d+\/(\d+)/.exec(text)?.[1] ?? 0);
  const buyInText = /Buy-?in ([^)]*)\)|((?:[€$£][\d.,]+)[^T]*)Buy-in/i.exec(header);
  const buyIn = tournamentId
    ? [...(buyInText?.[0] ?? "").matchAll(/[€$£]?(\d+(?:[.,]\d+)?)/g)].reduce((sum, m) => sum + parseAmount(m[1]), 0)
    : undefined;

  const raw: RawHand = {
    id: `partypoker-${handId}`,
    room: "partypoker",
    format: tournamentId ? "mtt" : "cash",
    sessionId: "",
    sessionName: "",
    playedAt,
    tableSize: seatMax,
    level: /Level:(\d+)/.exec(header)?.[1],
    currency: tournamentId ? "" : currencyOf(header) || "€",
    smallBlind: 0,
    bigBlind: 0,
    ante: 0,
    buyIn,
    buttonSeat: Number(/Seat (\d+) is the button/.exec(text)?.[1] ?? 0),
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
  /** Total déjà mis par chacun sur la rue, pour convertir « raises [ajout] » en total. */
  let onStreet: Record<string, number> = {};
  let currentBet = 0;
  const put = (name: string, amount: number) => {
    onStreet[name] = (onStreet[name] ?? 0) + amount;
    currentBet = Math.max(currentBet, onStreet[name]);
  };
  const cardsOf = (player: string, cardsText: string) => {
    const target = raw.players.find((entry) => entry.name === player);
    const cards = holeCards(cardsText);
    if (target && cards) target.cards = cards;
  };

  for (const line of lines.slice(1)) {
    let match: RegExpExecArray | null;
    if ((match = /^\*\* Dealing (Flop|Turn|River) \*\*\s*:?\s*\[([^\]]+)\]/i.exec(line))) {
      street = match[1].toLowerCase() as Street;
      raw.board = [...raw.board, ...parseCards(match[2])];
      onStreet = {};
      currentBet = 0;
      continue;
    }
    if (/^\*\* Summary \*\*/i.test(line)) {
      summary = true;
      continue;
    }
    if (summary) {
      if ((match = RE.summaryLine.exec(line))) {
        const collected = /collected [€$£]?([\d.,]+)/.exec(match[2])?.[1];
        if (collected) raw.collected[match[1]] = parseAmount(collected);
        const cards = /\[\s*([2-9TJQKA][shdc],\s*[2-9TJQKA][shdc])\s*\]/.exec(match[2])?.[1];
        if (cards) cardsOf(match[1], cards);
      } else if ((match = /Rake:?\s*[€$£]?([\d.,]+)/i.exec(line))) raw.rake = parseAmount(match[1]);
      continue;
    }
    if ((match = RE.seat.exec(line))) {
      raw.players.push({ seat: Number(match[1]), name: match[2], stack: parseAmount(match[3]) });
    } else if ((match = RE.post.exec(line))) {
      const amount = parseAmount(match[3]);
      const kind = match[2] === "ante" ? "ante" : match[2] === "small blind" ? "sb" : match[2] === "big blind" ? "bb" : "extra";
      raw.posts.push({ name: match[1], kind, amount });
      if (kind === "ante") raw.ante = Math.max(raw.ante, amount);
      else put(match[1], amount);
      if (kind === "sb") raw.smallBlind = Math.max(raw.smallBlind, amount);
      if (kind === "bb") raw.bigBlind = Math.max(raw.bigBlind, amount);
    } else if ((match = RE.dealt.exec(line))) {
      if (holeCards(match[2])) {
        raw.hero = match[1];
        cardsOf(match[1], match[2]);
      }
    } else if ((match = RE.raiseTo.exec(line))) {
      const total = parseAmount(match[3]);
      put(match[1], total - (onStreet[match[1]] ?? 0));
      raw.actions.push({ name: match[1], street, type: "raise", value: total });
    } else if ((match = RE.raise.exec(line))) {
      put(match[1], parseAmount(match[2]));
      raw.actions.push({ name: match[1], street, type: "raise", value: onStreet[match[1]] });
    } else if ((match = RE.bet.exec(line))) {
      put(match[1], parseAmount(match[2]));
      raw.actions.push({ name: match[1], street, type: "bet", value: parseAmount(match[2]) });
    } else if ((match = RE.call.exec(line))) {
      put(match[1], parseAmount(match[2]));
      raw.actions.push({ name: match[1], street, type: "call", value: parseAmount(match[2]) });
    } else if ((match = RE.allIn.exec(line))) {
      // « X is all-In [1200] » remplace l'action : on déduit suivi, mise ou relance.
      const amount = parseAmount(match[2]);
      const before = currentBet;
      put(match[1], amount);
      const total = onStreet[match[1]];
      raw.actions.push(
        before === 0
          ? { name: match[1], street, type: "bet", value: amount }
          : total > before
            ? { name: match[1], street, type: "raise", value: total }
            : { name: match[1], street, type: "call", value: amount },
      );
    } else if ((match = RE.fold.exec(line))) raw.actions.push({ name: match[1], street, type: "fold" });
    else if ((match = RE.check.exec(line))) raw.actions.push({ name: match[1], street, type: "check" });
    else if ((match = RE.shows.exec(line))) cardsOf(match[1], match[2]);
    else if ((match = RE.wins.exec(line)))
      raw.collected[match[1]] = (raw.collected[match[1]] ?? 0) + parseAmount(match[2]);
  }

  if (!raw.smallBlind) raw.smallBlind = raw.bigBlind / 2;
  raw.tableSize ||= raw.players.length;
  if (tournamentId) {
    raw.sessionId = `partypoker-t-${tournamentId}`;
    raw.sessionName = `Tournoi ${tournamentId}`;
  } else {
    raw.sessionId = `partypoker-c-${raw.bigBlind}-${dayKey(playedAt)}`;
    raw.sessionName = `Cash ${stakeName(raw.bigBlind)}`;
  }
  return finishHand(raw);
}

export function parseParty(text: string): ParseOutput {
  const output = emptyOutput("partypoker");
  const parts = normalize(text).split(/\n(?=\*{5} Hand History for Game)/i).map((part) => part.trim());
  readHands(output, parts.filter((part) => /^\*{5} Hand History for Game/i.test(part)), parsePartyHand, /for Game (\S+)/i);
  return output;
}
