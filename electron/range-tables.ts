/**
 * Lance Range-tables, le petit programme séparé qui range les tables de poker.
 * Il a son propre dossier, hors de Pokboost : pour la room, ce sont deux programmes différents, et celui-ci
 * ne contient ni solveur ni calcul. Pokboost se ferme ensuite (voir main.ts).
 */
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const PROGRAM = "Range-tables.exe";

const same = async (file: string, content: Uint8Array): Promise<boolean> => {
  try {
    return (await readFile(file)).equals(content);
  } catch {
    return false;
  }
};

/** Copie la dernière version dans `folder`. Déjà ouvert, l'ancien fichier est verrouillé : on garde celui-là. */
export async function installRangeTables(source: string, folder: string): Promise<string> {
  const target = path.join(folder, PROGRAM);
  const latest = await readFile(source);
  if (await same(target, latest)) return target;
  await mkdir(folder, { recursive: true });
  try {
    await writeFile(target, latest);
  } catch (error) {
    const busy = ["EBUSY", "EPERM", "ETXTBSY"].includes((error as NodeJS.ErrnoException).code ?? "");
    if (!busy) throw error;
  }
  return target;
}

export async function startRangeTables(source: string, folder: string): Promise<void> {
  if (process.platform !== "win32") throw new Error("Range-tables fonctionne seulement sous Windows");
  const program = await installRangeTables(source, folder).catch(() => {
    throw new Error("Range-tables est introuvable : réinstalle Pokboost");
  });
  await new Promise<void>((resolve, reject) => {
    // Détaché : il continue de tourner quand Pokboost se ferme.
    const child = spawn(program, [], { cwd: folder, detached: true, stdio: "ignore" });
    child.once("error", () => reject(new Error("Windows n'a pas voulu ouvrir Range-tables")));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
