import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { typography } from "./scripts/typography";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const { version, homepage } = JSON.parse(read("./package.json")) as { version: string; homepage: string };

/** Rien n'est chargé ni envoyé ailleurs que sur le site lui-même. */
const POLICY = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

const LICENCES = "licences.txt";
/** Image montrée quand le lien du site est partagé (messagerie, réseaux). */
const PREVIEW = "partage.png";
/** Images utiles seulement en ligne : partage du lien, aperçus montrés avant l'installation. */
const ONLINE_ONLY = /^(partage\.png|apercu\/)/;

/** À la publication : politique de sécurité, fonctionnement hors ligne et licences des composants livrés. */
function publication(): Plugin {
  return {
    name: "pokboost:publication",
    apply: "build",
    enforce: "post",
    transformIndexHtml: {
      order: "post",
      handler: () => [
        { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: POLICY }, injectTo: "head-prepend" },
        { tag: "link", attrs: { rel: "canonical", href: homepage }, injectTo: "head" },
        { tag: "meta", attrs: { property: "og:url", content: homepage }, injectTo: "head" },
        { tag: "meta", attrs: { property: "og:image", content: homepage + PREVIEW }, injectTo: "head" },
        { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" }, injectTo: "head" },
      ],
    },
    generateBundle(_, bundle) {
      const built = [...Object.keys(bundle).filter((file) => file !== "index.html"), LICENCES];
      const kept = readdirSync(new URL("./public", import.meta.url), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll("\\", "/").split("/public/")[1])
        .filter((file) => !ONLINE_ONLY.test(file));
      const files = ["./", "./index.html", ...[...built, ...kept].sort().map((file) => `./${file}`)];
      const stamp = createHash("sha256").update(version).update(files.join()).update(read("./index.html"));
      for (const file of kept) stamp.update(readFileSync(new URL(`./public/${file}`, import.meta.url)));
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: read("./scripts/offline-worker.js").replace("__VERSION__", stamp.digest("hex").slice(0, 12)).replace("__FILES__", JSON.stringify(files)),
      });
      // Paquets réellement livrés : d'après les modules assemblés, et les polices que le CSS appelle.
      const sources = Object.values(bundle).flatMap((item) => (item.type === "chunk" ? item.moduleIds : item.originalFileNames));
      const shipped = new Set(sources.flatMap((file) => /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(file.replaceAll("\\", "/"))?.[1] ?? []));
      const licences = [...shipped].sort().flatMap((name) => {
        const folder = `./node_modules/${name}`;
        const file = ["LICENSE", "LICENSE.md", "license"].find((candidate) => existsSync(new URL(`${folder}/${candidate}`, import.meta.url)));
        return file ? [`${name}\n${"=".repeat(name.length)}\n\n${read(`${folder}/${file}`).trim()}\n`] : [];
      });
      this.emitFile({ type: "asset", fileName: LICENCES, source: `Pokboost utilise ces composants libres.\n\n\n${licences.join("\n\n")}` });
    },
  };
}

/** Les tests comparent les textes tels qu'ils sont écrits dans les sources. */
const french = () => (process.env.VITEST && !process.env.TYPOGRAPHIE ? [] : [typography()]);

export default defineConfig({
  plugins: [...french(), react(), publication()],
  // Chemins relatifs : la même version s'ouvre à la racine d'un site, dans un sous-dossier et dans l'application Windows.
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(version) },
  worker: { format: "es", plugins: french },
  // Le plus gros morceau est la session d'exemple : 40 Ko une fois compressée, chargée seulement à la demande.
  build: { target: "es2022", assetsInlineLimit: 0, chunkSizeWarningLimit: 800 },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test-setup.ts",
    include: ["src/**/*.test.{ts,tsx}", "electron/**/*.test.ts", "scripts/**/*.test.ts"],
    // Les tests de la base écrivent et relisent des centaines de mains : sur une machine chargée
    // ou un serveur de publication lent, les 5 s par défaut ne suffisent pas toujours.
    testTimeout: 20_000,
  },
});
