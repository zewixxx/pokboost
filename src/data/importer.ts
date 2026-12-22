/** Import d'historiques : lecture, dédoublonnage, compte rendu clair de ce qui a été refusé et pourquoi. */
import type { Hand, TournamentResult } from "../core/hand/types";
import { isReadError, type ImportIssue } from "../core/parsers";
import { importChannel } from "../workers/engine";
import type { ParsedEntry } from "../workers/tasks";
import { fromDesktopFolder, fromDirectory, type SourceFile } from "./files";
import { reportIncident } from "./incidents";
import { addEntries, removeHands, saveImport, type ImportRecord } from "./library";
import { persisted } from "./persisted";
import { createStore } from "./store";
import { isZip, readZip } from "./zip";

export interface ImportProgress {
  source: string;
  files: number;
  done: number;
  hands: number;
}

/** Import en cours, affiché partout dans l'application. */
export const importProgress = createStore<ImportProgress | null>(null);

/** Écart de pot toléré, en bb : les arrondis des rooms restent en dessous. */
export const GAP_TOLERANCE = 0.06;
const ISSUE_LIMIT = 150;

async function unpack(file: SourceFile): Promise<{ name: string; bytes: Uint8Array }[]> {
  const bytes = await file.bytes();
  if (!isZip(bytes)) return [{ name: file.path, bytes }];
  const out: { name: string; bytes: Uint8Array }[] = [];
  for (const entry of readZip(bytes)) if (/\.(txt|log|xml)$/i.test(entry.name)) out.push({ name: `${file.name} › ${entry.name}`, bytes: await entry.bytes() });
  return out;
}

const DAT_ISSUE: ImportIssue = {
  code: "format",
  message: "Export Winamax chiffré (.dat)",
  hint: "Ce fichier ne s'ouvre qu'avec le logiciel Winamax (Historique → Importer). Importe ensuite ici son dossier « history ».",
  excerpt: "",
};

/** Importe des fichiers. Un fichier illisible n'empêche jamais de lire les autres. */
export async function importFiles(files: readonly SourceFile[], source: string): Promise<ImportRecord> {
  const issues: ImportIssue[] = [];
  const gaps: ImportRecord["gaps"] = [];
  let [hands, duplicates, resultCount, rejected, errors, done] = [0, 0, 0, 0, 0, 0];
  const note = (issue: ImportIssue) => {
    if (isReadError(issue)) errors++;
    else rejected++;
    if (issues.length < ISSUE_LIMIT) issues.push(issue);
  };

  importProgress.set({ source, files: files.length, done: 0, hands: 0 });
  let entries: ParsedEntry[] = [];
  let results: TournamentResult[] = [];
  const flush = async () => {
    if (entries.length === 0 && results.length === 0) return;
    const outcome = await addEntries(entries, results);
    hands += outcome.added;
    duplicates += outcome.duplicates;
    resultCount += results.length;
    entries = [];
    results = [];
  };

  try {
    for (const file of files) {
      try {
        if (/\.dat$/i.test(file.name)) note({ ...DAT_ISSUE, file: file.name });
        else
          for (const { name, bytes } of await unpack(file)) {
            const parsed = await importChannel.run("parse", { bytes });
            for (const entry of parsed.entries) {
              entries.push(entry);
              if (entry.gap > GAP_TOLERANCE) gaps.push({ handId: entry.hand.id, gap: entry.gap });
            }
            results.push(...parsed.results);
            for (const issue of parsed.issues) note({ ...issue, file: name });
          }
      } catch (error) {
        note({
          code: "format",
          message: `Fichier illisible : ${file.name}`,
          hint: error instanceof Error ? error.message : "Vérifie que le fichier n'est pas abîmé.",
          excerpt: "",
          file: file.path,
        });
      }
      done++;
      if (entries.length > 400) await flush();
      importProgress.set({ source, files: files.length, done, hands: hands + entries.length });
    }
    await flush();
    const record: ImportRecord = {
      id: Date.now().toString(36),
      at: new Date().toISOString(),
      source,
      files: files.length,
      hands,
      duplicates,
      results: resultCount,
      issues,
      rejected,
      errors,
      gaps: gaps.slice(0, ISSUE_LIMIT),
    };
    if (hands || rejected || errors || resultCount || duplicates) await saveImport(record);
    return record;
  } catch (error) {
    reportIncident("import", "Import interrompu", error);
    throw error;
  } finally {
    importProgress.set(null);
  }
}

export const describe = (hands: Hand[]): Promise<ParsedEntry[]> => importChannel.run("describe", { hands });
export const addHands = async (hands: Hand[]): Promise<void> => void (await addEntries(await describe(hands)));
export const deleteHands = (ids: readonly string[]): Promise<void> => removeHands(ids, describe);

/* ── Dossiers suivis ────────────────────────────────────────────── */

export interface TrackedFolder {
  id: string;
  name: string;
  /** Chemin (version Windows) ou accès accordé par le navigateur. */
  dir?: string;
  handle?: FileSystemDirectoryHandle;
  lastSync: string | null;
  hands: number;
  /** Taille et date de chaque fichier déjà lu : seuls les nouveaux sont rouverts. */
  seen: Record<string, string>;
}

export const folders = persisted<TrackedFolder[]>("dossiers", []);

export async function addFolder(folder: Pick<TrackedFolder, "name" | "dir" | "handle">): Promise<TrackedFolder> {
  for (const known of folders.get()) {
    const same = folder.dir ? known.dir === folder.dir : folder.handle && known.handle && (await known.handle.isSameEntry(folder.handle));
    if (same) return known;
  }
  const tracked: TrackedFolder = { ...folder, id: Date.now().toString(36), lastSync: null, hands: 0, seen: {} };
  folders.set((list) => [...list, tracked]);
  return tracked;
}

export const removeFolder = (id: string): void => folders.set((list) => list.filter((folder) => folder.id !== id));

/** Relit un dossier suivi : uniquement les fichiers nouveaux ou modifiés. */
export async function syncFolder(id: string): Promise<ImportRecord | null> {
  const folder = folders.get().find((item) => item.id === id);
  if (!folder) return null;
  const files = folder.dir ? await fromDesktopFolder(folder.dir) : folder.handle ? await fromDirectory(folder.handle) : [];
  const stamp = (file: SourceFile) => `${file.size}-${file.modified}`;
  const changed = files.filter((file) => folder.seen[file.path] !== stamp(file));
  const record = changed.length ? await importFiles(changed, folder.name) : null;
  folders.set((list) =>
    list.map((item) =>
      item.id === id
        ? {
            ...item,
            lastSync: new Date().toISOString(),
            hands: item.hands + (record?.hands ?? 0),
            seen: Object.fromEntries(files.map((file) => [file.path, stamp(file)])),
          }
        : item,
    ),
  );
  return record;
}
