/** Reconnaît la room d'un fichier et lit toutes ses mains. Une main illisible n'arrête jamais les autres. */
import type { RoomId } from "../hand/types";
import { isBetclic, parseBetclic } from "./betclic";
import { emptyOutput, excerptOf, type ParseOutput } from "./common";
import { isIPoker, parseIPoker } from "./ipoker";
import { isPartyPoker, parseParty } from "./party";
import { isGGPoker, isPokerStars, isPokerStarsFrench, parseStars } from "./stars";
import { isUnibet, parseUnibet } from "./unibet";
import { isWinamax, parseWinamax } from "./winamax";

export type { ImportIssue, ParseOutput } from "./common";
export { decodeText, isHistoryFile, isReadError } from "./common";

const READERS: readonly { room: RoomId; matches: (text: string) => boolean; parse: (text: string) => ParseOutput }[] = [
  { room: "winamax", matches: isWinamax, parse: parseWinamax },
  { room: "pokerstars", matches: isPokerStars, parse: (text) => parseStars(text, "pokerstars") },
  { room: "ggpoker", matches: isGGPoker, parse: (text) => parseStars(text, "ggpoker") },
  { room: "ipoker", matches: isIPoker, parse: parseIPoker },
  { room: "betclic", matches: isBetclic, parse: parseBetclic },
  { room: "unibet", matches: isUnibet, parse: parseUnibet },
  { room: "partypoker", matches: isPartyPoker, parse: parseParty },
];

/** Room d'un fichier, d'après ses premières lignes. Un historique PokerStars en français est reconnu, mais pas lisible. */
export const roomOf = (text: string): RoomId | null => READERS.find((reader) => reader.matches(text))?.room ?? (isPokerStarsFrench(text) ? "pokerstars" : null);

export function parseHistory(text: string): ParseOutput {
  const reader = READERS.find((candidate) => candidate.matches(text));
  if (reader) return reader.parse(text);

  const output = emptyOutput();
  if (isPokerStarsFrench(text))
    output.issues.push({
      code: "langue",
      message: "Historique PokerStars en français",
      hint: "Dans PokerStars : Paramètres → Historique des mains → langue « English », puis rejoue ou réexporte.",
      excerpt: excerptOf(text),
    });
  else if (text.trim())
    output.issues.push({
      code: "format",
      message: "Format de fichier non reconnu",
      hint: "Rooms lues : Winamax, PokerStars (en anglais), PMU et réseau iPoker, Betclic, Unibet, GGPoker, PartyPoker.",
      excerpt: excerptOf(text.trim()),
    });
  return output;
}
