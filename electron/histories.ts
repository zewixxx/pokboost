/** Cherche les historiques aux emplacements habituels des logiciels de poker, sans parcourir tout le disque. */
import { open, readdir } from "node:fs/promises";
import path from "node:path";
import { ROOM_LABEL, type RoomId } from "../src/core/hand/types";
import { decodeText, isHistoryFile, roomOf } from "../src/core/parsers";
import type { FoundFolder } from "./bridge";

export interface Places {
  /** Emplacements où les logiciels s'installent : on n'y ouvre que les dossiers au nom d'un logiciel de poker. */
  programs: readonly string[];
  /** Dossiers ouverts en entier, mais sans descendre loin : téléchargements. */
  open: readonly string[];
}

const CLIENT = /winamax|^wam([.\-_]|$)|poker|party[\s._-]?gaming|natural8|^gg(network|club)|^(pmu|bwin|betclic|unibet|bet365)\b|^(parions ?sport )?en ligne$/i;
const SKIPPED = /^(node_modules|cache|code cache|gpucache|logs?|\..*)$/i;
const HISTORY = /^(hand[-_ ]?)?histor(y|ies)$/i;
const DATED = /^\d{4}([.\-_]?\d{2}){0,2}$/;
/** Sous-dossiers qui ne portent pas de pseudo : « History/Data/Tables » (iPoker), « History/Exports/Automatic » (Unibet). */
const SHELF = /^(data|exports?)$/i;

/**
 * Le dossier à suivre et le pseudo : « accounts/<pseudo>/history » chez Winamax, « HandHistory/<pseudo> » chez PokerStars,
 * « data/<pseudo>/History/Data » sur le réseau iPoker.
 */
export function ownerOf(dir: string): { dir: string; account: string | null } {
  const parts = dir.split(path.sep);
  const at = parts.findLastIndex((part) => HISTORY.test(part));
  if (at < 0) return { dir, account: null };
  const upTo = (count: number) => parts.slice(0, count).join(path.sep);
  const child = parts[at + 1];
  const above = /^(accounts?|data)$/i.test(parts[at - 2] ?? "") ? parts[at - 1] : null;
  if (child && SHELF.test(child)) return { dir: upTo(at + 2), account: above };
  if (child && !DATED.test(child)) return { dir: upTo(at + 2), account: child };
  return { dir: upTo(at + 1), account: above };
}

async function headOf(file: string): Promise<string> {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(2048), 0, 2048, 0);
    return decodeText(buffer.subarray(0, bytesRead));
  } finally {
    await handle.close();
  }
}

interface Batch {
  dir: string;
  room: RoomId;
  files: number;
}

async function explore(dir: string, depth: number, budget: { folders: number }, found: Batch[]): Promise<void> {
  if (budget.folders-- <= 0) return;
  // Les raccourcis ne sont ni des fichiers ni des dossiers ici : on ne les suit donc jamais.
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const files = entries.filter((entry) => entry.isFile() && isHistoryFile(entry.name));
  // Quelques fichiers suffisent : une note ou un journal peut traîner parmi les mains.
  for (const sample of files.filter((file) => /\.(txt|xml)$/i.test(file.name)).slice(0, 4)) {
    const room = roomOf(await headOf(path.join(dir, sample.name)).catch(() => ""));
    if (!room) continue;
    found.push({ dir, room, files: files.length });
    break;
  }
  if (depth > 0) for (const entry of entries) if (entry.isDirectory() && !SKIPPED.test(entry.name)) await explore(path.join(dir, entry.name), depth - 1, budget, found);
}

const childrenOf = async (dir: string): Promise<string[]> =>
  (await readdir(dir, { withFileTypes: true }).catch(() => [])).filter((entry) => entry.isDirectory()).map((entry) => path.join(dir, entry.name));

export async function findHistories({ programs, open: direct }: Places): Promise<FoundFolder[]> {
  const found: Batch[] = [];
  const clients = (await Promise.all(programs.map(childrenOf))).flat().filter((dir) => CLIENT.test(path.basename(dir)));
  for (const dir of clients) await explore(dir, 7, { folders: 1500 }, found);
  for (const dir of (await Promise.all(direct.map(childrenOf))).flat()) await explore(dir, 2, { folders: 200 }, found);

  const folders = new Map<string, FoundFolder>();
  for (const batch of found) {
    const { dir, account } = ownerOf(batch.dir);
    const known = folders.get(dir);
    if (known) known.files += batch.files;
    else folders.set(dir, { room: ROOM_LABEL[batch.room], account, dir, files: batch.files });
  }
  return [...folders.values()].sort((a, b) => b.files - a.files);
}
