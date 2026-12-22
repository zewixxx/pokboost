/**
 * Comprend une question de poker écrite comme on parle : « as roi contre dames », « pot 30 mise 15 », « A9s au bouton »,
 * « K8s 10 bb petite blinde », « 9 outs »… Aucun réseau, aucune IA : des motifs, puis le moteur calcule la réponse.
 */
import { parseCards, RANKS, type Card } from "../cards";
import { classIndex } from "../combos";
import type { Position } from "../hand/positions";
import type { ChartGame } from "../preflop/charts";
import { parseRange } from "../range";

export type Question =
  /** Chances de chacun. `sides` : mains ou ranges, en notation. */
  | { kind: "equite"; sides: string[]; board: Card[] }
  /** `pot` avant la mise, `bet` à payer. `relative` : la mise est donnée en part du pot. */
  | { kind: "cotes"; pot: number; bet: number; relative: boolean }
  | { kind: "outs"; outs: number; toCome: 1 | 2 }
  /** Tapis ou passe. Sans `hero` : toutes les positions. */
  | { kind: "tapis"; hands: number[]; stack: number; hero: Position | null; villain: Position | null }
  /** Tableau préflop. Sans `hero` : toutes les positions d'ouverture. */
  | { kind: "preflop"; hands: number[]; stack: number | null; hero: Position | null; villain: Position | null; threeBet: boolean; game: ChartGame | null }
  | { kind: "range"; notation: string }
  | { kind: "spr"; stack: number; pot: number };

/** En dessous de ce tapis, on joue tapis ou passe. */
const PUSH_DEPTH = 15;

const NUMBER = "(\\d+(?:[.,]\\d+)?)";
const read = (text: string): number => Number(text.replace(",", "."));

/* ── Mots du poker → notation ───────────────────────────────────── */

const RANK: Record<string, string> = {
  as: "A", rois: "K", roi: "K", dames: "Q", dame: "Q", reines: "Q", reine: "Q", valets: "J", valet: "J",
  dix: "T", neuf: "9", huit: "8", sept: "7", six: "6", cinq: "5", quatre: "4", trois: "3", deux: "2",
};
const WORD = `(${Object.keys(RANK).join("|")})`;
const PLURAL = "(as|rois|dames|reines|valets|dix)";
const pair = (_: string, word: string) => RANK[word].repeat(2);

const REWRITES: readonly (readonly [RegExp, string | ((...parts: string[]) => string)])[] = [
  [/[♠♤]\uFE0F?/g, "s"], [/[♥♡]\uFE0F?/g, "h"], [/[♦♢]\uFE0F?/g, "d"], [/[♣♧]\uFE0F?/g, "c"],
  // « 10 » dans une main devient T, comme dans la notation habituelle : A10s, 10h9h, 109s, 1010.
  [/\b1010\b/g, "tt"], [/(?<=\b[akqj])10(?=[so+]?\b)/g, "t"], [/\b10(?=[shdc](?:10|[2-9tjqka])[shdc]\b)/g, "t"], [/(?<=\b[2-9tjqka][shdc])10(?=[shdc]\b)/g, "t"], [/\b10(?=[2-9][so]\b|[shdc]\b)/g, "t"],
  [new RegExp(`\\b(?:une )?paires? (?:de |d')${WORD}\\b`, "g"), pair],
  [new RegExp(`\\b(?:deux|les|des) ${PLURAL}\\b`, "g"), pair],
  [new RegExp(`\\b${WORD}[ -]${WORD}\\b`, "g"), (_, a, b) => RANK[a] + RANK[b]],
  [/\b(rois|dames|reines|valets)\b/g, pair],
  [/\b([2-9tjqka]{2}) (?:assorti(?:e|s|es)?|suited|suite(?:e|s|es)|(?:de (?:la )?)?meme couleur)(?![a-z])/gi, "$1s"],
  [/\b([2-9tjqka]{2}) (?:depareille(?:e|s|es)?|offsuit|off)(?![a-z])/gi, "$1o"],
  [/\b(?:n'importe (?:quoi|quelle main)|au hasard|main aleatoire|une main quelconque|random)\b/g, "random"],
  [/\b(?:le |les )?top ?(\d+(?:[.,]\d+)?) ?%/g, "$1%"], [/(\d) %/g, "$1%"],
];

function simplify(text: string): string {
  let out = text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[œŒ]/g, "oe").replace(/[’`]/g, "'").replace(/[\u00a0\u202f]/g, " ").toLowerCase();
  for (const [from, to] of REWRITES) out = out.replace(from, to as string);
  return out.replace(/\s+/g, " ").replace(/[?!.]+$/, "").trim();
}

/* ── Mains, positions ───────────────────────────────────────────── */

/** « AK » → AKs et AKo, « 99 » → 99. La carte haute vient d'abord : « ta » reste un mot français. */
function handClasses(token: string): number[] {
  const match = /^([2-9tjqka])([2-9tjqka])([so]?)$/i.exec(token);
  if (!match) return [];
  const [high, low] = [match[1], match[2]].map((rank) => RANKS.indexOf(rank.toUpperCase()));
  if (high < low || (high === low && match[3])) return [];
  const name = RANKS[high] + RANKS[low];
  return (high === low ? [name] : match[3] ? [name + match[3].toLowerCase()] : [`${name}s`, `${name}o`]).map(classIndex);
}

const SEATS: readonly (readonly [RegExp, Position])[] = [
  [/\butg ?\+ ?1(?!\d)/, "UTG+1"],
  [/\butg\b|\bpremier(?: de parole)?\b/, "UTG"],
  [/\bmp\b/, "MP"],
  [/\blj\b|\blojack\b/, "LJ"],
  [/\bhj\b|\bhijack\b/, "HJ"],
  [/\bco\b|\bcut-?off\b/, "CO"],
  [/\bbtn\b|\bbu\b|\bbouton\b|\bbutton\b|\bdealer\b/, "BTN"],
  [/\bsb\b|\bpb\b|\bpetite blinde\b|\bsmall blind\b/, "SB"],
  [/\bbb\b|\bgb\b|\bgrosse blinde\b|\bbig blind\b/, "BB"],
];
const seatIn = (text: string): Position | null => SEATS.find(([pattern]) => pattern.test(text))?.[1] ?? null;

const AGAINST = / (?:contre|vs\.?|versus|face a(?:ux?)?) /;

/* ── Questions ──────────────────────────────────────────────────── */

function equity(text: string): Question | null {
  const [, before, boardText = ""] = /^(.*?)(?:,? (?:sur|board|avec un board|flop|avec) (?:un |le )?(?:board |flop )?((?:[2-9tjqka][shdc][ ,]*){3,5}))?$/i.exec(text) ?? [];
  const parts = ` ${before} `.split(AGAINST).map((side) => side.trim().replace(/^(?:les |une main |mes |des )/, ""));
  if (parts.length < 2 || parts.length > 4) return null;
  const sides = parts.map((side) => (side === "as" ? "aa" : side));
  for (const side of sides) {
    const { range, errors } = parseRange(side);
    if (!side || errors.length || !range.some((weight) => weight > 0)) return null;
  }
  return { kind: "equite", sides: sides.map(tidy), board: parseCards(boardText) };
}

/** « akS » → « AKs », « ahkh » → « AhKh » : la notation que tout le monde écrit. */
const tidy = (notation: string): string =>
  notation === "random" ? notation : notation.replace(/([2-9tjqka])([shdc])(?=[2-9tjqka][shdc])|([2-9tjqka])(?=[2-9tjqka])|([2-9tjqka])(?=[so+\-\s,:]|[shdc]\b|$)/gi, (piece) => piece[0].toUpperCase() + piece.slice(1));

const BET = "(?:mise|miser|bet|paye|payer|suivre|relance|call)";
const POT_FIRST = new RegExp(`\\bpot\\D{0,12}${NUMBER}\\D{0,24}?\\b${BET}\\D{0,12}${NUMBER}`);
const BET_FIRST = new RegExp(`\\b${BET}\\D{0,12}${NUMBER}\\D{0,12}(?:\\bdans\\b|\\bpot\\b)\\D{0,12}${NUMBER}`);
const CALL_FOR = new RegExp(`\\b${BET}\\D{0,12}${NUMBER}\\D{0,10}\\bpour\\D{0,24}${NUMBER}`);
const SHARE = new RegExp(`(?:(\\d+)/(\\d+)|${NUMBER}%)\\D{0,6}\\bpot\\b`);

function odds(text: string): Question | null {
  const of = (pot: number, bet: number, relative = false): Question | null => (pot > 0 && bet > 0 && pot < 1e9 && bet < 1e9 ? { kind: "cotes", pot, bet, relative } : null);
  const share = SHARE.exec(text);
  if (share) return of(1, share[3] ? read(share[3]) / 100 : read(share[1]) / read(share[2]), true);
  if (/\bdemi[- ]pot\b/.test(text)) return of(1, 0.5, true);
  if (new RegExp(`\\b${BET} (?:le |a |de )?(?:la taille du )?pot\\b(?!\\D*\\d)`).test(text)) return of(1, 1, true);
  const potFirst = POT_FIRST.exec(text);
  if (potFirst) return of(read(potFirst[1]), read(potFirst[2]));
  const betFirst = BET_FIRST.exec(text);
  if (betFirst) return of(read(betFirst[2]), read(betFirst[1]));
  // « payer 10 pour 40 » : les 40 déjà au milieu comprennent la mise adverse.
  const callFor = CALL_FOR.exec(text);
  return callFor ? of(read(callFor[2]) - read(callFor[1]), read(callFor[1])) : null;
}

const DRAWS: readonly (readonly [RegExp, number])[] = [
  [/couleur et (?:une )?quinte|quinte et (?:une )?couleur|tirage monstre/, 15],
  [/tirage (?:a |de )?couleur|flush draw/, 9],
  [/ventral|gutshot|tirage (?:a |de )?quinte par le ventre/, 4],
  [/tirage (?:a |de )?quinte|bilateral|open[- ]ended/, 8],
];

function outs(text: string): Question | null {
  const count = /(\d{1,2}) ?outs?\b/.exec(text);
  const found = count ? Number(count[1]) : DRAWS.find(([pattern]) => pattern.test(text))?.[1];
  if (!found || found > 25) return null;
  return { kind: "outs", outs: found, toCome: /\bturn\b|\bune carte\b|\briver\b/.test(text) && !/\bflop\b/.test(text) ? 1 : 2 };
}

const SPR = new RegExp(`\\b(?:spr|tapis|stack)\\D{0,12}${NUMBER}\\D{0,18}${NUMBER}`);

function spr(text: string): Question | null {
  const match = SPR.exec(text);
  if (!match || !/\bspr\b|\bpot\b/.test(text)) return null;
  const [stack, pot] = [read(match[1]), read(match[2])];
  return stack > 0 && pot > 0 ? { kind: "spr", stack, pot } : null;
}

const STACK = new RegExp(`\\b${NUMBER} ?(?:bb|(?:grosses )?blindes)\\b`);
const GAMES: readonly (readonly [RegExp, ChartGame])[] = [[/\btournois?\b|\bmtt\b|\bsit\b/, "mtt"], [/\bspins?\b|\bexpressos?\b/, "spin"], [/\bcash\b/, "cash"]];

function preflop(text: string): Question | null {
  const depth = STACK.exec(text);
  const rest = depth ? text.replace(depth[0], " ") : text;
  const tokens = rest.split(/[\s,]+/).filter((token) => handClasses(token).length > 0);
  // « 25 A7o » : la main est celle qui a une lettre ; « 87 bouton » : il n'y en a pas d'autre.
  const token = tokens.find((candidate) => /[a-z]/.test(candidate)) ?? tokens[0];
  if (!token) return null;
  const [mine, theirs = ""] = ` ${rest.replace(token, " ")} `.split(AGAINST);
  const villain = seatIn(theirs);
  const hero = seatIn(mine);
  const stack = depth ? read(depth[1]) : null;
  const threeBet = /\b3 ?-?bets?\b|\bsur-?relance/.test(text);
  const alone = rest.trim() === token;
  const game = GAMES.find(([pattern]) => pattern.test(text))?.[1] ?? null;
  if (!hero && !villain && !game && stack === null && !alone && !/\bprefl?op\b|\bjouer\b|\bouvrir\b|\bouverture\b/.test(text)) return null;
  const hands = handClasses(token);
  if (stack !== null && stack <= PUSH_DEPTH && stack >= 1 && !threeBet) return { kind: "tapis", hands, stack, hero: hero ?? (villain ? "BB" : null), villain };
  return { kind: "preflop", hands, stack, hero: hero ?? (villain || threeBet ? "BB" : null), villain, threeBet, game };
}

function range(text: string): Question | null {
  if (!/[+%,-]| /.test(text)) return null;
  const { range: weights, errors } = parseRange(text);
  return errors.length === 0 && weights.some((weight) => weight > 0) ? { kind: "range", notation: tidy(text) } : null;
}

/** La question comprise, ou `null` : dans ce cas, la barre cherche simplement des mots. */
export function understand(input: string): Question | null {
  const text = simplify(input);
  if (text.length < 2 || text.length > 120) return null;
  for (const reader of [equity, odds, outs, spr, range, preflop]) {
    const question = reader(text);
    if (question) return question;
  }
  return null;
}
