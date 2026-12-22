/** Cherche une version plus récente sur GitHub, seulement quand l'utilisateur le demande. */
import { RELEASES, REPOSITORY } from "../src/app/links";
import type { UpdateInfo } from "./bridge";

const numbers = (version: string) => version.replace(/^v/i, "").split(/[.+-]/).slice(0, 3).map(Number);

export function isNewer(latest: string, current: string): boolean {
  const [a, b] = [numbers(latest), numbers(current)];
  const at = a.findIndex((value, i) => value !== b[i]);
  return at >= 0 && a[at] > b[at];
}

export async function checkUpdate(current: string, request: typeof fetch): Promise<UpdateInfo> {
  const response = await request(`https://api.github.com/repos${new URL(REPOSITORY).pathname}/releases/latest`, { headers: { accept: "application/vnd.github+json" } });
  if (!response.ok) throw new Error(`GitHub a répondu : ${response.status}`);
  const { tag_name: tag } = (await response.json()) as { tag_name?: unknown };
  if (typeof tag !== "string") throw new Error("Réponse inattendue de GitHub");
  const latest = tag.replace(/^v/i, "");
  return { current, latest, newer: isNewer(latest, current), url: RELEASES };
}
