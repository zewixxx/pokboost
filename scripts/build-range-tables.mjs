/**
 * Compile Range-tables (windows/range-tables) avec le compilateur C# livré dans Windows : rien à installer ni à télécharger.
 * Sortie : electron-dist/range-tables/Range-tables.exe, que l'installeur emporte à part de Pokboost.
 * Le programme compilé vérifie ensuite lui-même ses calculs de rangement et sa reconnaissance des rooms.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(ROOT, "windows", "range-tables");
const output = path.join(ROOT, "electron-dist", "range-tables");
const exe = path.join(output, "Range-tables.exe");
const compiler = path.join(process.env.WINDIR ?? "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");

if (process.platform !== "win32" || !existsSync(compiler)) {
  console.error("Range-tables se compile sous Windows, avec le compilateur C# fourni par .NET Framework 4.8.");
  process.exit(1);
}

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
execFileSync(
  compiler,
  [
    "-nologo",
    "-warn:4",
    "-target:winexe",
    "-platform:x64",
    "-optimize+",
    `-win32manifest:${path.join(source, "app.manifest")}`,
    `-win32icon:${path.join(ROOT, "build", "range-tables.ico")}`,
    "-r:System.dll",
    "-r:System.Core.dll",
    "-r:System.Drawing.dll",
    "-r:System.Windows.Forms.dll",
    `-out:${exe}`,
    path.join(source, "RangeTables.cs"),
  ],
  { stdio: "inherit" },
);

const report = path.join(tmpdir(), `range-tables-${process.pid}.txt`);
try {
  execFileSync(exe, ["--verifier", "--rapport", report]);
  console.log(`Range-tables : ${readFileSync(report, "utf8").replace(/^﻿/, "")}`);
} catch {
  console.error(existsSync(report) ? readFileSync(report, "utf8") : "Range-tables ne démarre pas.");
  process.exitCode = 1;
} finally {
  rmSync(report, { force: true });
}
