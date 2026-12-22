// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installRangeTables, PROGRAM } from "../range-tables";
import { openRooms, programNames } from "../rooms";

let root: string;
beforeEach(() => (root = mkdtempSync(path.join(tmpdir(), "range-tables-"))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("rooms ouvertes", () => {
  // Extrait réel de `tasklist /FO CSV /NH`.
  const LIST = [
    '"System Idle Process","0","Services","0","8 Ko"',
    '"explorer.exe","7412","Console","1","168 044 Ko"',
    '"Winamax.exe","15320","Console","1","402 116 Ko"',
    '"PokerStarsUpdate.exe","9044","Console","1","21 008 Ko"',
    "",
  ].join("\r\n");

  it("lit les noms de programmes et ne garde que les rooms", async () => {
    expect(programNames(LIST)).toEqual(["System Idle Process", "explorer.exe", "Winamax.exe", "PokerStarsUpdate.exe"]);
    expect(await openRooms(async () => LIST)).toEqual(["winamax"]);
    expect(await openRooms(async () => "")).toEqual([]);
  });
});

describe("Range-tables", () => {
  it("s'installe dans son propre dossier, puis se met à jour", async () => {
    const source = path.join(root, "source.exe"), folder = path.join(root, "a", "Range-tables");
    writeFileSync(source, "version 1");
    const target = await installRangeTables(source, folder);
    expect(target).toBe(path.join(folder, PROGRAM));
    expect(readFileSync(target, "utf8")).toBe("version 1");

    // Même version : le fichier n'est pas réécrit (il est peut-être ouvert).
    const before = statSync(target).mtimeMs;
    await new Promise((resolve) => setTimeout(resolve, 20));
    await installRangeTables(source, folder);
    expect(statSync(target).mtimeMs).toBe(before);

    writeFileSync(source, "version 2");
    await installRangeTables(source, folder);
    expect(readFileSync(target, "utf8")).toBe("version 2");
  });

  it("prévient si le programme manque", async () => {
    await expect(installRangeTables(path.join(root, "absent.exe"), root)).rejects.toThrow();
  });
});
