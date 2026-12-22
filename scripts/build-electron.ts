/** Assemble la partie Windows (electron/) dans electron-dist/, avec la même typographie que le reste de l'application. */
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { typeset } from "./typography";

await build({
  entryPoints: ["electron/main.ts", "electron/preload.ts"],
  outdir: "electron-dist",
  bundle: true,
  platform: "node",
  target: "node20",
  // Fournis par l'application elle-même, ou trop gros pour être assemblés.
  external: ["electron", "node-llama-cpp"],
  logLevel: "warning",
  plugins: [
    {
      name: "typographie",
      setup: ({ onLoad }) =>
        onLoad({ filter: /[\\/](electron|src)[\\/].+\.ts$/ }, async ({ path }) => ({ contents: typeset(await readFile(path, "utf8"), path), loader: "ts" })),
    },
  ],
});
