/** Lecture des historiques du disque : seulement eux, et seulement dans les dossiers trouvés ou choisis par l'utilisateur. */
import { readFileSync, writeFileSync } from "node:fs";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { isHistoryFile } from "../src/core/parsers/common";
import type { DesktopFile } from "./bridge";

const MAX_SIZE = 300 * 1024 * 1024;
const BATCH = 100;

export class Folders {
  private readonly allowed: Set<string>;

  /** `memory` : fichier où la liste est gardée d'un lancement à l'autre. */
  constructor(private readonly memory: string) {
    this.allowed = new Set(this.load());
  }

  private load(): string[] {
    try {
      const saved: unknown = JSON.parse(readFileSync(this.memory, "utf8"));
      return Array.isArray(saved) ? saved.filter((dir): dir is string => typeof dir === "string") : [];
    } catch {
      return [];
    }
  }

  async allow(...dirs: string[]): Promise<void> {
    const before = this.allowed.size;
    for (const dir of dirs) this.allowed.add(await realpath(dir));
    if (this.allowed.size > before) writeFileSync(this.memory, JSON.stringify([...this.allowed], null, 2));
  }

  /** Chemin réel, s'il est dans un dossier autorisé : un raccourci posé dans ce dossier ne permet pas d'en sortir. */
  private async inside(target: string): Promise<string> {
    const real = await realpath(target);
    for (const dir of this.allowed) if (real === dir || real.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep)) return real;
    throw new Error("Dossier non autorisé : choisis-le à nouveau");
  }

  async list(dir: string): Promise<DesktopFile[]> {
    const entries = (await readdir(await this.inside(dir), { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile() && isHistoryFile(entry.name));
    const files: DesktopFile[] = [];
    // Par paquets : un historique compte parfois des milliers de fichiers.
    for (let i = 0; i < entries.length; i += BATCH) {
      const batch = entries.slice(i, i + BATCH).map(async ({ name, parentPath }): Promise<DesktopFile | null> => {
        const file = path.join(parentPath, name);
        const info = await stat(file).catch(() => null);
        return info && { path: file, name, size: info.size, modified: Math.round(info.mtimeMs) };
      });
      files.push(...(await Promise.all(batch)).filter((file) => file !== null));
    }
    return files;
  }

  async read(file: string): Promise<Uint8Array> {
    if (!isHistoryFile(file)) throw new Error("Ce type de fichier n'est pas un historique");
    const real = await this.inside(file);
    if ((await stat(real)).size > MAX_SIZE) throw new Error("Fichier trop volumineux");
    return readFile(real);
  }
}
