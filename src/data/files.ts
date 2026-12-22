/** Fichiers à importer, quelle que soit leur provenance : sélection, glisser-déposer, dossier, logiciel de bureau. */
import { isHistoryFile } from "../core/parsers/common";
import { desktop } from "./desktop";

export interface SourceFile {
  name: string;
  /** Chemin relatif au dossier importé, s'il y en a un. */
  path: string;
  size: number;
  modified: number;
  bytes(): Promise<Uint8Array>;
}

export const ACCEPT = ".txt,.xml,.zip,.log,text/plain,text/xml,application/zip";

export const fromFile = (file: File, path = file.webkitRelativePath || file.name): SourceFile => ({
  name: file.name,
  path,
  size: file.size,
  modified: file.lastModified,
  bytes: async () => new Uint8Array(await file.arrayBuffer()),
});

export const fromText = (text: string, name: string): SourceFile => ({
  name,
  path: name,
  size: text.length,
  modified: Date.now(),
  bytes: async () => new TextEncoder().encode(text),
});

/* ── Glisser-déposer, dossiers compris ──────────────────────────── */

const entryFile = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => entry.file(resolve, reject));
const readBatch = (reader: FileSystemDirectoryReader) =>
  new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));

async function walkEntry(entry: FileSystemEntry, out: SourceFile[]): Promise<void> {
  if (entry.isFile) {
    out.push(fromFile(await entryFile(entry as FileSystemFileEntry), entry.fullPath));
    return;
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  // Les navigateurs renvoient le contenu par lots de 100.
  for (let batch = await readBatch(reader); batch.length; batch = await readBatch(reader))
    for (const child of batch) if (child.isDirectory || isHistoryFile(child.name)) await walkEntry(child, out);
}

export async function fromDrop(data: DataTransfer): Promise<SourceFile[]> {
  // Les entrées doivent être prises tout de suite : elles disparaissent après l'événement.
  const entries = [...data.items].map((item) => item.webkitGetAsEntry?.()).filter((entry): entry is FileSystemEntry => Boolean(entry));
  if (entries.length === 0) return [...data.files].map((file) => fromFile(file));
  const out: SourceFile[] = [];
  for (const entry of entries) await walkEntry(entry, out);
  return out;
}

/* ── Dossier mémorisé (Chrome, Edge) ────────────────────────────── */

interface PermissionHandle extends FileSystemDirectoryHandle {
  queryPermission?(options: { mode: "read" }): Promise<PermissionState>;
  requestPermission?(options: { mode: "read" }): Promise<PermissionState>;
  values(): AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle>;
}

type DirectoryPicker = (options: { id: string; mode: "read" }) => Promise<FileSystemDirectoryHandle>;
const picker = () => (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;

/** Le navigateur sait-il se souvenir d'un dossier d'une visite à l'autre ? */
export const canRememberFolders = (): boolean => typeof picker() === "function";

/** Renvoie `null` si l'utilisateur ferme la fenêtre sans choisir. */
export async function pickDirectory(): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await picker()!({ id: "historiques", mode: "read" });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    throw error;
  }
}

export async function folderAccess(handle: FileSystemDirectoryHandle, ask: boolean): Promise<boolean> {
  const folder = handle as PermissionHandle;
  const options = { mode: "read" } as const;
  if ((await folder.queryPermission?.(options)) === "granted") return true;
  return ask && (await folder.requestPermission?.(options)) === "granted";
}

export async function fromDirectory(handle: FileSystemDirectoryHandle, prefix = ""): Promise<SourceFile[]> {
  const out: SourceFile[] = [];
  for await (const child of (handle as PermissionHandle).values()) {
    const path = `${prefix}${child.name}`;
    if (child.kind === "directory") out.push(...(await fromDirectory(child as FileSystemDirectoryHandle, `${path}/`)));
    else if (isHistoryFile(child.name)) out.push(fromFile(await (child as FileSystemFileHandle).getFile(), path));
  }
  return out;
}

/* ── Dossier du disque (version Windows) ────────────────────────── */

export async function fromDesktopFolder(dir: string): Promise<SourceFile[]> {
  const bridge = desktop();
  if (!bridge) return [];
  return (await bridge.listFiles(dir)).map((file) => ({ ...file, bytes: () => bridge.readFile(file.path) }));
}
