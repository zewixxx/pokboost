/**
 * Réseau iPoker : PMU, PartyPoker.fr, Bwin.fr, bet365.fr, FDJ. Un fichier XML par table : un en-tête commun, puis une
 * balise <game> par main. Le logiciel l'écrit au fil du jeu : la dernière main peut donc être coupée.
 */
import { parseCard, type Card } from "../cards";
import { HandError, type RawHand } from "../hand/build";
import type { GameFormat, Hand, HandPost, Street, TournamentResult } from "../hand/types";
import {
  currencyOf,
  dayKey,
  emptyOutput,
  finishHand,
  likelyTableSize,
  MONTHS,
  normalize,
  onlyHoldem,
  parseAmount,
  readHands,
  stakeName,
  sumAmounts,
  type ParseOutput,
} from "./common";

export const isIPoker = (text: string): boolean => /<session\s[^>]*sessioncode=/i.test(text.slice(0, 4000));

/* ── XML, réduit à ce que ces fichiers contiennent ──────────────── */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (text: string): string =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (whole, decimal?: string, hex?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? whole;
    const code = decimal ? Number(decimal) : parseInt(hex!, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
const attributesOf = (text: string): Record<string, string> =>
  Object.fromEntries(
    [...text.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, name, double, single]) => [name.toLowerCase(), plain(double ?? single)]),
  );
const TAG = /<(player|round|cards|action)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([^<]*)/gi;

/** Date sans fuseau, lue à l'heure de l'appareil : « 2026-11-28 16:40:23 », « 30/01/2012 02:30 », « 07-Apr-2014 00:57:23 ». */
function localDate(text: string): string | null {
  const yearFirst = /(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})\D+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(text);
  const dayFirst = /(\d{1,2})[/.-](\d{1,2}|[a-z]{3})[/.-](\d{4})\D+(\d{1,2}):(\d{2})(?::(\d{2}))?/i.exec(text);
  const match = yearFirst ?? dayFirst;
  if (!match) return null;
  const [year, month, day] = yearFirst ? [match[1], match[2], match[3]] : [match[3], match[2], match[1]];
  const monthIndex = /\d/.test(month) ? Number(month) - 1 : MONTHS.indexOf(month.toLowerCase());
  const date = new Date(Number(year), monthIndex, Number(day), Number(match[4]), Number(match[5]), Number(match[6] ?? 0));
  return monthIndex < 0 || Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** « SA H10 X X » : la couleur d'abord, le dix en chiffres, X pour une carte cachée. */
function cardsOf(text: string): Card[] {
  const cards = text.trim().split(/\s+/).map((card) => parseCard(card.slice(1) + card.slice(0, 1)));
  return cards.includes(-1) ? [] : cards;
}

/* ── En-tête de la table ────────────────────────────────────────── */

interface Session {
  game: string;
  /** Petite et grosse blinde en cash game ; vide en tournoi, où elles changent. */
  blinds: number[];
  /** Numéro du tournoi, ou `null` en cash game. */
  tournament: string | null;
  name: string;
  format: GameFormat;
  currency: string;
  buyIn?: number;
  hero: string;
  tableSize: number;
  startedAt: string | null;
  /** Les versions récentes du logiciel ne comptent plus la mise rendue dans le gain. */
  returnsApart: boolean;
  result: TournamentResult | null;
}

const formatOf = (name: string): GameFormat =>
  /twister|\bspin|expresso/i.test(name) ? "spin" : /\bsng\b|sit\s*(?:&|n|and)?\s*go|double up/i.test(name) ? "sng" : "mtt";

function readSession(text: string): Session {
  const firstGame = text.search(/<game\s/i);
  const head = firstGame < 0 ? text : text.slice(0, firstGame);
  const tag = (name: string): string => plain(new RegExp(`<${name}>([^<]*)</${name}>`, "i").exec(head)?.[1] ?? "").trim();

  const [game, table, title, price, total] = ["gametype", "tablename", "tournamentname", "buyin", "totalbuyin"].map(tag);
  const startedAt = localDate(tag("startdate"));
  const code = tag("tournamentcode") || tag("tourcode");
  const isTournament = Boolean(title || price || code);
  const tournament = isTournament
    ? code || /\(#(\d+)\)/.exec(table)?.[1] || /,\s*(\d{5,})/.exec(table)?.[1] || /sessioncode="(\w+)"/i.exec(head)?.[1] || "0"
    : null;
  const name = (title || table).replace(/\s*\(#\d+\)\s*$/, "").replace(/,\s*\d{5,}.*$/, "") || `Tournoi ${tournament}`;
  const format = isTournament ? formatOf(name) : "cash";
  const currency = [price, game, tag("tablecurrency"), tag("currency")].map(currencyOf).find(Boolean) ?? "€";

  // Le total payé compte aussi les recaves ; il contient parfois du texte au lieu d'un montant.
  const paid = [sumAmounts(price), /^\D*[\d.,]+\D*$/.test(total) ? sumAmounts(total) : undefined].filter((value) => value !== undefined);
  const buyIn = paid.length ? Math.max(...paid) : undefined;

  const written = /([\d.,]*\d)\s*[€$£]?\s*\/\s*[€$£]?\s*([\d.,]*\d)/.exec(game)?.slice(1) ?? [tag("smallblind"), tag("bigblind")];
  const [small, big] = written.map(parseAmount);
  const seated = Math.max(0, ...text.split(/<game\s/i).slice(1).map((part) => part.match(/<player\s/gi)?.length ?? 0));
  const version = parseInt(tag("client_version"), 10);
  const place = parseInt(tag("place"), 10);

  return {
    game,
    blinds: !isTournament && big > 0 ? [small > 0 ? small : big / 2, big] : [],
    tournament,
    name,
    format,
    currency,
    buyIn,
    hero: tag("nickname"),
    tableSize: Number(tag("tablesize")) || (format === "spin" ? 3 : likelyTableSize(seated)),
    startedAt,
    returnsApart: /^true$/i.test(tag("uncalled_bet_enabled")) || (version ? version >= 20 : Number(startedAt?.slice(0, 4)) > 2020),
    result:
      tournament && place > 0
        ? {
            sessionId: `ipoker-t-${tournament}`,
            room: "ipoker",
            name,
            format,
            buyIn: buyIn ?? 0,
            entrants: 0,
            place,
            prize: parseAmount(tag("win")) || 0,
            bounties: 0,
            currency,
            startedAt: startedAt ?? undefined,
          }
        : null,
  };
}

/* ── Une main ───────────────────────────────────────────────────── */

const STREET_OF_ROUND: readonly (Street | undefined)[] = ["preflop", "preflop", "flop", "turn", "river"];
const sumOf = (amounts: Record<string, number>): number => Object.values(amounts).reduce((sum, value) => sum + value, 0);

function readGame(part: string, session: Session): Hand {
  const id = /gamecode="(\w+)"/i.exec(part)?.[1];
  if (!id) throw new HandError("format", "Numéro de main introuvable", "Réexporte ce fichier depuis la room.");
  if (!/^(?:texas )?hold'?em (?:nl|no.?limit)\b/i.test(session.game)) throw onlyHoldem(session.game || "inconnue");
  if (!/<\/game>/i.test(part))
    throw new HandError("incomplete", "Main coupée avant la fin", "Le logiciel était peut-être en train de l'écrire : elle sera lue au prochain import.");

  const playedAt = localDate(/<startdate>([^<]*)/i.exec(part)?.[1] ?? "") ?? session.startedAt ?? new Date(0).toISOString();
  const raw: RawHand = {
    id: `ipoker-${id}`,
    room: "ipoker",
    format: session.format,
    sessionId: "",
    sessionName: session.name,
    playedAt,
    tableSize: session.tableSize,
    currency: session.tournament ? "" : session.currency,
    smallBlind: 0,
    bigBlind: 0,
    ante: 0,
    buyIn: session.buyIn,
    buttonSeat: 0,
    hero: null,
    players: [],
    posts: [],
    actions: [],
    board: [],
    collected: {},
    returned: {},
    rake: 0,
  };

  const moves: { round: number; order: number; name: string; type: string; sum: number }[] = [];
  const board: Record<string, Card[]> = {};
  /** Mise totale annoncée par le fichier pour chaque joueur, et prélèvement s'il est écrit. */
  const announced: Record<string, number> = {};
  let rake: number | null = null;
  let round = 0;
  for (const [, label, attributes, content] of part.matchAll(TAG)) {
    const at = attributesOf(attributes);
    const tag = label.toLowerCase();
    if (tag === "round") round = Number(at.no);
    else if (tag === "player" && at.name) {
      raw.players.push({ seat: Number(at.seat), name: at.name, stack: parseAmount(at.chips ?? "") || 0 });
      if (at.dealer === "1") raw.buttonSeat = Number(at.seat);
      if (at.bet) announced[at.name] = parseAmount(at.bet) || 0;
      if (parseAmount(at.win ?? "") > 0) raw.collected[at.name] = parseAmount(at.win);
      if (at.rakeamount) rake = (rake ?? 0) + (parseAmount(at.rakeamount) || 0);
    } else if (tag === "cards") {
      const cards = cardsOf(content);
      const owner = raw.players.find((player) => player.name === at.player);
      if (owner && cards.length === 2) owner.cards = [cards[0], cards[1]];
      // Coup joué sur deux tableaux : le premier suffit au rejeu, les gains comptent les deux.
      else if (!at.player && !/2$/.test(at.board ?? "")) board[(at.type ?? "").toLowerCase()] = cards;
    } else if (tag === "action" && at.player)
      moves.push({ round, order: Number(at.no), name: at.player, type: at.type ?? "", sum: parseAmount(at.sum ?? "") || 0 });
  }
  raw.board = [...(board.flop ?? []), ...(board.turn ?? []), ...(board.river ?? [])];
  // Les actions ne sont pas toujours écrites dans l'ordre où elles ont eu lieu.
  moves.sort((a, b) => a.round - b.round || a.order - b.order);
  const shown = raw.players.filter((player) => player.cards);
  const hero = session.hero ? shown.find((player) => player.name === session.hero) : shown.length === 1 ? shown[0] : undefined;
  raw.hero = hero?.name ?? null;

  // La vraie grosse blinde est la première à gauche de la petite : les autres sont payées par des joueurs qui arrivent.
  const playerOf = (name: string) => raw.players.find((player) => player.name === name);
  const small = moves.find((move) => move.type === "1");
  const origin = small ? (playerOf(small.name)?.seat ?? 0) : raw.buttonSeat;
  const distance = (name: string) => ((playerOf(name)?.seat ?? 0) - origin + 50) % 50;
  const big = moves.filter((move) => move.type === "2").sort((a, b) => distance(a.name) - distance(b.name))[0];
  const isShort = (move: { name: string; sum: number }) => (playerOf(move.name)?.stack ?? 0) <= move.sum;
  raw.bigBlind = session.blinds[1] ?? (big && !isShort(big) ? big.sum : Math.max(big?.sum ?? 0, 2 * (small?.sum ?? 0)));
  raw.smallBlind = session.blinds[0] ?? (small && !isShort(small) ? small.sum : raw.bigBlind / 2);

  let street: Street = "preflop";
  let onStreet: Record<string, number> = {};
  /** Mises de la dernière rue où de l'argent est entré : elles disent ce qui n'a pas été suivi. */
  let decisive = onStreet;
  const invested: Record<string, number> = {};
  const put = (name: string, amount: number, live = true) => {
    invested[name] = (invested[name] ?? 0) + amount;
    if (!live) return;
    onStreet[name] = (onStreet[name] ?? 0) + amount;
    decisive = onStreet;
  };
  const post = (name: string, kind: HandPost["kind"], amount: number) => {
    raw.posts.push({ name, kind, amount });
    put(name, amount, kind !== "ante");
  };
  /** Suivre, miser ou relancer se déduit des montants : un tapis peut être l'un des trois. */
  const commit = (name: string, amount: number) => {
    const before = Math.max(0, ...Object.values(onStreet));
    put(name, amount);
    const reached = onStreet[name];
    if (before === 0) raw.actions.push({ name, street, type: "bet", value: amount });
    else if (reached > before + 1e-6) raw.actions.push({ name, street, type: "raise", value: reached });
    else raw.actions.push({ name, street, type: "call", value: amount });
  };
  const takesPart = (name: string) => [...raw.posts, ...raw.actions].some((item) => item.name === name);
  const hasFolded = (name: string) => raw.actions.some((item) => item.name === name && item.type === "fold");

  for (const { round: at, name, type, sum } of moves) {
    const next = STREET_OF_ROUND[at];
    if (!next) continue;
    if (next !== street) {
      street = next;
      onStreet = {};
    }
    if (type === "1") post(name, "sb", sum);
    else if (type === "2" && name === big.name) post(name, "bb", sum);
    else if (type === "2") {
      // Grosse blinde d'un arrivant ; ce qui la dépasse est une petite blinde en retard, donc morte.
      if (sum > raw.bigBlind) post(name, "ante", sum - raw.bigBlind);
      post(name, "extra", Math.min(sum, raw.bigBlind));
    } else if (type === "15") {
      raw.ante = Math.max(raw.ante, sum);
      post(name, "ante", sum);
    } else if (type === "0") raw.actions.push({ name, street, type: "fold" });
    else if (type === "4") raw.actions.push({ name, street, type: "check" });
    // Suivre (3), miser (5), relancer de (6) et tapis (7) donnent le montant ajouté ; relancer à (23), le total de la rue.
    else if (type === "3" || type === "5" || type === "6" || type === "7") commit(name, sum);
    else if (type === "23") commit(name, sum - (onStreet[name] ?? 0));
    else if (type === "9") {
      // Joueur qui s'absente : il passe, s'il était dans le coup.
      if (at > 0 && takesPart(name) && !hasFolded(name)) raw.actions.push({ name, street, type: "fold" });
    } else if (sum > 0) throw new HandError("format", `Action inconnue (type ${type})`, "Cette main est laissée de côté plutôt que mal lue.");
  }

  // Comptes : le fichier ne dit pas toujours le prélèvement, ni si la mise rendue est déjà dans le gain.
  const [first, second] = Object.entries(decisive).sort((a, b) => b[1] - a[1]);
  const excess = first ? first[1] - (second?.[1] ?? 0) : 0;
  const pot = sumOf(invested);
  const unexplained = pot - sumOf(raw.collected);
  const known = session.tournament ? 0 : rake;
  const apart =
    known === null
      ? session.returnsApart && unexplained > excess - raw.bigBlind * 0.01
      : Math.abs(unexplained - known - excess) < Math.abs(unexplained - known);
  const returned = apart && excess > raw.bigBlind * 0.001 ? excess : 0;
  if (returned) raw.returned[first[0]] = returned;
  // Un prélèvement déduit n'est gardé que s'il est plausible : sinon l'écart doit rester visible dans le compte rendu.
  const agrees = Object.entries(announced).every(([name, bet]) => Math.abs((invested[name] ?? 0) - bet) < raw.bigBlind * 0.05);
  const deduced = Math.max(0, unexplained - returned);
  raw.rake = known ?? (agrees && deduced < pot * 0.15 ? deduced : 0);

  raw.sessionId = session.tournament ? `ipoker-t-${session.tournament}` : `ipoker-c-${raw.bigBlind}-${dayKey(playedAt)}`;
  if (!session.tournament) raw.sessionName = `Cash ${stakeName(raw.bigBlind)}`;
  return finishHand(raw);
}

export function parseIPoker(text: string): ParseOutput {
  const output = emptyOutput("ipoker");
  for (const block of normalize(text).split(/(?=<session\s)/i)) {
    if (!isIPoker(block)) continue;
    const session = readSession(block);
    if (session.result) output.results.push(session.result);
    readHands(output, block.split(/(?=<game\s)/i).slice(1), (part) => readGame(part, session), /gamecode="(\w+)"/i);
  }
  return output;
}
