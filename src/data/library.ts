/**
 * Bibliothèque de mains : index en mémoire pour les écrans, mains complètes lues à la demande.
 * Les lignes (`rows`) et les décisions suffisent à toutes les statistiques.
 */
import { recordOf, type DecisionRecord, type FinishedAnalysis } from "../core/analysis/record";
import { ANALYSIS_VERSION, type HandAnalysis } from "../core/analysis/types";
import type { Hand, RoomId, TournamentResult } from "../core/hand/types";
import type { ImportIssue } from "../core/parsers";
import { COUNTERS } from "../core/stats/facts";
import type { HandRow } from "../core/stats/rows";
import type { ParsedEntry } from "../workers/tasks";
import { database, type WriteOperation } from "./db";
import { createStore, useStore } from "./store";
import { announce } from "./tabs";

export interface Mark {
  handId: string;
  starred: boolean;
  note: string;
  at: string;
}

export type PlayerTag = "facile" | "dangereux" | "a-observer";

export interface PlayerRecord {
  key: string;
  room: RoomId;
  name: string;
  hands: number;
  /** Compteurs dans l'ordre de `COUNTERS`. */
  counters: number[];
  lastSeen: string;
  note: string;
  tag: PlayerTag | null;
}

export interface ImportRecord {
  id: string;
  at: string;
  source: string;
  files: number;
  hands: number;
  duplicates: number;
  results: number;
  issues: ImportIssue[];
  /** Mains écartées volontairement : autre variante, main observée ou coupée. */
  rejected: number;
  /** Mains ou fichiers impossibles à lire. La liste détaillée (`issues`) est plafonnée, pas ces compteurs. */
  errors: number;
  /** Mains dont les comptes du pot ne tombent pas juste. */
  gaps: { handId: string; gap: number }[];
}

export interface LibraryState {
  ready: boolean;
  persistent: boolean;
  /** De la plus récente à la plus ancienne. */
  rows: HandRow[];
  results: TournamentResult[];
  decisions: ReadonlyMap<string, DecisionRecord>;
  marks: ReadonlyMap<string, Mark>;
  players: ReadonlyMap<string, PlayerRecord>;
  imports: ImportRecord[];
}

const EMPTY: LibraryState = {
  ready: false,
  persistent: true,
  rows: [],
  results: [],
  decisions: new Map(),
  marks: new Map(),
  players: new Map(),
  imports: [],
};

export const library = createStore<LibraryState>(EMPTY);
export function useLibrary(): LibraryState;
export function useLibrary<S>(select: (state: LibraryState) => S): S;
export function useLibrary<S>(select?: (state: LibraryState) => S): S | LibraryState {
  return useStore(library, select ?? ((state) => state as never));
}

const byDateDesc = (a: HandRow, b: HandRow) => (a.playedAt < b.playedAt ? 1 : a.playedAt > b.playedAt ? -1 : a.id < b.id ? 1 : -1);
const patch = (changes: Partial<LibraryState>) => library.set((state) => ({ ...state, ...changes }));

/** Écrit, puis prévient les autres onglets. */
async function commit(operations: readonly WriteOperation[]): Promise<void> {
  await (await database()).write(operations);
  announce({ kind: "mains" });
}

export async function loadLibrary(): Promise<void> {
  const db = await database();
  const [rows, results, decisions, marks, players, imports] = await Promise.all([
    db.getAll<HandRow>("rows"),
    db.getAll<TournamentResult>("results"),
    db.getAll<DecisionRecord>("decisions"),
    db.getAll<Mark>("marks"),
    db.getAll<PlayerRecord>("players"),
    db.getAll<ImportRecord>("imports"),
  ]);
  library.set({
    ready: true,
    persistent: db.persistent,
    rows: rows.sort(byDateDesc),
    results,
    decisions: new Map(decisions.map((record) => [record.handId, record])),
    marks: new Map(marks.map((mark) => [mark.handId, mark])),
    players: new Map(players.map((player) => [player.key, player])),
    imports: imports.sort((a, b) => (a.at < b.at ? 1 : -1)),
  });
}

export const playerKey = (room: RoomId, name: string): string => `${room}|${name}`;

/** À la table d'entraînement, un même prénom change de style à chaque partie : une fiche n'aurait aucun sens. */
const tracksPlayers = (room: RoomId) => room !== "entrainement";

function applyOpponents(players: Map<string, PlayerRecord>, entries: readonly ParsedEntry[], sign: 1 | -1): Set<string> {
  const touched = new Set<string>();
  for (const { hand, opponents } of entries) {
    if (!tracksPlayers(hand.room)) continue;
    for (const { name, counters } of opponents) {
      const key = playerKey(hand.room, name);
      let record = players.get(key);
      if (!touched.has(key)) {
        record = record
          ? { ...record, counters: [...record.counters] }
          : { key, room: hand.room, name, hands: 0, counters: COUNTERS.map(() => 0), lastSeen: "", note: "", tag: null };
        players.set(key, record);
        touched.add(key);
      }
      record!.hands += sign;
      for (let i = 0; i < counters.length; i++) record!.counters[i] += sign * counters[i];
      if (sign > 0 && hand.playedAt > record!.lastSeen) record!.lastSeen = hand.playedAt;
    }
  }
  return touched;
}

export interface AddOutcome {
  added: number;
  duplicates: number;
}

/** Ajoute des mains déjà lues. Une main connue est ignorée, jamais comptée deux fois. */
export async function addEntries(entries: readonly ParsedEntry[], results: readonly TournamentResult[] = []): Promise<AddOutcome> {
  const state = library.get();
  const known = new Set(state.rows.map((row) => row.id));
  const fresh: ParsedEntry[] = [];
  for (const entry of entries) {
    if (known.has(entry.hand.id)) continue;
    known.add(entry.hand.id);
    fresh.push(entry);
  }
  const players = new Map(state.players);
  const touched = applyOpponents(players, fresh, 1);
  const merged = new Map(state.results.map((result) => [result.sessionId, result]));
  for (const result of results) merged.set(result.sessionId, result);

  const operations: WriteOperation[] = [];
  if (fresh.length)
    operations.push(
      { store: "hands", put: fresh.map(({ hand }) => [hand.id, hand]) },
      { store: "rows", put: fresh.map(({ row }) => [row.id, row]) },
    );
  if (touched.size) operations.push({ store: "players", put: [...touched].map((key) => [key, players.get(key)]) });
  if (results.length) operations.push({ store: "results", put: results.map((result) => [result.sessionId, result]) });
  if (operations.length) await commit(operations);

  patch({
    rows: fresh.length ? [...fresh.map(({ row }) => row), ...state.rows].sort(byDateDesc) : state.rows,
    players: touched.size ? players : state.players,
    results: results.length ? [...merged.values()] : state.results,
  });
  return { added: fresh.length, duplicates: entries.length - fresh.length };
}

export async function handById(id: string): Promise<Hand | undefined> {
  return (await database()).get<Hand>("hands", id);
}

export async function handsById(ids: readonly string[]): Promise<Hand[]> {
  return (await (await database()).getMany<Hand>("hands", ids)).filter((hand): hand is Hand => hand !== undefined);
}

/** Supprime des mains et tout ce qui en découle. `describe` recalcule les compteurs à retirer des adversaires. */
export async function removeHands(ids: readonly string[], describe: (hands: Hand[]) => Promise<ParsedEntry[]>): Promise<void> {
  if (ids.length === 0) return;
  const gone = new Set(ids);
  const entries = await describe(await handsById(ids));
  const state = library.get();
  const players = new Map(state.players);
  const touched = applyOpponents(players, entries, -1);
  const emptied = [...touched].filter((key) => players.get(key)!.hands <= 0 && !players.get(key)!.note);
  emptied.forEach((key) => players.delete(key));
  const rows = state.rows.filter((row) => !gone.has(row.id));
  const sessions = new Set(rows.map((row) => row.sessionId));
  const lostResults = state.results.filter((result) => !sessions.has(result.sessionId)).map((result) => result.sessionId);
  await commit([
    { store: "hands", remove: ids },
    { store: "rows", remove: ids },
    { store: "analyses", remove: ids },
    { store: "decisions", remove: ids },
    { store: "marks", remove: ids },
    { store: "results", remove: lostResults },
    { store: "players", put: [...touched].filter((key) => players.has(key)).map((key) => [key, players.get(key)]), remove: emptied },
  ]);
  const without = <V,>(map: ReadonlyMap<string, V>) => new Map([...map].filter(([key]) => !gone.has(key)));
  patch({
    rows,
    players,
    results: state.results.filter((result) => !lostResults.includes(result.sessionId)),
    decisions: without(state.decisions),
    marks: without(state.marks),
  });
}

/* ── Marque-pages et notes ──────────────────────────────────────── */

async function saveMark(mark: Mark): Promise<void> {
  const marks = new Map(library.get().marks);
  const useful = mark.starred || mark.note.trim() !== "";
  if (useful) marks.set(mark.handId, mark);
  else marks.delete(mark.handId);
  patch({ marks });
  await commit([useful ? { store: "marks", put: [[mark.handId, mark]] } : { store: "marks", remove: [mark.handId] }]);
}

const markOf = (handId: string): Mark => library.get().marks.get(handId) ?? { handId, starred: false, note: "", at: "" };
export const toggleStar = (handId: string): Promise<void> =>
  saveMark({ ...markOf(handId), starred: !markOf(handId).starred, at: new Date().toISOString() });
export const setHandNote = (handId: string, note: string): Promise<void> =>
  saveMark({ ...markOf(handId), note, at: new Date().toISOString() });

export async function updatePlayer(key: string, changes: Partial<Pick<PlayerRecord, "note" | "tag">>): Promise<void> {
  const current = library.get().players.get(key);
  if (!current) return;
  const next = { ...current, ...changes };
  patch({ players: new Map(library.get().players).set(key, next) });
  await commit([{ store: "players", put: [[key, next]] }]);
}

/** Reprend les marque-pages et les fiches d'une sauvegarde. Ce qui a été écrit ici depuis est gardé. */
export async function restoreNotes(saved: readonly Mark[], fiches: readonly Pick<PlayerRecord, "key" | "note" | "tag">[]): Promise<void> {
  const state = library.get();
  const known = new Set(state.rows.map((row) => row.id));
  const marks = new Map(state.marks);
  const players = new Map(state.players);
  const changedMarks = saved.filter((mark) => known.has(mark.handId) && mark.at > (marks.get(mark.handId)?.at ?? ""));
  for (const mark of changedMarks) marks.set(mark.handId, mark);
  const changedPlayers = fiches.flatMap(({ key, note, tag }): PlayerRecord[] => {
    const player = players.get(key);
    return player && !player.note && !player.tag && (note || tag) ? [{ ...player, note, tag }] : [];
  });
  for (const player of changedPlayers) players.set(player.key, player);
  patch({ marks, players });
  await commit([
    { store: "marks", put: changedMarks.map((mark) => [mark.handId, mark]) },
    { store: "players", put: changedPlayers.map((player) => [player.key, player]) },
  ]);
}

/* ── Réparation ─────────────────────────────────────────────────── */

/** Recalcule l'index et les fiches d'adversaires à partir des mains elles-mêmes. Notes et étiquettes sont gardées. */
export async function rebuildIndex(describe: (hands: Hand[]) => Promise<ParsedEntry[]>): Promise<number> {
  const db = await database();
  const ids = await db.keys("hands");
  const rows: HandRow[] = [];
  const players = new Map([...library.get().players].map(([key, player]) => [key, { ...player, hands: 0, counters: COUNTERS.map(() => 0), lastSeen: "" }]));
  for (let i = 0; i < ids.length; i += 400) {
    const entries = await describe(await handsById(ids.slice(i, i + 400)));
    rows.push(...entries.map(({ row }) => row));
    applyOpponents(players, entries, 1);
  }
  for (const [key, player] of players) if (player.hands === 0 && !player.note) players.delete(key);
  await db.clear(["rows", "players"]);
  await db.write([
    { store: "rows", put: rows.map((row) => [row.id, row]) },
    { store: "players", put: [...players] },
  ]);
  patch({ rows: rows.sort(byDateDesc), players });
  return rows.length;
}

/* ── Résultats de tournois ──────────────────────────────────────── */

export async function saveResult(result: TournamentResult): Promise<void> {
  patch({ results: [...library.get().results.filter((other) => other.sessionId !== result.sessionId), result] });
  await commit([{ store: "results", put: [[result.sessionId, result]] }]);
}

/* ── Analyses ───────────────────────────────────────────────────── */

type PackedReview = Omit<HandAnalysis["decisions"][number], "villainRange" | "heroRange"> & {
  villainRange?: Uint8Array;
  heroRange?: Uint8Array;
};
type PackedAnalysis = Omit<HandAnalysis, "decisions"> & { decisions: PackedReview[] };

/** Les ranges sont gardées au centième près : 169 octets au lieu de 169 nombres. */
const pack = (range?: number[]) => (range ? Uint8Array.from(range, (weight) => Math.round(Math.min(1, weight) * 100)) : undefined);
const unpack = (range?: Uint8Array) => (range ? Array.from(range, (weight) => weight / 100) : undefined);

export async function savedAnalysis(handId: string): Promise<HandAnalysis | undefined> {
  const packed = await (await database()).get<PackedAnalysis>("analyses", handId);
  if (!packed || packed.version !== ANALYSIS_VERSION) return undefined;
  return {
    ...packed,
    decisions: packed.decisions.map((review) => ({ ...review, villainRange: unpack(review.villainRange), heroRange: unpack(review.heroRange) })),
  };
}

/** Enregistre des analyses terminées, par paquets pour ne pas rafraîchir les écrans à chaque main. */
export async function saveAnalyses(finished: readonly FinishedAnalysis[]): Promise<void> {
  if (finished.length === 0) return;
  const records = finished.map(recordOf);
  const packed = finished.flatMap(({ hand, analysis }): [string, PackedAnalysis][] =>
    analysis
      ? [[hand.id, { ...analysis, decisions: analysis.decisions.map((r) => ({ ...r, villainRange: pack(r.villainRange), heroRange: pack(r.heroRange) })) }]]
      : [],
  );
  await commit([
    { store: "decisions", put: records.map((record) => [record.handId, record]) },
    { store: "analyses", put: packed },
  ]);
  const decisions = new Map(library.get().decisions);
  for (const record of records) decisions.set(record.handId, record);
  patch({ decisions });
}

/** Remet en place des verdicts déjà calculés (exemple, sauvegarde) ; le détail d'une main est refait à son ouverture. */
export async function restoreDecisions(records: readonly DecisionRecord[]): Promise<void> {
  const known = new Set(library.get().rows.map((row) => row.id));
  const useful = records.filter((record) => known.has(record.handId) && record.version === ANALYSIS_VERSION);
  if (useful.length === 0) return;
  await commit([{ store: "decisions", put: useful.map((record) => [record.handId, record]) }]);
  const decisions = new Map(library.get().decisions);
  for (const record of useful) decisions.set(record.handId, record);
  patch({ decisions });
}

export const needsAnalysis = (state: LibraryState, row: HandRow): boolean =>
  row.cards !== "" && state.decisions.get(row.id)?.version !== ANALYSIS_VERSION;

/** Oublie des verdicts (tous, par défaut) : l'analyse de fond les recalculera. */
export async function forgetAnalyses(ids?: readonly string[]): Promise<void> {
  const db = await database();
  if (!ids) {
    await db.clear(["analyses", "decisions"]);
    patch({ decisions: new Map() });
    return;
  }
  await db.write([
    { store: "analyses", remove: ids },
    { store: "decisions", remove: ids },
  ]);
  const decisions = new Map(library.get().decisions);
  for (const id of ids) decisions.delete(id);
  patch({ decisions });
}

/* ── Imports ────────────────────────────────────────────────────── */

const IMPORT_LIMIT = 40;

export async function restoreImports(records: readonly ImportRecord[]): Promise<void> {
  const known = new Map([...records, ...library.get().imports].map((record) => [record.id, record]));
  const imports = [...known.values()].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, IMPORT_LIMIT);
  patch({ imports });
  await commit([{ store: "imports", put: imports.map((record) => [record.id, record]) }]);
}

export async function saveImport(record: ImportRecord): Promise<void> {
  const imports = [record, ...library.get().imports];
  const dropped = imports.slice(IMPORT_LIMIT).map(({ id }) => id);
  patch({ imports: imports.slice(0, IMPORT_LIMIT) });
  await commit([{ store: "imports", put: [[record.id, record]], remove: dropped }]);
}

export async function clearLibrary(): Promise<void> {
  await (await database()).clear(["hands", "rows", "analyses", "decisions", "results", "players", "marks", "imports"]);
  library.set({ ...EMPTY, ready: true, persistent: library.get().persistent });
}
