/** Sert l'interface construite (`dist/`) à une adresse interne, comme le ferait un site. */
import { readFile } from "node:fs/promises";
import path from "node:path";

export const SCHEME = "app";
/** Adresse d'avant Pokboost, gardée exprès : le navigateur range les mains du joueur sous cette adresse. Elle ne s'affiche nulle part. */
export const ORIGIN = `${SCHEME}://projet-pok`;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

/** Fichier demandé, ou `null` si l'adresse mène hors du dossier servi. */
export function fileFor(root: string, url: string): string | null {
  const { pathname } = new URL(url);
  try {
    // « \ » compte comme « / » partout, pas seulement sous Windows : même refus de sortir du dossier.
    const asked = decodeURIComponent(pathname === "/" ? "/index.html" : pathname).replaceAll("\\", "/");
    const file = path.resolve(root, `.${asked}`);
    return file.startsWith(path.resolve(root) + path.sep) ? file : null;
  } catch {
    return null;
  }
}

export async function serve(root: string, url: string): Promise<Response> {
  const file = fileFor(root, url);
  const type = file ? TYPES[path.extname(file)] : undefined;
  const content = file && type ? await readFile(file).catch(() => null) : null;
  if (!content || !type) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(content), { headers: { "content-type": type, "x-content-type-options": "nosniff" } });
}
