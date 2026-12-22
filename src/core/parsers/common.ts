import { parseCards, type Card } from "../cards";
import { buildHand, HandError, type RawHand } from "../hand/build";
import type { Hand, RoomId, TournamentResult } from "../hand/types";

/** Une main refusée : pourquoi, et quoi faire. */
export interface ImportIssue {
  code: "variante" | "incomplete" | "joueurs" | "montants" | "format" | "langue" | "sans-heros";
  message: string;
  hint: string;
  handId?: string;
  /** Début du texte concerné, pour retrouver la main dans le fichier. */
  excerpt: string;
  /** Fichier d'origine, ajouté à l'import. */
  file?: string;
}

/** Fichiers qui peuvent contenir des mains. */
export const isHistoryFile = (name: string): boolean => /\.(txt|zip|xml|log)$/i.test(name);

/** Mains écartées volontairement (autre variante, main observée ou coupée) ; tout le reste est une erreur de lecture. */
const SET_ASIDE: readonly ImportIssue["code"][] = ["variante", "incomplete", "sans-heros"];
export const isReadError = (issue: Pick<ImportIssue, "code">): boolean => !SET_ASIDE.includes(issue.code);

export interface ParseOutput {
  room: RoomId | null;
  hands: Hand[];
  results: TournamentResult[];
  issues: ImportIssue[];
}

export const emptyOutput = (room: RoomId | null = null): ParseOutput => ({
  room,
  hands: [],
  results: [],
  issues: [],
});

/** Lit chaque main. Une main refusée devient une explication et n'arrête jamais les autres. */
export function readHands(output: ParseOutput, parts: Iterable<string>, read: (part: string) => Hand, id: RegExp): void {
  for (const part of parts) {
    try {
      output.hands.push(read(part));
    } catch (error) {
      const known = error instanceof HandError;
      output.issues.push({
        code: known ? error.code : "format",
        message: known ? error.message : "Main illisible",
        hint: known ? error.hint : "Réexporte ce fichier depuis la room.",
        handId: id.exec(part)?.[1],
        excerpt: excerptOf(part),
      });
    }
  }
}

/** Écarte les joueurs assis qui ne participent pas, vérifie que la main est entière, puis la construit. */
export function finishHand(raw: RawHand): Hand {
  const active = new Set([...raw.posts.map((post) => post.name), ...raw.actions.map((action) => action.name)]);
  raw.players = raw.players.filter((player) => active.has(player.name));
  if (!raw.actions.length || !Object.keys(raw.collected).length)
    throw new HandError("incomplete", "Main coupée avant la fin", "Réexporte le fichier complet depuis la room.");
  return buildHand(raw);
}

/** Ajoute à chaque tournoi terminé les primes gagnées en route. */
export const withBounties = (results: readonly TournamentResult[], won: readonly (readonly [sessionId: string, amount: number])[]): TournamentResult[] =>
  results.map((result) => ({
    ...result,
    bounties: Math.round(won.reduce((sum, [id, amount]) => (id === result.sessionId ? sum + amount : sum), 0) * 100) / 100,
  }));

export const onlyHoldem = (game: string): HandError =>
  new HandError("variante", `Variante non prise en charge${game ? ` : ${game}` : ""}`, "L'application analyse uniquement le Texas Hold'em No Limit.");

/** Taille de table quand le fichier ne la donne pas : la plus petite qui accueille tous les joueurs vus. */
export const likelyTableSize = (players: number): number => [2, 6, 8, 9].find((size) => size >= players) ?? 10;

/** Fins de ligne et marque d'ordre des octets. */
export const normalize = (text: string): string => text.replace(/\r\n?/g, "\n").replace(/^\uFEFF/, "");

/** « 1,405 », « 1 234,50 € », « $0.06 », « 18694 » → nombre. */
export function parseAmount(text: string): number {
  // Une virgule ou un point final appartient à la phrase, pas au nombre : « €5.10, and is all-in ».
  const cleaned = text.replace(/[^\d.,]/g, "").replace(/[.,]+$/, "");
  if (!cleaned) return Number.NaN;
  // Séparateurs de milliers : groupes de trois chiffres réguliers.
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) return Number(cleaned.replace(/,/g, ""));
  if (/^\d{1,3}(\.\d{3}){2,}$/.test(cleaned)) return Number(cleaned.replace(/\./g, ""));
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(cleaned)) return Number(cleaned.replace(/\./g, "").replace(",", "."));
  return Number(cleaned.replace(",", "."));
}

/** « €4.50+€0.50 » → 5. Sans aucun montant : `undefined`. */
export function sumAmounts(text: string): number | undefined {
  const amounts = [...text.matchAll(/\d[\d.,]*/g)].map(([value]) => parseAmount(value));
  return amounts.length ? Math.round(amounts.reduce((sum, value) => sum + value, 0) * 100) / 100 : undefined;
}

export const currencyOf = (text: string): string =>
  /€|EUR/.test(text) ? "€" : /\$|USD/.test(text) ? "$" : /£|GBP/.test(text) ? "£" : "";

/** Décalage horaire d'un fuseau à une date donnée, en minutes. */
function zoneOffset(zone: string, utc: Date): number {
  const name = /^(CET|CEST|WET|Paris)$/i.test(zone)
    ? "Europe/Paris"
    : /^(ET|EST|EDT)$/i.test(zone)
      ? "America/New_York"
      : null;
  if (!name) return 0;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: name,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(utc);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const local = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((local - utc.getTime()) / 60000);
}

/** Mois abrégés en anglais, dans l'ordre. */
export const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** « 2026/04/17 10:12:30 » + fuseau → date ISO en UTC. */
export function parseDate(text: string): string | null {
  const match = /(\d{4})[/-](\d{2})[/-](\d{2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([A-Za-z]+)?/.exec(text);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, zone] = match;
  const asUtc = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +(second ?? 0)));
  if (Number.isNaN(asUtc.getTime())) return null;
  return new Date(asUtc.getTime() - zoneOffset(zone ?? "", asUtc) * 60000).toISOString();
}

/** Deux cartes fermées ou rien. */
export function holeCards(text: string): [Card, Card] | null {
  const cards = parseCards(text);
  return cards.length === 2 ? [cards[0], cards[1]] : null;
}

/**
 * Lit les octets d'un fichier : UTF-8 (avec ou sans BOM), UTF-16, sinon Windows-1252
 * (anciens clients, où « € » tient sur un octet).
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Table Windows-1252 écrite ici : certains moteurs confondent ce codage avec l'ISO-8859-1.
    const high = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";
    let text = "";
    for (const byte of bytes) text += byte >= 0x80 && byte < 0xa0 ? high[byte - 0x80] : String.fromCharCode(byte);
    return text;
  }
}

export const excerptOf = (text: string): string =>
  text
    .split("\n")
    .slice(0, 6)
    .map((line) => line.slice(0, 160))
    .join("\n");

/** Jour local au format AAAA-MM-JJ, pour regrouper les mains de cash game. */
export function dayKey(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** « NL10 » : cent grosses blindes, en devise. */
export const stakeName = (bigBlind: number): string => `NL${Number((bigBlind * 100).toFixed(2))}`;
