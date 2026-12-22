/**
 * Sauvegarde complète dans un seul fichier, compressé quand le navigateur le permet.
 * Une ligne par élément : même une très grosse bibliothèque s'écrit et se relit sans saturer la mémoire.
 */
import type { DecisionRecord } from "../core/analysis/record";
import type { Hand, TournamentResult } from "../core/hand/types";
import { mergeMemory, type TrainingMemory } from "../core/training/memory";
import { describe, folders, type TrackedFolder } from "./importer";
import { addEntries, clearLibrary, handsById, library, restoreDecisions, restoreImports, restoreNotes, type ImportRecord, type Mark, type PlayerRecord } from "./library";
import { savedDocuments, writeDocuments } from "./persisted";
import { lastBackup, today, type Bankroll, type JournalEntry, type PlanProgress, type SavedRange } from "./personal";
import { DEFAULT_SETTINGS, settings, type Settings } from "./settings";

const APP = "pokboost";
/** Nom inscrit dans les sauvegardes faites avant Pokboost : elles se restaurent aussi. */
const OLD_APP = "projet-pok";
const FORMAT = 1;
const BATCH = 400;

export interface BackupInfo {
  app: typeof APP | typeof OLD_APP;
  format: number;
  at: string;
  hands: number;
}

/** Une ligne du fichier : sa nature, puis son contenu. */
type Line =
  | ["entete", BackupInfo]
  | ["main", Hand]
  | ["resultat", TournamentResult]
  | ["verdict", DecisionRecord]
  | ["marque", Mark]
  | ["fiche", Pick<PlayerRecord, "key" | "note" | "tag">]
  | ["import", ImportRecord]
  | ["document", string, unknown]
  | ["reglages", Settings];

const canCompress = () => typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";

/** Les dossiers suivis par le navigateur sont des accès, pas des chemins : ils ne survivent pas à un changement d'appareil. */
const portable = (key: string, value: unknown): unknown => (key === folders.key ? (value as TrackedFolder[]).filter((folder) => folder.dir) : value);

export async function createBackup(): Promise<{ name: string; blob: Blob }> {
  const documents = await savedDocuments();
  const state = library.get();
  const parts: string[] = [];
  const write = (lines: readonly Line[]) => parts.push(lines.map((line) => `${JSON.stringify(line)}\n`).join(""));

  write([["entete", { app: APP, format: FORMAT, at: new Date().toISOString(), hands: state.rows.length }]]);
  const ids = state.rows.map((row) => row.id);
  for (let i = 0; i < ids.length; i += BATCH) write((await handsById(ids.slice(i, i + BATCH))).map((hand): Line => ["main", hand]));
  write(state.results.map((result): Line => ["resultat", result]));
  write([...state.decisions.values()].map((record): Line => ["verdict", record]));
  write([...state.marks.values()].map((mark): Line => ["marque", mark]));
  // Les statistiques des adversaires se recalculent : seules les notes sont à sauver.
  write([...state.players.values()].filter((player) => player.note || player.tag).map(({ key, note, tag }): Line => ["fiche", { key, note, tag }]));
  write(state.imports.map((record): Line => ["import", record]));
  write(documents.filter(([key]) => key !== lastBackup.key).map(([key, value]): Line => ["document", key, portable(key, value)]));
  write([["reglages", settings.get()]]);

  const raw = new Blob(parts, { type: "application/x-ndjson" });
  const blob = canCompress() ? await new Response(raw.stream().pipeThrough(new CompressionStream("gzip"))).blob() : raw;
  lastBackup.set({ at: new Date().toISOString(), hands: state.rows.length });
  return { name: `pokboost-sauvegarde-${today()}.${canCompress() ? "gz" : "jsonl"}`, blob };
}

export class BackupError extends Error {}

async function* linesOf(file: Blob): AsyncGenerator<Line> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const compressed = head[0] === 0x1f && head[1] === 0x8b;
  if (compressed && !canCompress()) throw new BackupError("Ce navigateur est trop ancien pour ouvrir une sauvegarde compressée.");
  const bytes: ReadableStream<Uint8Array> = compressed ? file.stream().pipeThrough(new DecompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array<ArrayBuffer>>) : file.stream();
  const reader = bytes.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  const read = (text: string): Line => {
    try {
      return JSON.parse(text) as Line;
    } catch {
      throw new BackupError("Ce fichier est abîmé, ou ce n'est pas une sauvegarde de Pokboost.");
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw new BackupError("Ce fichier est abîmé : il ne se décompresse pas.");
      });
      rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = rest.split("\n");
      rest = done ? "" : lines.pop()!;
      for (const line of lines) if (line.trim()) yield read(line);
      if (done) return;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

/** Lit seulement l'en-tête : de quoi décrire le fichier avant de toucher à quoi que ce soit. */
export async function inspectBackup(file: Blob): Promise<BackupInfo> {
  for await (const [kind, info] of linesOf(file)) {
    const header = info as BackupInfo;
    if (kind !== "entete" || (header?.app !== APP && header?.app !== OLD_APP)) break;
    if (header.format > FORMAT) throw new BackupError("Cette sauvegarde vient d'une version plus récente de Pokboost. Mets l'application à jour.");
    return header;
  }
  throw new BackupError("Ce fichier n'est pas une sauvegarde de Pokboost.");
}

/** Réunit deux listes par identifiant ; en cas de doublon, la version de cet appareil est gardée. */
const byId = <T extends { id: string }>(local: readonly T[], saved: readonly T[]): T[] => [...local, ...saved.filter((item) => !local.some((other) => other.id === item.id))];

const MERGE: Record<string, (local: unknown, saved: unknown) => unknown> = {
  entrainement: (local, saved) => mergeMemory(local as TrainingMemory, saved as TrainingMemory),
  bankroll: (local, saved) => {
    const [mine, theirs] = [local as Bankroll, saved as Bankroll];
    return { ...(mine.entries.length ? mine : theirs), entries: byId(mine.entries, theirs.entries) };
  },
  journal: (local, saved) => byId(local as JournalEntry[], saved as JournalEntry[]),
  ranges: (local, saved) => byId(local as SavedRange[], saved as SavedRange[]),
  plans: (local, saved) => ({ ...(saved as Record<string, PlanProgress>), ...(local as Record<string, PlanProgress>) }),
  dossiers: (local, saved) => byId(local as TrackedFolder[], (saved as TrackedFolder[]).filter((folder) => !(local as TrackedFolder[]).some((known) => known.dir === folder.dir))),
};

export type RestoreMode = "fusionner" | "remplacer";

/** Documents à écrire. Les dossiers suivis de cet appareil sont toujours gardés : leurs accès ne s'exportent pas. */
function mergeDocuments(local: ReadonlyMap<string, unknown>, saved: ReadonlyMap<string, unknown>, mode: RestoreMode): [string, unknown][] {
  const out: [string, unknown][] = [];
  for (const [key, value] of saved) {
    const mine = local.get(key);
    const together = mode === "fusionner" || key === folders.key;
    if (mine === undefined || !together) out.push([key, value]);
    else if (MERGE[key]) out.push([key, MERGE[key](mine, value)]);
  }
  if (mode === "remplacer" && !saved.has(folders.key) && local.has(folders.key)) out.push([folders.key, local.get(folders.key)]);
  return out;
}

export interface RestoreOutcome {
  hands: number;
  duplicates: number;
}

const isHand = (value: unknown): value is Hand => {
  const hand = value as Partial<Hand> | null;
  return typeof hand?.id === "string" && Array.isArray(hand.players) && Array.isArray(hand.actions) && Array.isArray(hand.net);
};

/** Remet une sauvegarde en place. Le fichier est contrôlé en entier avant tout effacement. */
export async function restoreBackup(file: Blob, mode: RestoreMode, onProgress?: (done: number, total: number) => void): Promise<RestoreOutcome> {
  const info = await inspectBackup(file);
  if (mode === "remplacer") {
    for await (const line of linesOf(file)) if (line[0] === "main" && !isHand(line[1])) throw new BackupError("Une main de ce fichier est abîmée : rien n'a été modifié.");
    await clearLibrary();
  }

  const outcome: RestoreOutcome = { hands: 0, duplicates: 0 };
  let hands: Hand[] = [];
  const results: TournamentResult[] = [];
  const verdicts: DecisionRecord[] = [];
  const marks: Mark[] = [];
  const fiches: Pick<PlayerRecord, "key" | "note" | "tag">[] = [];
  const imports: ImportRecord[] = [];
  const local = new Map(await savedDocuments());
  const saved = new Map<string, unknown>();
  let read = 0;
  const flush = async () => {
    const { added, duplicates } = await addEntries(await describe(hands));
    outcome.hands += added;
    outcome.duplicates += duplicates;
    read += hands.length;
    hands = [];
    onProgress?.(read, info.hands);
  };

  for await (const line of linesOf(file)) {
    switch (line[0]) {
      case "main":
        if (isHand(line[1])) hands.push(line[1]);
        if (hands.length >= BATCH) await flush();
        break;
      case "resultat":
        results.push(line[1]);
        break;
      case "verdict":
        verdicts.push(line[1]);
        break;
      case "marque":
        marks.push(line[1]);
        break;
      case "fiche":
        fiches.push(line[1]);
        break;
      case "import":
        imports.push(line[1]);
        break;
      case "document":
        if (line[2] !== null) saved.set(line[1], line[2]);
        break;
      case "reglages":
        if (mode === "remplacer") settings.set({ ...DEFAULT_SETTINGS, ...line[1] });
        break;
    }
  }
  if (hands.length) await flush();
  if (results.length) await addEntries([], results);
  await restoreDecisions(verdicts);
  await restoreNotes(marks, fiches);
  await restoreImports(imports);
  await writeDocuments(mergeDocuments(local, saved, mode), { clear: mode === "remplacer" });
  return outcome;
}
