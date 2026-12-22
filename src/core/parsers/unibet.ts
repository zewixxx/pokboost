/** Unibet, logiciel actuel : « joueur verbe montant », en anglais, avec la marque « [Unibet_…] » après le pseudo du héros. */
import { parseCards } from "../cards";
import { HandError, type RawHand } from "../hand/build";
import type { GameFormat, Hand, Street, TournamentResult } from "../hand/types";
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
  sumAmounts,
  withBounties,
  type ParseOutput,
} from "./common";

export const isUnibet = (text: string): boolean => /^\s*Unibet Hand #\d/m.test(text.slice(0, 4000));

const MONEY = "([€$£]?\\d[\\d.,]*)";
const RE = {
  seat: new RegExp(`^Seat (\\d+): (.+) \\(${MONEY}\\)`),
  button: /^(.+) has the button/,
  post: new RegExp(`^(.+?) posts (?:the )?(.*?(?:ante|blind)) ${MONEY}`),
  dealt: /^Dealt to (.+?) \[([^\]]+)\]/,
  fold: /^(.+?) folds\b/,
  check: /^(.+?) checks\b/,
  call: new RegExp(`^(.+?) calls ${MONEY}`),
  bet: new RegExp(`^(.+?) bets ${MONEY}`),
  raise: new RegExp(`^(.+?) raises ${MONEY} to ${MONEY}`),
  shows: /^(.+?) shows \[([^\]]+)\]/,
  returned: new RegExp(`^Uncalled bet returned to (.+): ${MONEY}`),
  // « wins 144 », « wins 149 from main pot », « wins side pot #1, 660 » ; pas les primes, lues à part.
  wins: new RegExp(`^(.+?) wins (?:(?:main|side) pot(?: #\\d+)?,? )?${MONEY}(?: from .*pot.*)?$`),
  bounty: new RegExp(`^(.+?) wins (?:bounty, ${MONEY}|the ${MONEY} bounty|${MONEY} for eliminating)`),
  finished: new RegExp(`^(.+?) finished the tournament in (\\d+)(?:st|nd|rd|th) place(?:, and won ${MONEY})?`),
};

/** Marque du héros, répétée après son pseudo dans toute la main. */
const MARK = /\[Unibet_[^\]]*\]/g;
const heroOf = (part: string): string | null => /^Seat \d+: (.+?)\[Unibet_[^\]]*\] \(/m.exec(part)?.[1] ?? null;

function readHeader(part: string) {
  const header = part.split("\n")[0];
  const tournament = /Tournament #(\d+)/.exec(header)?.[1];
  const price = /Tournament #\d+, (.+?) - /.exec(header)?.[1] ?? "";
  const buyIn = tournament ? sumAmounts(price) : undefined;
  const format: GameFormat = !tournament ? "cash" : /Total prize/i.test(header) ? "spin" : "mtt";
  const currency = currencyOf(price) || "€";
  const time = /(\d{1,2}:\d{2}:\d{2}) (\d{4}\/\d{2}\/\d{2})/.exec(header);
  return {
    header,
    format,
    buyIn,
    currency,
    /** Vide en cash game, où les mains sont regroupées par jour et par limite. */
    tournamentId: tournament ? `unibet-t-${tournament}` : "",
    name: `${format === "spin" ? "Spin" : "Tournoi"}${buyIn ? ` ${buyIn.toLocaleString("fr-FR")} ${currency}` : ""}`,
    playedAt: (time && parseDate(`${time[2]} ${time[1]} UTC`)) ?? new Date(0).toISOString(),
  };
}

function readHand(part: string): Hand {
  const { header, format, buyIn, tournamentId, name, playedAt } = readHeader(part);
  const id = /Hand #(\d+)/.exec(header)?.[1];
  const game = / - ([\d.,]+)\/([\d.,]+)[^-]* - (.+?) - /.exec(header);
  if (!id || !game) throw new HandError("format", "En-tête illisible", "Réexporte ce fichier depuis la room.");
  if (!/No Limit Hold'?em/i.test(game[3])) throw onlyHoldem(game[3]);
  const [small, big] = [parseAmount(game[1]), parseAmount(game[2])];

  const raw: RawHand = {
    id: `unibet-${id}`,
    room: "unibet",
    format,
    sessionId: tournamentId || `unibet-c-${big}-${dayKey(playedAt)}`,
    sessionName: tournamentId ? name : `Cash ${stakeName(big)}`,
    playedAt,
    tableSize: Number(/^Table .* (\d+)-max/m.exec(part)?.[1] ?? 0),
    currency: tournamentId ? "" : currencyOf(/^Seat \d+: .*$/m.exec(part)?.[0] ?? "") || "€",
    smallBlind: small,
    bigBlind: big,
    ante: 0,
    buyIn,
    buttonSeat: 0,
    hero: heroOf(part),
    players: [],
    posts: [],
    actions: [],
    board: [],
    collected: {},
    returned: {},
    rake: parseAmount(new RegExp(`^Total pot .*Rake ${MONEY}`, "im").exec(part)?.[1] ?? "") || 0,
  };
  const cardsOf = (player: string, text: string) => {
    const target = raw.players.find((entry) => entry.name === player);
    const cards = holeCards(text);
    if (target && cards) target.cards = cards;
  };

  let street: Street = "preflop";
  for (const line of part.replace(MARK, "").split("\n").slice(1).map((text) => text.trim())) {
    let match: RegExpExecArray | null;
    if (/^\*\*\* Summary/i.test(line)) break;
    if ((match = /^\*\*\* (Flop|Turn|River) \*\*\*(.*)$/i.exec(line))) {
      street = match[1].toLowerCase() as Street;
      raw.board = parseCards(match[2]);
    } else if ((match = RE.seat.exec(line))) raw.players.push({ seat: Number(match[1]), name: match[2], stack: parseAmount(match[3]) });
    else if ((match = RE.button.exec(line))) {
      const name = match[1];
      raw.buttonSeat = raw.players.find((player) => player.name === name)?.seat ?? 0;
    } else if ((match = RE.post.exec(line))) {
      const [, player, label, text] = match;
      const amount = parseAmount(text);
      // Petite blinde en retard : morte, comme un ante. Les autres blindes d'un arrivant restent des mises.
      const kind = /ante|missed small|dead/i.test(label) ? "ante" : /^small blind$/i.test(label) ? "sb" : /^big blind$/i.test(label) ? "bb" : "extra";
      raw.posts.push({ name: player, kind, amount });
      if (/ante/i.test(label)) raw.ante = Math.max(raw.ante, amount);
    } else if ((match = RE.dealt.exec(line) ?? RE.shows.exec(line))) cardsOf(match[1], match[2]);
    else if ((match = RE.raise.exec(line))) raw.actions.push({ name: match[1], street, type: "raise", value: parseAmount(match[3]) });
    else if ((match = RE.call.exec(line))) raw.actions.push({ name: match[1], street, type: "call", value: parseAmount(match[2]) });
    else if ((match = RE.bet.exec(line))) raw.actions.push({ name: match[1], street, type: "bet", value: parseAmount(match[2]) });
    else if ((match = RE.fold.exec(line))) raw.actions.push({ name: match[1], street, type: "fold" });
    else if ((match = RE.check.exec(line))) raw.actions.push({ name: match[1], street, type: "check" });
    else if ((match = RE.returned.exec(line))) raw.returned[match[1]] = (raw.returned[match[1]] ?? 0) + parseAmount(match[2]);
    else if ((match = RE.wins.exec(line))) raw.collected[match[1]] = (raw.collected[match[1]] ?? 0) + parseAmount(match[2]);
  }
  return finishHand(raw);
}

/** Classement et primes du héros, écrits au fil des mains de chaque tournoi. */
function readResults(parts: readonly string[]): TournamentResult[] {
  const bounties: [string, number][] = [];
  const results: TournamentResult[] = [];
  for (const part of parts) {
    const { tournamentId, format, name, buyIn, currency } = readHeader(part);
    const hero = heroOf(part);
    if (!tournamentId || !hero) continue;
    for (const line of part.replace(MARK, "").split("\n").map((text) => text.trim())) {
      const won = RE.bounty.exec(line);
      if (won?.[1] === hero) bounties.push([tournamentId, parseAmount(won[2] ?? won[3] ?? won[4])]);
      const end = RE.finished.exec(line);
      if (end?.[1] === hero)
        results.push({
          sessionId: tournamentId,
          room: "unibet",
          name,
          format,
          buyIn: buyIn ?? 0,
          entrants: 0,
          place: Number(end[2]),
          prize: end[3] ? parseAmount(end[3]) : 0,
          bounties: 0,
          currency,
        });
    }
  }
  return withBounties(results, bounties);
}

export function parseUnibet(text: string): ParseOutput {
  const output = emptyOutput("unibet");
  const parts = normalize(text)
    .split(/\n(?=Unibet Hand #\d)/)
    .map((part) => part.trim())
    .filter((part) => /^Unibet Hand #\d/.test(part));
  output.results.push(...readResults(parts));
  readHands(output, parts, readHand, /Hand #(\d+)/);
  return output;
}
