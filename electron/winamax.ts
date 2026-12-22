/** Export complet demandé à Winamax : on le télécharge ou on le lit, on l'ouvre, puis on range ses mains dans un dossier à suivre. */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { UnlockOutcome, UnlockRequest } from "./bridge";
import { unlock } from "./unlock";

export interface ExportTools {
  /** Où ranger les mains extraites. */
  folder: string;
  request: typeof fetch;
  /** Demande à l'utilisateur de montrer le fichier déjà téléchargé. */
  choose(): Promise<string | null>;
}

const MAX_SIZE = 500 * 1024 * 1024;

const refused = (message: string): UnlockOutcome => ({ ok: false, dir: null, message });

/** Uniquement une adresse sécurisée de winamax.fr : le mot de passe n'est de toute façon jamais envoyé. */
export function winamaxLink(text: string): string | null {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" && /(^|\.)winamax\.fr$/i.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

export async function openExport({ url, password }: UnlockRequest, { folder, request, choose }: ExportTools): Promise<UnlockOutcome> {
  let data: Buffer;
  if (url) {
    const link = winamaxLink(url);
    if (!link) return refused("Ce lien ne mène pas à winamax.fr. Copie celui du message de Winamax, ou télécharge le fichier toi-même et laisse le lien vide.");
    const response = await request(link).catch(() => null);
    if (!response) return refused("Winamax ne répond pas. Vérifie ta connexion, puis réessaie.");
    if (!response.ok) return refused("Winamax refuse ce lien : il a sans doute expiré. Demande un nouvel export.");
    if (Number(response.headers.get("content-length")) > MAX_SIZE) return refused("Le fichier proposé est bien trop gros pour un historique.");
    data = Buffer.from(await response.arrayBuffer());
  } else {
    const file = await choose();
    if (!file) return refused("Aucun fichier choisi.");
    data = await readFile(file);
  }

  const histories = await unlock(data, password.trim());
  if (histories.length === 0)
    return refused(
      "Impossible de l'ouvrir ici : le mot de passe est différent, ou seul le logiciel Winamax sait le lire. Dans Winamax, va dans Outils → Import des mains, choisis ce fichier et colle le mot de passe. Reviens ensuite ici et clique sur « Chercher mes historiques ».",
    );
  // Le même export ouvert deux fois retombe dans le même dossier.
  const dir = path.join(folder, createHash("sha256").update(data).digest("hex").slice(0, 16));
  await mkdir(dir, { recursive: true });
  await Promise.all(histories.map(({ name, content }, i) => writeFile(path.join(dir, `${i + 1}-${path.basename(name).replace(/[^\w.-]+/g, "_").replace(/(\.txt)?$/i, ".txt")}`), content)));
  return { ok: true, dir, message: "" };
}
