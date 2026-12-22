/** Agrégats sur un ensemble de mains : résultats, courbes, répartition par position, périodes. */
import { POSITIONS, type Position } from "../hand/positions";
import type { GameFormat, TournamentResult } from "../hand/types";
import type { Counters } from "./facts";
import { sumCounters, type HandRow } from "./rows";

export interface Summary {
  hands: number;
  net: number;
  ev: number;
  /** bb pour 100 mains. */
  winRate: number;
  evRate: number;
  /** Écart type pour 100 mains, mesuré sur l'échantillon. */
  deviation: number;
  counters: Counters;
}

export function summarize(rows: readonly HandRow[]): Summary {
  const hands = rows.length;
  let net = 0;
  let ev = 0;
  let squares = 0;
  for (const row of rows) {
    net += row.net;
    ev += row.ev;
    squares += row.net * row.net;
  }
  const mean = hands ? net / hands : 0;
  return {
    hands,
    net,
    ev,
    winRate: hands ? mean * 100 : 0,
    evRate: hands ? (ev / hands) * 100 : 0,
    deviation: hands > 1 ? Math.sqrt(Math.max(0, squares / hands - mean * mean)) * 10 : 0,
    counters: sumCounters(rows.map((row) => row.counters)),
  };
}

export interface CurvePoint {
  index: number;
  net: number;
  ev: number;
  date: string;
}

/** Courbe cumulée, réduite à `points` valeurs au plus. */
export function curve(rows: readonly HandRow[], points = 240): CurvePoint[] {
  const sorted = [...rows].sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const out: CurvePoint[] = [];
  let net = 0;
  let ev = 0;
  const stride = Math.max(1, sorted.length / points);
  let next = stride;
  sorted.forEach((row, i) => {
    net += row.net;
    ev += row.ev;
    if (i + 1 >= next || i === sorted.length - 1) {
      out.push({ index: i + 1, net, ev, date: row.playedAt });
      next += stride;
    }
  });
  return out;
}

export interface PositionSummary extends Summary {
  position: Position;
}

export function byPosition(rows: readonly HandRow[]): PositionSummary[] {
  return POSITIONS.flatMap((position) => {
    const subset = rows.filter((row) => row.position === position);
    return subset.length ? [{ position, ...summarize(subset) }] : [];
  });
}

export interface HandClassSummary {
  handClass: number;
  hands: number;
  net: number;
}

/** Résultat par main de départ (169 cases). */
export function byHandClass(rows: readonly HandRow[]): HandClassSummary[] {
  const list = Array.from({ length: 169 }, (_, handClass) => ({ handClass, hands: 0, net: 0 }));
  for (const row of rows)
    if (row.handClass >= 0) {
      list[row.handClass].hands++;
      list[row.handClass].net += row.net;
    }
  return list;
}

export interface SessionSummary {
  id: string;
  name: string;
  room: HandRow["room"];
  format: GameFormat;
  startedAt: string;
  endedAt: string;
  hands: number;
  net: number;
  ev: number;
  /** Gain en devise, pour le cash game ou si le résultat du tournoi est connu. */
  money: number | null;
  currency: string;
  result?: TournamentResult;
}

export function sessionsOf(rows: readonly HandRow[], results: readonly TournamentResult[] = []): SessionSummary[] {
  const groups = new Map<string, HandRow[]>();
  for (const row of rows) {
    const list = groups.get(row.sessionId);
    if (list) list.push(row);
    else groups.set(row.sessionId, [row]);
  }
  const byId = new Map(results.map((result) => [result.sessionId, result]));
  const sessions: SessionSummary[] = [];
  for (const [id, list] of groups) {
    const times = list.map((row) => row.playedAt).sort();
    const result = byId.get(id);
    const first = list[0];
    const cash = first.format === "cash" && first.bigBlind > 0 && Boolean(first.currency);
    sessions.push({
      id,
      name: first.sessionName,
      room: first.room,
      format: first.format,
      startedAt: times[0],
      endedAt: times[times.length - 1],
      hands: list.length,
      net: list.reduce((sum, row) => sum + row.net, 0),
      ev: list.reduce((sum, row) => sum + row.ev, 0),
      money: cash
        ? list.reduce((sum, row) => sum + row.net * row.bigBlind, 0)
        : result
          ? result.prize + result.bounties - result.buyIn
          : null,
      currency: result?.currency || first.currency,
      ...(result ? { result } : {}),
    });
  }
  return sessions.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export interface TournamentSummary {
  count: number;
  /** Total payé, total reçu, retour sur investissement, part de places payées. */
  buyIns: number;
  prizes: number;
  profit: number;
  roi: number;
  itm: number;
}

export function summarizeTournaments(results: readonly TournamentResult[]): TournamentSummary {
  const buyIns = results.reduce((sum, result) => sum + result.buyIn, 0);
  const prizes = results.reduce((sum, result) => sum + result.prize + result.bounties, 0);
  return {
    count: results.length,
    buyIns,
    prizes,
    profit: prizes - buyIns,
    roi: buyIns ? (prizes - buyIns) / buyIns : 0,
    itm: results.length ? results.filter((result) => result.prize > 0).length / results.length : 0,
  };
}

/** Lundi de la semaine d'une date, au format AAAA-MM-JJ. */
export function weekKey(iso: string): string {
  const date = new Date(iso);
  const day = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - day);
  return dayKeyOf(date);
}

export const dayKeyOf = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
